import asyncio
import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, List, Tuple
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai_engine import aggregate_restaurant_scores, analyze_review
from app.core.database import async_session_factory, engine, get_masked_db_url
from app.core.security import hash_password
from app.models.user import User
from app.models.restaurant import Restaurant
from app.models.menu_item import MenuItem
from app.models.review import Review
from app.models.parking_slot import ParkingSlot

logger = logging.getLogger("dinego.seed")

DEMO_TRAVELLER_EMAIL = "traveller@dinego.demo"
DEMO_OWNER_EMAIL = "owner@dinego.demo"
DEMO_ADMIN_EMAIL = "admin@dinego.demo"
DEMO_SECURITY_EMAIL = "security@dinego.demo"
DEFAULT_PARKING_SLOT_CODES = [f"P{i}" for i in range(1, 9)]

SEED_RESTAURANTS: List[Dict[str, Any]] = [
    {
        "key": "sample-1",
        "name": "Malabar Spice Kitchen",
        "tagline": "Authentic Kerala Delicacies & Route Comfort",
        "cuisine": "Kerala & Coastal",
        "rating": 4.7,
        "reviews_count": 342,
        "price_range": "₹₹",
        "address": "Edappally Bypass Junction, Kochi",
        "city": "Kochi",
        "latitude": 10.0372,
        "longitude": 76.2903,
        "phone": "+91 98470 12345",
        "contact_email": "malabar.spice@dinego.demo",
        "opening_hours": "11:00 AM – 11:30 PM",
        "off_route_km": 0.4,
        "detour_minutes": 3,
        "image_uri": "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=800&h=450&fit=crop&auto=format",
        "description": "Renowned for slow-cooked Thalassery Dum Biryani and fresh coastal fish curries. Features a spacious family dining hall, clean restrooms, and express table reservations for travellers.",
        "amenities": [
            "Clean Restrooms",
            "Ample Car Parking",
            "EV Fast Charger",
            "AC Family Dining",
            "Express Takeaway",
        ],
        "highway_corridor": None,
        "highway_km_mark": None,
        "is_open": True,
        "status": "verified",
        "is_manual_entry": True,
    },
    {
        "key": "sample-2",
        "name": "Backwater Bites",
        "tagline": "Fresh Catch Along the Coastal Route",
        "cuisine": "Seafood Speciality",
        "rating": 4.5,
        "reviews_count": 218,
        "price_range": "₹₹₹",
        "address": "Beach Road Link, Kodungallur",
        "city": "Kodungallur",
        "latitude": 10.2325,
        "longitude": 76.1987,
        "phone": "+91 94471 54321",
        "contact_email": "backwater.bites@dinego.demo",
        "opening_hours": "12:00 PM – 10:45 PM",
        "off_route_km": 0.2,
        "detour_minutes": 2,
        "image_uri": "https://images.unsplash.com/photo-1466978913421-dad2ebd01d17?w=800&h=450&fit=crop&auto=format",
        "description": "Scenic dining stop famous for clay-pot fish curry meals, prawn ghee roast, and refreshing tender coconut coolers. Quick service guaranteed for long-distance travellers.",
        "amenities": [
            "Scenic Water View",
            "Valet Parking",
            "Dedicated Drivers Lounge",
            "Card & UPI Payments",
        ],
        "highway_corridor": None,
        "highway_km_mark": None,
        "is_open": True,
        "status": "verified",
        "is_manual_entry": True,
    },
    {
        "key": "sample-3",
        "legacy_name": "Highway Dhaba 66",
        "name": "Tandoor Junction",
        "tagline": "Clay Oven Tandoori & Punjabi Route Feasts",
        "cuisine": "North Indian & Mughlai",
        "rating": 4.6,
        "reviews_count": 489,
        "price_range": "₹₹",
        "address": "Kuttippuram Bypass Junction, Malappuram",
        "city": "Kuttippuram",
        "latitude": 10.6667,
        "longitude": 76.1000,
        "phone": "+91 98950 98765",
        "contact_email": "tandoor.junction@dinego.demo",
        "opening_hours": "24 Hours Open",
        "off_route_km": 0.8,
        "detour_minutes": 4,
        "image_uri": "https://images.unsplash.com/photo-1424847651672-bf20a4b0982b?w=800&h=450&fit=crop&auto=format",
        "description": "The ultimate 24/7 travel dining sanctuary. Serving sizzling garlic naans straight from the tandoor, creamy dal makhani, and refreshing clay-pot matka lassi.",
        "amenities": [
            "24/7 Service",
            "Ample SUV Parking",
            "Outdoor Courtyard Seating",
            "High-Speed Wi-Fi",
        ],
        "highway_corridor": None,
        "highway_km_mark": None,
        "is_open": True,
        "status": "verified",
        "is_manual_entry": True,
    },
    {
        "key": "sample-4",
        "name": "Nilgiri Tea Nest & Cafe",
        "tagline": "Artisanal Brews & South Indian Tiffin",
        "cuisine": "South Indian & Cafe",
        "rating": 4.8,
        "reviews_count": 195,
        "price_range": "₹",
        "address": "Valanchery Hill Road, Malappuram",
        "city": "Valanchery",
        "latitude": 10.8700,
        "longitude": 75.9800,
        "phone": "+91 97455 33221",
        "contact_email": "nilgiri.teanest@dinego.demo",
        "opening_hours": "6:30 AM – 10:00 PM",
        "off_route_km": 0.3,
        "detour_minutes": 2,
        "image_uri": "https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=800&h=450&fit=crop&auto=format",
        "description": "Crisp ghee podi dosas, piping hot steamed idlis, and freshly ground Chikmagalur filter coffee. Ideal for an energising morning or evening travel break.",
        "amenities": [
            "Clean Restrooms",
            "Baby Care Facility",
            "Fast Route Takeaway",
            "Garden Seating",
        ],
        "highway_corridor": None,
        "highway_km_mark": None,
        "is_open": True,
        "status": "verified",
        "is_manual_entry": True,
    },
    {
        "key": "sample-5",
        "name": "Coastal Curry House",
        "tagline": "Traditional Mangalorean Flavours on Kozhikode Bypass",
        "cuisine": "Mangalorean & Malabar",
        "rating": 4.6,
        "reviews_count": 310,
        "price_range": "₹₹",
        "address": "Ramanattukara Bypass Junction, Calicut",
        "city": "Kozhikode",
        "latitude": 11.1886,
        "longitude": 75.8286,
        "phone": "+91 98460 77889",
        "contact_email": "coastal.curryhouse@dinego.demo",
        "opening_hours": "11:30 AM – 11:00 PM",
        "off_route_km": 0.5,
        "detour_minutes": 3,
        "image_uri": "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&h=450&fit=crop&auto=format",
        "description": "Famous for crispy neer dosas with chicken sukka and crab ghee roast. Located right off the Kozhikode bypass with dedicated travel parking.",
        "amenities": [
            "Private Dining Cabins",
            "Quick Route Exit",
            "Generous Parking Space",
        ],
        "highway_corridor": None,
        "highway_km_mark": None,
        "is_open": True,
        "status": "verified",
        "is_manual_entry": True,
    },
]

