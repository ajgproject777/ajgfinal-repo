import type { OwnerUser } from '../types';
import {
  apiClient,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
  unwrapApiResponse,
} from './apiClient';

interface BackendTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

interface BackendUserResponse {
  id: string;
  email: string;
  name: string;
  role: string;
  phone?: string | null;
  is_active: boolean;
  created_at: string;
}

interface BackendOwnerRegisterResponse extends BackendTokenResponse {
  user: BackendUserResponse;
  restaurant: {
    id: string;
    name: string;
    cuisine?: string | null;
    city?: string | null;
    status: string;
  };
  verification: {
    id: string;
    document_type: string;
    license_number?: string | null;
    status: string;
  };
}

export interface RegisterOwnerInput {
  name: string;
  email: string;
  phone?: string;
  password: string;
  restaurant_name: string;
  cuisine: string;
  address: string;
  city: string;
  contact_email?: string;
  document_type: 'fssai_license' | 'gstin_certificate' | 'business_registration';
  license_number: string;
  document_url: string;
  submitted_notes?: string;
}

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function mapOwnerUser(u: BackendUserResponse): OwnerUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone ?? null,
    role: u.role === 'admin' ? 'admin' : 'owner',
    avatarInitials: computeInitials(u.name),
  };
}

export async function loginOwner(email: string, password: string): Promise<OwnerUser> {
  const tokenRes = await apiClient.post<BackendTokenResponse>(
    '/api/v1/auth/login',
    { email: email.trim(), password },
    { auth: false }
  );
  const tokens = unwrapApiResponse(tokenRes, 'Invalid email or password.');
  setTokens(tokens.access_token, tokens.refresh_token);

  try {
    const meRes = await apiClient.get<BackendUserResponse>('/api/v1/users/me', {
      token: tokens.access_token,
    });
    const me = unwrapApiResponse(meRes, 'Could not load account profile.');
    if (me.role !== 'owner' && me.role !== 'admin') {
      clearTokens();
      throw new Error('This portal is for restaurant & cafe owners only.');
    }
    return mapOwnerUser(me);
  } catch (err) {
    clearTokens();
    throw err;
  }
}

export async function registerOwner(input: RegisterOwnerInput): Promise<OwnerUser> {
  const payload = {
    name: input.name.trim(),
    email: input.email.trim(),
    phone: input.phone?.trim() || null,
    password: input.password,
    restaurant_name: input.restaurant_name.trim(),
    cuisine: input.cuisine.trim(),
    address: input.address.trim(),
    city: input.city.trim(),
    contact_email: input.contact_email?.trim() || null,
    document_type: input.document_type,
    license_number: input.license_number.trim(),
    document_url: input.document_url.trim(),
    submitted_notes: input.submitted_notes?.trim() || null,
  };

  const res = await apiClient.post<BackendOwnerRegisterResponse>(
    '/api/v1/auth/register-owner',
    payload,
    { auth: false }
  );
  const data = unwrapApiResponse(res, 'Could not complete partner registration.');
  setTokens(data.access_token, data.refresh_token);
  return mapOwnerUser(data.user);
}

export async function restoreOwnerSession(): Promise<OwnerUser | null> {
  const accessToken = getAccessToken();
  const refreshToken = getRefreshToken();
  if (!accessToken && !refreshToken) {
    return null;
  }

  try {
    const meRes = await apiClient.get<BackendUserResponse>('/api/v1/users/me');
    if (meRes.error || !meRes.data) {
      clearTokens();
      return null;
    }
    if (meRes.data.role !== 'owner' && meRes.data.role !== 'admin') {
      clearTokens();
      return null;
    }
    return mapOwnerUser(meRes.data);
  } catch {
    clearTokens();
    return null;
  }
}

export async function logoutOwner(): Promise<void> {
  const refreshToken = getRefreshToken();
  if (refreshToken) {
    try {
      await apiClient.post(
        '/api/v1/auth/revoke',
        { refresh_token: refreshToken },
        { auth: false }
      );
    } catch {
      // Best-effort revocation
    }
  }
  clearTokens();
}
