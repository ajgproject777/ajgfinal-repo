import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.core.security import create_access_token
from app.dependencies import get_db
from app.models.booking import Booking
from app.models.booking_item import BookingItem


def _make_user(role="traveller", user_id=None):
    return SimpleNamespace(
        id=user_id or uuid.uuid4(),
        email=f"{role}@dinego.demo",
        name=f"Demo {role.title()}",
        phone="+91 98470 00001",
        role=role,
        is_active=True,
        created_at=datetime.now(timezone.utc),
    )


def _make_restaurant(owner_id=None, is_open=True, status="verified"):
    return SimpleNamespace(
        id=uuid.uuid4(),
        owner_id=owner_id or uuid.uuid4(),
        name="Malabar Spice Kitchen",
        cuisine="Kerala & Coastal",
        address="Edappally Bypass Junction, Kochi",
        image_uri="https://example.com/rest.jpg",
        is_open=is_open,
        status=status,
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

    async def commit(self):
        self.committed = True


@pytest.mark.asyncio
async def test_create_booking_requires_auth():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.post(
            "/api/v1/bookings",
            json={
                "restaurant_id": str(uuid.uuid4()),
                "booking_date": "2026-12-10",
                "booking_time": "7:30 PM",
                "guests": 2,
            },
        )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_create_booking_with_preorders_computes_server_total():
    user = _make_user("traveller")
    rest = _make_restaurant()
    item_id = uuid.uuid4()
    menu_item = SimpleNamespace(
        id=item_id,
        restaurant_id=rest.id,
        name="Thalassery Dum Biryani",
        price=320,
        is_available=True,
    )
    db = _ScriptedSession([
        _FakeResult(single=user),      # get_current_user
        _FakeResult(single=rest),      # lookup restaurant
        _FakeResult(single=menu_item), # lookup menu_item
        _FakeResult(single=None),      # unique booking_ref check
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(subject=str(user.id), role="traveller")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.post(
                "/api/v1/bookings",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "restaurant_id": str(rest.id),
                    "booking_date": "2026-12-10",
                    "booking_time": "7:30 PM",
                    "guests": 3,
                    "notes": "Window seat",
                    "items": [{"menu_item_id": str(item_id), "quantity": 2}],
                },
            )
        assert resp.status_code == 201
        data = resp.json()
        assert data["status"] == "pending"
        assert data["order_status"] == "received"
        assert data["total_amount"] == 640
        assert data["booking_ref"].startswith("DG-")
        assert len(data["items"]) == 1
        assert data["items"][0]["item_name"] == "Thalassery Dum Biryani"
        assert data["items"][0]["unit_price"] == 320
        assert data["items"][0]["quantity"] == 2
        assert db.committed is True
        assert any(isinstance(o, Booking) for o in db.added)
        assert any(isinstance(o, BookingItem) for o in db.added)
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_booking_table_only_sets_order_status_none():
    user = _make_user("traveller")
    rest = _make_restaurant()
    db = _ScriptedSession([
        _FakeResult(single=user),
        _FakeResult(single=rest),
        _FakeResult(single=None),
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(subject=str(user.id), role="traveller")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.post(
                "/api/v1/bookings",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "restaurant_id": str(rest.id),
                    "booking_date": "2026-12-10",
                    "booking_time": "8:00 PM",
                    "guests": 2,
                },
            )
        assert resp.status_code == 201
        data = resp.json()
        assert data["status"] == "pending"
        assert data["order_status"] is None
        assert data["total_amount"] == 0
        assert data["items"] == []
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_booking_rejects_closed_restaurant_and_unavailable_item():
    user = _make_user("traveller")
    closed_rest = _make_restaurant(is_open=False)
    open_rest = _make_restaurant(is_open=True)
    sold_out = SimpleNamespace(
        id=uuid.uuid4(),
        restaurant_id=open_rest.id,
        name="Pazham Pori",
        price=130,
        is_available=False,
    )

    db = _ScriptedSession([
        _FakeResult(single=user),
        _FakeResult(single=closed_rest),
        _FakeResult(single=user),
        _FakeResult(single=open_rest),
        _FakeResult(single=sold_out),
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(subject=str(user.id), role="traveller")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            r1 = await client.post(
                "/api/v1/bookings",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "restaurant_id": str(closed_rest.id),
                    "booking_date": "2026-12-10",
                    "booking_time": "8:00 PM",
                    "guests": 2,
                },
            )
            assert r1.status_code == 400

            r2 = await client.post(
                "/api/v1/bookings",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "restaurant_id": str(open_rest.id),
                    "booking_date": "2026-12-10",
                    "booking_time": "8:00 PM",
                    "guests": 2,
                    "items": [{"menu_item_id": str(sold_out.id), "quantity": 1}],
                },
            )
            assert r2.status_code == 400
            assert "unavailable" in r2.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_get_booking_access_control_and_cancel_flow():
    traveller = _make_user("traveller")
    stranger = _make_user("traveller")
    rest = _make_restaurant()
    now = datetime.now(timezone.utc)
    booking = SimpleNamespace(
        id=uuid.uuid4(),
        booking_ref="DG-2026-1234",
        user_id=traveller.id,
        restaurant_id=rest.id,
        restaurant=rest,
        booking_date="2026-12-10",
        booking_time="7:30 PM",
        guests=2,
        notes=None,
        status="pending",
        rejection_reason=None,
        order_status="received",
        total_amount=320,
        items=[],
        created_at=now,
        updated_at=now,
    )

    db = _ScriptedSession([
        _FakeResult(single=stranger),
        _FakeResult(single=booking),
        _FakeResult(single=traveller),
        _FakeResult(single=booking),
        _FakeResult(single=traveller),
        _FakeResult(single=booking),
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        stranger_token = create_access_token(subject=str(stranger.id), role="traveller")
        traveller_token = create_access_token(subject=str(traveller.id), role="traveller")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            forbidden = await client.get(
                f"/api/v1/bookings/{booking.id}",
                headers={"Authorization": f"Bearer {stranger_token}"},
            )
            assert forbidden.status_code == 403

            cancelled = await client.patch(
                f"/api/v1/bookings/{booking.id}/cancel",
                headers={"Authorization": f"Bearer {traveller_token}"},
            )
            assert cancelled.status_code == 200
            assert cancelled.json()["status"] == "cancelled"
            assert cancelled.json()["order_status"] == "cancelled"

            conflict = await client.patch(
                f"/api/v1/bookings/{booking.id}/cancel",
                headers={"Authorization": f"Bearer {traveller_token}"},
            )
            assert conflict.status_code == 409
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_list_my_bookings():
    traveller = _make_user("traveller")
    rest = _make_restaurant()
    now = datetime.now(timezone.utc)
    booking = SimpleNamespace(
        id=uuid.uuid4(),
        booking_ref="DG-2026-9999",
        user_id=traveller.id,
        restaurant_id=rest.id,
        restaurant=rest,
        booking_date="2026-12-10",
        booking_time="7:30 PM",
        guests=2,
        notes=None,
        status="confirmed",
        rejection_reason=None,
        order_status=None,
        total_amount=0,
        items=[],
        created_at=now,
        updated_at=now,
    )
    db = _ScriptedSession([
        _FakeResult(single=traveller),
        _FakeResult(items=[booking]),
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(subject=str(traveller.id), role="traveller")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get(
                "/api/v1/bookings/me",
                headers={"Authorization": f"Bearer {token}"},
            )
        assert resp.status_code == 200
        assert len(resp.json()) == 1
        assert resp.json()[0]["booking_ref"] == "DG-2026-9999"
    finally:
        app.dependency_overrides.clear()
