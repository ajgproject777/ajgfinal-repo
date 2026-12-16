"""LIWC-inspired psycholinguistic feature scoring for restaurant reviews."""

from typing import Set

from app.ai_engine.absa import NEGATION_WORDS
from app.ai_engine.preprocess import tokenize

LIWC_POS_AFFECT: Set[str] = {
    "love", "loved", "enjoy", "enjoyed", "happy", "great", "awesome",
    "wonderful", "best", "favorite", "favourite", "recommend", "recommended",
    "pleasant", "warm", "smiling", "satisfied", "satisfying", "delight",
    "delightful", "fantastic", "excellent", "perfect", "superb", "amazing",
    "good", "nice", "tasty", "delicious", "fresh", "clean", "worth",
}

LIWC_NEG_AFFECT: Set[str] = {
    "hate", "hated", "worst", "bad", "terrible", "horrible", "awful",
    "disappointed", "disappointing", "annoyed", "upset", "regret", "poor",
    "mediocre", "pathetic", "waste", "unhappy", "frustrating", "inedible",
    "stale", "rude", "dirty", "overpriced", "slow", "cold", "bland",
}

LIWC_AUTHENTICITY_CERTAINTY: Set[str] = {
    "definitely", "honestly", "truly", "always", "freshly", "genuinely",
    "certainly", "absolutely", "clearly", "literally", "consistent",
    "consistently", "reliable", "personally", "every", "assured", "sure",
    "must", "verified", "authentic",
}

LIWC_DINING_LEISURE: Set[str] = {
    "dinner", "lunch", "breakfast", "brunch", "coffee", "chai", "tea",
    "biryani", "curry", "family", "friends", "trip", "journey", "travel",
    "traveller", "travellers", "stop", "relax", "dine", "dining", "feast",
    "plate", "meal", "meals", "snack", "dessert", "table", "reserve",
    "reservation", "menu", "dish", "dishes",
}


def analyze_liwc(text: str) -> float:
    """Compute a normalized [0.0, 1.0] LIWC linguistic trust/affect score."""
    tokens = tokenize(text)
    if not tokens:
        return 0.5

    pos_hits = 0.0
    neg_hits = 0.0
    auth_hits = 0.0
    dining_hits = 0.0

    for idx, tok in enumerate(tokens):
        lookback = tokens[max(0, idx - 2) : idx]
        negated = any(w in NEGATION_WORDS for w in lookback)

        if tok in LIWC_POS_AFFECT:
            if negated:
                neg_hits += 0.8
            else:
                pos_hits += 1.0
        elif tok in LIWC_NEG_AFFECT:
            if negated:
                pos_hits += 0.5
            else:
                neg_hits += 1.0

        if tok in LIWC_AUTHENTICITY_CERTAINTY:
            auth_hits += 1.0
        if tok in LIWC_DINING_LEISURE:
            dining_hits += 1.0

    affect_total = pos_hits + neg_hits
    affect_ratio = (pos_hits / affect_total) if affect_total > 0 else 0.5

    token_count = max(len(tokens), 1)
    auth_density = min(1.0, auth_hits / max(2.0, token_count * 0.15))
    dining_density = min(1.0, dining_hits / max(2.0, token_count * 0.2))

    # Weighted LIWC blend: 65% affect balance, 20% authenticity/certainty, 15% dining engagement
    score = 0.65 * affect_ratio + 0.20 * (0.5 + 0.5 * auth_density) + 0.15 * (0.5 + 0.5 * dining_density)
    return round(max(0.0, min(1.0, score)), 4)
