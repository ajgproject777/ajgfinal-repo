import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.core.security import create_access_token
from app.dependencies import get_db
from app.services.parking_service import (
    apply_booking_lifecycle_to_slot,
    compute_parking_window,
    reconcile_restaurant_parking,
)


def _make_user(role="traveller", user_id=None, assigned_restaurant_id=None):
    return SimpleNamespace(
        id=user_id or uuid.uuid4(),
        email=f"{role}@dinego.demo",
        name=f"Demo {role.title()}",
        phone="+91 98470 00001",
        role=role,
        is_active=True,
        assigned_restaurant_id=assigned_restaurant_id,
        created_at=datetime.now(timezone.utc),
    )


def _make_restaurant(owner_id=None, status="verified"):
    return SimpleNamespace(
        id=uuid.uuid4(),
        owner_id=owner_id or uuid.uuid4(),
        name="Malabar Spice Kitchen",
        cuisine="Kerala & Coastal",
        address="Edappally Bypass Junction, Kochi",
        status=status,
        is_open=True,
    )


def _make_slot(restaurant_id, slot_code="P1", status="vacant", booking_id=None, release_after=None):
    now = datetime.now(timezone.utc)
    return SimpleNamespace(
        id=uuid.uuid4(),
        restaurant_id=restaurant_id,
        slot_code=slot_code,
        status=status,
        booking_id=booking_id,
        booking=None,
        reserved_at=now if booking_id else None,
        release_after=release_after,
        updated_at=now,
    )


class _FakeResult:
    def __init__(self, single=None, items=None):
        self._single = single
        self._items = items or []

    def scalar_one_or_none(self):
        return self._single

    def scalars(self):
        return self

    def all(self):
        return self._items


class _ScriptedSession:
    def __init__(self, results):
        self._results = list(results)
        self.added = []
        self.committed = False

    async def execute(self, _stmt):
        return self._results.pop(0)

    def add(self, obj):
        self.added.append(obj)

    async def flush(self):
        now = datetime.now(timezone.utc)
        for obj in self.added:
            if getattr(obj, "id", None) is None:
                obj.id = uuid.uuid4()
            if getattr(obj, "created_at", None) is None:
                obj.created_at = now
            if getattr(obj, "updated_at", None) is None:
                obj.updated_at = now

    async def commit(self):
        self.committed = True


# ─── Unit Tests: Dynamic Eligibility Window & Reconciliation ─────────────────


def test_compute_parking_window_short_trip_right_before_arrival():
    """30-min trip booked 25 mins before arrival -> opens immediately at confirmed_at."""
    arrival = datetime(2026, 12, 13, 19, 30, tzinfo=timezone.utc)
    confirmed_at = arrival - timedelta(minutes=25)
    t_open, t_expire, window_mins = compute_parking_window(
        confirmed_at, arrival, eta_minutes=30
    )
    assert window_mins == 45
    assert t_open == confirmed_at
    assert t_expire == arrival + timedelta(minutes=15)


def test_compute_parking_window_short_trip_booked_early():
    """30-min trip booked 3 hours before arrival -> opens 45 mins before arrival."""
    arrival = datetime(2026, 12, 13, 19, 30, tzinfo=timezone.utc)
    confirmed_at = arrival - timedelta(hours=3)
    t_open, t_expire, window_mins = compute_parking_window(
        confirmed_at, arrival, eta_minutes=30
    )
    assert window_mins == 45
    assert t_open == arrival - timedelta(minutes=45)
    assert t_expire == arrival + timedelta(minutes=15)


def test_compute_parking_window_long_distance_trip_capped_at_60_mins():
    """120-min long-distance trip -> effective window is capped at 60 mins."""
    arrival = datetime(2026, 12, 13, 19, 30, tzinfo=timezone.utc)
    confirmed_at = arrival - timedelta(hours=4)
    t_open, t_expire, window_mins = compute_parking_window(
        confirmed_at, arrival, eta_minutes=120
    )
    assert window_mins == 60
    assert t_open == arrival - timedelta(minutes=60)
    assert t_expire == arrival + timedelta(minutes=15)


