import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.core.security import create_access_token
from app.dependencies import get_db
from app.models.review import Review
from app.ai_engine import (
    WEIGHT_PRESETS,
    aggregate_restaurant_scores,
    analyze_absa,
    analyze_liwc,
    analyze_nrc,
    analyze_review,
    preprocess_text,
    rank_restaurants,
)


def test_preprocess_expands_contractions_and_strips_markup():
    raw = "<b>Food</b> wasn't bad, don't miss https://example.com/menu!"
    cleaned = preprocess_text(raw)
    assert "<" not in cleaned
    assert "http" not in cleaned
    assert "was not" in cleaned
    assert "do not" in cleaned
    assert preprocess_text("   ") == ""


def test_absa_aspect_separation_and_negation():
    mixed = analyze_absa("The biryani was delicious and fresh, but service was slow.")
    assert mixed["food"] > 0.65
    assert mixed["service"] < 0.35
    assert mixed["ambience"] == 0.5
    assert mixed["value"] == 0.5

    negated = analyze_absa("The food was not good at all.")
    assert negated["food"] < 0.5


def test_nrc_and_liwc_scoring():
    pos_text = "Honestly we always love the authentic fresh biryani and friendly staff, excited to visit again!"
    neg_text = "Terrible dirty tables, stale food, and rude waiters. Worst experience."

    pos_nrc = analyze_nrc(pos_text)
    neg_nrc = analyze_nrc(neg_text)
    assert pos_nrc["nrc_score"] > 0.8
    assert pos_nrc["dominant_emotion"] in {"joy", "trust", "anticipation"}
    assert neg_nrc["nrc_score"] < 0.25

    neutral_nrc = analyze_nrc("   ")
    assert neutral_nrc["nrc_score"] == 0.5
    assert neutral_nrc["dominant_emotion"] == "neutral"

    assert analyze_liwc(pos_text) > analyze_liwc(neg_text)


def test_recency_decay_and_bayesian_cold_start():
    now = datetime.now(timezone.utc)
    empty_agg = aggregate_restaurant_scores([], now=now)
    assert empty_agg["reviews_count"] == 0
    assert empty_agg["ai_absa_food"] == 0.5
    assert empty_agg["ai_dominant_emotion"] == "neutral"

    # Single glowing review must be damped by prior_weight=3.0 toward 0.5
    one_review = [
        {
            "rating": 5,
            "absa_scores": {"food": 0.98, "service": 0.98, "ambience": 0.98, "value": 0.98},
            "nrc_score": 1.0,
            "liwc_score": 0.95,
            "dominant_emotion": "joy",
            "created_at": now,
        }
    ]
    damped = aggregate_restaurant_scores(one_review, now=now)
    assert 0.5 < damped["ai_absa_food"] < 0.7

    # Recent positive review carries more decay weight than very old negative review
    decay_reviews = [
        {
            "rating": 5,
            "absa_scores": {"food": 0.95, "service": 0.9, "ambience": 0.5, "value": 0.5},
            "nrc_score": 0.95,
            "liwc_score": 0.9,
            "dominant_emotion": "joy",
            "created_at": now - timedelta(days=1),
        },
        {
            "rating": 1,
            "absa_scores": {"food": 0.05, "service": 0.1, "ambience": 0.5, "value": 0.5},
            "nrc_score": 0.05,
            "liwc_score": 0.1,
            "dominant_emotion": "anger",
            "created_at": now - timedelta(days=180),
        },
    ]
    decay_agg = aggregate_restaurant_scores(decay_reviews, now=now)
    assert decay_agg["ai_absa_food"] > 0.55


