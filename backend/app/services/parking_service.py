import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.parking_slot import ParkingSlot

_TIME_RE = re.compile(r"^\s*(\d{1,2}):(\d{2})(?:\s*(AM|PM))?\s*$", re.IGNORECASE)
_IN_DAYS_RE = re.compile(r"^\s*in\s+(\d+)\s+days?\s*$", re.IGNORECASE)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_parking_window(
    confirmed_at: datetime,
    arrival_dt: datetime,
    eta_minutes: Optional[int] = None,
) -> Tuple[datetime, datetime, int]:
    """Compute (t_open, t_expire, effective_window_mins) for dynamic parking eligibility."""
    confirmed_utc = _ensure_utc(confirmed_at)
    arrival_utc = _ensure_utc(arrival_dt)

    if eta_minutes is not None:
        effective_window_mins = min(eta_minutes + 15, 60)
    else:
        effective_window_mins = 60

    t_open = max(confirmed_utc, arrival_utc - timedelta(minutes=effective_window_mins))
    t_expire = arrival_utc + timedelta(minutes=15)
    return t_open, t_expire, effective_window_mins


def parse_booking_arrival(
    booking_date: str,
    booking_time: str,
    reference_now: Optional[datetime] = None,
) -> Optional[datetime]:
    """Parse booking_date + booking_time into a UTC datetime."""
    if not booking_date or not booking_time:
        return None

    local_now = reference_now if reference_now is not None else datetime.now().astimezone()
    tz = local_now.tzinfo or timezone.utc

    date_str = booking_date.strip()
    lower_date = date_str.lower()
    target_date = None

    if lower_date == "today":
        target_date = local_now.date()
    elif lower_date == "tomorrow":
        target_date = local_now.date() + timedelta(days=1)
    else:
        in_days_match = _IN_DAYS_RE.match(lower_date)
        if in_days_match:
            target_date = local_now.date() + timedelta(days=int(in_days_match.group(1)))
        else:
            for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
                try:
                    target_date = datetime.strptime(date_str, fmt).date()
                    break
                except ValueError:
                    continue

    if target_date is None:
        return None

    time_match = _TIME_RE.match(booking_time.strip())
    if not time_match:
        return None

    hour = int(time_match.group(1))
    minute = int(time_match.group(2))
    ampm = time_match.group(3)

    if ampm:
        ampm_upper = ampm.upper()
        if ampm_upper == "PM" and hour < 12:
            hour += 12
        elif ampm_upper == "AM" and hour == 12:
            hour = 0

    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        return None

    local_dt = datetime(
        target_date.year,
        target_date.month,
        target_date.day,
        hour,
        minute,
        tzinfo=tz,
    )
    return local_dt.astimezone(timezone.utc)


async def reconcile_restaurant_parking(
    db: AsyncSession,
    restaurant_id: uuid.UUID,
    now: Optional[datetime] = None,
) -> int:
    """Release expired/post-bill parking slots back to 'vacant'."""
    ref_now = _ensure_utc(now) if now is not None else datetime.now(timezone.utc)
    stmt = select(ParkingSlot).where(
        ParkingSlot.restaurant_id == restaurant_id,
        ParkingSlot.status.in_(("reserved", "occupied")),
        ParkingSlot.release_after.is_not(None),
        ParkingSlot.release_after <= ref_now,
    )
    expired_slots = list((await db.execute(stmt)).scalars().all())
    for slot in expired_slots:
        slot.status = "vacant"
        slot.booking_id = None
        slot.reserved_at = None
        slot.release_after = None
        slot.updated_at = ref_now

    if expired_slots:
        await db.flush()
    return len(expired_slots)


def apply_booking_lifecycle_to_slot(
    slot: Optional[ParkingSlot],
    *,
    immediate: bool,
    now: Optional[datetime] = None,
) -> None:
    """Update a linked ParkingSlot in-memory upon booking cancel/reject or completion."""
    if slot is None:
        return
    ref_now = _ensure_utc(now) if now is not None else datetime.now(timezone.utc)
    if immediate:
        slot.status = "vacant"
        slot.booking_id = None
        slot.reserved_at = None
        slot.release_after = None
        slot.updated_at = ref_now
    else:
        # 5-minute post-bill completion release grace window
        slot.release_after = ref_now + timedelta(minutes=5)
        slot.updated_at = ref_now
