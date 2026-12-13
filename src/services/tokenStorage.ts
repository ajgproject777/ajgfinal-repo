import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const USER_STORAGE_KEY = 'dinego_auth_user';
export const ACCESS_TOKEN_KEY = 'dinego_access_token';
export const REFRESH_TOKEN_KEY = 'dinego_refresh_token';

// In-memory fallback prevents silent failures if SecureStore rejects an oversized value
// or is unavailable in an environment.
const memoryStore = new Map<string, string>();
const SECURESTORE_BYTE_LIMIT = 2048;

export async function safeStorageGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return localStorage.getItem(key) ?? memoryStore.get(key) ?? null;
    } catch {
      return memoryStore.get(key) ?? null;
    }
  }
  try {
    const stored = await SecureStore.getItemAsync(key);
    return stored ?? memoryStore.get(key) ?? null;
  } catch (err) {
    if (__DEV__) {
      console.warn(`[tokenStorage] SecureStore get failed for ${key}:`, err);
    }
    return memoryStore.get(key) ?? null;
  }
}

export async function safeStorageSet(key: string, value: string): Promise<void> {
  memoryStore.set(key, value);
  if (Platform.OS === 'web') {
    try {
      localStorage.setItem(key, value);
    } catch {}
    return;
  }
  if (value.length > SECURESTORE_BYTE_LIMIT) {
    if (__DEV__) {
      console.warn(
        `[tokenStorage] Value for ${key} (${value.length} bytes) exceeds SecureStore 2048-byte limit; keeping in memory only.`
      );
    }
    return;
  }
  try {
    await SecureStore.setItemAsync(key, value);
  } catch (err) {
    if (__DEV__) {
      console.warn(`[tokenStorage] SecureStore set failed for ${key}:`, err);
    }
  }
}

export async function safeStorageDelete(key: string): Promise<void> {
  memoryStore.delete(key);
  if (Platform.OS === 'web') {
    try {
      localStorage.removeItem(key);
    } catch {}
    return;
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch (err) {
    if (__DEV__) {
      console.warn(`[tokenStorage] SecureStore delete failed for ${key}:`, err);
    }
  }
}

export async function getAccessToken(): Promise<string | null> {
  return safeStorageGet(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  return safeStorageGet(REFRESH_TOKEN_KEY);
}

export async function setTokens(accessToken: string, refreshToken: string): Promise<void> {
  await Promise.all([
    safeStorageSet(ACCESS_TOKEN_KEY, accessToken),
    safeStorageSet(REFRESH_TOKEN_KEY, refreshToken),
  ]);
}

export async function clearStoredAuth(): Promise<void> {
  await Promise.all([
    safeStorageDelete(USER_STORAGE_KEY),
    safeStorageDelete(ACCESS_TOKEN_KEY),
    safeStorageDelete(REFRESH_TOKEN_KEY),
  ]);
}