def test_rank_restaurants_presets_and_cold_start_safeguard():
    for preset_name, weights in WEIGHT_PRESETS.items():
        assert round(sum(weights.values()), 6) == 1.0, preset_name

    established_food_king = SimpleNamespace(
        id=uuid.uuid4(),
        name="Malabar Culinary King",
        cuisine="Kerala",
        price_range="₹₹",
        rating=4.8,
        reviews_count=20,
        off_route_km=2.5,
        detour_minutes=10,
        ai_absa_food=0.92,
        ai_absa_service=0.60,
        ai_absa_ambience=0.80,
        ai_absa_value=0.65,
        ai_nrc_score=0.88,
        ai_liwc_score=0.82,
        ai_dominant_emotion="joy",
    )
    quick_cafe = SimpleNamespace(
        id=uuid.uuid4(),
        name="Express Pitstop Cafe",
        cuisine="Cafe",
        price_range="₹",
        rating=4.5,
        reviews_count=15,
        off_route_km=0.1,
        detour_minutes=1,
        ai_absa_food=0.70,
        ai_absa_service=0.95,
        ai_absa_ambience=0.70,
        ai_absa_value=0.92,
        ai_nrc_score=0.80,
        ai_liwc_score=0.75,
        ai_dominant_emotion="trust",
    )
    new_one_review = SimpleNamespace(
        id=uuid.uuid4(),
        name="Brand New Spot",
        cuisine="Kerala",
        price_range="₹₹",
        rating=5.0,
        reviews_count=1,
        off_route_km=1.5,
        detour_minutes=6,
        ai_absa_food=0.60,
        ai_absa_service=0.60,
        ai_absa_ambience=0.55,
        ai_absa_value=0.55,
        ai_nrc_score=0.60,
        ai_liwc_score=0.58,
        ai_dominant_emotion="joy",
    )

    food_ranked = rank_restaurants(
        [new_one_review, quick_cafe, established_food_king],
        priority="food",
    )
    assert food_ranked[0]["restaurant"].name == "Malabar Culinary King"
    assert food_ranked[0]["is_top_pick"] is True
    assert food_ranked[0]["rank"] == 1

    quick_ranked = rank_restaurants(
        [established_food_king, new_one_review, quick_cafe],
        priority="quick_stop",
    )
    assert quick_ranked[0]["restaurant"].name == "Express Pitstop Cafe"

    budget_ranked = rank_restaurants(
        [established_food_king, new_one_review, quick_cafe],
        priority="budget",
        preferred_price="₹",
    )
    assert budget_ranked[0]["restaurant"].name == "Express Pitstop Cafe"

    # Cold-start safeguard: 1-review 5.0 star cannot beat established 20-review 4.8 star
    balanced = rank_restaurants([new_one_review, established_food_king], priority="balanced")
    assert balanced[0]["restaurant"].name == "Malabar Culinary King"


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

    def first(self):
        return self._items[0] if self._items else self._single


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


def _make_user(role="traveller", user_id=None, name="Aarav Traveller"):
    return SimpleNamespace(
        id=user_id or uuid.uuid4(),
        email=f"{role}@dinego.demo",
        name=name,
        phone="+91 98470 00001",
        role=role,
        is_active=True,
        created_at=datetime.now(timezone.utc),
    )


