import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai_engine import aggregate_restaurant_scores, analyze_review
from app.dependencies import get_db, require_roles
from app.models.booking import Booking
from app.models.restaurant import Restaurant
from app.models.review import Review
from app.models.user import User
from app.schemas.review import (
    AspectSummaryResponse,
    RestaurantReviewsResponse,
    ReviewCreateRequest,
    ReviewResponse,
)

router = APIRouter(tags=["Reviews & AI Sentiment"])


def _serialize_review(review: Review, reviewer_name: Optional[str] = None) -> ReviewResponse:
    now = datetime.now(timezone.utc)
    resolved_name = reviewer_name
    if resolved_name is None:
        user_obj = getattr(review, "user", None)
        resolved_name = getattr(user_obj, "name", None) or "DineGo Traveller"

    raw_absa = getattr(review, "absa_scores", None) or {}
    absa_scores = {
        "food": float(raw_absa.get("food", 0.5)),
        "service": float(raw_absa.get("service", 0.5)),
        "ambience": float(raw_absa.get("ambience", 0.5)),
        "value": float(raw_absa.get("value", 0.5)),
    }

    return ReviewResponse(
        id=review.id,
        restaurant_id=review.restaurant_id,
        user_id=review.user_id,
        booking_id=review.booking_id,
        is_verified_visit=review.booking_id is not None,
        reviewer_name=resolved_name,
        rating=review.rating,
        comment=review.comment,
        absa_scores=absa_scores,
        nrc_score=float(getattr(review, "nrc_score", 0.5) or 0.5),
        liwc_score=float(getattr(review, "liwc_score", 0.5) or 0.5),
        dominant_emotion=str(getattr(review, "dominant_emotion", "neutral") or "neutral"),
        created_at=review.created_at or now,
    )


def _build_restaurant_reviews_response(
    restaurant: Restaurant,
    reviews: List[Review],
) -> RestaurantReviewsResponse:
    summary = AspectSummaryResponse(
        food=float(getattr(restaurant, "ai_absa_food", 0.5) or 0.5),
        service=float(getattr(restaurant, "ai_absa_service", 0.5) or 0.5),
        ambience=float(getattr(restaurant, "ai_absa_ambience", 0.5) or 0.5),
        value=float(getattr(restaurant, "ai_absa_value", 0.5) or 0.5),
        nrc_score=float(getattr(restaurant, "ai_nrc_score", 0.5) or 0.5),
        liwc_score=float(getattr(restaurant, "ai_liwc_score", 0.5) or 0.5),
        dominant_emotion=str(getattr(restaurant, "ai_dominant_emotion", "neutral") or "neutral"),
        rating=float(getattr(restaurant, "rating", 4.5) or 4.5),
        reviews_count=int(getattr(restaurant, "reviews_count", 0) or 0),
    )
    return RestaurantReviewsResponse(
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        summary=summary,
        reviews=[_serialize_review(r) for r in reviews],
    )


