import uuid
from datetime import datetime, timezone
from typing import Optional, TYPE_CHECKING
from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.booking import Booking
    from app.models.restaurant import Restaurant


class ParkingSlot(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "parking_slots"
    __table_args__ = (
        UniqueConstraint(
            "restaurant_id",
            "slot_code",
            name="uq_parking_slots_restaurant_slot_code",
        ),
    )

    restaurant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("restaurants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    slot_code: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        default="vacant",
        nullable=False,
        index=True,
    )
    booking_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("bookings.id", ondelete="SET NULL"),
        unique=True,
        nullable=True,
        index=True,
    )
    reserved_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    release_after: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    # Relationships
    restaurant: Mapped["Restaurant"] = relationship(
        "Restaurant",
        back_populates="parking_slots",
    )
    booking: Mapped[Optional["Booking"]] = relationship(
        "Booking",
        back_populates="parking_slot",
    )

    def __repr__(self) -> str:
        return f"<ParkingSlot id={self.id} code={self.slot_code} status={self.status}>"
