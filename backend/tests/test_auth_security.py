import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport
from pydantic import ValidationError

from app.main import app
from app.dependencies import get_db, require_roles
from app.core.security import create_access_token, decode_access_token, hash_password
from app.models.user import User
from app.schemas.auth import RegisterRequest


class _FakeResult:
    def __init__(self, value=None):
        self._value = value

    def scalar_one_or_none(self):
        return self._value


class _FakeAsyncSession:
    def __init__(self, query_result=None):
        self.query_result = query_result
        self.added = []
        self.committed = False

    async def execute(self, _stmt):
        return _FakeResult(self.query_result)

    def add(self, obj):
        self.added.append(obj)

    async def flush(self):
        for obj in self.added:
            if getattr(obj, "id", None) is None:
                obj.id = uuid.uuid4()

    async def commit(self):
        self.committed = True

    async def rollback(self):
        pass


def test_register_schema_rejects_privileged_roles():
    with pytest.raises(ValidationError):
        RegisterRequest(
            email="attacker@example.com",
            password="StrongPassword123",
            name="Attacker",
            role="owner",
        )

    with pytest.raises(ValidationError):
        RegisterRequest(
            email="attacker2@example.com",
            password="StrongPassword123",
            name="Attacker Two",
            role="admin",
        )


def test_register_schema_defaults_to_traveller():
    req = RegisterRequest(
        email="traveller@example.com",
        password="StrongPassword123",
        name="Asha Traveller",
    )
    assert req.role == "traveller"


@pytest.mark.asyncio
async def test_register_endpoint_rejects_owner_role():
    fake_db = _FakeAsyncSession()

    async def override_get_db():
        yield fake_db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.post(
                "/api/v1/auth/register",
                json={
                    "email": "owner_attempt@example.com",
                    "password": "StrongPassword123",
                    "name": "Owner Attempt",
                    "role": "owner",
                },
            )
        assert response.status_code == 422
        assert fake_db.added == []
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_register_endpoint_forces_traveller_role():
    fake_db = _FakeAsyncSession(query_result=None)

    async def override_get_db():
        yield fake_db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.post(
                "/api/v1/auth/register",
                json={
                    "email": "newuser@example.com",
                    "password": "StrongPassword123",
                    "name": "Ravi Kumar",
                    "phone": "+91 9876543210",
                },
            )
        assert response.status_code == 201
        data = response.json()
        assert data["token_type"] == "bearer"
        payload = decode_access_token(data["access_token"])
        assert payload["role"] == "traveller"

        created_users = [obj for obj in fake_db.added if isinstance(obj, User)]
        assert len(created_users) == 1
        assert created_users[0].role == "traveller"
        assert created_users[0].name == "Ravi Kumar"
        assert fake_db.committed is True
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_json_login_endpoint_succeeds():
    user_id = uuid.uuid4()
    fake_user = SimpleNamespace(
        id=user_id,
        email="traveller@example.com",
        password_hash=hash_password("StrongPassword123"),
        name="Ravi Kumar",
        role="traveller",
        is_active=True,
    )
    fake_db = _FakeAsyncSession(query_result=fake_user)

    async def override_get_db():
        yield fake_db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.post(
                "/api/v1/auth/login",
                json={
                    "email": "traveller@example.com",
                    "password": "StrongPassword123",
                },
            )
        assert response.status_code == 200
        data = response.json()
        assert "access_token" in data
        assert "refresh_token" in data
        payload = decode_access_token(data["access_token"])
        assert payload["sub"] == str(user_id)
        assert payload["role"] == "traveller"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_users_me_requires_bearer_401_and_accepts_valid_jwt():
    user_id = uuid.uuid4()
    fake_user = SimpleNamespace(
        id=user_id,
        email="traveller@example.com",
        name="Ravi Kumar",
        role="traveller",
        phone=None,
        is_active=True,
        created_at=datetime.now(timezone.utc),
    )
    fake_db = _FakeAsyncSession(query_result=fake_user)

    async def override_get_db():
        yield fake_db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            unauth = await client.get("/api/v1/users/me")
            assert unauth.status_code == 401
            assert unauth.headers.get("www-authenticate") == "Bearer"
            assert unauth.json()["detail"] == "Could not validate credentials"

            token = create_access_token(subject=str(user_id), role="traveller")
            authed = await client.get(
                "/api/v1/users/me",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert authed.status_code == 200
            body = authed.json()
            assert body["email"] == "traveller@example.com"
            assert body["role"] == "traveller"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_openapi_uses_http_bearer_matching_json_login():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/openapi.json")
    assert response.status_code == 200
    spec = response.json()
    schemes = spec["components"]["securitySchemes"]
    assert "HTTPBearer" in schemes
    assert schemes["HTTPBearer"]["type"] == "http"
    assert schemes["HTTPBearer"]["scheme"] == "bearer"
    assert "OAuth2PasswordBearer" not in schemes


@pytest.mark.asyncio
async def test_require_roles_enforces_authorized_roles():
    from fastapi import HTTPException

    checker = require_roles("owner", "admin")
    traveller = SimpleNamespace(role="traveller")
    owner = SimpleNamespace(role="owner")

    with pytest.raises(HTTPException) as exc_info:
        await checker(current_user=traveller)
    assert exc_info.value.status_code == 403

    assert await checker(current_user=owner) is owner