def _make_restaurant(owner_id, **overrides):
    defaults = {
        "id": uuid.uuid4(),
        "owner_id": owner_id,
        "name": "Malabar Spice Kitchen",
        "tagline": "Authentic Kerala Delicacies",
        "description": "Coastal dining",
        "cuisine": "Kerala",
        "price_range": "₹₹",
        "rating": 4.5,
        "reviews_count": 0,
        "address": "Edappally, Kochi",
        "city": "Kochi",
        "latitude": 10.0372,
        "longitude": 76.2903,
        "phone": "+91 98470 12345",
        "contact_email": "malabar@dinego.demo",
        "opening_hours": "11:00 AM - 11:00 PM",
        "image_uri": None,
        "off_route_km": 0.4,
        "detour_minutes": 3,
        "amenities": ["Clean Restrooms"],
        "is_open": True,
        "status": "verified",
        "ai_absa_food": 0.5,
        "ai_absa_service": 0.5,
        "ai_absa_ambience": 0.5,
        "ai_absa_value": 0.5,
        "ai_nrc_score": 0.5,
        "ai_liwc_score": 0.5,
        "ai_dominant_emotion": "neutral",
        "created_at": datetime.now(timezone.utc),
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


@pytest.mark.asyncio
async def test_create_review_validates_completed_booking_duplicate_and_updates_restaurant_ai():
    traveller = _make_user(role="traveller")
    owner = _make_user(role="owner", name="Owner")
    restaurant = _make_restaurant(owner.id)

    pending_booking = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=traveller.id,
        restaurant_id=restaurant.id,
        status="pending",
    )
    completed_booking = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=traveller.id,
        restaurant_id=restaurant.id,
        status="completed",
    )

    traveller_token = create_access_token(str(traveller.id), "traveller")
    owner_token = create_access_token(str(owner.id), "owner")

    # 1. Owner cannot submit customer review -> 403
    db_403 = _ScriptedSession([_FakeResult(single=owner)])

    async def _override_403():
        yield db_403

    app.dependency_overrides[get_db] = _override_403
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_403 = await client.post(
                "/api/v1/reviews",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"booking_id": str(completed_booking.id), "rating": 5, "comment": "Great biryani!"},
            )
        assert r_403.status_code == 403
    finally:
        app.dependency_overrides.clear()

    # 2. Pending booking rejected -> 400
    db_400 = _ScriptedSession([
        _FakeResult(single=traveller),
        _FakeResult(single=pending_booking),
    ])

    async def _override_400():
        yield db_400

    app.dependency_overrides[get_db] = _override_400
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_400 = await client.post(
                "/api/v1/reviews",
                headers={"Authorization": f"Bearer {traveller_token}"},
                json={"booking_id": str(pending_booking.id), "rating": 5, "comment": "Great biryani!"},
            )
        assert r_400.status_code == 400
    finally:
        app.dependency_overrides.clear()

    # 3. Duplicate review rejected -> 409
    existing_rev = SimpleNamespace(id=uuid.uuid4())
    db_409 = _ScriptedSession([
        _FakeResult(single=traveller),
        _FakeResult(single=completed_booking),
        _FakeResult(single=existing_rev),
    ])

    async def _override_409():
        yield db_409

    app.dependency_overrides[get_db] = _override_409
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_409 = await client.post(
                "/api/v1/reviews",
                headers={"Authorization": f"Bearer {traveller_token}"},
                json={"booking_id": str(completed_booking.id), "rating": 5, "comment": "Great biryani!"},
            )
        assert r_409.status_code == 409
    finally:
        app.dependency_overrides.clear()

    # 4. Valid completed booking creates review and updates restaurant AI columns
    db_201 = _ScriptedSession([
        _FakeResult(single=traveller),
        _FakeResult(single=completed_booking),
        _FakeResult(single=None),
        _FakeResult(single=restaurant),
        _FakeResult(items=[]),
    ])

    async def _override_201():
        yield db_201

    app.dependency_overrides[get_db] = _override_201
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_201 = await client.post(
                "/api/v1/reviews",
                headers={"Authorization": f"Bearer {traveller_token}"},
                json={
                    "booking_id": str(completed_booking.id),
                    "rating": 5,
                    "comment": "Delicious biryani, friendly polite staff, clean seating, and affordable value!",
                },
            )
        assert r_201.status_code == 201
        body = r_201.json()
        assert body["reviewer_name"] == "Aarav Traveller"
        assert body["absa_scores"]["food"] > 0.6
        assert restaurant.reviews_count == 1
        assert restaurant.rating == 5.0
        assert restaurant.ai_absa_food > 0.5
        assert db_201.committed is True
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_public_reviews_owner_reviews_and_ai_recommendations_endpoints():
    traveller = _make_user(role="traveller")
    owner = _make_user(role="owner")
    r1 = _make_restaurant(
        owner.id,
        name="Malabar Spice Kitchen",
        rating=4.9,
        reviews_count=12,
        ai_absa_food=0.88,
        ai_absa_service=0.72,
        ai_absa_ambience=0.80,
        ai_absa_value=0.74,
        ai_nrc_score=0.90,
        ai_liwc_score=0.84,
        ai_dominant_emotion="joy",
    )
    r2 = _make_restaurant(
        owner.id,
        name="Quick Tea Stop",
        price_range="₹",
        off_route_km=0.1,
        detour_minutes=1,
        rating=4.2,
        reviews_count=6,
        ai_absa_food=0.60,
        ai_absa_service=0.92,
        ai_absa_ambience=0.60,
        ai_absa_value=0.90,
        ai_nrc_score=0.75,
        ai_liwc_score=0.70,
        ai_dominant_emotion="trust",
    )
    rev = Review(
        id=uuid.uuid4(),
        restaurant_id=r1.id,
        user_id=traveller.id,
        booking_id=None,
        rating=5,
        comment="Delicious fish curry and quick service.",
        absa_scores={"food": 0.85, "service": 0.8, "ambience": 0.5, "value": 0.5},
        nrc_score=0.9,
        liwc_score=0.82,
        dominant_emotion="joy",
    )
    rev.user = traveller
    rev.created_at = datetime.now(timezone.utc)

    owner_token = create_access_token(str(owner.id), "owner")
    traveller_token = create_access_token(str(traveller.id), "traveller")

    db = _ScriptedSession([
        # GET /restaurants/{id}/reviews
        _FakeResult(single=r1),
        _FakeResult(items=[rev]),
        # GET /owner/reviews (traveller -> 403)
        _FakeResult(single=traveller),
        # GET /owner/reviews (owner -> 200)
        _FakeResult(single=owner),
        _FakeResult(single=r1),
        _FakeResult(items=[rev]),
        # GET /recommendations?priority=food
        _FakeResult(items=[r2, r1]),
    ])

    async def _override_db():
        yield db

    app.dependency_overrides[get_db] = _override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            pub_res = await client.get(f"/api/v1/restaurants/{r1.id}/reviews")
            assert pub_res.status_code == 200
            assert pub_res.json()["summary"]["food"] == 0.88
            assert len(pub_res.json()["reviews"]) == 1
            assert pub_res.json()["reviews"][0]["is_verified_visit"] is False

            owner_403 = await client.get(
                f"/api/v1/owner/reviews?restaurant_id={r1.id}",
                headers={"Authorization": f"Bearer {traveller_token}"},
            )
            assert owner_403.status_code == 403

            owner_200 = await client.get(
                f"/api/v1/owner/reviews?restaurant_id={r1.id}",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            assert owner_200.status_code == 200
            assert owner_200.json()["restaurant_name"] == "Malabar Spice Kitchen"
            assert owner_200.json()["reviews"][0]["is_verified_visit"] is False

            rec_res = await client.get("/api/v1/recommendations?priority=food")
            assert rec_res.status_code == 200
            recs = rec_res.json()
            assert len(recs) == 2
            assert recs[0]["is_top_pick"] is True
            assert recs[0]["rank"] == 1
            assert recs[0]["restaurant"]["name"] == "Malabar Spice Kitchen"
    finally:
        app.dependency_overrides.clear()


def test_trust_weight_prioritizes_verified_booking_over_walkin():
    now = datetime.now(timezone.utc)
    verified_positive = {
        "booking_id": uuid.uuid4(),
        "rating": 5,
        "absa_scores": {"food": 0.95, "service": 0.95, "ambience": 0.90, "value": 0.90},
        "nrc_score": 0.95,
        "liwc_score": 0.90,
        "dominant_emotion": "joy",
        "created_at": now,
    }
    walkin_negative = {
        "booking_id": None,
        "rating": 1,
        "absa_scores": {"food": 0.05, "service": 0.05, "ambience": 0.10, "value": 0.10},
        "nrc_score": 0.05,
        "liwc_score": 0.10,
        "dominant_emotion": "anger",
        "created_at": now,
    }

    # Verified visit (1.0x) vs Walk-in (0.6x) -> weighted rating (5*1.0 + 1*0.6) / 1.6 = 3.5 > 3.0
    agg = aggregate_restaurant_scores([verified_positive, walkin_negative], now=now)
    assert agg["rating"] == 3.5
    assert agg["ai_absa_food"] > 0.5
    assert agg["ai_nrc_score"] > 0.5


@pytest.mark.asyncio
async def test_walkin_review_create_and_anti_spam_update():
    traveller = _make_user(role="traveller")
    owner = _make_user(role="owner")
    restaurant = _make_restaurant(owner.id)
    token = create_access_token(str(traveller.id), "traveller")

    # 1. Missing both booking_id and restaurant_id -> 422
    db_422 = _ScriptedSession([_FakeResult(single=traveller)])

    async def _override_422():
        yield db_422

    app.dependency_overrides[get_db] = _override_422
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_422 = await client.post(
                "/api/v1/reviews",
                headers={"Authorization": f"Bearer {token}"},
                json={"rating": 5, "comment": "Great coffee and pastries!"},
            )
        assert r_422.status_code == 422
    finally:
        app.dependency_overrides.clear()

    # 2. First walk-in review -> 201, is_verified_visit=False, updates restaurant AI
    db_create = _ScriptedSession([
        _FakeResult(single=traveller),
        _FakeResult(single=restaurant),
        _FakeResult(single=None),  # no prior walk-in review
        _FakeResult(items=[]),
    ])

    async def _override_create():
        yield db_create

    app.dependency_overrides[get_db] = _override_create
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_create = await client.post(
                "/api/v1/reviews",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "restaurant_id": str(restaurant.id),
                    "rating": 4,
                    "comment": "Stopped by for lunch, fresh curry and polite staff!",
                },
            )
        assert r_create.status_code == 201
        created_body = r_create.json()
        assert created_body["is_verified_visit"] is False
        assert created_body["booking_id"] is None
        assert restaurant.reviews_count == 1
        assert restaurant.rating == 4.0
        assert restaurant.ai_absa_food > 0.5
        assert len(db_create.added) == 1
    finally:
        app.dependency_overrides.clear()

    # 3. Resubmitting walk-in review updates existing row instead of adding duplicate spam
    existing_walkin = Review(
        id=uuid.UUID(created_body["id"]),
        restaurant_id=restaurant.id,
        user_id=traveller.id,
        booking_id=None,
        rating=4,
        comment="Stopped by for lunch, fresh curry and polite staff!",
        absa_scores=created_body["absa_scores"],
        nrc_score=created_body["nrc_score"],
        liwc_score=created_body["liwc_score"],
        dominant_emotion=created_body["dominant_emotion"],
    )
    existing_walkin.created_at = datetime.now(timezone.utc)

    db_update = _ScriptedSession([
        _FakeResult(single=traveller),
        _FakeResult(single=restaurant),
        _FakeResult(single=existing_walkin),
        _FakeResult(items=[existing_walkin]),
    ])

    async def _override_update():
        yield db_update

    app.dependency_overrides[get_db] = _override_update
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_update = await client.post(
                "/api/v1/reviews",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "restaurant_id": str(restaurant.id),
                    "rating": 5,
                    "comment": "Visited again today, biryani was super delicious and affordable!",
                },
            )
        assert r_update.status_code == 201
        updated_body = r_update.json()
        assert updated_body["id"] == str(existing_walkin.id)
        assert updated_body["rating"] == 5
        assert updated_body["is_verified_visit"] is False
        assert len(db_update.added) == 0  # updated in-place, no duplicate row added
        assert restaurant.reviews_count == 1
        assert restaurant.rating == 5.0
    finally:
        app.dependency_overrides.clear()
