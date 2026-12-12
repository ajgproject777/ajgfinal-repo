import uuid
from typing import List, Optional, Literal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies import get_db
from app.models.menu_item import MenuItem
from app.models.restaurant import Restaurant
from app.schemas.restaurant import MenuItemOut, RestaurantOut

router = APIRouter(prefix="/restaurants", tags=["Restaurants & Cafes"])


@router.get(
    "",
    response_model=List[RestaurantOut],
    summary="Discover verified restaurants and cafes",
)
async def list_restaurants(
    search: Optional[str] = Query(default=None, description="Search by name, city, cuisine, or address"),
    cuisine: Optional[str] = Query(default=None, description="Filter by cuisine (partial match)"),
    price_range: Optional[Literal["₹", "₹₹", "₹₹₹"]] = Query(default=None),
    max_detour_km: Optional[float] = Query(default=None, ge=0.0),
    open_only: Optional[bool] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Restaurant).where(Restaurant.status == "verified")

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Restaurant.name.ilike(pattern),
                Restaurant.city.ilike(pattern),
                Restaurant.cuisine.ilike(pattern),
                Restaurant.address.ilike(pattern),
            )
        )

    if cuisine and cuisine.strip():
        stmt = stmt.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))

    if price_range is not None:
        stmt = stmt.where(Restaurant.price_range == price_range)

    if max_detour_km is not None:
        stmt = stmt.where(Restaurant.off_route_km <= max_detour_km)

    if open_only:
        stmt = stmt.where(Restaurant.is_open.is_(True))

    stmt = stmt.order_by(Restaurant.rating.desc(), Restaurant.name.asc())
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get(
    "/{restaurant_id}",
    response_model=RestaurantOut,
    summary="Get verified restaurant or cafe details",
)
async def get_restaurant(
    restaurant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Restaurant).where(
        Restaurant.id == restaurant_id,
        Restaurant.status == "verified",
    )
    restaurant = (await db.execute(stmt)).scalar_one_or_none()
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Restaurant or cafe not found",
        )
    return restaurant


@router.get(
    "/{restaurant_id}/menu",
    response_model=List[MenuItemOut],
    summary="Get menu items for a verified restaurant or cafe",
)
async def get_restaurant_menu(
    restaurant_id: uuid.UUID,
    category: Optional[str] = Query(default=None),
    is_veg: Optional[bool] = Query(default=None),
    available_only: Optional[bool] = Query(default=None),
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

    stmt = select(MenuItem).where(MenuItem.restaurant_id == restaurant_id)

    if category and category.strip():
        stmt = stmt.where(MenuItem.category.ilike(category.strip()))

    if is_veg is not None:
        stmt = stmt.where(MenuItem.is_veg.is_(is_veg))

    if available_only:
        stmt = stmt.where(MenuItem.is_available.is_(True))

    stmt = stmt.order_by(MenuItem.category.asc(), MenuItem.name.asc())
    result = await db.execute(stmt)
    return list(result.scalars().all())