SEED_MENUS: Dict[str, List[Dict[str, Any]]] = {
    "sample-1": [
        {
            "name": "Kerala Chicken 65",
            "description": "Crisp deep-fried chicken tossed with curry leaves, crushed pepper, and green chillies.",
            "price": 240,
            "category": "Starters",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1562967914-608f82629710?w=600&fit=crop&auto=format",
            "prep_time_minutes": 12,
        },
        {
            "name": "Paneer Pepper Fry",
            "description": "Cubes of fresh cottage cheese stir-fried with Tellicherry black pepper and shallots.",
            "price": 210,
            "category": "Starters",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=600&fit=crop&auto=format",
            "prep_time_minutes": 10,
        },
        {
            "name": "Karimeen Pollichathu",
            "description": "Pearl spot fish marinated in spicy onion-tomato masala, wrapped in banana leaf and pan-grilled.",
            "price": 390,
            "category": "Starters",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=600&fit=crop&auto=format",
            "prep_time_minutes": 20,
        },
        {
            "name": "Thalassery Dum Biryani",
            "description": "Fragrant Kaima rice cooked with tender mutton, saffron, fried onions, and whole aromatic spices.",
            "price": 320,
            "category": "Main Course",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&fit=crop&auto=format",
            "prep_time_minutes": 15,
        },
        {
            "name": "Malabar Parotta with Chicken Curry",
            "description": "Two flaky, multi-layered flatbreads served with rich roasted coconut chicken gravy.",
            "price": 260,
            "category": "Main Course",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?w=600&fit=crop&auto=format",
            "prep_time_minutes": 14,
        },
        {
            "name": "Appam with Vegetable Stew",
            "description": "Soft-centered lacy rice hoppers served with mild coconut milk vegetable stew.",
            "price": 180,
            "category": "Main Course",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&fit=crop&auto=format",
            "prep_time_minutes": 10,
        },
        {
            "name": "Kulukki Sarbath",
            "description": "Shaken lemonade with sabja seeds, crushed green chillies, and ginger twist.",
            "price": 60,
            "category": "Beverages",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&fit=crop&auto=format",
            "prep_time_minutes": 5,
        },
        {
            "name": "Spiced Buttermilk (Sambharam)",
            "description": "Chilled salted buttermilk blended with shallots, curry leaves, and ginger.",
            "price": 50,
            "category": "Beverages",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1571115177098-24ec42ed204d?w=600&fit=crop&auto=format",
            "prep_time_minutes": 4,
        },
        {
            "name": "Elaneer Payasam",
            "description": "Creamy tender coconut pulp simmered in reduced condensed milk with crushed cardamom.",
            "price": 140,
            "category": "Desserts",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1579954115545-a95591f28bfc?w=600&fit=crop&auto=format",
            "prep_time_minutes": 5,
        },
        {
            "name": "Pazham Pori with Vanilla Ice Cream",
            "description": "Golden fried ripe Nendran banana fritters served with rich vanilla bean ice cream.",
            "price": 130,
            "category": "Desserts",
            "is_veg": True,
            "is_available": False,
            "image_uri": "https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=600&fit=crop&auto=format",
            "prep_time_minutes": 8,
        },
    ],
    "sample-2": [
        {
            "name": "Prawn Ghee Roast",
            "description": "Juicy tiger prawns roasted in fragrant clarified butter and Kundapur red chilli paste.",
            "price": 380,
            "category": "Starters",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=600&fit=crop&auto=format",
            "prep_time_minutes": 15,
        },
        {
            "name": "Squid Golden Pepper Fry",
            "description": "Tender squid rings tossed with crushed shallots, black pepper, and curry leaves.",
            "price": 320,
            "category": "Starters",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?w=600&fit=crop&auto=format",
            "prep_time_minutes": 14,
        },
        {
            "name": "Special Coastal Fish Meal",
            "description": "Steamed red matta rice, kingfish curry, thoran, avial, fish fry, moru curry, and pickle.",
            "price": 290,
            "category": "Main Course",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=600&fit=crop&auto=format",
            "prep_time_minutes": 12,
        },
        {
            "name": "Neer Dosa with Fish Curry",
            "description": "Four paper-thin, melt-in-the-mouth rice crepes served with spicy coastal gravy.",
            "price": 240,
            "category": "Main Course",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&fit=crop&auto=format",
            "prep_time_minutes": 10,
        },
        {
            "name": "Fresh Tender Coconut Water",
            "description": "Chilled sweet natural coconut water straight from local groves.",
            "price": 70,
            "category": "Beverages",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1525385133512-2f3bdd039054?w=600&fit=crop&auto=format",
            "prep_time_minutes": 3,
        },
    ],
    "sample-3": [
        {
            "name": "Murgh Malai Tikka",
            "description": "Boneless chicken chunks marinated in cream, cheese, and mild spices, chargrilled to perfection.",
            "price": 310,
            "category": "Starters",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1599488615731-7e5c2823ff28?w=600&fit=crop&auto=format",
            "prep_time_minutes": 15,
        },
        {
            "legacy_name": "Highway Butter Chicken",
            "name": "Signature Butter Chicken",
            "description": "Tandoori chicken simmered in rich, velvety tomato butter gravy with dried fenugreek.",
            "price": 340,
            "category": "Main Course",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?w=600&fit=crop&auto=format",
            "prep_time_minutes": 14,
        },
        {
            "name": "Dal Makhani with Garlic Naan",
            "description": "Slow-simmered black lentils cooked overnight with butter and cream, served with fresh garlic naan.",
            "price": 250,
            "category": "Main Course",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1546833998-877b37c2e5c6?w=600&fit=crop&auto=format",
            "prep_time_minutes": 10,
        },
        {
            "name": "Patiala Clay-Pot Lassi",
            "description": "Thick, sweet Punjabi yogurt lassi served in an earthen kulhad topped with clotted malai.",
            "price": 90,
            "category": "Beverages",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1571115177098-24ec42ed204d?w=600&fit=crop&auto=format",
            "prep_time_minutes": 4,
        },
    ],
    "sample-4": [
        {
            "name": "Crispy Medu Vada (2 pcs)",
            "description": "Golden spiced lentil donuts served with fresh coconut chutney and piping hot sambar.",
            "price": 90,
            "category": "Starters",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&fit=crop&auto=format",
            "prep_time_minutes": 6,
        },
        {
            "name": "Ghee Podi Roast Dosa",
            "description": "Crisp wafer-thin dosa smeared with pure desi ghee and fiery gun powder spice blend.",
            "price": 140,
            "category": "Main Course",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1610192244261-3f33de3f55e4?w=600&fit=crop&auto=format",
            "prep_time_minutes": 8,
        },
        {
            "name": "Degree Filter Coffee",
            "description": "Authentic South Indian chicory-blend brew frothed in brass davarah-tumbler.",
            "price": 50,
            "category": "Beverages",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&fit=crop&auto=format",
            "prep_time_minutes": 3,
        },
    ],
    "sample-5": [
        {
            "name": "Mangalorean Chicken Sukka",
            "description": "Dry roasted chicken tossed with freshly grated coconut, whole red chillies, and curry leaves.",
            "price": 290,
            "category": "Main Course",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?w=600&fit=crop&auto=format",
            "prep_time_minutes": 14,
        },
        {
            "name": "Anjal (Seer Fish) Tawa Fry",
            "description": "Single thick slice of Kingfish coated in tangy Kundapur masala and shallow pan-fried.",
            "price": 360,
            "category": "Starters",
            "is_veg": False,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=600&fit=crop&auto=format",
            "prep_time_minutes": 15,
        },
        {
            "name": "Sulaimani Black Tea with Mint",
            "description": "Warm spiced black tea scented with cardamom, fresh mint leaves, and a squeeze of lemon.",
            "price": 40,
            "category": "Beverages",
            "is_veg": True,
            "is_available": True,
            "image_uri": "https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=600&fit=crop&auto=format",
            "prep_time_minutes": 3,
        },
    ],
}

