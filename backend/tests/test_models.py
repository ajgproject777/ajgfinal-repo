import uuid
import pytest
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable

from app.models import (
    Base,
    User,
    RefreshToken,
    Restaurant,
    RestaurantVerification,
    MenuItem,
    Booking,
    BookingItem,
    Review,
    ParkingSlot,
)
from app.seed import (
    DEFAULT_PARKING_SLOT_CODES,
    SEED_RESTAURANTS,
    SEED_MENUS,
    SEED_REVIEWS,
    seed_data,
)


EXPECTED_TABLES = {
    "users",
    "refresh_tokens",
    "restaurants",
    "restaurant_verifications",
    "menu_items",
    "bookings",
    "booking_items",
    "reviews",
    "parking_slots",
}


def test_all_seven_tables_registered_in_metadata():
    assert set(Base.metadata.tables.keys()) == EXPECTED_TABLES


def test_restaurant_extended_columns_exist():
    cols = set(Base.metadata.tables["restaurants"].columns.keys())
    expected_extended = {
        "tagline",
        "description",
        "price_range",
        "rating",
        "reviews_count",
        "opening_hours",
        "image_uri",
        "highway_corridor",
        "highway_km_mark",
        "off_route_km",
        "detour_minutes",
        "amenities",
        "is_open",
        "ai_absa_food",
        "ai_absa_service",
        "ai_absa_ambience",
        "ai_absa_value",
        "ai_nrc_score",
        "ai_liwc_score",
        "ai_dominant_emotion",
    }
    assert expected_extended.issubset(cols)


def test_foreign_keys_and_ondelete_rules():
    def fk_map(table_name: str):
        table = Base.metadata.tables[table_name]
        return {
            (fk.parent.name, fk.column.table.name, fk.column.name): fk.ondelete
            for fk in table.foreign_keys
        }

    assert fk_map("refresh_tokens") == {
        ("user_id", "users", "id"): "CASCADE",
    }
    assert fk_map("restaurants") == {
        ("owner_id", "users", "id"): "RESTRICT",
    }
    assert fk_map("restaurant_verifications") == {
        ("restaurant_id", "restaurants", "id"): "CASCADE",
        ("reviewed_by", "users", "id"): "SET NULL",
    }
    assert fk_map("menu_items") == {
        ("restaurant_id", "restaurants", "id"): "CASCADE",
    }
    assert fk_map("bookings") == {
        ("user_id", "users", "id"): "RESTRICT",
        ("restaurant_id", "restaurants", "id"): "RESTRICT",
    }
    assert fk_map("booking_items") == {
        ("booking_id", "bookings", "id"): "CASCADE",
        ("menu_item_id", "menu_items", "id"): "SET NULL",
    }
    assert fk_map("reviews") == {
        ("restaurant_id", "restaurants", "id"): "CASCADE",
        ("user_id", "users", "id"): "CASCADE",
        ("booking_id", "bookings", "id"): "SET NULL",
    }
    assert fk_map("parking_slots") == {
        ("restaurant_id", "restaurants", "id"): "CASCADE",
        ("booking_id", "bookings", "id"): "SET NULL",
    }


def test_indexes_and_unique_constraints():
    def idx_map(table_name: str):
        table = Base.metadata.tables[table_name]
        return {
            tuple(col.name for col in idx.columns): bool(idx.unique)
            for idx in table.indexes
        }

    assert idx_map("users")[("email",)] is True
    assert idx_map("refresh_tokens")[("token_hash",)] is True
    assert idx_map("refresh_tokens")[("user_id",)] is False
    assert idx_map("restaurants")[("google_place_id",)] is True
    assert idx_map("restaurants")[("owner_id",)] is False
    assert idx_map("restaurants")[("status",)] is False
    assert idx_map("menu_items")[("restaurant_id",)] is False
    assert idx_map("menu_items")[("category",)] is False
    assert idx_map("bookings")[("booking_ref",)] is True
    assert idx_map("bookings")[("user_id",)] is False
    assert idx_map("bookings")[("restaurant_id",)] is False
    assert idx_map("bookings")[("status",)] is False
    assert idx_map("booking_items")[("booking_id",)] is False
    assert idx_map("booking_items")[("menu_item_id",)] is False


