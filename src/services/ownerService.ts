import { apiClient, unwrapApiResponse } from './apiClient';

export interface OwnerVerificationRecord {
  id: string;
  restaurant_id: string;
  document_type: string;
  document_url: string;
  license_number: string | null;
  submitted_notes: string | null;
  status: 'pending' | 'approved' | 'rejected' | string;
  reviewed_at: string | null;
  admin_notes: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface OwnerRestaurant {
  id: string;
  owner_id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  cuisine: string | null;
  price_range: string;
  rating: number;
  reviews_count: number;
  address: string;
  city: string | null;
  latitude: number;
  longitude: number;
  phone: string | null;
  contact_email: string | null;
  opening_hours: string | null;
  image_uri: string | null;
  amenities: string[];
  is_open: boolean;
  status: 'verified' | 'pending_verification' | 'rejected' | 'suspended' | string;
  latest_verification: OwnerVerificationRecord | null;
}

export interface OwnerBookingItem {
  id: string;
  menu_item_id: string | null;
  item_name: string;
  unit_price: number;
  quantity: number;
}

export interface OwnerBooking {
  id: string;
  booking_ref: string;
  restaurant_id: string;
  restaurant_name: string;
  customer: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
  };
  booking_date: string;
  booking_time: string;
  guests: number;
  notes: string | null;
  status: 'pending' | 'confirmed' | 'rejected' | 'completed' | 'cancelled' | string;
  rejection_reason: string | null;
  order_status: string | null;
  total_amount: number;
  items: OwnerBookingItem[];
  created_at: string;
  updated_at: string;
}

export interface OwnerMenuItem {
  id: string;
  restaurant_id: string;
  name: string;
  description: string | null;
  price: number;
  category: string;
  is_veg: boolean;
  is_available: boolean;
  image_uri: string | null;
  prep_time_minutes: number;
}

export type OwnerBookingAction = 'confirm' | 'reject' | 'complete' | 'cancel';

export async function fetchMyRestaurants(): Promise<OwnerRestaurant[]> {
  const res = await apiClient.get<OwnerRestaurant[]>('/api/v1/owner/restaurants');
  return unwrapApiResponse(res, 'Could not load your restaurants.');
}

export async function fetchMyVerification(
  restaurantId: string
): Promise<OwnerVerificationRecord[]> {
  const res = await apiClient.get<OwnerVerificationRecord[]>(
    `/api/v1/owner/restaurants/${restaurantId}/verification`
  );
  return unwrapApiResponse(res, 'Could not load KYC verification records.');
}

export async function fetchOwnerBookings(
  restaurantId: string
): Promise<OwnerBooking[]> {
  const res = await apiClient.get<OwnerBooking[]>(
    `/api/v1/owner/bookings?restaurant_id=${encodeURIComponent(restaurantId)}`
  );
  return unwrapApiResponse(res, 'Could not load restaurant bookings.');
}

export async function updateBookingStatus(
  bookingId: string,
  action: OwnerBookingAction,
  rejectionReason?: string
): Promise<OwnerBooking> {
  const res = await apiClient.patch<OwnerBooking>(
    `/api/v1/owner/bookings/${bookingId}/status`,
    {
      action,
      rejection_reason: rejectionReason?.trim() || undefined,
    }
  );
  return unwrapApiResponse(res, 'Could not update booking status.');
}

export async function fetchOwnerMenu(
  restaurantId: string
): Promise<OwnerMenuItem[]> {
  const res = await apiClient.get<OwnerMenuItem[]>(
    `/api/v1/owner/restaurants/${restaurantId}/menu`
  );
  return unwrapApiResponse(res, 'Could not load restaurant menu.');
}

export async function toggleOwnerMenuItem(
  itemId: string,
  isAvailable: boolean
): Promise<OwnerMenuItem> {
  const res = await apiClient.patch<OwnerMenuItem>(
    `/api/v1/owner/menu/${itemId}`,
    { is_available: isAvailable }
  );
  return unwrapApiResponse(res, 'Could not update menu item availability.');
}

export async function toggleRestaurantOpen(
  restaurantId: string,
  isOpen: boolean
): Promise<OwnerRestaurant> {
  const res = await apiClient.patch<OwnerRestaurant>(
    `/api/v1/owner/restaurants/${restaurantId}`,
    { is_open: isOpen }
  );
  return unwrapApiResponse(res, 'Could not update restaurant open status.');
}
