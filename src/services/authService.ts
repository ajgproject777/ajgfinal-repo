import { DEMO_LATENCY_MS, DEMO_MODE } from '../config';
import { apiClient, unwrapApiResponse } from './apiClient';
import { clearStoredAuth, getRefreshToken, setTokens } from './tokenStorage';

export type AuthUser = {
  id?: string;
  name: string;
  email: string;
  phone?: string | null;
  role?: 'traveller' | 'owner';
};

export type RegisterInput = {
  name: string;
  email: string;
  phone: string;
  password: string;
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
  is_active: boolean;
  created_at: string;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function mapBackendUser(user: BackendUserResponse): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role === 'owner' || user.role === 'admin' ? 'owner' : 'traveller',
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
    return mapBackendUser(me);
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
