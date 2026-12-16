"""Aggregation, Bayesian cold-start smoothing, Min-Max normalization & ranking."""

import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence

from app.ai_engine.absa import ASPECTS, analyze_absa
from app.ai_engine.liwc import analyze_liwc
from app.ai_engine.nrc_lexicon import analyze_nrc

PRIOR_WEIGHT = 3.0
RECENCY_DECAY_LAMBDA = 0.01

WEIGHT_PRESETS: Dict[str, Dict[str, float]] = {
    "balanced": {
        "rating": 0.25,
        "absa": 0.30,
        "nrc": 0.15,
        "liwc": 0.10,
        "detour": 0.15,
        "preference": 0.05,
    },
    "food": {
        "rating": 0.20,
        "absa": 0.45,
        "nrc": 0.15,
        "liwc": 0.05,
        "detour": 0.10,
        "preference": 0.05,
    },
    "quick_stop": {
        "rating": 0.15,
        "absa": 0.30,
        "nrc": 0.10,
        "liwc": 0.05,
        "detour": 0.35,
        "preference": 0.05,
    },
    "budget": {
        "rating": 0.20,
        "absa": 0.35,
        "nrc": 0.10,
        "liwc": 0.05,
        "detour": 0.15,
        "preference": 0.15,
    },
}


def analyze_review(text: str, rating: int) -> Dict[str, Any]:
    """Run full NLP analysis (ABSA + NRC + LIWC) on a single verified review."""
    clamped_rating = max(1, min(5, int(rating)))
    absa_scores = analyze_absa(text)
    nrc_result = analyze_nrc(text)
    liwc_score = analyze_liwc(text)

    return {
        "rating": clamped_rating,
        "absa_scores": absa_scores,
        "nrc_score": nrc_result["nrc_score"],
        "liwc_score": liwc_score,
        "dominant_emotion": nrc_result["dominant_emotion"],
    }


