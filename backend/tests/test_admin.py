import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.core.security import create_access_token
from app.dependencies import get_db


def _make_user(role="admin", user_id=None, name=None):
    return SimpleNamespace(
        id=user_id or uuid.uuid4(),
        email=f"{role}@dinego.demo",
        name=name or f"Test {role.title()}",
        phone="+91 98470 00000",
        role=role,
        is_active=True,
        created_at=datetime.now(timezone.utc),
    )


def _make_restaurant(owner_id: uuid.UUID, status="pending_verification", **overrides):
    defaults = {
        "id": uuid.uuid4(),
        "owner_id": owner_id,
        "name": "Brew & Spice Cafe",
        "city": "Kochi",
        "cuisine": "Cafe & Continental",
        "address": "MG Road, Kochi",
        "phone": "+91 98470 11223",
        "contact_email": "cafe@dinego.demo",
        "status": status,
        "is_open": True,
        "created_at": datetime.now(timezone.utc),
        "owner": None,
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


def _make_verification(restaurant_id: uuid.UUID, status="pending", **overrides):
    defaults = {
        "id": uuid.uuid4(),
        "restaurant_id": restaurant_id,
        "document_type": "fssai_license",
        "document_url": "https://docs.dinego.demo/fssai/12345.pdf",
        "license_number": "11326001000456",
        "submitted_notes": "Valid Kerala FSSAI license",
        "status": status,
        "reviewed_by": None,
        "reviewed_at": None,
        "admin_notes": None,
        "rejection_reason": None,
        "created_at": datetime.now(timezone.utc),
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


class _FakeResult:
    def __init__(self, single=None, items=None, rows=None):
        self._single = single
        self._items = items or []
        self._rows = rows or []

    def scalar_one(self):
        return self._single

    def scalar_one_or_none(self):
        return self._single

    def scalars(self):
        return self

    def all(self):
        return self._rows if self._rows else self._items

    def first(self):
        if self._rows:
            return self._rows[0]
        return None


class _ScriptedSession:
    def __init__(self, results):
        self._results = list(results)
        self.committed = False

    async def execute(self, _stmt):
        return self._results.pop(0)

    async def commit(self):
        self.committed = True


@pytest.mark.asyncio
async def test_admin_routes_reject_traveller_and_owner_with_403():
    for role in ("traveller", "owner"):
        user = _make_user(role=role)
        token = create_access_token(str(user.id), user.role)
        session = _ScriptedSession([_FakeResult(single=user)])

        async def _override_db():
            yield session

        app.dependency_overrides[get_db] = _override_db
        try:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                res = await client.get(
                    "/api/v1/admin/verifications",
                    headers={"Authorization": f"Bearer {token}"},
                )
        finally:
            app.dependency_overrides.clear()

        assert res.status_code == 403, f"Expected 403 for role={role}, got {res.status_code}"

    # Unauthenticated must return 401
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        unauth = await client.get("/api/v1/admin/stats")
    assert unauth.status_code == 401


@pytest.mark.asyncio
async def test_admin_stats_and_list_pending_verifications():
    admin = _make_user(role="admin")
    owner = _make_user(role="owner")
    restaurant = _make_restaurant(owner.id, owner=owner)
    verification = _make_verification(restaurant.id)
    token = create_access_token(str(admin.id), admin.role)

    # Stats call
    stats_session = _ScriptedSession([
        _FakeResult(single=admin),  # auth lookup
        _FakeResult(single=12),     # total_users
        _FakeResult(single=6),      # total_restaurants
        _FakeResult(single=5),      # verified_restaurants
        _FakeResult(single=1),      # pending_verifications
        _FakeResult(single=8),      # total_bookings
    ])

    async def _override_stats_db():
        yield stats_session

    app.dependency_overrides[get_db] = _override_stats_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            stats_res = await client.get(
                "/api/v1/admin/stats",
                headers={"Authorization": f"Bearer {token}"},
            )
    finally:
        app.dependency_overrides.clear()

    assert stats_res.status_code == 200
    assert stats_res.json() == {
        "total_users": 12,
        "total_restaurants": 6,
        "verified_restaurants": 5,
        "pending_verifications": 1,
        "total_bookings": 8,
    }

    # Verifications list call
    list_session = _ScriptedSession([
        _FakeResult(single=admin),
        _FakeResult(rows=[(verification, restaurant, owner)]),
    ])

    async def _override_list_db():
        yield list_session

    app.dependency_overrides[get_db] = _override_list_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            list_res = await client.get(
                "/api/v1/admin/verifications?status=pending",
                headers={"Authorization": f"Bearer {token}"},
            )
    finally:
        app.dependency_overrides.clear()

    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) == 1
    assert items[0]["restaurant_name"] == "Brew & Spice Cafe"
    assert items[0]["owner_email"] == owner.email
    assert items[0]["document_type"] == "fssai_license"
    assert items[0]["status"] == "pending"


@pytest.mark.asyncio
async def test_admin_approve_verification_sets_restaurant_verified():
    admin = _make_user(role="admin")
    owner = _make_user(role="owner")
    restaurant = _make_restaurant(owner.id, status="pending_verification", owner=owner)
    verification = _make_verification(restaurant.id, status="pending")
    token = create_access_token(str(admin.id), admin.role)

    session = _ScriptedSession([
        _FakeResult(single=admin),
        _FakeResult(rows=[(verification, restaurant, owner)]),
    ])

    async def _override_db():
        yield session

    app.dependency_overrides[get_db] = _override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.patch(
                f"/api/v1/admin/verifications/{verification.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"action": "approve", "admin_notes": "FSSAI verified online"},
            )
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "approved"
    assert body["admin_notes"] == "FSSAI verified online"
    assert verification.status == "approved"
    assert verification.reviewed_by == admin.id
    assert verification.reviewed_at is not None
    assert restaurant.status == "verified"
    assert restaurant.is_open is True
    assert session.committed is True


@pytest.mark.asyncio
async def test_admin_reject_verification_requires_reason_and_updates_status():
    admin = _make_user(role="admin")
    owner = _make_user(role="owner")
    restaurant = _make_restaurant(owner.id, status="pending_verification", owner=owner)
    verification = _make_verification(restaurant.id, status="pending")
    token = create_access_token(str(admin.id), admin.role)

    # Missing reason -> 422
    session_422 = _ScriptedSession([_FakeResult(single=admin)])

    async def _override_422_db():
        yield session_422

    app.dependency_overrides[get_db] = _override_422_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            bad_res = await client.patch(
                f"/api/v1/admin/verifications/{verification.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"action": "reject", "rejection_reason": "   "},
            )
    finally:
        app.dependency_overrides.clear()

    assert bad_res.status_code == 422

    # Valid rejection -> 200
    session_ok = _ScriptedSession([
        _FakeResult(single=admin),
        _FakeResult(rows=[(verification, restaurant, owner)]),
    ])

    async def _override_ok_db():
        yield session_ok

    app.dependency_overrides[get_db] = _override_ok_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            ok_res = await client.patch(
                f"/api/v1/admin/verifications/{verification.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "action": "reject",
                    "rejection_reason": "Blurry FSSAI license document",
                    "admin_notes": "Ask owner to re-upload",
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert ok_res.status_code == 200
    body = ok_res.json()
    assert body["status"] == "rejected"
    assert body["rejection_reason"] == "Blurry FSSAI license document"
    assert restaurant.status == "rejected"


@pytest.mark.asyncio
async def test_admin_review_already_reviewed_returns_409_and_restaurant_status_update():
    admin = _make_user(role="admin")
    owner = _make_user(role="owner")
    restaurant = _make_restaurant(owner.id, status="verified", owner=owner)
    verification = _make_verification(restaurant.id, status="approved")
    token = create_access_token(str(admin.id), admin.role)

    # Re-review returns 409
    session_409 = _ScriptedSession([
        _FakeResult(single=admin),
        _FakeResult(rows=[(verification, restaurant, owner)]),
    ])

    async def _override_409_db():
        yield session_409

    app.dependency_overrides[get_db] = _override_409_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_409 = await client.patch(
                f"/api/v1/admin/verifications/{verification.id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"action": "reject", "rejection_reason": "Late rejection"},
            )
    finally:
        app.dependency_overrides.clear()

    assert res_409.status_code == 409

    # Admin list restaurants + suspend
    session_rest = _ScriptedSession([
        _FakeResult(single=admin),
        _FakeResult(items=[restaurant]),
        _FakeResult(items=[verification]),
        _FakeResult(single=admin),
        _FakeResult(single=restaurant),
    ])

    async def _override_rest_db():
        yield session_rest

    app.dependency_overrides[get_db] = _override_rest_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            list_res = await client.get(
                "/api/v1/admin/restaurants",
                headers={"Authorization": f"Bearer {token}"},
            )
            patch_res = await client.patch(
                f"/api/v1/admin/restaurants/{restaurant.id}/status",
                headers={"Authorization": f"Bearer {token}"},
                json={"status": "suspended", "reason": "Temporary maintenance"},
            )
    finally:
        app.dependency_overrides.clear()

    assert list_res.status_code == 200
    assert list_res.json()[0]["latest_verification_status"] == "approved"
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "suspended"
    assert restaurant.status == "suspended"
