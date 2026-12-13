import uuid
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.dependencies import get_db


def _make_restaurant(**overrides):
    defaults = {
        "id": uuid.uuid4(),
        "owner_id": uuid.uuid4(),
        "name": "Nilgiri Tea Nest & Cafe",
        "tagline": "Artisanal Brews",
        "description": "Fresh filter coffee and snacks.",
        "cuisine": "South Indian & Cafe",
        "price_range": "₹",
        "rating": 4.8,
        "reviews_count": 195,
        "address": "Valanchery Hill Road",
        "city": "Valanchery",
        "latitude": 10.87,
        "longitude": 75.98,
        "phone": "+91 97455 33221",
        "contact_email": "nilgiri@dinego.demo",
        "opening_hours": "6:30 AM – 10:00 PM",
        "image_uri": "https://example.com/cafe.jpg",
        "off_route_km": 0.3,
        "detour_minutes": 2,
        "amenities": ["Clean Restrooms"],
        "is_open": True,
        "status": "verified",
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


def _make_menu_item(restaurant_id: uuid.UUID, **overrides):
    defaults = {
        "id": uuid.uuid4(),
        "restaurant_id": restaurant_id,
        "name": "Degree Filter Coffee",
        "description": "Chicory blend brew.",
        "price": 50,
        "category": "Beverages",
        "is_veg": True,
        "is_available": True,
        "image_uri": None,
        "prep_time_minutes": 3,
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


class _FakeResult:
    def __init__(self, items=None, single=None):
        self._items = items or []
        self._single = single

    def scalars(self):
        return self

    def all(self):
        return self._items

    def scalar_one_or_none(self):
        return self._single


class _ScriptedDB:
    def __init__(self, responses):
        self._responses = list(responses)
        self.executed_sql = []

    async def execute(self, stmt):
        self.executed_sql.append(str(stmt))
        return self._responses.pop(0)


@pytest.mark.asyncio
async def test_list_restaurants_returns_verified_and_applies_filters():
    rest = _make_restaurant()
    db = _ScriptedDB([_FakeResult(items=[rest])])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get(
                "/api/v1/restaurants",
                params={
                    "search": "Nilgiri",
                    "cuisine": "Cafe",
                    "price_range": "₹",
                    "max_detour_km": 1.0,
                    "open_only": True,
                },
            )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 1
        assert data[0]["name"] == "Nilgiri Tea Nest & Cafe"
        assert data[0]["status"] == "verified"
        sql = db.executed_sql[0]
        where_and_order = sql.split("FROM restaurants", 1)[1]
        assert "restaurants.status =" in where_and_order
        assert "restaurants.off_route_km <=" in where_and_order
        assert "restaurants.is_open IS true" in where_and_order
        assert "ORDER BY restaurants.rating DESC, restaurants.name ASC" in where_and_order
        assert "highway_corridor" not in where_and_order
        assert "highway_km_mark" not in where_and_order
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_get_restaurant_404_when_not_found_or_unverified():
    db = _ScriptedDB([_FakeResult(single=None)])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get(f"/api/v1/restaurants/{uuid.uuid4()}")
        assert resp.status_code == 404
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_get_restaurant_and_menu_success_with_filters():
    rest = _make_restaurant()
    coffee = _make_menu_item(rest.id)
    db = _ScriptedDB([
        _FakeResult(single=rest),
        _FakeResult(single=rest),
        _FakeResult(items=[coffee]),
    ])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            rest_resp = await client.get(f"/api/v1/restaurants/{rest.id}")
            assert rest_resp.status_code == 200
            assert rest_resp.json()["id"] == str(rest.id)

            menu_resp = await client.get(
                f"/api/v1/restaurants/{rest.id}/menu",
                params={"category": "Beverages", "is_veg": True, "available_only": True},
            )
            assert menu_resp.status_code == 200
            items = menu_resp.json()
            assert len(items) == 1
            assert items[0]["name"] == "Degree Filter Coffee"
            assert items[0]["price"] == 50
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_get_restaurant_menu_404_when_restaurant_missing():
    db = _ScriptedDB([_FakeResult(single=None)])

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get(f"/api/v1/restaurants/{uuid.uuid4()}/menu")
        assert resp.status_code == 404
    finally:
        app.dependency_overrides.clear()
