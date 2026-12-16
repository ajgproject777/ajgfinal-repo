import uuid
from typing import Optional, List, TYPE_CHECKING
from sqlalchemy import String, Boolean, Float, Integer, Text, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import Base, UUIDPrimaryKeyMixin, TimestampMixin

if TYPE_CHECKING:
    from app.models.user import User
    from app.models.menu_item import MenuItem
    from app.models.booking import Booking
    from app.models.review import Review
    from app.models.parking_slot import ParkingSlot


class Restaurant(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "restaurants"

    owner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    # Strictly enforced unique Google Place ID in PostgreSQL (nullable for manual entries)
    google_place_id: Mapped[Optional[str]] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=True,
    )
    is_manual_entry: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(
        String(50),
        default="pending_verification",
        nullable=False,
        index=True,
    )
    address: Mapped[str] = mapped_column(String(500), nullable=False)
    city: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    cuisine: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    contact_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Extended DineGo discovery & owner dashboard fields
    tagline: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    price_range: Mapped[str] = mapped_column(String(10), default="₹₹", nullable=False)
    rating: Mapped[float] = mapped_column(Float, default=4.5, nullable=False)
    reviews_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    opening_hours: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    image_uri: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    highway_corridor: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    highway_km_mark: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    off_route_km: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    detour_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    amenities: Mapped[List[str]] = mapped_column(JSONB, default=list, nullable=False)
    is_open: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Precomputed Phase 7 AI Recommendation & Sentiment scores
    ai_absa_food: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    ai_absa_service: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    ai_absa_ambience: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    ai_absa_value: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    ai_nrc_score: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    ai_liwc_score: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    ai_dominant_emotion: Mapped[str] = mapped_column(String(32), default="neutral", nullable=False)

    # Relationships
    owner: Mapped["User"] = relationship(
        "User",
        back_populates="restaurants",
        foreign_keys=[owner_id],
    )
    menu_items: Mapped[List["MenuItem"]] = relationship(
        "MenuItem",
        back_populates="restaurant",
        cascade="all, delete-orphan",
    )
    bookings: Mapped[List["Booking"]] = relationship(
        "Booking",
        back_populates="restaurant",
    )
    reviews: Mapped[List["Review"]] = relationship(
        "Review",
        back_populates="restaurant",
        cascade="all, delete-orphan",
    )
    parking_slots: Mapped[List["ParkingSlot"]] = relationship(
        "ParkingSlot",
        back_populates="restaurant",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:
        return f"<Restaurant id={self.id} name={self.name} status={self.status}>"
