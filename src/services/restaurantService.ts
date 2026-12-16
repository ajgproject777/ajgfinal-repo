import { DEMO_LATENCY_MS, DEMO_MODE, HERO_IMAGE_URI } from '../config';
import {
  MOCK_RESTAURANTS,
  MOCK_MENU_ITEMS,
  RestaurantData,
  MenuItem,
} from '../data/mockData';
import { apiClient, unwrapApiResponse } from './apiClient';

export type RouteQuery = { from: string; destination: string };

export type RestaurantFilters = {
  search?: string;
  cuisine?: string;
  priceRange?: '₹' | '₹₹' | '₹₹₹';
  openOnly?: boolean;
  maxDetourKm?: number;
};

export type RestaurantResult = RestaurantData;

export interface BackendRestaurantOut {
  id: string;
  name: string;
  tagline?: string | null;
  description?: string | null;
  cuisine?: string | null;
  price_range: string;
  rating: number;
  reviews_count: number;
  address: string;
  city?: string | null;
  latitude: number;
  longitude: number;
  phone?: string | null;
  contact_email?: string | null;
  opening_hours?: string | null;
  image_uri?: string | null;
  off_route_km: number;
  detour_minutes: number;
  amenities?: string[] | null;
  is_open: boolean;
  status: string;
}

interface BackendMenuItemOut {
  id: string;
  restaurant_id: string;
  name: string;
  description?: string | null;
  price: number;
  category: string;
  is_veg: boolean;
  is_available: boolean;
  image_uri?: string | null;
  prep_time_minutes: number;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const VALID_CATEGORIES: MenuItem['category'][] = [
  'Starters',
  'Main Course',
  'Beverages',
  'Desserts',
];

function normalizeCategory(category: string): MenuItem['category'] {
  const match = VALID_CATEGORIES.find(
    (c) => c.toLowerCase() === category.trim().toLowerCase()
  );
  return match || 'Main Course';
}

export function mapBackendRestaurant(r: BackendRestaurantOut): RestaurantData {
  const validPrice =
    r.price_range === '₹' || r.price_range === '₹₹' || r.price_range === '₹₹₹'
      ? r.price_range
      : '₹₹';

  return {
    id: r.id,
    name: r.name,
    tagline: r.tagline || r.cuisine || 'Verified Dining Stop',
    cuisine: r.cuisine || 'Multi-Cuisine',
    rating: r.rating ?? 4.5,
    reviewsCount: r.reviews_count ?? 0,
    priceRange: validPrice,
    address: r.address,
    city: r.city || '',
    latitude: r.latitude,
    longitude: r.longitude,
    phone: r.phone || '',
    openingHours: r.opening_hours || 'Open Daily',
    offRouteKm: r.off_route_km ?? 0,
    detourMinutes: r.detour_minutes ?? 0,
    nextSlot: '7:30 PM',
    imageUri: r.image_uri || HERO_IMAGE_URI,
    description:
      r.description || 'Verified restaurant & cafe ready for route reservations and pre-orders.',
    popularDishes: [],
    amenities: Array.isArray(r.amenities) ? r.amenities : [],
    routeCorridor: r.city ? `${r.city}` : 'Travel Route',
    routeKmMark: 0,
    isOpen: r.is_open,
    isSample: false,
  };
}

function mapBackendMenuItem(item: BackendMenuItemOut): MenuItem {
  return {
    id: item.id,
    restaurantId: item.restaurant_id,
    name: item.name,
    description: item.description || '',
    price: item.price,
    category: normalizeCategory(item.category),
    isVeg: item.is_veg,
    isAvailable: item.is_available,
    imageUri: item.image_uri || HERO_IMAGE_URI,
    prepTimeMinutes: item.prep_time_minutes ?? 15,
  };
}

export async function searchAlongRoute(
  _query: RouteQuery,
  filters?: RestaurantFilters
): Promise<RestaurantResult[]> {
  if (DEMO_MODE) {
    await wait(DEMO_LATENCY_MS);
    return MOCK_RESTAURANTS.filter((r) => {
      if (filters?.priceRange && r.priceRange !== filters.priceRange) return false;
      if (filters?.cuisine && !r.cuisine.toLowerCase().includes(filters.cuisine.toLowerCase())) {
        return false;
      }
      if (filters?.search) {
        const q = filters.search.toLowerCase();
        const hay = `${r.name} ${r.city} ${r.cuisine} ${r.address}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters?.maxDetourKm !== undefined && r.offRouteKm > filters.maxDetourKm) {
        return false;
      }
      return true;
    });
  }

  const params = new URLSearchParams();
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  if (filters?.cuisine?.trim()) params.set('cuisine', filters.cuisine.trim());
  if (filters?.priceRange) params.set('price_range', filters.priceRange);
  if (filters?.openOnly) params.set('open_only', 'true');
  if (filters?.maxDetourKm !== undefined) {
    params.set('max_detour_km', String(filters.maxDetourKm));
  }

  const qs = params.toString();
  const endpoint = qs ? `/api/v1/restaurants?${qs}` : '/api/v1/restaurants';
  const res = await apiClient.get<BackendRestaurantOut[]>(endpoint, { auth: false });
  const rows = unwrapApiResponse(res, 'Could not load restaurants.');
  return rows.map(mapBackendRestaurant);
}

export async function fetchRestaurantById(
  id: string
): Promise<RestaurantData | undefined> {
  if (DEMO_MODE) {
    return MOCK_RESTAURANTS.find((r) => r.id === id);
  }

  const res = await apiClient.get<BackendRestaurantOut>(`/api/v1/restaurants/${id}`, {
    auth: false,
  });
  if (res.status === 404) {
    return undefined;
  }
  const row = unwrapApiResponse(res, 'Could not load restaurant details.');
  return mapBackendRestaurant(row);
}

export async function fetchMenuByRestaurant(
  restaurantId: string
): Promise<MenuItem[]> {
  if (DEMO_MODE) {
    return MOCK_MENU_ITEMS[restaurantId] || [];
  }

  const res = await apiClient.get<BackendMenuItemOut[]>(
    `/api/v1/restaurants/${restaurantId}/menu`,
    { auth: false }
  );
  const rows = unwrapApiResponse(res, 'Could not load menu.');
  return rows.map(mapBackendMenuItem);
}

export function getRestaurantById(id: string): RestaurantData | undefined {
  return MOCK_RESTAURANTS.find((r) => r.id === id);
}

export function getMenuByRestaurant(restaurantId: string): MenuItem[] {
  return MOCK_MENU_ITEMS[restaurantId] || [];
}
