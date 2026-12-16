import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.dependencies import get_db, require_roles
from app.models.booking import Booking
from app.models.parking_slot import ParkingSlot
from app.models.restaurant import Restaurant
from app.models.user import User
from app.schemas.parking import (
    ParkingReserveRequest,
    ParkingSlotResponse,
    RestaurantParkingSummaryResponse,
    SecuritySlotUpdateRequest,
)
from app.services.parking_service import (
    compute_parking_window,
    parse_booking_arrival,
    reconcile_restaurant_parking,
)

router = APIRouter(tags=["Parking & Gate Security"])


def serialize_parking_slot(
    slot: ParkingSlot,
    *,
    include_booking_ref: bool = False,
) -> ParkingSlotResponse:
    now = datetime.now(timezone.utc)
    booking_ref: Optional[str] = None
    if include_booking_ref:
        booking_obj = getattr(slot, "booking", None)
        booking_ref = getattr(booking_obj, "booking_ref", None)

    return ParkingSlotResponse(
        id=slot.id,
        slot_code=slot.slot_code,
        status=slot.status,
        booking_id=slot.booking_id if include_booking_ref else None,
        booking_ref=booking_ref,
        reserved_at=slot.reserved_at,
        release_after=slot.release_after,
        updated_at=slot.updated_at or now,
    )


def build_parking_summary(
    restaurant_id: uuid.UUID,
    slots: List[ParkingSlot],
    *,
    restaurant_name: Optional[str] = None,
    include_booking_ref: bool = False,
) -> RestaurantParkingSummaryResponse:
    ordered = sorted(
        slots,
        key=lambda s: (
            int(s.slot_code[1:]) if s.slot_code.startswith("P") and s.slot_code[1:].isdigit() else 999,
            s.slot_code,
        ),
    )
    vacant = sum(1 for s in ordered if s.status == "vacant")
    reserved = sum(1 for s in ordered if s.status == "reserved")
    occupied = sum(1 for s in ordered if s.status == "occupied")

    return RestaurantParkingSummaryResponse(
        restaurant_id=restaurant_id,
        restaurant_name=restaurant_name,
        total_slots=len(ordered),
        vacant_slots=vacant,
        reserved_slots=reserved,
        occupied_slots=occupied,
        slots=[
            serialize_parking_slot(s, include_booking_ref=include_booking_ref)
            for s in ordered
        ],
    )


