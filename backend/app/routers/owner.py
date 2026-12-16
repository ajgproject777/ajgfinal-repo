import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import hash_password
from app.dependencies import get_db, require_roles
from app.models.booking import Booking
from app.models.menu_item import MenuItem
from app.models.parking_slot import ParkingSlot
from app.models.restaurant import Restaurant
from app.models.user import User
from app.models.verification import RestaurantVerification
from app.routers.parking import build_parking_summary
from app.schemas.auth import MessageResponse
from app.schemas.booking import BookingItemOut
from app.schemas.owner import (
    MenuItemCreateRequest,
    MenuItemUpdateRequest,
    OwnerBookingCustomerSummary,
    OwnerBookingOut,
    OwnerBookingStatusActionRequest,
    OwnerOrderStatusUpdateRequest,
    OwnerRestaurantOut,
    OwnerRestaurantUpdateRequest,
    VerificationOut,
)
from app.schemas.parking import (
    RestaurantParkingSummaryResponse,
    SecurityStaffCreateRequest,
    SecurityStaffResponse,
)
from app.schemas.restaurant import MenuItemOut
from app.services.parking_service import (
    apply_booking_lifecycle_to_slot,
    reconcile_restaurant_parking,
)

router = APIRouter(prefix="/owner", tags=["Restaurant Owner"])

_ALLOWED_ORDER_TRANSITIONS: Dict[str, Set[str]] = {
    "received": {"preparing", "cancelled"},
    "preparing": {"ready", "cancelled"},
    "ready": {"completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
}


def _assert_restaurant_ownership(restaurant: Restaurant, current_user: User) -> None:
    if current_user.role != "admin" and restaurant.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this restaurant or cafe",
        )


async def _get_owned_restaurant(
    restaurant_id: uuid.UUID,
    current_user: User,
    db: AsyncSession,
) -> Restaurant:
    stmt = select(Restaurant).where(Restaurant.id == restaurant_id)
    restaurant = (await db.execute(stmt)).scalar_one_or_none()
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Restaurant or cafe not found",
        )
    _assert_restaurant_ownership(restaurant, current_user)
    return restaurant


def _serialize_owner_booking(booking: Booking) -> OwnerBookingOut:
    now = datetime.now(timezone.utc)
    return OwnerBookingOut(
        id=booking.id,
        booking_ref=booking.booking_ref,
        restaurant_id=booking.restaurant_id,
        restaurant_name=booking.restaurant.name if booking.restaurant else "",
        customer=OwnerBookingCustomerSummary.model_validate(booking.user),
        booking_date=booking.booking_date,
        booking_time=booking.booking_time,
        guests=booking.guests,
        notes=booking.notes,
        status=booking.status,
        rejection_reason=booking.rejection_reason,
        order_status=booking.order_status,
        total_amount=booking.total_amount,
        items=[BookingItemOut.model_validate(item) for item in booking.items],
        created_at=booking.created_at or now,
        updated_at=booking.updated_at or now,
    )


@router.get(
    "/restaurants",
    response_model=List[OwnerRestaurantOut],
    summary="List restaurants and cafes owned by the current partner",
)
async def list_owner_restaurants(
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Restaurant)
    if current_user.role != "admin":
        stmt = stmt.where(Restaurant.owner_id == current_user.id)
    stmt = stmt.order_by(Restaurant.created_at.desc())
    restaurants = list((await db.execute(stmt)).scalars().all())

    results: List[OwnerRestaurantOut] = []
    for rest in restaurants:
        verif_stmt = (
            select(RestaurantVerification)
            .where(RestaurantVerification.restaurant_id == rest.id)
            .order_by(RestaurantVerification.created_at.desc())
        )
        verifications = list((await db.execute(verif_stmt)).scalars().all())
        latest = verifications[0] if verifications else None

        rest_dict = {
            "id": rest.id,
            "owner_id": rest.owner_id,
            "name": rest.name,
            "tagline": rest.tagline,
            "description": rest.description,
            "cuisine": rest.cuisine,
            "price_range": rest.price_range or "₹₹",
            "rating": rest.rating if rest.rating is not None else 4.5,
            "reviews_count": rest.reviews_count if rest.reviews_count is not None else 0,
            "address": rest.address,
            "city": rest.city,
            "latitude": rest.latitude,
            "longitude": rest.longitude,
            "phone": rest.phone,
            "contact_email": rest.contact_email,
            "opening_hours": rest.opening_hours,
            "image_uri": rest.image_uri,
            "off_route_km": rest.off_route_km if rest.off_route_km is not None else 0.0,
            "detour_minutes": rest.detour_minutes if rest.detour_minutes is not None else 0,
            "amenities": rest.amenities if rest.amenities is not None else [],
            "is_open": rest.is_open if rest.is_open is not None else True,
            "status": rest.status,
            "latest_verification": (
                VerificationOut.model_validate(latest) if latest else None
            ),
        }
        results.append(OwnerRestaurantOut(**rest_dict))

    return results


