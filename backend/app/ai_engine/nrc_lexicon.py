"""NRC Emotion Lexicon scoring across the 8 basic Plutchik/NRC emotions."""

from typing import Dict, Set, TypedDict

from app.ai_engine.absa import NEGATION_WORDS
from app.ai_engine.preprocess import tokenize

NRC_EMOTIONS = (
    "joy",
    "trust",
    "anticipation",
    "surprise",
    "anger",
    "fear",
    "sadness",
    "disgust",
)

POSITIVE_EMOTIONS = ("joy", "trust", "anticipation")

NRC_LEXICON: Dict[str, Set[str]] = {
    "joy": {
        "joy", "happy", "happiness", "delicious", "loved", "love", "delight",
        "delightful", "wonderful", "amazing", "awesome", "fantastic", "superb",
        "excellent", "pleasant", "enjoy", "enjoyed", "smile", "smiling",
        "cheerful", "warm", "cozy", "feast", "celebrate", "treat", "bliss",
        "tasty", "yummy", "great", "perfect", "favorite", "favourite",
    },
    "trust": {
        "trust", "authentic", "clean", "hygienic", "fresh", "reliable",
        "consistent", "honest", "genuine", "polite", "courteous", "friendly",
        "helpful", "professional", "attentive", "safe", "secure", "verified",
        "recommended", "recommend", "hospitable", "hospitality", "welcoming",
        "spotless", "neat", "fair", "reasonable", "value", "worth",
    },
    "anticipation": {
        "anticipation", "eager", "excited", "craving", "return", "revisit",
        "again", "soon", "waiting", "ready", "quick", "prompt", "timely",
        "fast", "preorder", "upcoming", "plan", "stop", "pitstop", "refreshing",
    },
    "surprise": {
        "surprise", "surprised", "surprising", "unexpected", "wow", "unique",
        "hidden", "gem", "rare", "special", "signature", "unusual",
    },
    "anger": {
        "anger", "angry", "rude", "arrogant", "furious", "annoyed", "annoying",
        "frustrated", "frustrating", "ignored", "terrible", "horrible",
        "unacceptable", "argue", "argued", "hostile", "worst", "overpriced",
    },
    "fear": {
        "fear", "afraid", "worried", "worry", "unsafe", "skeptical", "doubt",
        "risky", "concerning", "concern", "anxious", "uncomfortable",
    },
    "sadness": {
        "sad", "disappointed", "disappointing", "disappointment", "regret",
        "miss", "missed", "unhappy", "mediocre", "average", "poor", "bland",
        "underwhelming", "letdown", "empty", "closed",
    },
    "disgust": {
        "disgust", "disgusting", "dirty", "filthy", "stale", "smelly", "inedible",
        "unclean", "unhygienic", "greasy", "oily", "raw", "spoiled", "rotten",
        "messy", "awful", "gross", "pathetic",
    },
}

_NEGATIVE_EMOTION_SWAP = {
    "joy": "sadness",
    "trust": "fear",
    "anticipation": "sadness",
}


class NrcAnalysisResult(TypedDict):
    nrc_score: float
    dominant_emotion: str
    emotion_counts: Dict[str, int]


def analyze_nrc(text: str) -> NrcAnalysisResult:
    """Compute NRC positive-emotion ratio [0.0, 1.0] and dominant emotion."""
    tokens = tokenize(text)
    counts: Dict[str, int] = {emotion: 0 for emotion in NRC_EMOTIONS}

    if not tokens:
        return {
            "nrc_score": 0.5,
            "dominant_emotion": "neutral",
            "emotion_counts": counts,
        }

    for idx, tok in enumerate(tokens):
        lookback = tokens[max(0, idx - 2) : idx]
        negated = any(w in NEGATION_WORDS for w in lookback)

        for emotion, vocab in NRC_LEXICON.items():
            if tok in vocab:
                if negated and emotion in _NEGATIVE_EMOTION_SWAP:
                    counts[_NEGATIVE_EMOTION_SWAP[emotion]] += 1
                elif not negated:
                    counts[emotion] += 1

    total_hits = sum(counts.values())
    if total_hits == 0:
        return {
            "nrc_score": 0.5,
            "dominant_emotion": "neutral",
            "emotion_counts": counts,
        }

    positive_hits = sum(counts[e] for e in POSITIVE_EMOTIONS)
    raw_score = positive_hits / (total_hits + 1e-6)
    nrc_score = round(max(0.0, min(1.0, raw_score)), 4)

    # Prefer positive emotion on exact count tie if positive >= negative
    dominant_emotion = max(NRC_EMOTIONS, key=lambda e: counts[e])
    return {
        "nrc_score": nrc_score,
        "dominant_emotion": dominant_emotion,
        "emotion_counts": counts,
    }