def test_orm_relationships_configured():
    assert set(sa_inspect(User).relationships.keys()) >= {
        "refresh_tokens",
        "restaurants",
        "bookings",
    }
    assert set(sa_inspect(Restaurant).relationships.keys()) >= {
        "owner",
        "menu_items",
        "bookings",
    }
    assert set(sa_inspect(MenuItem).relationships.keys()) >= {"restaurant"}
    assert set(sa_inspect(Booking).relationships.keys()) >= {
        "user",
        "restaurant",
        "items",
    }
    assert set(sa_inspect(BookingItem).relationships.keys()) >= {
        "booking",
        "menu_item",
    }
    assert set(sa_inspect(RefreshToken).relationships.keys()) >= {"user"}
    assert set(sa_inspect(RestaurantVerification).relationships.keys()) >= {
        "restaurant",
        "reviewer",
    }


def test_postgresql_ddl_compiles_for_all_tables():
    dialect = postgresql.dialect()
    for table in Base.metadata.sorted_tables:
        sql = str(CreateTable(table).compile(dialect=dialect))
        assert table.name in sql


@pytest.mark.asyncio
async def test_seed_data_is_idempotent():
    class _ScalarResult:
        def __init__(self, value=None, items=None):
            self._value = value
            self._items = items or []

        def scalar_one_or_none(self):
            return self._value

        def scalars(self):
            return self

        def all(self):
            return self._items

    class _InMemorySeedSession:
        def __init__(self):
            self.users = {}
            self.restaurants = {}
            self.menu_items = {}
            self.reviews = {}
            self.parking_slots = {}
            self.committed = 0

        async def execute(self, stmt):
            # Inspect bound params from compiled WHERE clause
            compiled = stmt.compile()
            params = compiled.params
            entity = stmt.column_descriptions[0]["entity"]

            if entity is User:
                email = next(iter(params.values()))
                return _ScalarResult(self.users.get(email))
            if entity is Restaurant:
                name = next(iter(params.values()))
                return _ScalarResult(self.restaurants.get(name))
            if entity is MenuItem:
                values = list(params.values())
                rest_id, item_name = values[0], values[1]
                return _ScalarResult(self.menu_items.get((rest_id, item_name)))
            if entity is Review:
                values = list(params.values())
                if len(values) == 3:
                    rest_id, user_id, comment = values
                    return _ScalarResult(self.reviews.get((rest_id, user_id, comment)))
                rest_id = values[0]
                matching = [r for (r_id, _, _), r in self.reviews.items() if r_id == rest_id]
                return _ScalarResult(items=matching)
            if entity is ParkingSlot:
                values = list(params.values())
                rest_id, slot_code = values[0], values[1]
                return _ScalarResult(self.parking_slots.get((rest_id, slot_code)))
            return _ScalarResult(None)

        def add(self, obj):
            if getattr(obj, "id", None) is None:
                obj.id = uuid.uuid4()
            if isinstance(obj, User):
                self.users[obj.email] = obj
            elif isinstance(obj, Restaurant):
                self.restaurants[obj.name] = obj
            elif isinstance(obj, MenuItem):
                self.menu_items[(obj.restaurant_id, obj.name)] = obj
            elif isinstance(obj, Review):
                self.reviews[(obj.restaurant_id, obj.user_id, obj.comment)] = obj
            elif isinstance(obj, ParkingSlot):
                self.parking_slots[(obj.restaurant_id, obj.slot_code)] = obj

        async def flush(self):
            pass

        async def commit(self):
            self.committed += 1

    session = _InMemorySeedSession()
    first = await seed_data(session)
    assert first["users_created"] == 4
    assert first["restaurants_created"] == len(SEED_RESTAURANTS) == 5
    expected_menu_count = sum(len(items) for items in SEED_MENUS.values())
    assert first["menu_items_created"] == expected_menu_count == 25
    expected_review_count = sum(len(items) for items in SEED_REVIEWS.values())
    assert first["reviews_created"] == expected_review_count == 18
    assert first["parking_slots_created"] == len(SEED_RESTAURANTS) * len(DEFAULT_PARKING_SLOT_CODES) == 40

    second = await seed_data(session)
    assert second == {
        "users_created": 0,
        "restaurants_created": 0,
        "menu_items_created": 0,
        "reviews_created": 0,
        "parking_slots_created": 0,
        "restaurants_updated": 0,
        "menu_items_updated": 0,
    }


