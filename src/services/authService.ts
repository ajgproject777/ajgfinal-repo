import { DEMO_LATENCY_MS, DEMO_MODE } from '../config';
import { apiClient, unwrapApiResponse } from './apiClient';
import { clearStoredAuth, getRefreshToken, setTokens } from './tokenStorage';

export type AuthUser = {
  id?: string;
  name: string;
  email: string;
  phone?: string | null;
  role?: 'traveller' | 'owner' | 'security' | 'admin';
  assignedRestaurantId?: string | null;
};

export type RegisterInput = {
  name: string;
  email: string;
  phone: string;
  password: string;
};

export type VerificationDocumentType =
  | 'fssai_license'
  | 'gstin_certificate'
  | 'business_registration';

export type OwnerRegisterInput = {
  name: string;
  email: string;
  phone?: string;
  password: string;
  restaurant_name: string;
  cuisine: string;
  address: string;
  city: string;
  contact_email?: string;
  document_type: VerificationDocumentType;
  license_number: string;
  document_url: string;
  submitted_notes?: string;
};

export type UpdateProfileInput = {
  name: string;
  phone?: string | null;
};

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
  assigned_restaurant_id?: string | null;
  is_active: boolean;
  created_at: string;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function mapBackendUser(user: BackendUserResponse): AuthUser {
  const role =
    user.role === 'admin'
      ? 'admin'
      : user.role === 'owner'
        ? 'owner'
        : user.role === 'security'
          ? 'security'
          : 'traveller';
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    role,
    assignedRestaurantId: user.assigned_restaurant_id ?? null,
  };
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const res = await apiClient.get<BackendUserResponse>('/api/v1/users/me');
  const me = unwrapApiResponse(res, 'Could not load user profile.');
  return mapBackendUser(me);
}

export async function signIn(email: string, password: string): Promise<AuthUser> {
  if (DEMO_MODE) {
    await wait(DEMO_LATENCY_MS);
    return { name: '', email: email.trim() };
  }

  const tokenRes = await apiClient.post<BackendTokenResponse>(
    '/api/v1/auth/login',
    { email: email.trim(), password },
    { auth: false }
  );
  const tokens = unwrapApiResponse(tokenRes, 'Invalid email or password.');
  await setTokens(tokens.access_token, tokens.refresh_token);

  try {
    const meRes = await apiClient.get<BackendUserResponse>('/api/v1/users/me', {
      token: tokens.access_token,
    });
    const me = unwrapApiResponse(meRes, 'Could not fetch user profile.');
    const mapped = mapBackendUser(me);
    if (mapped.role === 'admin') {
      await clearStoredAuth();
      throw new Error('Admin accounts must sign in via the DineGo Web Admin Portal.');
    }
    return mapped;
  } catch (err) {
    await clearStoredAuth();
    throw err;
  }
}

export async function register(input: RegisterInput): Promise<AuthUser> {
  if (DEMO_MODE) {
    await wait(DEMO_LATENCY_MS);
    return {
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim() || null,
      role: 'traveller',
    };
  }

  const tokenRes = await apiClient.post<BackendTokenResponse>(
    '/api/v1/auth/register',
    {
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim() || null,
      password: input.password,
    },
    { auth: false }
  );
  const tokens = unwrapApiResponse(tokenRes, 'Could not create your account.');
  await setTokens(tokens.access_token, tokens.refresh_token);

  try {
    const meRes = await apiClient.get<BackendUserResponse>('/api/v1/users/me', {
      token: tokens.access_token,
    });
    const me = unwrapApiResponse(meRes, 'Could not fetch user profile.');
    const mapped = mapBackendUser(me);
    if (mapped.role === 'admin') {
      await clearStoredAuth();
      throw new Error('Admin accounts must sign in via the DineGo Web Admin Portal.');
    }
    return mapped;
  } catch (err) {
    await clearStoredAuth();
    throw err;
  }
}

export async function registerOwner(input: OwnerRegisterInput): Promise<AuthUser> {
  if (DEMO_MODE) {
    await wait(DEMO_LATENCY_MS);
    return {
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone?.trim() || null,
      role: 'owner',
    };
  }

  const res = await apiClient.post<BackendTokenResponse>(
    '/api/v1/auth/register-owner',
    {
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone?.trim() || null,
      password: input.password,
      restaurant_name: input.restaurant_name.trim(),
      cuisine: input.cuisine.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      latitude: 0.0,
      longitude: 0.0,
      contact_email: input.contact_email?.trim() || null,
      document_type: input.document_type,
      license_number: input.license_number.trim(),
      document_url: input.document_url.trim(),
      submitted_notes: input.submitted_notes?.trim() || null,
    },
    { auth: false }
  );
  const tokens = unwrapApiResponse(res, 'Could not register your restaurant or cafe.');
  await setTokens(tokens.access_token, tokens.refresh_token);

  try {
    const meRes = await apiClient.get<BackendUserResponse>('/api/v1/users/me', {
      token: tokens.access_token,
    });
    const me = unwrapApiResponse(meRes, 'Could not load owner profile.');
    return mapBackendUser(me);
  } catch (err) {
    await clearStoredAuth();
    throw err;
  }
}

export async function signOut(): Promise<void> {
  if (!DEMO_MODE) {
    try {
      const refreshToken = await getRefreshToken();
      if (refreshToken) {
        await apiClient.post(
          '/api/v1/auth/revoke',
          { refresh_token: refreshToken },
          { auth: false }
        );
      }
    } catch {
      // Best-effort revocation; always clear local tokens
    }
  }
  await clearStoredAuth();
}

export async function updateProfile(
  input: UpdateProfileInput
): Promise<Partial<AuthUser>> {
  if (DEMO_MODE) {
    await wait(300);
    return {
      name: input.name.trim(),
      phone: input.phone?.trim() || null,
    };
  }

  const res = await apiClient.patch<BackendUserResponse>('/api/v1/users/me', {
    name: input.name.trim(),
    phone: input.phone?.trim() || null,
  });
  const updated = unwrapApiResponse(res, 'Could not update profile.');
  return mapBackendUser(updated);
}

export async function requestPasswordReset(_email: string): Promise<void> {
  if (DEMO_MODE) {
    await wait(DEMO_LATENCY_MS);
    return;
  }
  throw new Error('Password reset via email is not available on the server yet.');
}
