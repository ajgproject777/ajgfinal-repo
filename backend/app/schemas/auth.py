import uuid
from datetime import datetime
from typing import Optional, Literal
from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, description="Password must be at least 8 characters")
    name: str = Field(min_length=2, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=30)
    role: Literal["traveller"] = "traveller"

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = Field(description="Access token lifespan in seconds")

class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=20, description="Raw refresh token string provided at login")

class RevokeTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=20, description="Raw refresh token string to revoke")

class UserResponse(BaseModel):
    id: uuid.UUID
    email: EmailStr
    name: str
    role: str
    phone: Optional[str] = None
    assigned_restaurant_id: Optional[uuid.UUID] = None
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class UserUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=30)

    @field_validator("name")
    @classmethod
    def validate_name_not_blank(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.strip():
            raise ValueError("Name cannot be blank")
        return v.strip() if v is not None else None


class OwnerRegisterRequest(BaseModel):
    # Owner details
    name: str = Field(min_length=2, max_length=255)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=30)
    password: str = Field(min_length=8, description="Password must be at least 8 characters")

    # Restaurant / Cafe details
    restaurant_name: str = Field(min_length=2, max_length=255)
    cuisine: str = Field(min_length=2, max_length=100)
    address: str = Field(min_length=5, max_length=500)
    city: str = Field(min_length=2, max_length=100)
    latitude: float = Field(default=0.0, ge=-90.0, le=90.0)
    longitude: float = Field(default=0.0, ge=-180.0, le=180.0)
    contact_email: Optional[EmailStr] = None

    # KYC / FSSAI verification details
    document_type: Literal["fssai_license", "gstin_certificate", "business_registration"]
    license_number: str = Field(min_length=3, max_length=100)
    document_url: str = Field(min_length=5, max_length=1000)
    submitted_notes: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("license_number", "document_url")
    @classmethod
    def validate_required_non_blank(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped


class OwnerRestaurantSummary(BaseModel):
    id: uuid.UUID
    name: str
    cuisine: Optional[str] = None
    city: Optional[str] = None
    status: str

    model_config = ConfigDict(from_attributes=True)


class VerificationSummary(BaseModel):
    id: uuid.UUID
    document_type: str
    license_number: Optional[str] = None
    status: str

    model_config = ConfigDict(from_attributes=True)


class OwnerRegisterResponse(TokenResponse):
    user: UserResponse
    restaurant: OwnerRestaurantSummary
    verification: VerificationSummary


class MessageResponse(BaseModel):
    message: str

class HealthResponse(BaseModel):
    status: str
    app: str
    version: str
    environment: str
    database: Optional[str] = None
