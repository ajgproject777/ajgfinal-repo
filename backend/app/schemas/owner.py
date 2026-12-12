import uuid
from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.booking import BookingItemOut
from app.schemas.restaurant import RestaurantOut


class VerificationOut(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    document_type: str
    document_url: str
    license_number: Optional[str] = None
    submitted_notes: Optional[str] = None
    status: str
    reviewed_at: Optional[datetime] = None
    admin_notes: Optional[str] = None
    rejection_reason: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class OwnerRestaurantOut(RestaurantOut):
    owner_id: uuid.UUID
    latest_verification: Optional[VerificationOut] = None


class OwnerRestaurantUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    tagline: Optional[str] = Field(default=None, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    address: Optional[str] = Field(default=None, min_length=5, max_length=500)
    city: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=30)
    contact_email: Optional[EmailStr] = None
    cuisine: Optional[str] = Field(default=None, max_length=100)
    opening_hours: Optional[str] = Field(default=None, max_length=100)
    price_range: Optional[Literal["₹", "₹₹", "₹₹₹"]] = None
    amenities: Optional[List[str]] = None
    is_open: Optional[bool] = None

    @field_validator("name", "address")
    @classmethod
    def validate_not_blank_when_set(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.strip():
            raise ValueError("Field cannot be blank")
        return v.strip() if v is not None else None


class OwnerBookingCustomerSummary(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    phone: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class OwnerBookingOut(BaseModel):
    id: uuid.UUID
    booking_ref: str
    restaurant_id: uuid.UUID
    restaurant_name: str
    customer: OwnerBookingCustomerSummary
    booking_date: str
    booking_time: str
    guests: int
    notes: Optional[str] = None
    status: str
    rejection_reason: Optional[str] = None
    order_status: Optional[str] = None
    total_amount: int
    items: List[BookingItemOut] = []
    created_at: datetime
    updated_at: datetime


class OwnerBookingStatusActionRequest(BaseModel):
    action: Literal["confirm", "reject", "complete", "cancel"]
    rejection_reason: Optional[str] = Field(default=None, max_length=1000)


class OwnerOrderStatusUpdateRequest(BaseModel):
    order_status: Literal["received", "preparing", "ready", "completed", "cancelled"]


class MenuItemCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    price: int = Field(gt=0, le=100000)
    category: str = Field(min_length=2, max_length=100)
    is_veg: bool = True
    is_available: bool = True
    image_uri: Optional[str] = Field(default=None, max_length=1000)
    prep_time_minutes: int = Field(default=15, ge=1, le=240)

    @field_validator("name", "category")
    @classmethod
    def validate_required_not_blank(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped


class MenuItemUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    price: Optional[int] = Field(default=None, gt=0, le=100000)
    category: Optional[str] = Field(default=None, min_length=2, max_length=100)
    is_veg: Optional[bool] = None
    is_available: Optional[bool] = None
    image_uri: Optional[str] = Field(default=None, max_length=1000)
    prep_time_minutes: Optional[int] = Field(default=None, ge=1, le=240)

    @field_validator("name", "category")
    @classmethod
    def validate_optional_not_blank(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.strip():
            raise ValueError("Field cannot be blank")
        return v.strip() if v is not None else None