@pytest.mark.asyncio
async def test_seed_data_renames_legacy_highway_dhaba_66():
    class _ScalarResult:
        def __init__(self, value=None, items=None):
            self._value = value
            self._items = items or []

        def scalar_one_or_none(self):
            return self._value

        def scalars(self):
            return self

        def all(self):
            return self._items

    class _LegacySeedSession:
        def __init__(self):
            self.owner = User(
                id=uuid.uuid4(),
                email="owner@dinego.demo",
                password_hash="hashed",
                name="AJG Owner",
                role="owner",
                is_active=True,
            )
            self.traveller = User(
                id=uuid.uuid4(),
                email="traveller@dinego.demo",
                password_hash="hashed",
                name="Aarav Traveller",
                role="traveller",
                is_active=True,
            )
            legacy_rest_id = uuid.uuid4()
            self.legacy_rest = Restaurant(
                id=legacy_rest_id,
                owner_id=self.owner.id,
                name="Highway Dhaba 66",
                address="Kuttippuram Bypass Junction, NH 66",
                city="Kuttippuram",
                latitude=10.6667,
                longitude=76.1000,
                highway_corridor="NH 66 (Kochi — Kozhikode)",
                highway_km_mark=98.0,
                status="verified",
                is_manual_entry=True,
            )
            self.legacy_item = MenuItem(
                id=uuid.uuid4(),
                restaurant_id=legacy_rest_id,
                name="Highway Butter Chicken",
                price=340,
                category="Main Course",
                is_veg=False,
                is_available=True,
                prep_time_minutes=14,
            )
            self.restaurants_by_name = {"Highway Dhaba 66": self.legacy_rest}
            self.items_by_key = {(legacy_rest_id, "Highway Butter Chicken"): self.legacy_item}

        async def execute(self, stmt):
            params = list(stmt.compile().params.values())
            entity = stmt.column_descriptions[0]["entity"]
            if entity is User:
                email = params[0]
                if email == "owner@dinego.demo":
                    return _ScalarResult(self.owner)
                if email == "traveller@dinego.demo":
                    return _ScalarResult(self.traveller)
                return _ScalarResult(None)
            if entity is Restaurant:
                return _ScalarResult(self.restaurants_by_name.get(params[0]))
            if entity is MenuItem:
                return _ScalarResult(self.items_by_key.get((params[0], params[1])))
            return _ScalarResult(None)

        def add(self, obj):
            if getattr(obj, "id", None) is None:
                obj.id = uuid.uuid4()
            if isinstance(obj, Restaurant):
                self.restaurants_by_name[obj.name] = obj
            elif isinstance(obj, MenuItem):
                self.items_by_key[(obj.restaurant_id, obj.name)] = obj

        async def flush(self):
            pass

        async def commit(self):
            pass

    session = _LegacySeedSession()
    result = await seed_data(session)
    assert session.legacy_rest.name == "Tandoor Junction"
    assert session.legacy_rest.highway_corridor is None
    assert "NH 66" not in session.legacy_rest.address
    assert session.legacy_item.name == "Signature Butter Chicken"
    assert result["restaurants_updated"] >= 1
    assert result["menu_items_updated"] >= 1