def _get_attr_or_key(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _ensure_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def aggregate_restaurant_scores(
    reviews: Sequence[Any],
    *,
    prior_weight: float = PRIOR_WEIGHT,
    decay_lambda: float = RECENCY_DECAY_LAMBDA,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Aggregate restaurant review signals using recency decay & Bayesian smoothing."""
    ref_now = _ensure_utc(now)
    if not reviews:
        return {
            "reviews_count": 0,
            "rating": 4.5,
            "ai_absa_food": 0.5,
            "ai_absa_service": 0.5,
            "ai_absa_ambience": 0.5,
            "ai_absa_value": 0.5,
            "ai_nrc_score": 0.5,
            "ai_liwc_score": 0.5,
            "ai_dominant_emotion": "neutral",
        }

    total_decay_weight = 0.0
    aspect_weighted_sums: Dict[str, float] = {a: 0.0 for a in ASPECTS}
    nrc_weighted_sum = 0.0
    liwc_weighted_sum = 0.0
    rating_weighted_sum = 0.0
    emotion_weights: Dict[str, float] = {}

    for rev in reviews:
        rating_val = int(_get_attr_or_key(rev, "rating", 3))
        absa_dict = _get_attr_or_key(rev, "absa_scores", {}) or {}
        nrc_val = float(_get_attr_or_key(rev, "nrc_score", 0.5))
        liwc_val = float(_get_attr_or_key(rev, "liwc_score", 0.5))
        dom_emotion = str(_get_attr_or_key(rev, "dominant_emotion", "neutral") or "neutral")
        booking_id = _get_attr_or_key(rev, "booking_id", None)
        created_at = _ensure_utc(_get_attr_or_key(rev, "created_at", ref_now))

        trust_weight = 1.0 if booking_id is not None else 0.6
        age_days = max(0.0, (ref_now - created_at).total_seconds() / 86400.0)
        w = trust_weight * math.exp(-decay_lambda * age_days)

        total_decay_weight += w
        for aspect in ASPECTS:
            aspect_weighted_sums[aspect] += w * float(absa_dict.get(aspect, 0.5))

        nrc_weighted_sum += w * nrc_val
        liwc_weighted_sum += w * liwc_val
        rating_weighted_sum += w * rating_val
        emotion_weights[dom_emotion] = emotion_weights.get(dom_emotion, 0.0) + w

    denom = prior_weight + total_decay_weight
    bayesian_aspects = {
        aspect: round((prior_weight * 0.5 + aspect_weighted_sums[aspect]) / denom, 4)
        for aspect in ASPECTS
    }
    bayesian_nrc = round((prior_weight * 0.5 + nrc_weighted_sum) / denom, 4)
    bayesian_liwc = round((prior_weight * 0.5 + liwc_weighted_sum) / denom, 4)

    # Pick most prominent non-neutral emotion when available
    non_neutral_emotions = {k: v for k, v in emotion_weights.items() if k != "neutral"}
    if non_neutral_emotions:
        dominant_emotion = max(non_neutral_emotions, key=lambda k: non_neutral_emotions[k])
    else:
        dominant_emotion = "neutral"

    avg_rating = round(rating_weighted_sum / total_decay_weight, 2) if total_decay_weight > 0 else 4.5

    return {
        "reviews_count": len(reviews),
        "rating": avg_rating,
        "ai_absa_food": bayesian_aspects["food"],
        "ai_absa_service": bayesian_aspects["service"],
        "ai_absa_ambience": bayesian_aspects["ambience"],
        "ai_absa_value": bayesian_aspects["value"],
        "ai_nrc_score": bayesian_nrc,
        "ai_liwc_score": bayesian_liwc,
        "ai_dominant_emotion": dominant_emotion,
    }


def min_max_normalize(values: List[float], *, is_cost: bool = False) -> List[float]:
    """Min-Max normalize a list of floats into [0.0, 1.0]."""
    if not values:
        return []
    min_v = min(values)
    max_v = max(values)
    span = max_v - min_v
    if span <= 1e-9:
        return [0.5 for _ in values]
    if is_cost:
        return [(max_v - v) / span for v in values]
    return [(v - min_v) / span for v in values]


def _compute_preference_match(
    restaurant: Any,
    preferred_cuisine: Optional[str],
    preferred_price: Optional[str],
) -> float:
    if not preferred_cuisine and not preferred_price:
        return 0.5

    matches = 0.0
    checks = 0
    if preferred_cuisine:
        checks += 1
        cuisine_text = str(_get_attr_or_key(restaurant, "cuisine", "") or "").lower()
        if preferred_cuisine.lower().strip() in cuisine_text:
            matches += 1.0
    if preferred_price:
        checks += 1
        price_val = str(_get_attr_or_key(restaurant, "price_range", "") or "").strip()
        if price_val == preferred_price.strip():
            matches += 1.0

    return matches / checks if checks > 0 else 0.5


def rank_restaurants(
    restaurants: Sequence[Any],
    *,
    priority: str = "balanced",
    preferred_cuisine: Optional[str] = None,
    preferred_price: Optional[str] = None,
    prior_weight: float = PRIOR_WEIGHT,
) -> List[Dict[str, Any]]:
    """Rank verified restaurants using Bayesian smoothing, Min-Max normalization & preset weights."""
    if not restaurants:
        return []

    preset_key = priority if priority in WEIGHT_PRESETS else "balanced"
    weights = WEIGHT_PRESETS[preset_key]

    raw_features = []
    for rest in restaurants:
        rating_val = float(_get_attr_or_key(rest, "rating", 4.5) or 4.5)
        reviews_count = int(_get_attr_or_key(rest, "reviews_count", 0) or 0)
        rating_norm = max(0.0, min(1.0, (rating_val - 1.0) / 4.0))
        bayesian_rating = (prior_weight * 0.5 + reviews_count * rating_norm) / (
            prior_weight + reviews_count
        )

        food_s = float(_get_attr_or_key(rest, "ai_absa_food", 0.5) or 0.5)
        service_s = float(_get_attr_or_key(rest, "ai_absa_service", 0.5) or 0.5)
        ambience_s = float(_get_attr_or_key(rest, "ai_absa_ambience", 0.5) or 0.5)
        value_s = float(_get_attr_or_key(rest, "ai_absa_value", 0.5) or 0.5)

        if preset_key == "food":
            absa_signal = food_s
        elif preset_key == "quick_stop":
            absa_signal = service_s
        elif preset_key == "budget":
            absa_signal = value_s
        else:
            absa_signal = (food_s + service_s + ambience_s + value_s) / 4.0

        nrc_s = float(_get_attr_or_key(rest, "ai_nrc_score", 0.5) or 0.5)
        liwc_s = float(_get_attr_or_key(rest, "ai_liwc_score", 0.5) or 0.5)
        dominant_emotion = str(
            _get_attr_or_key(rest, "ai_dominant_emotion", "neutral") or "neutral"
        )

        off_route_km = float(_get_attr_or_key(rest, "off_route_km", 0.0) or 0.0)
        detour_minutes = int(_get_attr_or_key(rest, "detour_minutes", 0) or 0)
        detour_cost = 0.6 * off_route_km + 0.4 * (detour_minutes / 10.0)
        pref_match = _compute_preference_match(rest, preferred_cuisine, preferred_price)

        raw_features.append({
            "restaurant": rest,
            "bayesian_rating": bayesian_rating,
            "absa_signal": absa_signal,
            "nrc_s": nrc_s,
            "liwc_s": liwc_s,
            "detour_cost": detour_cost,
            "pref_match": pref_match,
            "food_s": food_s,
            "service_s": service_s,
            "ambience_s": ambience_s,
            "value_s": value_s,
            "dominant_emotion": dominant_emotion,
            "reviews_count": reviews_count,
        })

    norm_rating = min_max_normalize([f["bayesian_rating"] for f in raw_features])
    norm_absa = min_max_normalize([f["absa_signal"] for f in raw_features])
    norm_nrc = min_max_normalize([f["nrc_s"] for f in raw_features])
    norm_liwc = min_max_normalize([f["liwc_s"] for f in raw_features])
    norm_detour = min_max_normalize([f["detour_cost"] for f in raw_features], is_cost=True)
    norm_pref = min_max_normalize([f["pref_match"] for f in raw_features])

    scored_entries = []
    for idx, feat in enumerate(raw_features):
        weighted_score = (
            weights["rating"] * norm_rating[idx]
            + weights["absa"] * norm_absa[idx]
            + weights["nrc"] * norm_nrc[idx]
            + weights["liwc"] * norm_liwc[idx]
            + weights["detour"] * norm_detour[idx]
            + weights["preference"] * norm_pref[idx]
        )
        ai_score = round(max(0.0, min(100.0, weighted_score * 100.0)), 1)
        scored_entries.append({
            "restaurant": feat["restaurant"],
            "ai_score": ai_score,
            "bayesian_rating": feat["bayesian_rating"],
            "reviews_count": feat["reviews_count"],
            "score_breakdown": {
                "food": round(feat["food_s"], 4),
                "service": round(feat["service_s"], 4),
                "ambience": round(feat["ambience_s"], 4),
                "value": round(feat["value_s"], 4),
                "nrc_emotion": round(feat["nrc_s"], 4),
                "liwc_trust": round(feat["liwc_s"], 4),
                "detour_efficiency": round(norm_detour[idx], 4),
                "dominant_emotion": feat["dominant_emotion"],
            },
        })

    scored_entries.sort(
        key=lambda e: (
            e["ai_score"],
            e["bayesian_rating"],
            e["reviews_count"],
            str(_get_attr_or_key(e["restaurant"], "name", "")),
        ),
        reverse=True,
    )

    for rank_idx, entry in enumerate(scored_entries, start=1):
        entry["rank"] = rank_idx
        entry["is_top_pick"] = rank_idx == 1

    return scored_entries
