import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.core.security import create_access_token, decode_access_token
from app.dependencies import get_db
from app.models.restaurant import Restaurant
from app.models.user import User
from app.models.verification import RestaurantVerification


def _make_user(role="owner", user_id=None):
    return SimpleNamespace(
        id=user_id or uuid.uuid4(),
        email=f"{role}@dinego.demo",
        name=f"Partner {role.title()}",
        phone="+91 98460 77889",
        role=role,
        is_active=True,
        created_at=datetime.now(timezone.utc),
    )


def _make_restaurant(owner_id: uuid.UUID, **overrides):
    defaults = {
        "id": uuid.uuid4(),
        "owner_id": owner_id,
        "name": "Coastal Curry House",
        "tagline": "Traditional Flavours",
        "description": "Coastal dining",
        "cuisine": "Malabar",
        "price_range": "₹₹",
        "rating": 4.6,
        "reviews_count": 310,
        "address": "Ramanattukara Bypass Junction",
        "city": "Kozhikode",
        "latitude": 11.1886,
        "longitude": 75.8286,
        "phone": "+91 98460 77889",
        "contact_email": "coastal@dinego.demo",
        "opening_hours": "11:30 AM – 11:00 PM",
        "image_uri": None,
        "off_route_km": 0.5,
        "detour_minutes": 3,
        "amenities": ["Generous Parking Space"],
        "is_open": True,
        "status": "verified",
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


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
        self.deleted = []
        self.committed = False

    async def execute(self, _stmt):
        return self._results.pop(0)

    def add(self, obj):
        self.added.append(obj)

    async def delete(self, obj):
        self.deleted.append(obj)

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
async def test_register_owner_creates_user_pending_restaurant_and_kyc_verification():
    db = _ScriptedSession([_FakeResult(single=None)])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.post(
                "/api/v1/auth/register-owner",
                json={
                    "name": "Meera Owner",
                    "email": "meera.cafe@example.com",
                    "phone": "+91 9876543210",
                    "password": "StrongPassword123",
                    "restaurant_name": "Malabar Brew Cafe",
                    "cuisine": "Cafe & Bakery",
                    "address": "MG Road, Kochi",
                    "city": "Kochi",
                    "document_type": "fssai_license",
                    "license_number": "FSSAI-11324001000234",
                    "document_url": "https://docs.dinego.demo/fssai/11324001.pdf",
                    "submitted_notes": "Valid through 2028",
                },
            )
        assert resp.status_code == 201
        data = resp.json()
        assert data["user"]["role"] == "owner"
        assert data["restaurant"]["name"] == "Malabar Brew Cafe"
        assert data["restaurant"]["status"] == "pending_verification"
        assert data["verification"]["document_type"] == "fssai_license"
        assert data["verification"]["license_number"] == "FSSAI-11324001000234"
        assert data["verification"]["status"] == "pending"

        payload = decode_access_token(data["access_token"])
        assert payload["role"] == "owner"

        assert len([o for o in db.added if isinstance(o, User)]) == 1
        created_restaurants = [o for o in db.added if isinstance(o, Restaurant)]
        assert len(created_restaurants) == 1
        assert created_restaurants[0].is_open is False
        assert len([o for o in db.added if isinstance(o, RestaurantVerification)]) == 1
        assert db.committed is True
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_register_owner_validates_kyc_and_rejects_duplicate_email():
    existing_user = _make_user("owner")
    db = _ScriptedSession([_FakeResult(single=existing_user)])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            bad_kyc = await client.post(
                "/api/v1/auth/register-owner",
                json={
                    "name": "Meera Owner",
                    "email": "new@example.com",
                    "password": "StrongPassword123",
                    "restaurant_name": "Malabar Brew Cafe",
                    "cuisine": "Cafe",
                    "address": "MG Road, Kochi",
                    "city": "Kochi",
                    "document_type": "invalid_doc_type",
                    "license_number": "123",
                    "document_url": "https://example.com/doc.pdf",
                },
            )
            assert bad_kyc.status_code == 422

            dup = await client.post(
                "/api/v1/auth/register-owner",
                json={
                    "name": "Meera Owner",
                    "email": existing_user.email,
                    "password": "StrongPassword123",
                    "restaurant_name": "Malabar Brew Cafe",
                    "cuisine": "Cafe",
                    "address": "MG Road, Kochi",
                    "city": "Kochi",
                    "document_type": "fssai_license",
                    "license_number": "FSSAI-999999",
                    "document_url": "https://example.com/doc.pdf",
                },
            )
            assert dup.status_code == 409
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_patch_users_me_updates_only_name_and_phone():
    user = _make_user("traveller")
    db = _ScriptedSession([_FakeResult(single=user)])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(subject=str(user.id), role="traveller")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.patch(
                "/api/v1/users/me",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "name": "Updated Name",
                    "phone": "+91 90000 11111",
                    "role": "admin",
                    "email": "hacked@example.com",
                },
            )
        assert resp.status_code == 200
        body = resp.json()
        assert body["name"] == "Updated Name"
        assert body["phone"] == "+91 90000 11111"
        assert body["role"] == "traveller"
        assert body["email"] == "traveller@dinego.demo"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_owner_routes_reject_traveller_with_403_and_other_owner_with_403():
    traveller = _make_user("traveller")
    owner_a = _make_user("owner")
    owner_b = _make_user("owner")
    rest_b = _make_restaurant(owner_id=owner_b.id)

    db = _ScriptedSession([
        _FakeResult(single=traveller),
        _FakeResult(single=owner_a),
        _FakeResult(single=rest_b),
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        traveller_token = create_access_token(subject=str(traveller.id), role="traveller")
        owner_a_token = create_access_token(subject=str(owner_a.id), role="owner")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            r1 = await client.get(
                "/api/v1/owner/restaurants",
                headers={"Authorization": f"Bearer {traveller_token}"},
            )
            assert r1.status_code == 403

            r2 = await client.patch(
                f"/api/v1/owner/restaurants/{rest_b.id}",
                headers={"Authorization": f"Bearer {owner_a_token}"},
                json={"is_open": False},
            )
            assert r2.status_code == 403
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_unverified_owner_cannot_toggle_is_open_true():
    owner = _make_user("owner")
    pending_rest = _make_restaurant(owner_id=owner.id, status="pending_verification", is_open=False)
    db = _ScriptedSession([
        _FakeResult(single=owner),
        _FakeResult(single=pending_rest),
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(subject=str(owner.id), role="owner")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.patch(
                f"/api/v1/owner/restaurants/{pending_rest.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"is_open": True},
            )
        assert resp.status_code == 403
        assert resp.json()["detail"] == "Your restaurant must be approved by an Admin before going live."
        assert pending_rest.is_open is False
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_owner_booking_status_and_order_status_transitions():
    owner = _make_user("owner")
    customer = _make_user("traveller")
    rest = _make_restaurant(owner_id=owner.id)
    now = datetime.now(timezone.utc)
    booking = SimpleNamespace(
        id=uuid.uuid4(),
        booking_ref="DG-2026-8942",
        user_id=customer.id,
        user=customer,
        restaurant_id=rest.id,
        restaurant=rest,
        booking_date="2026-12-10",
        booking_time="7:30 PM",
        guests=3,
        notes="Window table",
        status="pending",
        rejection_reason=None,
        order_status="received",
        total_amount=500,
        items=[],
        created_at=now,
        updated_at=now,
    )

    db = _ScriptedSession([
        _FakeResult(single=owner), _FakeResult(single=booking),  # confirm
        _FakeResult(single=owner), _FakeResult(single=booking),  # invalid reject after confirm -> 409
        _FakeResult(single=owner), _FakeResult(single=booking),  # order: received -> preparing
        _FakeResult(single=owner), _FakeResult(single=booking),  # invalid order skip: preparing -> completed -> 409
        _FakeResult(single=owner), _FakeResult(single=booking),  # order: preparing -> ready
        _FakeResult(single=owner), _FakeResult(single=booking),  # complete booking
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(subject=str(owner.id), role="owner")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            r_confirm = await client.patch(
                f"/api/v1/owner/bookings/{booking.id}/status",
                headers={"Authorization": f"Bearer {token}"},
                json={"action": "confirm"},
            )
            assert r_confirm.status_code == 200
            assert r_confirm.json()["status"] == "confirmed"

            r_bad_reject = await client.patch(
                f"/api/v1/owner/bookings/{booking.id}/status",
                headers={"Authorization": f"Bearer {token}"},
                json={"action": "reject"},
            )
            assert r_bad_reject.status_code == 409

            r_prep = await client.patch(
                f"/api/v1/owner/bookings/{booking.id}/order-status",
                headers={"Authorization": f"Bearer {token}"},
                json={"order_status": "preparing"},
            )
            assert r_prep.status_code == 200
            assert r_prep.json()["order_status"] == "preparing"

            r_skip = await client.patch(
                f"/api/v1/owner/bookings/{booking.id}/order-status",
                headers={"Authorization": f"Bearer {token}"},
                json={"order_status": "completed"},
            )
            assert r_skip.status_code == 409

            r_ready = await client.patch(
                f"/api/v1/owner/bookings/{booking.id}/order-status",
                headers={"Authorization": f"Bearer {token}"},
                json={"order_status": "ready"},
            )
            assert r_ready.status_code == 200
            assert r_ready.json()["order_status"] == "ready"

            r_complete = await client.patch(
                f"/api/v1/owner/bookings/{booking.id}/status",
                headers={"Authorization": f"Bearer {token}"},
                json={"action": "complete"},
            )
            assert r_complete.status_code == 200
            assert r_complete.json()["status"] == "completed"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_owner_menu_crud_and_order_status_400_without_preorder():
    owner = _make_user("owner")
    rest = _make_restaurant(owner_id=owner.id)
    now = datetime.now(timezone.utc)
    menu_item = SimpleNamespace(
        id=uuid.uuid4(),
        restaurant_id=rest.id,
        restaurant=rest,
        name="Filter Coffee",
        description="Fresh brew",
        price=50,
        category="Beverages",
        is_veg=True,
        is_available=True,
        image_uri=None,
        prep_time_minutes=5,
        created_at=now,
    )
    table_only_booking = SimpleNamespace(
        id=uuid.uuid4(),
        booking_ref="DG-2026-1001",
        user_id=uuid.uuid4(),
        user=_make_user("traveller"),
        restaurant_id=rest.id,
        restaurant=rest,
        booking_date="2026-12-10",
        booking_time="7:00 PM",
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
        _FakeResult(single=owner), _FakeResult(single=rest),                 # POST menu
        _FakeResult(single=owner), _FakeResult(single=menu_item),            # PATCH menu
        _FakeResult(single=owner), _FakeResult(single=menu_item),            # DELETE menu
        _FakeResult(single=owner), _FakeResult(single=table_only_booking),   # order-status 400
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(subject=str(owner.id), role="owner")
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            created = await client.post(
                f"/api/v1/owner/restaurants/{rest.id}/menu",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "name": "Cold Brew",
                    "price": 120,
                    "category": "Beverages",
                    "is_veg": True,
                },
            )
            assert created.status_code == 201
            assert created.json()["name"] == "Cold Brew"

            patched = await client.patch(
                f"/api/v1/owner/menu/{menu_item.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"is_available": False, "price": 60},
            )
            assert patched.status_code == 200
            assert patched.json()["is_available"] is False
            assert patched.json()["price"] == 60

            deleted = await client.delete(
                f"/api/v1/owner/menu/{menu_item.id}",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert deleted.status_code == 200
            assert menu_item in db.deleted

            no_preorder = await client.patch(
                f"/api/v1/owner/bookings/{table_only_booking.id}/order-status",
                headers={"Authorization": f"Bearer {token}"},
                json={"order_status": "preparing"},
            )
            assert no_preorder.status_code == 400
    finally:
        app.dependency_overrides.clear()