@router.patch(
    "/restaurants/{restaurant_id}",
    response_model=OwnerRestaurantOut,
    summary="Update owned restaurant or cafe profile",
)
async def update_owner_restaurant(
    restaurant_id: uuid.UUID,
    data: OwnerRestaurantUpdateRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    restaurant = await _get_owned_restaurant(restaurant_id, current_user, db)

    if data.is_open is True and restaurant.status != "verified":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your restaurant must be approved by an Admin before going live.",
        )

    updatable_fields = {
        "name",
        "tagline",
        "description",
        "address",
        "city",
        "phone",
        "contact_email",
        "cuisine",
        "opening_hours",
        "price_range",
        "amenities",
        "is_open",
    }
    for field in updatable_fields:
        if field in data.model_fields_set:
            val = getattr(data, field)
            if isinstance(val, str):
                val = val.strip()
            setattr(restaurant, field, val)

    await db.commit()
    return OwnerRestaurantOut(
        id=restaurant.id,
        owner_id=restaurant.owner_id,
        name=restaurant.name,
        tagline=restaurant.tagline,
        description=restaurant.description,
        cuisine=restaurant.cuisine,
        price_range=restaurant.price_range or "₹₹",
        rating=restaurant.rating if restaurant.rating is not None else 4.5,
        reviews_count=restaurant.reviews_count if restaurant.reviews_count is not None else 0,
        address=restaurant.address,
        city=restaurant.city,
        latitude=restaurant.latitude,
        longitude=restaurant.longitude,
        phone=restaurant.phone,
        contact_email=restaurant.contact_email,
        opening_hours=restaurant.opening_hours,
        image_uri=restaurant.image_uri,
        off_route_km=restaurant.off_route_km if restaurant.off_route_km is not None else 0.0,
        detour_minutes=restaurant.detour_minutes if restaurant.detour_minutes is not None else 0,
        amenities=restaurant.amenities if restaurant.amenities is not None else [],
        is_open=restaurant.is_open if restaurant.is_open is not None else True,
        status=restaurant.status,
        latest_verification=None,
    )


@router.get(
    "/restaurants/{restaurant_id}/verification",
    response_model=List[VerificationOut],
    summary="Get KYC / FSSAI verification records for an owned restaurant",
)
async def get_owner_restaurant_verifications(
    restaurant_id: uuid.UUID,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    await _get_owned_restaurant(restaurant_id, current_user, db)
    stmt = (
        select(RestaurantVerification)
        .where(RestaurantVerification.restaurant_id == restaurant_id)
        .order_by(RestaurantVerification.created_at.desc())
    )
    records = list((await db.execute(stmt)).scalars().all())
    return [VerificationOut.model_validate(r) for r in records]


@router.get(
    "/bookings",
    response_model=List[OwnerBookingOut],
    summary="List bookings across the owner's restaurants",
)
async def list_owner_bookings(
    restaurant_id: Optional[uuid.UUID] = Query(default=None),
    booking_status: Optional[str] = Query(default=None, alias="status"),
    has_preorder: Optional[bool] = Query(default=None),
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    if restaurant_id is not None:
        await _get_owned_restaurant(restaurant_id, current_user, db)

    stmt = (
        select(Booking)
        .join(Restaurant, Booking.restaurant_id == Restaurant.id)
        .options(
            selectinload(Booking.restaurant),
            selectinload(Booking.user),
            selectinload(Booking.items),
        )
    )

    if current_user.role != "admin":
        stmt = stmt.where(Restaurant.owner_id == current_user.id)

    if restaurant_id is not None:
        stmt = stmt.where(Booking.restaurant_id == restaurant_id)

    if booking_status is not None:
        stmt = stmt.where(Booking.status == booking_status)

    if has_preorder is True:
        stmt = stmt.where(Booking.order_status.is_not(None))
    elif has_preorder is False:
        stmt = stmt.where(Booking.order_status.is_(None))

    stmt = stmt.order_by(Booking.created_at.desc())
    bookings = list((await db.execute(stmt)).scalars().all())
    return [_serialize_owner_booking(b) for b in bookings]


@router.patch(
    "/bookings/{booking_id}/status",
    response_model=OwnerBookingOut,
    summary="Transition booking status (confirm, reject, complete, cancel)",
)
async def update_owner_booking_status(
    booking_id: uuid.UUID,
    data: OwnerBookingStatusActionRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Booking)
        .options(
            selectinload(Booking.restaurant),
            selectinload(Booking.user),
            selectinload(Booking.items),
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

    _assert_restaurant_ownership(booking.restaurant, current_user)

    action = data.action
    current_status = booking.status

    now_utc = datetime.now(timezone.utc)
    linked_slot = getattr(booking, "parking_slot", None)

    if action == "confirm":
        if current_status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot confirm booking in status '{current_status}'",
            )
        booking.status = "confirmed"
    elif action == "reject":
        if current_status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot reject booking in status '{current_status}'",
            )
        booking.status = "rejected"
        if data.rejection_reason and data.rejection_reason.strip():
            booking.rejection_reason = data.rejection_reason.strip()
        if booking.order_status is not None:
            booking.order_status = "cancelled"
        apply_booking_lifecycle_to_slot(linked_slot, immediate=True, now=now_utc)
    elif action == "complete":
        if current_status != "confirmed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot complete booking in status '{current_status}'",
            )
        booking.status = "completed"
        apply_booking_lifecycle_to_slot(linked_slot, immediate=False, now=now_utc)
    elif action == "cancel":
        if current_status not in ("pending", "confirmed"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot cancel booking in status '{current_status}'",
            )
        booking.status = "cancelled"
        if booking.order_status is not None:
            booking.order_status = "cancelled"
        apply_booking_lifecycle_to_slot(linked_slot, immediate=True, now=now_utc)

    booking.updated_at = now_utc
    await db.commit()
    return _serialize_owner_booking(booking)


