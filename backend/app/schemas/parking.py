import uuid
from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class ParkingSlotResponse(BaseModel):
    id: uuid.UUID
    slot_code: str
    status: str
    booking_id: Optional[uuid.UUID] = None
    booking_ref: Optional[str] = None
    reserved_at: Optional[datetime] = None
    release_after: Optional[datetime] = None
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RestaurantParkingSummaryResponse(BaseModel):
    restaurant_id: uuid.UUID
    restaurant_name: Optional[str] = None
    total_slots: int
    vacant_slots: int
    reserved_slots: int
    occupied_slots: int
    slots: List[ParkingSlotResponse]


class ParkingReserveRequest(BaseModel):
    eta_minutes: Optional[int] = Field(default=None, ge=1, le=600)


class SecuritySlotUpdateRequest(BaseModel):
    status: Literal["vacant", "occupied"]


class SecurityStaffCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    restaurant_id: uuid.UUID

    @field_validator("name")
    @classmethod
    def validate_name_non_blank(cls, v: str) -> str:
        stripped = v.strip()
        if len(stripped) < 2:
            raise ValueError("Name must be at least 2 characters")
        return stripped


class SecurityStaffResponse(BaseModel):
    id: uuid.UUID
    name: str
    email: EmailStr
    role: str
    assigned_restaurant_id: Optional[uuid.UUID] = None
    restaurant_name: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
