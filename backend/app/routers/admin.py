import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.dependencies import get_db, require_roles
from app.models.booking import Booking
from app.models.restaurant import Restaurant
from app.models.user import User
from app.models.verification import RestaurantVerification
from app.schemas.admin import (
    AdminPlatformStats,
    AdminRestaurantItem,
    AdminRestaurantStatusRequest,
    AdminReviewRequest,
    AdminVerificationItem,
)

router = APIRouter(prefix="/admin", tags=["Platform Admin"])

_ALLOWED_VERIFICATION_FILTERS = {"pending", "approved", "rejected", "all"}
_ALLOWED_RESTAURANT_FILTERS = {"verified", "pending_verification", "rejected", "suspended", "all"}


def _serialize_verification_item(
    verification: RestaurantVerification,
    restaurant: Restaurant,
    owner: User,
) -> AdminVerificationItem:
    now = datetime.now(timezone.utc)
    return AdminVerificationItem(
        id=verification.id,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        restaurant_city=restaurant.city,
        restaurant_cuisine=restaurant.cuisine,
        owner_name=owner.name,
        owner_email=owner.email,
        document_type=verification.document_type,
        document_url=verification.document_url,
        license_number=verification.license_number,
        submitted_notes=verification.submitted_notes,
        status=verification.status,
        reviewed_at=verification.reviewed_at,
        admin_notes=verification.admin_notes,
        rejection_reason=verification.rejection_reason,
        created_at=verification.created_at or now,
    )


def _serialize_admin_restaurant(
    restaurant: Restaurant,
    owner: Optional[User],
    latest_verification_status: Optional[str] = None,
) -> AdminRestaurantItem:
    now = datetime.now(timezone.utc)
    return AdminRestaurantItem(
        id=restaurant.id,
        name=restaurant.name,
        city=restaurant.city,
        cuisine=restaurant.cuisine,
        address=restaurant.address,
        phone=restaurant.phone,
        contact_email=restaurant.contact_email,
        status=restaurant.status,
        is_open=restaurant.is_open,
        owner_id=restaurant.owner_id,
        owner_name=owner.name if owner else "Unknown",
        owner_email=owner.email if owner else "",
        latest_verification_status=latest_verification_status,
        created_at=restaurant.created_at or now,
    )


@router.get(
    "/stats",
    response_model=AdminPlatformStats,
    summary="Get platform-wide user, restaurant, verification, and booking counts",
)
async def get_platform_stats(
    current_user: User = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
):
    del current_user  # RBAC enforced by dependency
    total_users = (await db.execute(select(func.count()).select_from(User))).scalar_one()
    total_restaurants = (
        await db.execute(select(func.count()).select_from(Restaurant))
    ).scalar_one()
    verified_restaurants = (
        await db.execute(
            select(func.count())
            .select_from(Restaurant)
            .where(Restaurant.status == "verified")
        )
    ).scalar_one()
    pending_verifications = (
        await db.execute(
            select(func.count())
            .select_from(RestaurantVerification)
            .where(RestaurantVerification.status == "pending")
        )
    ).scalar_one()
    total_bookings = (
        await db.execute(select(func.count()).select_from(Booking))
    ).scalar_one()

    return AdminPlatformStats(
        total_users=int(total_users or 0),
        total_restaurants=int(total_restaurants or 0),
        verified_restaurants=int(verified_restaurants or 0),
        pending_verifications=int(pending_verifications or 0),
        total_bookings=int(total_bookings or 0),
    )