@router.patch(
    "/bookings/{booking_id}/order-status",
    response_model=OwnerBookingOut,
    summary="Advance or cancel pre-order kitchen status",
)
async def update_owner_order_status(
    booking_id: uuid.UUID,
    data: OwnerOrderStatusUpdateRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Booking)
        .options(
            selectinload(Booking.restaurant),
            selectinload(Booking.user),
            selectinload(Booking.items),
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

    _assert_restaurant_ownership(booking.restaurant, current_user)

    if booking.order_status is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This booking has no pre-order items",
        )

    if booking.status in ("rejected", "cancelled") and data.order_status != "cancelled":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot advance pre-order for a '{booking.status}' booking",
        )

    allowed_next = _ALLOWED_ORDER_TRANSITIONS.get(booking.order_status, set())
    if data.order_status not in allowed_next:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Invalid order status transition from '{booking.order_status}' to '{data.order_status}'",
        )

    booking.order_status = data.order_status
    booking.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return _serialize_owner_booking(booking)


@router.get(
    "/restaurants/{restaurant_id}/menu",
    response_model=List[MenuItemOut],
    summary="List all menu items for an owned restaurant",
)
async def list_owner_menu(
    restaurant_id: uuid.UUID,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    await _get_owned_restaurant(restaurant_id, current_user, db)
    stmt = (
        select(MenuItem)
        .where(MenuItem.restaurant_id == restaurant_id)
        .order_by(MenuItem.category.asc(), MenuItem.name.asc())
    )
    return list((await db.execute(stmt)).scalars().all())


@router.post(
    "/restaurants/{restaurant_id}/menu",
    response_model=MenuItemOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new menu item for an owned restaurant",
)
async def create_owner_menu_item(
    restaurant_id: uuid.UUID,
    data: MenuItemCreateRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    await _get_owned_restaurant(restaurant_id, current_user, db)
    item = MenuItem(
        restaurant_id=restaurant_id,
        name=data.name,
        description=data.description.strip() if data.description else None,
        price=data.price,
        category=data.category,
        is_veg=data.is_veg,
        is_available=data.is_available,
        image_uri=data.image_uri.strip() if data.image_uri else None,
        prep_time_minutes=data.prep_time_minutes,
    )
    db.add(item)
    await db.flush()
    await db.commit()
    return item


@router.patch(
    "/menu/{item_id}",
    response_model=MenuItemOut,
    summary="Update an existing menu item owned by the partner",
)
async def update_owner_menu_item(
    item_id: uuid.UUID,
    data: MenuItemUpdateRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(MenuItem)
        .options(selectinload(MenuItem.restaurant))
        .where(MenuItem.id == item_id)
    )
    item = (await db.execute(stmt)).scalar_one_or_none()
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Menu item not found",
        )

    _assert_restaurant_ownership(item.restaurant, current_user)

    for field in (
        "name",
        "description",
        "price",
        "category",
        "is_veg",
        "is_available",
        "image_uri",
        "prep_time_minutes",
    ):
        if field in data.model_fields_set:
            val = getattr(data, field)
            if isinstance(val, str):
                val = val.strip()
            setattr(item, field, val)

    await db.commit()
    return item


@router.delete(
    "/menu/{item_id}",
    response_model=MessageResponse,
    summary="Delete a menu item owned by the partner",
)
async def delete_owner_menu_item(
    item_id: uuid.UUID,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(MenuItem)
        .options(selectinload(MenuItem.restaurant))
        .where(MenuItem.id == item_id)
    )
    item = (await db.execute(stmt)).scalar_one_or_none()
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Menu item not found",
        )

    _assert_restaurant_ownership(item.restaurant, current_user)
    await db.delete(item)
    await db.commit()
    return MessageResponse(message="Menu item deleted successfully")