SEED_REVIEWS: Dict[str, List[Dict[str, Any]]] = {
    "sample-1": [
        {
            "rating": 5,
            "days_ago": 3,
            "comment": "Honestly the Thalassery chicken biryani was delicious and aromatic! Staff were super quick and polite, and the clean family dining hall with ample parking made our stop effortless.",
        },
        {
            "rating": 5,
            "days_ago": 11,
            "comment": "Always fresh Kerala meals and generous portions at a very reasonable price. Definitely worth every rupee for travellers.",
        },
        {
            "rating": 4,
            "days_ago": 24,
            "comment": "Great food and spotless restrooms. Service was slightly slow during lunch rush, but the fish curry was wonderful.",
        },
        {
            "rating": 4,
            "days_ago": 42,
            "comment": "Authentic Malabar flavours and comfortable AC seating. Pre-order was ready on time when we arrived.",
        },
    ],
    "sample-2": [
        {
            "rating": 5,
            "days_ago": 5,
            "comment": "Scenic waterfront view and amazing prawn ghee roast! The courtyard ambience is peaceful and refreshing.",
        },
        {
            "rating": 4,
            "days_ago": 18,
            "comment": "Fresh catch and courteous waiters. Prices are slightly expensive, though the quality of seafood is superb.",
        },
        {
            "rating": 4,
            "days_ago": 37,
            "comment": "Loved the clay-pot fish curry and tender coconut cooler. Parking valet was very helpful.",
        },
        {
            "rating": 3,
            "days_ago": 54,
            "comment": "Tasty seafood dishes, however waiting time was a bit delayed on the weekend and bill felt pricey.",
        },
    ],
    "sample-3": [
        {
            "rating": 5,
            "days_ago": 2,
            "comment": "Best 24/7 stop! Sizzling garlic naan and signature butter chicken were fantastic, and quick service got us back on the road fast.",
        },
        {
            "rating": 5,
            "days_ago": 14,
            "comment": "Super affordable prices and huge portions. Matka lassi is refreshing and staff are welcoming even late at night.",
        },
        {
            "rating": 4,
            "days_ago": 29,
            "comment": "Great North Indian dishes and easy SUV parking. Outdoor seating gets slightly noisy when crowded.",
        },
        {
            "rating": 4,
            "days_ago": 49,
            "comment": "Consistent dal makhani and prompt takeaway packaging. Good value for money.",
        },
    ],
    "sample-4": [
        {
            "rating": 5,
            "days_ago": 4,
            "comment": "Peaceful cozy cafe with authentic filter coffee and crispy ghee roast dosa! Clean restrooms and friendly host.",
        },
        {
            "rating": 5,
            "days_ago": 16,
            "comment": "Honestly loved the cardamom tea and warm pastries. Very budget friendly and fast service for a quick coffee break.",
        },
        {
            "rating": 5,
            "days_ago": 33,
            "comment": "Spotless tables, calm atmosphere, and freshly brewed espresso. Definitely a hidden gem.",
        },
    ],
    "sample-5": [
        {
            "rating": 5,
            "days_ago": 7,
            "comment": "Appam with vegetable stew was delicious and light! Clean family ambience and very attentive servers.",
        },
        {
            "rating": 4,
            "days_ago": 21,
            "comment": "Good coastal curry and affordable meal combos. Service was prompt and polite.",
        },
        {
            "rating": 3,
            "days_ago": 46,
            "comment": "Decent food and neat dining room, but the mutton curry was a little cold and seating felt somewhat crowded.",
        },
    ],
}


