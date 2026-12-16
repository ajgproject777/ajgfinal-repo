"""Text preprocessing utilities for DineGo NLP review analysis."""

import re
from typing import Dict, List

CONTRACTION_MAP: Dict[str, str] = {
    "don't": "do not",
    "doesn't": "does not",
    "didn't": "did not",
    "wasn't": "was not",
    "weren't": "were not",
    "isn't": "is not",
    "aren't": "are not",
    "couldn't": "could not",
    "wouldn't": "would not",
    "shouldn't": "should not",
    "can't": "cannot",
    "cannot": "cannot",
    "won't": "will not",
    "haven't": "have not",
    "hasn't": "has not",
    "hadn't": "had not",
    "ain't": "is not",
    "it's": "it is",
    "that's": "that is",
    "there's": "there is",
    "they're": "they are",
    "we're": "we are",
    "you're": "you are",
    "i'm": "i am",
    "i've": "i have",
    "we've": "we have",
    "they've": "they have",
}

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
_WHITESPACE_RE = re.compile(r"\s+")
_CONTRACTION_RE = re.compile(
    r"\b(" + "|".join(re.escape(k) for k in CONTRACTION_MAP) + r")\b",
    re.IGNORECASE,
)
_CLAUSE_SPLIT_RE = re.compile(
    r"[.!?;,]+|\b(?:but|however|although|though|yet)\b",
    re.IGNORECASE,
)
_TOKEN_RE = re.compile(r"[a-z0-9]+")


def preprocess_text(text: str) -> str:
    """Normalize raw review text: strip HTML/URLs, expand contractions, lowercase."""
    if not text or not text.strip():
        return ""

    cleaned = _HTML_TAG_RE.sub(" ", text)
    cleaned = _URL_RE.sub(" ", cleaned)
    cleaned = cleaned.lower()
    cleaned = cleaned.replace("’", "'")
    cleaned = _CONTRACTION_RE.sub(
        lambda m: CONTRACTION_MAP.get(m.group(0).lower(), m.group(0)),
        cleaned,
    )
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    return cleaned


def split_clauses(text: str) -> List[str]:
    """Split preprocessed text into sentiment clauses along punctuation/contrast markers."""
    normalized = preprocess_text(text)
    if not normalized:
        return []
    parts = [part.strip() for part in _CLAUSE_SPLIT_RE.split(normalized)]
    return [part for part in parts if part]


def tokenize(text: str) -> List[str]:
    """Tokenize text into lowercase alphanumeric words."""
    normalized = preprocess_text(text)
    if not normalized:
        return []
    return _TOKEN_RE.findall(normalized)