@router.get(
    "/parking",
    response_model=RestaurantParkingSummaryResponse,
    summary="Get live parking slot summary for an owned restaurant",
)
async def get_owner_parking(
    restaurant_id: Optional[uuid.UUID] = Query(default=None),
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    if restaurant_id is not None:
        restaurant = await _get_owned_restaurant(restaurant_id, current_user, db)
    else:
        stmt = select(Restaurant)
        if current_user.role != "admin":
            stmt = stmt.where(Restaurant.owner_id == current_user.id)
        stmt = stmt.order_by(Restaurant.created_at.desc())
        restaurant = (await db.execute(stmt)).scalars().first()
        if restaurant is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No restaurant found for this partner account",
            )

    reconciled = await reconcile_restaurant_parking(db, restaurant.id)
    slots_stmt = (
        select(ParkingSlot)
        .options(selectinload(ParkingSlot.booking))
        .where(ParkingSlot.restaurant_id == restaurant.id)
    )
    slots = list((await db.execute(slots_stmt)).scalars().all())
    if reconciled:
        await db.commit()

    return build_parking_summary(
        restaurant.id,
        slots,
        restaurant_name=restaurant.name,
        include_booking_ref=True,
    )


@router.get(
    "/staff",
    response_model=List[SecurityStaffResponse],
    summary="List security staff accounts assigned to the owner's restaurants",
)
async def list_owner_security_staff(
    restaurant_id: Optional[uuid.UUID] = Query(default=None),
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    if restaurant_id is not None:
        await _get_owned_restaurant(restaurant_id, current_user, db)
        rest_stmt = select(Restaurant).where(Restaurant.id == restaurant_id)
    else:
        rest_stmt = select(Restaurant)
        if current_user.role != "admin":
            rest_stmt = rest_stmt.where(Restaurant.owner_id == current_user.id)

    owned_restaurants = list((await db.execute(rest_stmt)).scalars().all())
    if not owned_restaurants:
        return []

    rest_by_id = {r.id: r.name for r in owned_restaurants}
    staff_stmt = (
        select(User)
        .where(
            User.role == "security",
            User.assigned_restaurant_id.in_(list(rest_by_id.keys())),
        )
        .order_by(User.created_at.desc())
    )
    staff_users = list((await db.execute(staff_stmt)).scalars().all())
    return [
        SecurityStaffResponse(
            id=u.id,
            name=u.name,
            email=u.email,
            role=u.role,
            assigned_restaurant_id=u.assigned_restaurant_id,
            restaurant_name=rest_by_id.get(u.assigned_restaurant_id)
            if u.assigned_restaurant_id
            else None,
            created_at=u.created_at,
        )
        for u in staff_users
    ]


@router.post(
    "/staff",
    response_model=SecurityStaffResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a gate security staff login assigned to a verified owned restaurant",
)
async def create_owner_security_staff(
    payload: SecurityStaffCreateRequest,
    current_user: User = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
):
    restaurant = await _get_owned_restaurant(payload.restaurant_id, current_user, db)
    if restaurant.status != "verified":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your restaurant must be approved by an Admin before provisioning security staff.",
        )

    normalized_email = payload.email.lower().strip()
    existing = (
        await db.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists",
        )

    staff_user = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        name=payload.name.strip(),
        role="security",
        is_active=True,
        assigned_restaurant_id=restaurant.id,
    )
    db.add(staff_user)
    await db.flush()
    await db.commit()

    return SecurityStaffResponse(
        id=staff_user.id,
        name=staff_user.name,
        email=staff_user.email,
        role=staff_user.role,
        assigned_restaurant_id=staff_user.assigned_restaurant_id,
        restaurant_name=restaurant.name,
        created_at=staff_user.created_at,
    )
