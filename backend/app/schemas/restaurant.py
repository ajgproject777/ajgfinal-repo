import uuid
from typing import Optional, List
from pydantic import BaseModel, ConfigDict


class RestaurantOut(BaseModel):
    id: uuid.UUID
    name: str
    tagline: Optional[str] = None
    description: Optional[str] = None
    cuisine: Optional[str] = None
    price_range: str
    rating: float
    reviews_count: int
    address: str
    city: Optional[str] = None
    latitude: float
    longitude: float
    phone: Optional[str] = None
    contact_email: Optional[str] = None
    opening_hours: Optional[str] = None
    image_uri: Optional[str] = None
    off_route_km: float
    detour_minutes: int
    amenities: List[str] = []
    is_open: bool
    status: str

    model_config = ConfigDict(from_attributes=True)


class MenuItemOut(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    name: str
    description: Optional[str] = None
    price: int
    category: str
    is_veg: bool
    is_available: bool
    image_uri: Optional[str] = None
    prep_time_minutes: int

    model_config = ConfigDict(from_attributes=True)
