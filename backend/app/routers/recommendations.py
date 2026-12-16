from typing import List, Literal, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai_engine import rank_restaurants
from app.dependencies import get_db
from app.models.restaurant import Restaurant
from app.schemas.restaurant import RestaurantOut
from app.schemas.review import RecommendationItemResponse, RecommendationScoreBreakdown

router = APIRouter(prefix="/recommendations", tags=["AI Recommendations"])


@router.get(
    "",
    response_model=List[RecommendationItemResponse],
    summary="Get AI-ranked verified restaurants & cafes along your route",
)
async def get_ai_recommendations(
    priority: Literal["balanced", "food", "quick_stop", "budget"] = Query(default="balanced"),
    cuisine: Optional[str] = Query(default=None),
    price_range: Optional[str] = Query(default=None),
    open_only: bool = Query(default=False),
    max_detour_km: Optional[float] = Query(default=None, ge=0.0),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Restaurant).where(Restaurant.status == "verified")
    if open_only:
        stmt = stmt.where(Restaurant.is_open.is_(True))
    if max_detour_km is not None:
        stmt = stmt.where(Restaurant.off_route_km <= max_detour_km)
    if price_range:
        stmt = stmt.where(Restaurant.price_range == price_range.strip())

    restaurants = list((await db.execute(stmt)).scalars().all())
    ranked = rank_restaurants(
        restaurants,
        priority=priority,
        preferred_cuisine=cuisine,
        preferred_price=price_range,
    )

    return [
        RecommendationItemResponse(
            restaurant=RestaurantOut.model_validate(entry["restaurant"]),
            ai_score=entry["ai_score"],
            rank=entry["rank"],
            is_top_pick=entry["is_top_pick"],
            score_breakdown=RecommendationScoreBreakdown(**entry["score_breakdown"]),
        )
        for entry in ranked
    ]
