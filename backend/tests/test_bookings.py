import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy.exc import MissingGreenlet

from app.main import app
from app.core.security import create_access_token
from app.dependencies import get_db
from app.models.booking import Booking
from app.routers.bookings import _serialize_booking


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


def _make_restaurant(owner_id=None):
    return SimpleNamespace(
        id=uuid.uuid4(),
        owner_id=owner_id or uuid.uuid4(),
        name="Malabar Spice Kitchen",
        cuisine="Kerala & Coastal",
        address="Edappally Bypass Junction, Kochi",
        image_uri="https://example.com/rest.jpg",
        is_open=True,
        status="verified",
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
async def test_serialize_booking_guards_against_lazy_load_missing_greenlet():
    class _UnloadedReviewProxy:
        def __init__(self, booking_id, restaurant_id, user_id):
            self.id = booking_id
            self.booking_ref = "DG-2026-4321"
            self.user_id = user_id
            self.restaurant_id = restaurant_id
            self.booking_date = "Today"
            self.booking_time = "7:30 PM"
            self.guests = 2
            self.notes = None
            self.status = "pending"
            self.rejection_reason = None
            self.order_status = None
            self.total_amount = 0
            self.created_at = datetime.now(timezone.utc)
            self.updated_at = datetime.now(timezone.utc)

        @property
        def review(self):
            raise MissingGreenlet("Simulated async lazy-load failure on Booking.review")

    rest = _make_restaurant()
    proxy = _UnloadedReviewProxy(uuid.uuid4(), rest.id, uuid.uuid4())
    # Explicit has_review=False must never touch `.review`
    out = _serialize_booking(proxy, rest, [], has_review=False)  # type: ignore[arg-type]
    assert out.has_review is False
    assert out.booking_ref == "DG-2026-4321"

    # Also test a real SQLAlchemy Booking instance constructed outside an async greenlet
    orm_booking = Booking(
        id=uuid.uuid4(),
        booking_ref="DG-2026-9999",
        user_id=uuid.uuid4(),
        restaurant_id=rest.id,
        booking_date="Today",
        booking_time="8:00 PM",
        guests=2,
        status="pending",
        total_amount=0,
        updated_at=datetime.now(timezone.utc),
    )
    orm_out = _serialize_booking(orm_booking, rest, [], has_review=False)
    assert orm_out.has_review is False


@pytest.mark.asyncio
async def test_post_get_and_cancel_booking_regression():
    user = _make_user("traveller")
    rest = _make_restaurant()
    menu_item = SimpleNamespace(
        id=uuid.uuid4(),
        restaurant_id=rest.id,
        name="Thalassery Dum Biryani",
        price=320,
        is_available=True,
    )
    token = create_access_token(subject=str(user.id), role="traveller")

    # 1. Table-only POST /api/v1/bookings
    db_table = _ScriptedSession([
        _FakeResult(single=user),
        _FakeResult(single=rest),
        _FakeResult(single=None),
    ])

    async def _override_table():
        yield db_table

    app.dependency_overrides[get_db] = _override_table
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_table = await client.post(
                "/api/v1/bookings",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "restaurant_id": str(rest.id),
                    "booking_date": "Today",
                    "booking_time": "8:00 PM",
                    "guests": 2,
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert res_table.status_code == 201
    table_body = res_table.json()
    assert table_body["has_review"] is False
    assert table_body["total_amount"] == 0
    assert table_body["order_status"] is None

    # 2. Pre-order POST /api/v1/bookings
    db_preorder = _ScriptedSession([
        _FakeResult(single=user),
        _FakeResult(single=rest),
        _FakeResult(single=menu_item),
        _FakeResult(single=None),
    ])

    async def _override_preorder():
        yield db_preorder

    app.dependency_overrides[get_db] = _override_preorder
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_pre = await client.post(
                "/api/v1/bookings",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "restaurant_id": str(rest.id),
                    "booking_date": "Today",
                    "booking_time": "8:30 PM",
                    "guests": 3,
                    "items": [{"menu_item_id": str(menu_item.id), "quantity": 2}],
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert res_pre.status_code == 201
    pre_body = res_pre.json()
    assert pre_body["has_review"] is False
    assert pre_body["total_amount"] == 640
    assert pre_body["order_status"] == "received"

    # 3. GET /api/v1/bookings/me & PATCH /api/v1/bookings/{id}/cancel
    loaded_booking = SimpleNamespace(
        id=uuid.UUID(pre_body["id"]),
        booking_ref=pre_body["booking_ref"],
        user_id=user.id,
        restaurant_id=rest.id,
        restaurant=rest,
        booking_date="Today",
        booking_time="8:30 PM",
        guests=3,
        notes=None,
        status="pending",
        rejection_reason=None,
        order_status="received",
        total_amount=640,
        review=None,
        items=[],
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )

    db_get_cancel = _ScriptedSession([
        _FakeResult(single=user),
        _FakeResult(items=[loaded_booking]),
        _FakeResult(single=user),
        _FakeResult(single=loaded_booking),
    ])

    async def _override_get_cancel():
        yield db_get_cancel

    app.dependency_overrides[get_db] = _override_get_cancel
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            list_res = await client.get(
                "/api/v1/bookings/me",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert list_res.status_code == 200
            assert list_res.json()[0]["has_review"] is False

            cancel_res = await client.patch(
                f"/api/v1/bookings/{loaded_booking.id}/cancel",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert cancel_res.status_code == 200
            assert cancel_res.json()["status"] == "cancelled"
            assert cancel_res.json()["has_review"] is False
    finally:
        app.dependency_overrides.clear()