@pytest.mark.asyncio
async def test_booking_complete_sets_five_minute_release_and_reconciles():
    rest_id = uuid.uuid4()
    booking_id = uuid.uuid4()
    now = datetime(2026, 12, 13, 14, 0, tzinfo=timezone.utc)

    slot = _make_slot(rest_id, "P2", status="occupied", booking_id=booking_id)

    # Booking marked completed -> slot gets 5-minute release_after
    apply_booking_lifecycle_to_slot(slot, immediate=False, now=now)
    assert slot.release_after == now + timedelta(minutes=5)

    # Booking cancelled -> immediate release back to vacant
    cancel_slot = _make_slot(rest_id, "P3", status="reserved", booking_id=uuid.uuid4())
    apply_booking_lifecycle_to_slot(cancel_slot, immediate=True, now=now)
    assert cancel_slot.status == "vacant"
    assert cancel_slot.booking_id is None
    assert cancel_slot.release_after is None

    # At now + 4 mins -> still expired? No, not released yet (reconcile query checks release_after <= now)
    session_early = _ScriptedSession([_FakeResult(items=[])])
    changed_early = await reconcile_restaurant_parking(
        session_early, rest_id, now=now + timedelta(minutes=4)
    )
    assert changed_early == 0
    assert slot.status == "occupied"

    # At now + 5 mins -> reconcile returns the expired slot and resets it to vacant
    session_due = _ScriptedSession([_FakeResult(items=[slot])])
    changed_due = await reconcile_restaurant_parking(
        session_due, rest_id, now=now + timedelta(minutes=5)
    )
    assert changed_due == 1
    assert slot.status == "vacant"
    assert slot.booking_id is None
    assert slot.reserved_at is None
    assert slot.release_after is None


# ─── API Tests: Public Parking Summary & Traveller Reservation ────────────────


@pytest.mark.asyncio
async def test_get_restaurant_parking_summary():
    rest = _make_restaurant()
    slots = [
        _make_slot(rest.id, "P1", status="vacant"),
        _make_slot(rest.id, "P2", status="reserved", booking_id=uuid.uuid4()),
        _make_slot(rest.id, "P3", status="occupied"),
    ]
    fake_db = _ScriptedSession(
        [
            _FakeResult(single=rest),       # verified restaurant lookup
            _FakeResult(items=[]),          # reconcile expired slots
            _FakeResult(items=slots),       # fetch restaurant slots
        ]
    )

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.get(f"/api/v1/restaurants/{rest.id}/parking")
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 200
    body = res.json()
    assert body["total_slots"] == 3
    assert body["vacant_slots"] == 1
    assert body["reserved_slots"] == 1
    assert body["occupied_slots"] == 1
    assert [s["slot_code"] for s in body["slots"]] == ["P1", "P2", "P3"]
    # Public endpoint must hide booking_ref
    assert body["slots"][1]["booking_ref"] is None


@pytest.mark.asyncio
async def test_reserve_parking_rejects_unconfirmed_booking():
    traveller = _make_user("traveller")
    booking_id = uuid.uuid4()
    booking = SimpleNamespace(
        id=booking_id,
        user_id=traveller.id,
        restaurant_id=uuid.uuid4(),
        status="pending",
    )

    fake_db = _ScriptedSession(
        [
            _FakeResult(single=traveller),  # get_current_user
            _FakeResult(single=booking),    # booking lookup
        ]
    )

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    token = create_access_token(str(traveller.id), traveller.role)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                f"/api/v1/bookings/{booking_id}/parking/reserve",
                headers={"Authorization": f"Bearer {token}"},
                json={},
            )
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 400
    assert "confirmed" in res.json()["detail"].lower()


@pytest.mark.asyncio
async def test_reserve_parking_rejects_too_early_window():
    traveller = _make_user("traveller")
    booking_id = uuid.uuid4()
    local_arrival = datetime.now().astimezone() + timedelta(hours=4)
    booking = SimpleNamespace(
        id=booking_id,
        booking_ref="DG-2026-1001",
        user_id=traveller.id,
        restaurant_id=uuid.uuid4(),
        booking_date=local_arrival.strftime("%Y-%m-%d"),
        booking_time=local_arrival.strftime("%I:%M %p"),
        status="confirmed",
        created_at=datetime.now(timezone.utc) - timedelta(minutes=10),
        updated_at=datetime.now(timezone.utc) - timedelta(minutes=10),
    )

    fake_db = _ScriptedSession(
        [
            _FakeResult(single=traveller),  # get_current_user
            _FakeResult(single=booking),    # booking lookup
            _FakeResult(items=[]),          # reconcile
            _FakeResult(single=None),       # existing slot for booking
        ]
    )

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    token = create_access_token(str(traveller.id), traveller.role)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                f"/api/v1/bookings/{booking_id}/parking/reserve",
                headers={"Authorization": f"Bearer {token}"},
                json={},
            )
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 400
    assert "opens at" in res.json()["detail"].lower()


