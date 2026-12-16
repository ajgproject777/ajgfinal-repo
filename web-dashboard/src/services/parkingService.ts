import { apiClient, unwrapApiResponse } from './apiClient';

export interface OwnerParkingSlot {
  id: string;
  slot_code: string;
  status: 'vacant' | 'reserved' | 'occupied' | string;
  booking_id?: string | null;
  booking_ref?: string | null;
  reserved_at?: string | null;
  release_after?: string | null;
  updated_at: string;
}

export interface OwnerParkingSummary {
  restaurant_id: string;
  restaurant_name?: string | null;
  total_slots: number;
  vacant_slots: number;
  reserved_slots: number;
  occupied_slots: number;
  slots: OwnerParkingSlot[];
}

export interface SecurityStaffMember {
  id: string;
  name: string;
  email: string;
  role: string;
  assigned_restaurant_id?: string | null;
  restaurant_name?: string | null;
  created_at?: string | null;
}

export interface CreateSecurityStaffPayload {
  name: string;
  email: string;
  password: string;
  restaurant_id: string;
}

export async function fetchOwnerParking(
  restaurantId?: string | null
): Promise<OwnerParkingSummary> {
  const query = restaurantId ? `?restaurant_id=${encodeURIComponent(restaurantId)}` : '';
  const res = await apiClient.get<OwnerParkingSummary>(`/api/v1/owner/parking${query}`);
  return unwrapApiResponse(res, 'Could not load parking slot status.');
}

export async function fetchOwnerStaff(
  restaurantId?: string | null
): Promise<SecurityStaffMember[]> {
  const query = restaurantId ? `?restaurant_id=${encodeURIComponent(restaurantId)}` : '';
  const res = await apiClient.get<SecurityStaffMember[]>(`/api/v1/owner/staff${query}`);
  return unwrapApiResponse(res, 'Could not load gate security staff.');
}

export async function createOwnerStaff(
  payload: CreateSecurityStaffPayload
): Promise<SecurityStaffMember> {
  const res = await apiClient.post<SecurityStaffMember>('/api/v1/owner/staff', payload);
  return unwrapApiResponse(res, 'Could not create security staff account.');
}
