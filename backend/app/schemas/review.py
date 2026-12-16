import uuid
from datetime import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.restaurant import RestaurantOut


class ReviewCreateRequest(BaseModel):
    booking_id: Optional[uuid.UUID] = None
    restaurant_id: Optional[uuid.UUID] = None
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=5, max_length=1000)

    @field_validator("comment")
    @classmethod
    def validate_comment_non_blank(cls, v: str) -> str:
        stripped = v.strip()
        if len(stripped) < 5:
            raise ValueError("Review comment must be at least 5 characters")
        return stripped

    @model_validator(mode="after")
    def validate_target_present(self) -> "ReviewCreateRequest":
        if self.booking_id is None and self.restaurant_id is None:
            raise ValueError("Either booking_id or restaurant_id must be provided")
        return self


class ReviewResponse(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    user_id: uuid.UUID
    booking_id: Optional[uuid.UUID] = None
    is_verified_visit: bool = False
    reviewer_name: str
    rating: int
    comment: str
    absa_scores: Dict[str, float]
    nrc_score: float
    liwc_score: float
    dominant_emotion: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AspectSummaryResponse(BaseModel):
    food: float
    service: float
    ambience: float
    value: float
    nrc_score: float
    liwc_score: float
    dominant_emotion: str
    rating: float
    reviews_count: int


class RestaurantReviewsResponse(BaseModel):
    restaurant_id: uuid.UUID
    restaurant_name: str
    summary: AspectSummaryResponse
    reviews: List[ReviewResponse]


class RecommendationScoreBreakdown(BaseModel):
    food: float
    service: float
    ambience: float
    value: float
    nrc_emotion: float
    liwc_trust: float
    detour_efficiency: float
    dominant_emotion: str


class RecommendationItemResponse(BaseModel):
    restaurant: RestaurantOut
    ai_score: float
    rank: int
    is_top_pick: bool
    score_breakdown: RecommendationScoreBreakdown
