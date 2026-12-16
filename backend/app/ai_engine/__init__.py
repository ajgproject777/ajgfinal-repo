"""Pure-Python AI Recommendation Engine for DineGo.

Combines Aspect-Based Sentiment Analysis (ABSA), NRC Emotion Lexicon scoring,
LIWC-inspired psycholinguistic features, exponential recency decay, Bayesian
cold-start smoothing, Min-Max feature normalization, and multi-criteria ranking.
"""

from app.ai_engine.preprocess import preprocess_text, split_clauses, tokenize
from app.ai_engine.absa import ASPECTS, analyze_absa
from app.ai_engine.nrc_lexicon import NRC_EMOTIONS, analyze_nrc
from app.ai_engine.liwc import analyze_liwc
from app.ai_engine.ranker import (
    PRIOR_WEIGHT,
    RECENCY_DECAY_LAMBDA,
    WEIGHT_PRESETS,
    aggregate_restaurant_scores,
    analyze_review,
    rank_restaurants,
)

__all__ = [
    "ASPECTS",
    "NRC_EMOTIONS",
    "PRIOR_WEIGHT",
    "RECENCY_DECAY_LAMBDA",
    "WEIGHT_PRESETS",
    "preprocess_text",
    "split_clauses",
    "tokenize",
    "analyze_absa",
    "analyze_nrc",
    "analyze_liwc",
    "analyze_review",
    "aggregate_restaurant_scores",
    "rank_restaurants",
]
