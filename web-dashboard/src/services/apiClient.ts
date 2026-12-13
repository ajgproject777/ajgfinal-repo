import type { ApiResponse, BackendHealth } from '../types';

export const API_BASE_URL: string = (
  (import.meta.env.VITE_API_BASE_URL as string) || 'http://localhost:8000'
).replace(/\/+$/, '');

const ACCESS_TOKEN_KEY = 'dinego_owner_access_token';
const REFRESH_TOKEN_KEY = 'dinego_owner_refresh_token';

export function getAccessToken(): string | null {
  try {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setTokens(accessToken: string, refreshToken: string): void {
  try {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function clearTokens(): void {
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    sessionStorage.removeItem('dinego_selected_restaurant_id');
  } catch {
    // Ignore
  }
}

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  unauthorizedListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  });
}

export function formatFastApiError(payload: any, fallback: string): string {
  if (!payload) return fallback;
  const detail = payload.detail ?? payload.message;
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((entry: any) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry.msg === 'string') {
          const loc = Array.isArray(entry.loc)
            ? entry.loc.filter((part: any) => part !== 'body').join('.')
            : '';
          return loc ? `${loc}: ${entry.msg}` : entry.msg;
        }
        return '';
      })
      .filter(Boolean);
    if (messages.length > 0) {
      return messages.join('; ');
    }
  }
  return fallback;
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = getRefreshToken();
      if (!refreshToken) {
        return null;
      }

      try {
        const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });

        if (!response.ok) {
          clearTokens();
          notifyUnauthorized();
          return null;
        }

        const json = await response.json();
        if (json?.access_token && json?.refresh_token) {
          setTokens(json.access_token, json.refresh_token);
          return json.access_token as string;
        }

        clearTokens();
        notifyUnauthorized();
        return null;
      } catch {
        return null;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

function isAuthEndpoint(normalizedEndpoint: string): boolean {
  return (
    normalizedEndpoint.startsWith('/api/v1/auth/login') ||
    normalizedEndpoint.startsWith('/api/v1/auth/register') ||
    normalizedEndpoint.startsWith('/api/v1/auth/refresh') ||
    normalizedEndpoint.startsWith('/auth/login') ||
    normalizedEndpoint.startsWith('/auth/register') ||
    normalizedEndpoint.startsWith('/auth/refresh')
  );
}

export interface WebRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  token?: string | null;
  auth?: boolean;
}

async function performRequest<T = unknown>(
  endpoint: string,
  options: WebRequestOptions = {},
  hasRetried = false
): Promise<ApiResponse<T>> {
  const { body, token, auth = true, headers = {}, ...rest } = options;
  const normalized = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };

  const activeToken =
    token !== undefined ? token : auth ? getAccessToken() : null;
  if (activeToken) {
    requestHeaders.Authorization = `Bearer ${activeToken}`;
  }

  try {
    const response = await fetch(`${API_BASE_URL}${normalized}`, {
      ...rest,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (
      response.status === 401 &&
      auth &&
      !hasRetried &&
      !isAuthEndpoint(normalized)
    ) {
      const newToken = await refreshAccessTokenSingleFlight();
      if (newToken) {
        return performRequest<T>(endpoint, { ...options, token: newToken }, true);
      }
    }

    const status = response.status;
    let data: T | null = null;
    let error: string | null = null;

    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      const json = await response.json();
      if (response.ok) {
        data = json as T;
      } else {
        error = formatFastApiError(json, `Request failed with status ${status}`);
      }
    } else {
      const text = await response.text();
      if (!response.ok) {
        error = text || `Request failed with status ${status}`;
      }
    }

    return { data, error, status };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to connect to FastAPI backend.';
    return {
      data: null,
      error: message,
      status: 0,
    };
  }
}

export function unwrapApiResponse<T>(res: ApiResponse<T>, fallbackError: string): T {
  if (res.error || res.data === null) {
    throw new Error(res.error || fallbackError);
  }
  return res.data;
}

export async function fetchHealth(): Promise<ApiResponse<BackendHealth>> {
  return performRequest<BackendHealth>('/api/v1/health', { method: 'GET', auth: false });
}

export const apiClient = {
  getHealth: fetchHealth,

  get: <T = unknown>(endpoint: string, options?: Omit<WebRequestOptions, 'method' | 'body'>) =>
    performRequest<T>(endpoint, { ...options, method: 'GET' }),

  post: <T = unknown>(
    endpoint: string,
    body?: unknown,
    options?: Omit<WebRequestOptions, 'method' | 'body'>
  ) => performRequest<T>(endpoint, { ...options, method: 'POST', body }),

  patch: <T = unknown>(
    endpoint: string,
    body?: unknown,
    options?: Omit<WebRequestOptions, 'method' | 'body'>
  ) => performRequest<T>(endpoint, { ...options, method: 'PATCH', body }),

  delete: <T = unknown>(endpoint: string, options?: Omit<WebRequestOptions, 'method' | 'body'>) =>
    performRequest<T>(endpoint, { ...options, method: 'DELETE' }),
};
