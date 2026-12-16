import secrets
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import inspect as sa_inspect, select
from sqlalchemy.exc import NoInspectionAvailable
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.dependencies import get_current_user, get_db
from app.models.booking import Booking
from app.models.booking_item import BookingItem
from app.models.menu_item import MenuItem
from app.models.restaurant import Restaurant
from app.models.user import User
from app.schemas.booking import (
    BookingCreateRequest,
    BookingItemOut,
    BookingOut,
    BookingRestaurantSummary,
)
from app.services.parking_service import apply_booking_lifecycle_to_slot

router = APIRouter(prefix="/bookings", tags=["Bookings"])


async def _generate_unique_booking_ref(db: AsyncSession) -> str:
    year = datetime.now(timezone.utc).year
    for _ in range(5):
        digits = 1000 + secrets.randbelow(9000)
        candidate = f"DG-{year}-{digits}"
        existing = (
            await db.execute(select(Booking.id).where(Booking.booking_ref == candidate))
        ).scalar_one_or_none()
        if existing is None:
            return candidate
    suffix = secrets.token_hex(3).upper()
    return f"DG-{year}-{suffix}"


def _serialize_booking(
    booking: Booking,
    restaurant: Restaurant,
    items: List[BookingItem],
    *,
    has_review: Optional[bool] = None,
    parking_slot_code: Optional[str] = None,
) -> BookingOut:
    now = datetime.now(timezone.utc)
    if has_review is None:
        try:
            state = sa_inspect(booking)
            if "review" in state.unloaded:
                resolved_has_review = False
            else:
                resolved_has_review = booking.review is not None
        except NoInspectionAvailable:
            resolved_has_review = getattr(booking, "review", None) is not None
    else:
        resolved_has_review = has_review

    if parking_slot_code is not None:
        resolved_slot_code: Optional[str] = parking_slot_code
    else:
        try:
            state = sa_inspect(booking)
            if "parking_slot" in state.unloaded:
                slot_obj = None
            else:
                slot_obj = booking.parking_slot
        except NoInspectionAvailable:
            slot_obj = getattr(booking, "parking_slot", None)
        resolved_slot_code = getattr(slot_obj, "slot_code", None) if slot_obj else None

    return BookingOut(
        id=booking.id,
        booking_ref=booking.booking_ref,
        user_id=booking.user_id,
        restaurant_id=booking.restaurant_id,
        restaurant=BookingRestaurantSummary.model_validate(restaurant),
        booking_date=booking.booking_date,
        booking_time=booking.booking_time,
        guests=booking.guests,
        notes=booking.notes,
        status=booking.status,
        rejection_reason=booking.rejection_reason,
        order_status=booking.order_status,
        total_amount=booking.total_amount,
        has_review=resolved_has_review,
        parking_slot_code=resolved_slot_code,
        items=[BookingItemOut.model_validate(item) for item in items],
        created_at=booking.created_at or now,
        updated_at=booking.updated_at or now,
    )