@pytest.mark.asyncio
async def test_reserve_parking_assigns_p1_when_eligible():
    traveller = _make_user("traveller")
    rest_id = uuid.uuid4()
    booking_id = uuid.uuid4()
    local_arrival = datetime.now().astimezone() + timedelta(minutes=25)
    booking = SimpleNamespace(
        id=booking_id,
        booking_ref="DG-2026-2002",
        user_id=traveller.id,
        restaurant_id=rest_id,
        booking_date=local_arrival.strftime("%Y-%m-%d"),
        booking_time=local_arrival.strftime("%I:%M %p"),
        status="confirmed",
        created_at=datetime.now(timezone.utc) - timedelta(minutes=30),
        updated_at=datetime.now(timezone.utc) - timedelta(minutes=5),
    )
    vacant_p1 = _make_slot(rest_id, "P1", status="vacant")

    fake_db = _ScriptedSession(
        [
            _FakeResult(single=traveller),  # get_current_user
            _FakeResult(single=booking),    # booking lookup
            _FakeResult(items=[]),          # reconcile
            _FakeResult(single=None),       # existing slot for booking
            _FakeResult(single=vacant_p1),  # select vacant slot with_for_update
        ]
    )

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    token = create_access_token(str(traveller.id), traveller.role)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                f"/api/v1/bookings/{booking_id}/parking/reserve",
                headers={"Authorization": f"Bearer {token}"},
                json={"eta_minutes": 30},
            )
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 201
    body = res.json()
    assert body["slot_code"] == "P1"
    assert body["status"] == "reserved"
    assert body["booking_ref"] == "DG-2026-2002"
    assert fake_db.committed is True


@pytest.mark.asyncio
async def test_reserve_parking_blocks_duplicate_reservation():
    traveller = _make_user("traveller")
    rest_id = uuid.uuid4()
    booking_id = uuid.uuid4()
    booking = SimpleNamespace(
        id=booking_id,
        booking_ref="DG-2026-3003",
        user_id=traveller.id,
        restaurant_id=rest_id,
        status="confirmed",
    )
    existing_slot = _make_slot(rest_id, "P1", status="reserved", booking_id=booking_id)

    fake_db = _ScriptedSession(
        [
            _FakeResult(single=traveller),     # get_current_user
            _FakeResult(single=booking),       # booking lookup
            _FakeResult(items=[]),             # reconcile
            _FakeResult(single=existing_slot), # already reserved
        ]
    )

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    token = create_access_token(str(traveller.id), traveller.role)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                f"/api/v1/bookings/{booking_id}/parking/reserve",
                headers={"Authorization": f"Bearer {token}"},
                json={},
            )
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 409
    assert "already reserved" in res.json()["detail"].lower()


# ─── API Tests: Security Staff Parking Management ────────────────────────────