@router.post(
    "/reviews",
    response_model=ReviewResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a verified booking review or a walk-in diner review",
)
async def create_review(
    payload: ReviewCreateRequest,
    current_user: User = Depends(require_roles("traveller")),
    db: AsyncSession = Depends(get_db),
):
    analysis = analyze_review(payload.comment, payload.rating)
    now = datetime.now(timezone.utc)
    target_review: Review
    restaurant: Optional[Restaurant] = None

    if payload.booking_id is not None:
        # Case A: Verified visit linked to a completed booking
        booking_stmt = select(Booking).where(Booking.id == payload.booking_id)
        booking = (await db.execute(booking_stmt)).scalar_one_or_none()
        if booking is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Booking not found",
            )

        if booking.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only review your own bookings",
            )

        if booking.status != "completed":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only completed bookings can be reviewed",
            )

        if payload.restaurant_id is not None and payload.restaurant_id != booking.restaurant_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="restaurant_id does not match the booking's restaurant",
            )

        existing_stmt = select(Review).where(Review.booking_id == booking.id)
        existing_review = (await db.execute(existing_stmt)).scalar_one_or_none()
        if existing_review is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A review has already been submitted for this booking",
            )

        target_review = Review(
            restaurant_id=booking.restaurant_id,
            user_id=current_user.id,
            booking_id=booking.id,
            rating=analysis["rating"],
            comment=payload.comment,
            absa_scores=analysis["absa_scores"],
            nrc_score=analysis["nrc_score"],
            liwc_score=analysis["liwc_score"],
            dominant_emotion=analysis["dominant_emotion"],
        )
        db.add(target_review)
        await db.flush()

        rest_stmt = select(Restaurant).where(Restaurant.id == booking.restaurant_id)
        restaurant = (await db.execute(rest_stmt)).scalar_one_or_none()
    else:
        # Case B: Walk-in / general diner review directly on a verified restaurant
        rest_stmt = select(Restaurant).where(
            Restaurant.id == payload.restaurant_id,
            Restaurant.status == "verified",
        )
        restaurant = (await db.execute(rest_stmt)).scalar_one_or_none()
        if restaurant is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Restaurant or cafe not found",
            )

        if restaurant.owner_id == current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Restaurant owners cannot review their own listing.",
            )

        existing_walkin_stmt = select(Review).where(
            Review.restaurant_id == restaurant.id,
            Review.user_id == current_user.id,
            Review.booking_id.is_(None),
        )
        existing_walkin = (await db.execute(existing_walkin_stmt)).scalar_one_or_none()

        if existing_walkin is not None:
            existing_walkin.rating = analysis["rating"]
            existing_walkin.comment = payload.comment
            existing_walkin.absa_scores = analysis["absa_scores"]
            existing_walkin.nrc_score = analysis["nrc_score"]
            existing_walkin.liwc_score = analysis["liwc_score"]
            existing_walkin.dominant_emotion = analysis["dominant_emotion"]
            existing_walkin.created_at = now
            target_review = existing_walkin
        else:
            target_review = Review(
                restaurant_id=restaurant.id,
                user_id=current_user.id,
                booking_id=None,
                rating=analysis["rating"],
                comment=payload.comment,
                absa_scores=analysis["absa_scores"],
                nrc_score=analysis["nrc_score"],
                liwc_score=analysis["liwc_score"],
                dominant_emotion=analysis["dominant_emotion"],
            )
            db.add(target_review)
        await db.flush()

    target_restaurant_id = restaurant.id if restaurant is not None else target_review.restaurant_id
    all_reviews_stmt = select(Review).where(Review.restaurant_id == target_restaurant_id)
    all_reviews = list((await db.execute(all_reviews_stmt)).scalars().all())
    if target_review not in all_reviews:
        all_reviews.append(target_review)

    if restaurant is not None:
        agg = aggregate_restaurant_scores(all_reviews, now=now)
        for field, val in agg.items():
            setattr(restaurant, field, val)

    await db.commit()
    return _serialize_review(target_review, reviewer_name=current_user.name)


@router.get(
    "/restaurants/{restaurant_id}/reviews",
    response_model=RestaurantReviewsResponse,
    summary="Get public verified reviews and AI aspect sentiment breakdown for a restaurant",
)
async def get_restaurant_reviews(
    restaurant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    rest_stmt = select(Restaurant).where(
        Restaurant.id == restaurant_id,
        Restaurant.status == "verified",
    )
    restaurant = (await db.execute(rest_stmt)).scalar_one_or_none()
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Restaurant or cafe not found",
        )

    reviews_stmt = (
        select(Review)
        .options(selectinload(Review.user))
        .where(Review.restaurant_id == restaurant_id)
        .order_by(Review.created_at.desc())
    )
    reviews = list((await db.execute(reviews_stmt)).scalars().all())
    return _build_restaurant_reviews_response(restaurant, reviews)


@router.get(
    "/owner/reviews",
    response_model=RestaurantReviewsResponse,
    summary="Get reviews and AI sentiment insights for an owner's restaurant",
)
async def get_owner_reviews(
    restaurant_id: Optional[uuid.UUID] = Query(default=None),
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    if restaurant_id is not None:
        rest_stmt = select(Restaurant).where(Restaurant.id == restaurant_id)
        restaurant = (await db.execute(rest_stmt)).scalar_one_or_none()
        if restaurant is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Restaurant or cafe not found",
            )
        if current_user.role != "admin" and restaurant.owner_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not own this restaurant or cafe",
            )
    else:
        rest_stmt = select(Restaurant)
        if current_user.role != "admin":
            rest_stmt = rest_stmt.where(Restaurant.owner_id == current_user.id)
        rest_stmt = rest_stmt.order_by(Restaurant.created_at.desc())
        restaurant = (await db.execute(rest_stmt)).scalars().first()
        if restaurant is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No restaurant found for this partner account",
            )

    reviews_stmt = (
        select(Review)
        .options(selectinload(Review.user))
        .where(Review.restaurant_id == restaurant.id)
        .order_by(Review.created_at.desc())
    )
    reviews = list((await db.execute(reviews_stmt)).scalars().all())
    return _build_restaurant_reviews_response(restaurant, reviews)