async def _get_or_create_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    name: str,
    role: str,
    phone: str,
) -> Tuple[User, bool]:
    normalized_email = email.lower().strip()
    existing = (
        await session.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if existing is not None:
        return existing, False

    user = User(
        email=normalized_email,
        password_hash=hash_password(password),
        name=name,
        phone=phone,
        role=role,
        is_active=True,
    )
    session.add(user)
    await session.flush()
    return user, True


async def seed_data(session: AsyncSession) -> Dict[str, int]:
    """Idempotently seed demo users, route restaurants & cafes, and menu items."""
    counts = {
        "users_created": 0,
        "restaurants_created": 0,
        "menu_items_created": 0,
        "reviews_created": 0,
        "parking_slots_created": 0,
        "restaurants_updated": 0,
        "menu_items_updated": 0,
    }

    traveller_user, traveller_created = await _get_or_create_user(
        session,
        email=DEMO_TRAVELLER_EMAIL,
        password="Traveller123!",
        name="Aarav Traveller",
        role="traveller",
        phone="+91 98470 00001",
    )
    if traveller_created:
        counts["users_created"] += 1

    owner_user, owner_created = await _get_or_create_user(
        session,
        email=DEMO_OWNER_EMAIL,
        password="DineGoDemo123!",
        name="AJG Owner",
        role="owner",
        phone="+91 98460 77889",
    )
    if owner_created:
        counts["users_created"] += 1

    _, admin_created = await _get_or_create_user(
        session,
        email=DEMO_ADMIN_EMAIL,
        password="AdminDineGo123!",
        name="DineGo Platform Admin",
        role="admin",
        phone="+91 98470 00000",
    )
    if admin_created:
        counts["users_created"] += 1

    first_restaurant_id = None
    for rest_spec in SEED_RESTAURANTS:
        key = rest_spec["key"]
        legacy_name = rest_spec.get("legacy_name")
        restaurant_fields = {
            k: v for k, v in rest_spec.items() if k not in ("key", "legacy_name")
        }

        existing_restaurant = (
            await session.execute(
                select(Restaurant).where(Restaurant.name == rest_spec["name"])
            )
        ).scalar_one_or_none()

        if existing_restaurant is None and legacy_name:
            existing_restaurant = (
                await session.execute(
                    select(Restaurant).where(Restaurant.name == legacy_name)
                )
            ).scalar_one_or_none()

        if existing_restaurant is None:
            restaurant = Restaurant(owner_id=owner_user.id, **restaurant_fields)
            session.add(restaurant)
            await session.flush()
            counts["restaurants_created"] += 1
        else:
            restaurant = existing_restaurant
            changed = False
            skip_fields = {"rating", "reviews_count"} if SEED_REVIEWS.get(key) else set()
            for field, val in restaurant_fields.items():
                if field in skip_fields:
                    continue
                if getattr(restaurant, field) != val:
                    setattr(restaurant, field, val)
                    changed = True
            if changed:
                counts["restaurants_updated"] += 1

        if first_restaurant_id is None:
            first_restaurant_id = restaurant.id

        for item_spec in SEED_MENUS.get(key, []):
            legacy_item_name = item_spec.get("legacy_name")
            item_fields = {
                k: v for k, v in item_spec.items() if k != "legacy_name"
            }

            existing_item = (
                await session.execute(
                    select(MenuItem).where(
                        MenuItem.restaurant_id == restaurant.id,
                        MenuItem.name == item_spec["name"],
                    )
                )
            ).scalar_one_or_none()

            if existing_item is None and legacy_item_name:
                existing_item = (
                    await session.execute(
                        select(MenuItem).where(
                            MenuItem.restaurant_id == restaurant.id,
                            MenuItem.name == legacy_item_name,
                        )
                    )
                ).scalar_one_or_none()

            if existing_item is None:
                menu_item = MenuItem(restaurant_id=restaurant.id, **item_fields)
                session.add(menu_item)
                counts["menu_items_created"] += 1
            else:
                item_changed = False
                for field, val in item_fields.items():
                    if getattr(existing_item, field) != val:
                        setattr(existing_item, field, val)
                        item_changed = True
                if item_changed:
                    counts["menu_items_updated"] += 1

        now_utc = datetime.now(timezone.utc)
        for rev_spec in SEED_REVIEWS.get(key, []):
            existing_review = (
                await session.execute(
                    select(Review).where(
                        Review.restaurant_id == restaurant.id,
                        Review.user_id == traveller_user.id,
                        Review.comment == rev_spec["comment"],
                    )
                )
            ).scalar_one_or_none()

            if existing_review is None:
                analysis = analyze_review(rev_spec["comment"], rev_spec["rating"])
                created_dt = now_utc - timedelta(days=int(rev_spec.get("days_ago", 7)))
                review = Review(
                    restaurant_id=restaurant.id,
                    user_id=traveller_user.id,
                    booking_id=None,
                    rating=analysis["rating"],
                    comment=rev_spec["comment"],
                    absa_scores=analysis["absa_scores"],
                    nrc_score=analysis["nrc_score"],
                    liwc_score=analysis["liwc_score"],
                    dominant_emotion=analysis["dominant_emotion"],
                    created_at=created_dt,
                )
                session.add(review)
                counts["reviews_created"] += 1

        await session.flush()
        all_rest_reviews = list(
            (
                await session.execute(
                    select(Review).where(Review.restaurant_id == restaurant.id)
                )
            )
            .scalars()
            .all()
        )
        if all_rest_reviews:
            agg = aggregate_restaurant_scores(all_rest_reviews, now=now_utc)
            rest_ai_changed = False
            for ai_field, ai_val in agg.items():
                if getattr(restaurant, ai_field) != ai_val:
                    setattr(restaurant, ai_field, ai_val)
                    rest_ai_changed = True
            if rest_ai_changed and counts["restaurants_created"] == 0:
                counts["restaurants_updated"] += 1

        for slot_code in DEFAULT_PARKING_SLOT_CODES:
            existing_slot = (
                await session.execute(
                    select(ParkingSlot).where(
                        ParkingSlot.restaurant_id == restaurant.id,
                        ParkingSlot.slot_code == slot_code,
                    )
                )
            ).scalar_one_or_none()
            if existing_slot is None:
                session.add(
                    ParkingSlot(
                        restaurant_id=restaurant.id,
                        slot_code=slot_code,
                        status="vacant",
                    )
                )
                counts["parking_slots_created"] += 1

    security_user, security_created = await _get_or_create_user(
        session,
        email=DEMO_SECURITY_EMAIL,
        password="Security123!",
        name="Gate Security Officer",
        role="security",
        phone="+91 98470 00002",
    )
    if security_created:
        counts["users_created"] += 1
    if first_restaurant_id is not None and security_user.assigned_restaurant_id != first_restaurant_id:
        security_user.assigned_restaurant_id = first_restaurant_id

    await session.commit()
    return counts


async def main() -> None:
    print(f"Seeding DineGo database: {get_masked_db_url()}")
    try:
        async with async_session_factory() as session:
            counts = await seed_data(session)
        print(
            "Seed complete: "
            f"{counts['users_created']} users created, "
            f"{counts['restaurants_created']} restaurants created "
            f"({counts['restaurants_updated']} updated), "
            f"{counts['menu_items_created']} menu items created "
            f"({counts['menu_items_updated']} updated), "
            f"{counts['reviews_created']} reviews created, "
            f"{counts['parking_slots_created']} parking slots created."
        )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