@pytest.mark.asyncio
async def test_security_parking_list_and_toggle_and_cross_restaurant_forbidden():
    rest = _make_restaurant()
    other_rest_id = uuid.uuid4()
    guard = _make_user("security", assigned_restaurant_id=rest.id)
    slot_p1 = _make_slot(rest.id, "P1", status="reserved", booking_id=uuid.uuid4())
    slot_p1.booking = SimpleNamespace(booking_ref="DG-2026-8888")
    foreign_slot = _make_slot(other_rest_id, "P1", status="vacant")

    # 1. GET /security/parking
    db_list = _ScriptedSession(
        [
            _FakeResult(single=guard),      # get_current_user
            _FakeResult(single=rest),       # assigned restaurant
            _FakeResult(items=[]),          # reconcile
            _FakeResult(items=[slot_p1]),   # slots
        ]
    )

    async def _override_list():
        yield db_list

    app.dependency_overrides[get_db] = _override_list
    token = create_access_token(str(guard.id), guard.role)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_list = await client.get(
                "/api/v1/security/parking",
                headers={"Authorization": f"Bearer {token}"},
            )
    finally:
        app.dependency_overrides.clear()

    assert res_list.status_code == 200
    assert res_list.json()["slots"][0]["booking_ref"] == "DG-2026-8888"

    # 2. PATCH cross-restaurant slot -> 403
    db_forbidden = _ScriptedSession(
        [
            _FakeResult(single=guard),         # get_current_user
            _FakeResult(single=foreign_slot),  # slot belongs to different restaurant
        ]
    )

    async def _override_forbidden():
        yield db_forbidden

    app.dependency_overrides[get_db] = _override_forbidden
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_forb = await client.patch(
                f"/api/v1/security/parking/{foreign_slot.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"status": "occupied"},
            )
    finally:
        app.dependency_overrides.clear()

    assert res_forb.status_code == 403

    # 3. PATCH own slot to occupied then vacant
    db_toggle = _ScriptedSession(
        [
            _FakeResult(single=guard),
            _FakeResult(single=slot_p1),
            _FakeResult(single=guard),
            _FakeResult(single=slot_p1),
        ]
    )

    async def _override_toggle():
        yield db_toggle

    app.dependency_overrides[get_db] = _override_toggle
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_occ = await client.patch(
                f"/api/v1/security/parking/{slot_p1.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"status": "occupied"},
            )
            res_vac = await client.patch(
                f"/api/v1/security/parking/{slot_p1.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"status": "vacant"},
            )
    finally:
        app.dependency_overrides.clear()

    assert res_occ.status_code == 200
    assert res_occ.json()["status"] == "occupied"
    assert res_vac.status_code == 200
    assert res_vac.json()["status"] == "vacant"
    assert res_vac.json()["booking_id"] is None


# ─── API Tests: Owner Parking & Security Staff Provisioning ──────────────────


@pytest.mark.asyncio
async def test_owner_parking_and_security_staff_endpoints():
    owner = _make_user("owner")
    rest = _make_restaurant(owner_id=owner.id, status="verified")
    slot = _make_slot(rest.id, "P1", status="vacant")
    existing_guard = _make_user("security", assigned_restaurant_id=rest.id)

    # 1. GET /owner/parking
    db_park = _ScriptedSession(
        [
            _FakeResult(single=owner),
            _FakeResult(single=rest),
            _FakeResult(items=[]),
            _FakeResult(items=[slot]),
        ]
    )

    async def _override_park():
        yield db_park

    app.dependency_overrides[get_db] = _override_park
    owner_token = create_access_token(str(owner.id), owner.role)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_park = await client.get(
                f"/api/v1/owner/parking?restaurant_id={rest.id}",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
    finally:
        app.dependency_overrides.clear()

    assert res_park.status_code == 200
    assert res_park.json()["vacant_slots"] == 1

    # 2. GET /owner/staff + POST /owner/staff
    db_staff = _ScriptedSession(
        [
            _FakeResult(single=owner),             # GET /owner/staff auth
            _FakeResult(single=rest),              # _get_owned_restaurant
            _FakeResult(items=[rest]),             # owned restaurants query
            _FakeResult(items=[existing_guard]),   # security staff list
            _FakeResult(single=owner),             # POST /owner/staff auth
            _FakeResult(single=rest),              # _get_owned_restaurant
            _FakeResult(single=None),              # duplicate email check
        ]
    )

    async def _override_staff():
        yield db_staff

    app.dependency_overrides[get_db] = _override_staff
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_list = await client.get(
                f"/api/v1/owner/staff?restaurant_id={rest.id}",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            res_create = await client.post(
                "/api/v1/owner/staff",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={
                    "name": "Night Gate Officer",
                    "email": "night.gate@dinego.demo",
                    "password": "SecurityPass123!",
                    "restaurant_id": str(rest.id),
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert res_list.status_code == 200
    assert len(res_list.json()) == 1
    assert res_create.status_code == 201
    created = res_create.json()
    assert created["role"] == "security"
    assert created["email"] == "night.gate@dinego.demo"
    assert created["assigned_restaurant_id"] == str(rest.id)