@router.post(
    "",
    response_model=BookingOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a table booking with optional meal pre-orders",
)
async def create_booking(
    data: BookingCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rest_stmt = select(Restaurant).where(
        Restaurant.id == data.restaurant_id,
        Restaurant.status == "verified",
    )
    restaurant = (await db.execute(rest_stmt)).scalar_one_or_none()
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Restaurant or cafe not found",
        )
    if not restaurant.is_open:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Restaurant or cafe is currently closed for bookings",
        )

    # Merge duplicate menu_item_id quantities if provided
    merged_quantities: Dict[uuid.UUID, int] = {}
    for item_in in data.items:
        merged_quantities[item_in.menu_item_id] = (
            merged_quantities.get(item_in.menu_item_id, 0) + item_in.quantity
        )

    booking_items: List[BookingItem] = []
    total_amount = 0

    for menu_item_id, quantity in merged_quantities.items():
        menu_stmt = select(MenuItem).where(
            MenuItem.id == menu_item_id,
            MenuItem.restaurant_id == restaurant.id,
        )
        menu_item = (await db.execute(menu_stmt)).scalar_one_or_none()
        if menu_item is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Menu item {menu_item_id} does not belong to this restaurant",
            )
        if not menu_item.is_available:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Menu item '{menu_item.name}' is currently unavailable",
            )

        total_amount += menu_item.price * quantity
        booking_items.append(
            BookingItem(
                menu_item_id=menu_item.id,
                item_name=menu_item.name,
                unit_price=menu_item.price,
                quantity=quantity,
            )
        )

    booking_ref = await _generate_unique_booking_ref(db)
    now = datetime.now(timezone.utc)
    new_booking = Booking(
        booking_ref=booking_ref,
        user_id=current_user.id,
        restaurant_id=restaurant.id,
        booking_date=data.booking_date,
        booking_time=data.booking_time,
        guests=data.guests,
        notes=data.notes.strip() if data.notes and data.notes.strip() else None,
        status="pending",
        order_status="received" if booking_items else None,
        total_amount=total_amount,
        updated_at=now,
    )
    db.add(new_booking)
    await db.flush()

    for bi in booking_items:
        bi.booking_id = new_booking.id
        db.add(bi)
    await db.flush()
    await db.commit()

    return _serialize_booking(new_booking, restaurant, booking_items, has_review=False)


@router.get(
    "/me",
    response_model=List[BookingOut],
    summary="List current authenticated user's bookings",
)
async def list_my_bookings(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Booking)
        .options(
            selectinload(Booking.restaurant),
            selectinload(Booking.items),
            selectinload(Booking.review),
            selectinload(Booking.parking_slot),
        )
        .where(Booking.user_id == current_user.id)
        .order_by(Booking.created_at.desc())
    )
    bookings = list((await db.execute(stmt)).scalars().all())
    return [
        _serialize_booking(b, b.restaurant, list(b.items))
        for b in bookings
    ]


@router.get(
    "/{booking_id}",
    response_model=BookingOut,
    summary="Get booking details (traveller or restaurant owner)",
)
async def get_booking(
    booking_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Booking)
        .options(
            selectinload(Booking.restaurant),
            selectinload(Booking.items),
            selectinload(Booking.review),
            selectinload(Booking.parking_slot),
        )
        .where(Booking.id == booking_id)
    )
    booking = (await db.execute(stmt)).scalar_one_or_none()
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )

    is_booking_owner = booking.user_id == current_user.id
    is_restaurant_owner = (
        booking.restaurant is not None
        and booking.restaurant.owner_id == current_user.id
    )
    if not (is_booking_owner or is_restaurant_owner or current_user.role == "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to view this booking",
        )

    return _serialize_booking(booking, booking.restaurant, list(booking.items))


@router.patch(
    "/{booking_id}/cancel",
    response_model=BookingOut,
    summary="Cancel your pending or confirmed booking",
)
async def cancel_my_booking(
    booking_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Booking)
        .options(
            selectinload(Booking.restaurant),
            selectinload(Booking.items),
            selectinload(Booking.review),
            selectinload(Booking.parking_slot),
        )
        .where(Booking.id == booking_id)
    )
    booking = (await db.execute(stmt)).scalar_one_or_none()
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )

    if booking.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to cancel this booking",
        )

    if booking.status not in ("pending", "confirmed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel booking with status '{booking.status}'",
        )

    now_utc = datetime.now(timezone.utc)
    booking.status = "cancelled"
    if booking.order_status is not None:
        booking.order_status = "cancelled"
    booking.updated_at = now_utc

    linked_slot = getattr(booking, "parking_slot", None)
    apply_booking_lifecycle_to_slot(linked_slot, immediate=True, now=now_utc)

    await db.commit()
    return _serialize_booking(booking, booking.restaurant, list(booking.items), parking_slot_code=None)
