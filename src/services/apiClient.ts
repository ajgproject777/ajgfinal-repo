import { API_BASE_URL } from '../config';
import {
  clearStoredAuth,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from './tokenStorage';

export interface ApiResponse<T = any> {
  data: T | null;
  error: string | null;
  status: number;
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: any;
  token?: string | null;
  auth?: boolean;
  timeoutMs?: number;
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
    } catch {}
  });
}

/**
 * Normalize FastAPI error payloads (`detail` string or validation error list)
 * into a human-readable message.
 */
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
      const refreshToken = await getRefreshToken();
      if (!refreshToken) {
        return null;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_token: refreshToken }),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!response.ok) {
          await clearStoredAuth();
          notifyUnauthorized();
          return null;
        }

        const json = await response.json();
        if (json?.access_token && json?.refresh_token) {
          await setTokens(json.access_token, json.refresh_token);
          return json.access_token as string;
        }

        await clearStoredAuth();
        notifyUnauthorized();
        return null;
      } catch {
        clearTimeout(timer);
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

async function performRequest<T = any>(
  endpoint: string,
  options: RequestOptions = {},
  hasRetried = false
): Promise<ApiResponse<T>> {
  const {
    body,
    token,
    auth = true,
    timeoutMs = 12000,
    headers = {},
    ...rest
  } = options;

  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${normalizedEndpoint}`;

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };

  const activeToken =
    token !== undefined ? token : auth ? await getAccessToken() : null;
  if (activeToken) {
    requestHeaders.Authorization = `Bearer ${activeToken}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...rest,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (
      response.status === 401 &&
      auth &&
      !hasRetried &&
      !isAuthEndpoint(normalizedEndpoint)
    ) {
      const newAccessToken = await refreshAccessTokenSingleFlight();
      if (newAccessToken) {
        return performRequest<T>(
          endpoint,
          { ...options, token: newAccessToken },
          true
        );
      }
    }

    const status = response.status;
    let data: T | null = null;
    let error: string | null = null;

    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      const json = await response.json();
      if (response.ok) {
        data = json;
      } else {
        error = formatFastApiError(
          json,
          `Request failed with status ${status}`
        );
      }
    } else {
      const text = await response.text();
      if (!response.ok) {
        error = text || `Request failed with status ${status}`;
      }
    }

    return { data, error, status };
  } catch (err: any) {
    clearTimeout(timer);
    const isTimeout = err?.name === 'AbortError';
    const rawMsg = typeof err?.message === 'string' ? err.message : '';
    const isNetworkError =
      !rawMsg ||
      rawMsg === 'Network request failed' ||
      rawMsg === 'Failed to fetch' ||
      rawMsg.toLowerCase().includes('network');
    return {
      data: null,
      error: isTimeout
        ? `Request timed out reaching ${API_BASE_URL}. Check Wi-Fi and backend server.`
        : isNetworkError
          ? `Cannot reach DineGo server at ${API_BASE_URL}. Check Wi-Fi and backend server.`
          : `${rawMsg} (${API_BASE_URL})`,
      status: isTimeout ? 408 : 0,
    };
  }
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<ApiResponse<T>> {
  return performRequest<T>(endpoint, options, false);
}

export function unwrapApiResponse<T>(res: ApiResponse<T>, fallbackError: string): T {
  if (res.error || res.data === null) {
    throw new Error(res.error || fallbackError);
  }
  return res.data;
}

export const apiClient = {
  get: <T = any>(
    endpoint: string,
    options?: Omit<RequestOptions, 'method' | 'body'>
  ) => apiRequest<T>(endpoint, { ...options, method: 'GET' }),

  post: <T = any>(
    endpoint: string,
    body?: any,
    options?: Omit<RequestOptions, 'method' | 'body'>
  ) => apiRequest<T>(endpoint, { ...options, method: 'POST', body }),

  patch: <T = any>(
    endpoint: string,
    body?: any,
    options?: Omit<RequestOptions, 'method' | 'body'>
  ) => apiRequest<T>(endpoint, { ...options, method: 'PATCH', body }),

  put: <T = any>(
    endpoint: string,
    body?: any,
    options?: Omit<RequestOptions, 'method' | 'body'>
  ) => apiRequest<T>(endpoint, { ...options, method: 'PUT', body }),

  delete: <T = any>(
    endpoint: string,
    options?: Omit<RequestOptions, 'method' | 'body'>
  ) => apiRequest<T>(endpoint, { ...options, method: 'DELETE' }),

  checkHealth: async () => {
    return apiRequest<{ status: string; app: string; version: string }>(
      '/api/v1/health',
      { auth: false }
    );
  },
};
