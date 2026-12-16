"""Aspect-Based Sentiment Analysis (ABSA) across food, service, ambience, and value."""

import math
from typing import Dict, List, Set

from app.ai_engine.preprocess import split_clauses, tokenize

ASPECTS = ("food", "service", "ambience", "value")

ASPECT_KEYWORDS: Dict[str, Set[str]] = {
    "food": {
        "food", "dish", "dishes", "biryani", "curry", "curries", "meal", "meals",
        "taste", "tasty", "flavor", "flavour", "flavors", "spice", "spices",
        "spicy", "fresh", "fish", "prawn", "prawns", "chicken", "mutton",
        "naan", "dosa", "appam", "idli", "coffee", "tea", "chai", "breakfast",
        "lunch", "dinner", "dessert", "desserts", "payasam", "portion", "portions",
        "menu", "authentic", "cooked", "chef", "kitchen", "roast", "fry",
        "sambar", "chutney", "latte", "espresso", "bakery", "pastry", "cake",
        "delicious", "yummy", "savory", "savoury", "crispy", "tender", "juicy",
        "stale", "bland", "salty", "oily", "burnt", "undercooked", "overcooked",
        "tasteless", "cold",
    },
    "service": {
        "service", "staff", "waiter", "waiters", "server", "servers", "manager",
        "host", "reception", "hospitality", "polite", "friendly", "courteous",
        "attentive", "rude", "arrogant", "slow", "delay", "delayed", "waiting",
        "wait", "quick", "fast", "prompt", "timely", "efficient", "responsive",
        "careless", "ignored", "helpful", "ready", "booking", "reservation",
        "preorder", "takeaway", "packaging", "welcoming", "accommodating",
    },
    "ambience": {
        "ambience", "ambiance", "atmosphere", "interior", "decor", "vibe",
        "seating", "seat", "seats", "table", "tables", "clean", "cleanliness",
        "hygiene", "hygienic", "dirty", "messy", "filthy", "restroom",
        "restrooms", "washroom", "washrooms", "toilet", "toilets", "parking",
        "ac", "noisy", "loud", "quiet", "peaceful", "cozy", "spacious",
        "crowded", "family", "view", "scenic", "lighting", "music", "courtyard",
        "neat", "tidy",
    },
    "value": {
        "value", "price", "prices", "priced", "pricing", "expensive",
        "overpriced", "costly", "cheap", "affordable", "budget", "reasonable",
        "worth", "money", "bill", "cost", "pocket", "economical", "pricey",
        "pricy", "steep", "deal", "combo",
    },
}

POSITIVE_WORDS: Set[str] = {
    "good", "great", "excellent", "amazing", "awesome", "delicious", "tasty",
    "fresh", "authentic", "fantastic", "wonderful", "superb", "best", "loved",
    "love", "enjoyed", "friendly", "polite", "courteous", "attentive", "quick",
    "fast", "prompt", "timely", "efficient", "helpful", "welcoming", "clean",
    "hygienic", "neat", "tidy", "spacious", "cozy", "peaceful", "scenic",
    "reasonable", "affordable", "worth", "economical", "budget", "crispy",
    "tender", "juicy", "flavourful", "flavorful", "satisfying", "satisfied",
    "warm", "pleasant", "perfect", "recommended", "recommend", "spotless",
    "hot", "generous", "rich", "aromatic", "fragrant",
}

NEGATIVE_WORDS: Set[str] = {
    "bad", "poor", "terrible", "horrible", "awful", "worst", "disappointing",
    "disappointed", "stale", "cold", "bland", "salty", "oily", "burnt",
    "undercooked", "overcooked", "tasteless", "inedible", "rude", "arrogant",
    "slow", "delay", "delayed", "careless", "ignored", "dirty", "messy",
    "filthy", "noisy", "loud", "crowded", "cramped", "expensive", "overpriced",
    "costly", "pricey", "pricy", "steep", "waste", "unclean", "unhygienic",
    "mediocre", "average", "pathetic", "lacking", "weak", "watery", "dry",
    "unpleasant", "smelly",
}

NEGATION_WORDS: Set[str] = {
    "not", "no", "never", "hardly", "barely", "neither", "nor", "without",
    "scarcely", "cannot",
}

INTENSIFIERS: Dict[str, float] = {
    "very": 1.5,
    "extremely": 1.75,
    "super": 1.5,
    "really": 1.4,
    "so": 1.3,
    "too": 1.3,
    "quite": 1.2,
    "amazingly": 1.6,
    "incredibly": 1.6,
    "highly": 1.4,
    "slightly": 0.6,
    "somewhat": 0.7,
}


def _score_tokens(tokens: List[str]) -> float:
    """Compute signed sentiment polarity for a token list with negation & intensifiers."""
    score = 0.0
    for idx, tok in enumerate(tokens):
        base = 0.0
        if tok in POSITIVE_WORDS:
            base = 1.0
        elif tok in NEGATIVE_WORDS:
            base = -1.0
        if base == 0.0:
            continue

        # Inspect 2-token lookback window for negation and intensifiers
        lookback = tokens[max(0, idx - 2) : idx]
        negated = any(w in NEGATION_WORDS for w in lookback)
        multiplier = 1.0
        for w in lookback:
            if w in INTENSIFIERS:
                multiplier = max(multiplier, INTENSIFIERS[w])

        polarity = base * multiplier
        if negated:
            # Flip sentiment under negation (slightly dampened on positive->negative)
            polarity = -0.85 * polarity if base > 0 else 0.65 * abs(polarity)
        score += polarity
    return score


def _normalize_polarity(raw_score: float) -> float:
    """Map raw polarity smoothly to [0.0, 1.0] with 0 -> 0.5."""
    val = 0.5 * (1.0 + math.tanh(raw_score / 2.0))
    return round(max(0.0, min(1.0, val)), 4)


def analyze_absa(text: str) -> Dict[str, float]:
    """Return normalized [0.0, 1.0] ABSA scores for food, service, ambience, value."""
    clauses = split_clauses(text)
    if not clauses:
        return {aspect: 0.5 for aspect in ASPECTS}

    raw_aspect_scores: Dict[str, float] = {aspect: 0.0 for aspect in ASPECTS}
    mentioned_aspects: Set[str] = set()
    global_polarity = 0.0

    for clause in clauses:
        tokens = tokenize(clause)
        if not tokens:
            continue

        clause_polarity = _score_tokens(tokens)
        global_polarity += clause_polarity

        clause_aspects = [
            aspect
            for aspect in ASPECTS
            if any(tok in ASPECT_KEYWORDS[aspect] for tok in tokens)
        ]

        if clause_aspects:
            for aspect in clause_aspects:
                mentioned_aspects.add(aspect)
                raw_aspect_scores[aspect] += clause_polarity

    results: Dict[str, float] = {}
    for aspect in ASPECTS:
        if aspect in mentioned_aspects:
            results[aspect] = _normalize_polarity(raw_aspect_scores[aspect])
        else:
            # Unmentioned aspects remain neutral (0.5)
            results[aspect] = 0.5

    return results
