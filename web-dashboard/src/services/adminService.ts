import { apiClient, unwrapApiResponse } from './apiClient';

export interface AdminPlatformStats {
  total_users: number;
  total_restaurants: number;
  verified_restaurants: number;
  pending_verifications: number;
  total_bookings: number;
}

export interface AdminVerificationItem {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string | null;
  restaurant_cuisine: string | null;
  owner_name: string;
  owner_email: string;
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

export interface AdminReviewPayload {
  action: 'approve' | 'reject';
  admin_notes?: string;
  rejection_reason?: string;
}

export interface AdminRestaurantItem {
  id: string;
  name: string;
  city: string | null;
  cuisine: string | null;
  address: string;
  phone: string | null;
  contact_email: string | null;
  status: 'verified' | 'pending_verification' | 'rejected' | 'suspended' | string;
  is_open: boolean;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  latest_verification_status: string | null;
  created_at: string;
}

export async function getAdminStats(): Promise<AdminPlatformStats> {
  const res = await apiClient.get<AdminPlatformStats>('/api/v1/admin/stats');
  return unwrapApiResponse(res, 'Failed to load platform stats.');
}

export async function listVerifications(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending'
): Promise<AdminVerificationItem[]> {
  const res = await apiClient.get<AdminVerificationItem[]>(
    `/api/v1/admin/verifications?status=${encodeURIComponent(status)}`
  );
  return unwrapApiResponse(res, 'Failed to load KYC verification queue.');
}

export async function reviewVerification(
  verificationId: string,
  payload: AdminReviewPayload
): Promise<AdminVerificationItem> {
  const res = await apiClient.patch<AdminVerificationItem>(
    `/api/v1/admin/verifications/${verificationId}`,
    payload
  );
  return unwrapApiResponse(res, 'Failed to submit verification decision.');
}

export async function listAllRestaurants(
  status?: 'verified' | 'pending_verification' | 'rejected' | 'suspended' | 'all'
): Promise<AdminRestaurantItem[]> {
  const query = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiClient.get<AdminRestaurantItem[]>(
    `/api/v1/admin/restaurants${query}`
  );
  return unwrapApiResponse(res, 'Failed to load registered restaurants.');
}

export async function updateRestaurantStatus(
  restaurantId: string,
  status: 'verified' | 'pending_verification' | 'rejected' | 'suspended',
  reason?: string
): Promise<AdminRestaurantItem> {
  const res = await apiClient.patch<AdminRestaurantItem>(
    `/api/v1/admin/restaurants/${restaurantId}/status`,
    { status, reason }
  );
  return unwrapApiResponse(res, 'Failed to update restaurant status.');
}