@router.get(
    "/restaurants/{restaurant_id}/parking",
    response_model=RestaurantParkingSummaryResponse,
    summary="Get live public parking slot counts for a verified restaurant",
)
async def get_restaurant_parking(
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

    reconciled = await reconcile_restaurant_parking(db, restaurant.id)
    slots_stmt = select(ParkingSlot).where(ParkingSlot.restaurant_id == restaurant.id)
    slots = list((await db.execute(slots_stmt)).scalars().all())
    if reconciled:
        await db.commit()

    return build_parking_summary(
        restaurant.id,
        slots,
        restaurant_name=restaurant.name,
        include_booking_ref=False,
    )


@router.post(
    "/bookings/{booking_id}/parking/reserve",
    response_model=ParkingSlotResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Reserve a parking slot for a confirmed booking within the dynamic eligibility window",
)
async def reserve_booking_parking(
    booking_id: uuid.UUID,
    payload: Optional[ParkingReserveRequest] = Body(default=None),
    current_user: User = Depends(require_roles("traveller")),
    db: AsyncSession = Depends(get_db),
):
    booking_stmt = select(Booking).where(Booking.id == booking_id)
    booking = (await db.execute(booking_stmt)).scalar_one_or_none()
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )

    if booking.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only reserve parking for your own bookings",
        )

    if booking.status != "confirmed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Parking can only be reserved once your table booking is confirmed.",
        )

    now_utc = datetime.now(timezone.utc)
    await reconcile_restaurant_parking(db, booking.restaurant_id, now=now_utc)

    existing_slot_stmt = select(ParkingSlot).where(ParkingSlot.booking_id == booking.id)
    existing_slot = (await db.execute(existing_slot_stmt)).scalar_one_or_none()
    if existing_slot is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Parking slot {existing_slot.slot_code} is already reserved for this booking.",
        )

    arrival_dt = parse_booking_arrival(booking.booking_date, booking.booking_time)
    if arrival_dt is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to determine booking arrival window.",
        )

    confirmed_at = booking.updated_at or booking.created_at or now_utc
    eta_minutes = payload.eta_minutes if payload else None
    t_open, t_expire, effective_window_mins = compute_parking_window(
        confirmed_at,
        arrival_dt,
        eta_minutes=eta_minutes,
    )

    if now_utc < t_open:
        local_tz = datetime.now().astimezone().tzinfo or timezone.utc
        open_local = t_open.astimezone(local_tz).strftime("%-I:%M %p")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Parking reservation opens at {open_local} "
                f"(within {effective_window_mins} mins before arrival)."
            ),
        )

    if now_utc > t_expire:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Parking reservation window has expired for this booking.",
        )

    vacant_stmt = (
        select(ParkingSlot)
        .where(
            ParkingSlot.restaurant_id == booking.restaurant_id,
            ParkingSlot.status == "vacant",
        )
        .order_by(ParkingSlot.slot_code)
        .with_for_update()
        .limit(1)
    )
    slot = (await db.execute(vacant_stmt)).scalar_one_or_none()
    if slot is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No vacant parking slots remaining at this time.",
        )

    slot.status = "reserved"
    slot.booking_id = booking.id
    slot.reserved_at = now_utc
    slot.release_after = t_expire
    slot.updated_at = now_utc

    await db.commit()
    return ParkingSlotResponse(
        id=slot.id,
        slot_code=slot.slot_code,
        status=slot.status,
        booking_id=slot.booking_id,
        booking_ref=booking.booking_ref,
        reserved_at=slot.reserved_at,
        release_after=slot.release_after,
        updated_at=slot.updated_at,
    )


@router.get(
    "/security/parking",
    response_model=RestaurantParkingSummaryResponse,
    summary="List live parking slots for the gate security officer's assigned restaurant",
)
async def get_security_parking(
    current_user: User = Depends(require_roles("security")),
    db: AsyncSession = Depends(get_db),
):
    if current_user.assigned_restaurant_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Security account is not assigned to any restaurant.",
        )

    rest_stmt = select(Restaurant).where(Restaurant.id == current_user.assigned_restaurant_id)
    restaurant = (await db.execute(rest_stmt)).scalar_one_or_none()

    reconciled = await reconcile_restaurant_parking(db, current_user.assigned_restaurant_id)
    slots_stmt = (
        select(ParkingSlot)
        .options(selectinload(ParkingSlot.booking))
        .where(ParkingSlot.restaurant_id == current_user.assigned_restaurant_id)
    )
    slots = list((await db.execute(slots_stmt)).scalars().all())
    if reconciled:
        await db.commit()

    return build_parking_summary(
        current_user.assigned_restaurant_id,
        slots,
        restaurant_name=restaurant.name if restaurant else None,
        include_booking_ref=True,
    )


@router.patch(
    "/security/parking/{slot_id}",
    response_model=ParkingSlotResponse,
    summary="Mark an assigned restaurant's parking slot as occupied or vacant",
)
async def update_security_parking_slot(
    slot_id: uuid.UUID,
    payload: SecuritySlotUpdateRequest,
    current_user: User = Depends(require_roles("security")),
    db: AsyncSession = Depends(get_db),
):
    if current_user.assigned_restaurant_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Security account is not assigned to any restaurant.",
        )

    slot_stmt = (
        select(ParkingSlot)
        .options(selectinload(ParkingSlot.booking))
        .where(ParkingSlot.id == slot_id)
    )
    slot = (await db.execute(slot_stmt)).scalar_one_or_none()
    if slot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Parking slot not found",
        )

    if slot.restaurant_id != current_user.assigned_restaurant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage parking slots at your assigned restaurant.",
        )

    now_utc = datetime.now(timezone.utc)
    slot.status = payload.status
    slot.updated_at = now_utc

    if payload.status == "vacant":
        slot.booking_id = None
        slot.reserved_at = None
        slot.release_after = None

    await db.commit()
    return serialize_parking_slot(slot, include_booking_ref=True)
