import uuid
from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator


class AdminVerificationItem(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    restaurant_name: str
    restaurant_city: Optional[str] = None
    restaurant_cuisine: Optional[str] = None
    owner_name: str
    owner_email: str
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


class AdminReviewRequest(BaseModel):
    action: Literal["approve", "reject"]
    admin_notes: Optional[str] = Field(default=None, max_length=1000)
    rejection_reason: Optional[str] = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_rejection_reason(self) -> "AdminReviewRequest":
        if self.action == "reject":
            if not self.rejection_reason or not self.rejection_reason.strip():
                raise ValueError("rejection_reason is required when action is 'reject'")
            self.rejection_reason = self.rejection_reason.strip()
        if self.admin_notes is not None:
            self.admin_notes = self.admin_notes.strip() or None
        return self


class AdminRestaurantItem(BaseModel):
    id: uuid.UUID
    name: str
    city: Optional[str] = None
    cuisine: Optional[str] = None
    address: str
    phone: Optional[str] = None
    contact_email: Optional[str] = None
    status: str
    is_open: bool
    owner_id: uuid.UUID
    owner_name: str
    owner_email: str
    latest_verification_status: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AdminRestaurantStatusRequest(BaseModel):
    status: Literal["verified", "pending_verification", "rejected", "suspended"]
    reason: Optional[str] = Field(default=None, max_length=1000)


class AdminPlatformStats(BaseModel):
    total_users: int
    total_restaurants: int
    verified_restaurants: int
    pending_verifications: int
    total_bookings: int