@router.get(
    "/verifications",
    response_model=List[AdminVerificationItem],
    summary="List partner KYC / FSSAI verification submissions",
)
async def list_verifications(
    status_filter: str = Query(default="pending", alias="status"),
    current_user: User = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
):
    del current_user
    normalized = status_filter.lower().strip()
    if normalized not in _ALLOWED_VERIFICATION_FILTERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid status filter. Use 'pending', 'approved', 'rejected', or 'all'.",
        )

    stmt = (
        select(RestaurantVerification, Restaurant, User)
        .join(Restaurant, RestaurantVerification.restaurant_id == Restaurant.id)
        .join(User, Restaurant.owner_id == User.id)
    )
    if normalized != "all":
        stmt = stmt.where(RestaurantVerification.status == normalized)
    stmt = stmt.order_by(RestaurantVerification.created_at.desc())

    rows = (await db.execute(stmt)).all()
    return [
        _serialize_verification_item(verification, restaurant, owner)
        for verification, restaurant, owner in rows
    ]


@router.patch(
    "/verifications/{verification_id}",
    response_model=AdminVerificationItem,
    summary="Approve or reject a partner KYC / FSSAI verification request",
)
async def review_verification(
    verification_id: uuid.UUID,
    payload: AdminReviewRequest,
    current_user: User = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(RestaurantVerification, Restaurant, User)
        .join(Restaurant, RestaurantVerification.restaurant_id == Restaurant.id)
        .join(User, Restaurant.owner_id == User.id)
        .where(RestaurantVerification.id == verification_id)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification record not found",
        )

    verification, restaurant, owner = row
    if verification.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Verification has already been reviewed with status '{verification.status}'",
        )

    now = datetime.now(timezone.utc)
    verification.reviewed_by = current_user.id
    verification.reviewed_at = now
    verification.admin_notes = payload.admin_notes

    if payload.action == "approve":
        verification.status = "approved"
        verification.rejection_reason = None
        restaurant.status = "verified"
        restaurant.is_open = True
    else:
        verification.status = "rejected"
        verification.rejection_reason = payload.rejection_reason
        restaurant.status = "rejected"

    await db.commit()
    return _serialize_verification_item(verification, restaurant, owner)


@router.get(
    "/restaurants",
    response_model=List[AdminRestaurantItem],
    summary="List all registered restaurants and cafes across the platform",
)
async def list_all_restaurants(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: User = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
):
    del current_user
    stmt = select(Restaurant).options(selectinload(Restaurant.owner))

    if status_filter:
        normalized = status_filter.lower().strip()
        if normalized not in _ALLOWED_RESTAURANT_FILTERS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid status filter.",
            )
        if normalized != "all":
            stmt = stmt.where(Restaurant.status == normalized)

    stmt = stmt.order_by(Restaurant.created_at.desc())
    restaurants = list((await db.execute(stmt)).scalars().all())

    latest_verif_by_restaurant: Dict[uuid.UUID, str] = {}
    if restaurants:
        rest_ids = [r.id for r in restaurants]
        verif_stmt = (
            select(RestaurantVerification)
            .where(RestaurantVerification.restaurant_id.in_(rest_ids))
            .order_by(RestaurantVerification.created_at.desc())
        )
        verifs = list((await db.execute(verif_stmt)).scalars().all())
        for v in verifs:
            if v.restaurant_id not in latest_verif_by_restaurant:
                latest_verif_by_restaurant[v.restaurant_id] = v.status

    return [
        _serialize_admin_restaurant(
            r,
            r.owner,
            latest_verif_by_restaurant.get(r.id),
        )
        for r in restaurants
    ]


@router.patch(
    "/restaurants/{restaurant_id}/status",
    response_model=AdminRestaurantItem,
    summary="Update a restaurant's platform status (verified, suspended, rejected, pending_verification)",
)
async def update_restaurant_status(
    restaurant_id: uuid.UUID,
    payload: AdminRestaurantStatusRequest,
    current_user: User = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
):
    del current_user
    stmt = (
        select(Restaurant)
        .options(selectinload(Restaurant.owner))
        .where(Restaurant.id == restaurant_id)
    )
    restaurant = (await db.execute(stmt)).scalar_one_or_none()
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Restaurant or cafe not found",
        )

    restaurant.status = payload.status
    await db.commit()
    return _serialize_admin_restaurant(restaurant, restaurant.owner)
