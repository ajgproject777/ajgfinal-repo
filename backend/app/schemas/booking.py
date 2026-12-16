import uuid
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


class BookingItemInput(BaseModel):
    menu_item_id: uuid.UUID
    quantity: int = Field(ge=1, le=50)


class BookingCreateRequest(BaseModel):
    restaurant_id: uuid.UUID
    booking_date: str = Field(min_length=1, max_length=32)
    booking_time: str = Field(min_length=1, max_length=32)
    guests: int = Field(ge=1, le=20)
    notes: Optional[str] = Field(default=None, max_length=2000)
    items: List[BookingItemInput] = Field(default_factory=list)

    @field_validator("booking_date", "booking_time")
    @classmethod
    def validate_non_blank(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped


class BookingItemOut(BaseModel):
    id: uuid.UUID
    menu_item_id: Optional[uuid.UUID] = None
    item_name: str
    unit_price: int
    quantity: int

    model_config = ConfigDict(from_attributes=True)


class BookingRestaurantSummary(BaseModel):
    id: uuid.UUID
    name: str
    cuisine: Optional[str] = None
    address: str
    image_uri: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class BookingOut(BaseModel):
    id: uuid.UUID
    booking_ref: str
    user_id: uuid.UUID
    restaurant_id: uuid.UUID
    restaurant: Optional[BookingRestaurantSummary] = None
    booking_date: str
    booking_time: str
    guests: int
    notes: Optional[str] = None
    status: str
    rejection_reason: Optional[str] = None
    order_status: Optional[str] = None
    total_amount: int
    has_review: bool = False
    parking_slot_code: Optional[str] = None
    items: List[BookingItemOut] = []
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
