import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const USER_STORAGE_KEY = 'dinego_auth_user';
export const ACCESS_TOKEN_KEY = 'dinego_access_token';
export const REFRESH_TOKEN_KEY = 'dinego_refresh_token';

export async function safeStorageGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function safeStorageSet(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      localStorage.setItem(key, value);
    } catch {}
    return;
  }
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {}
}

export async function safeStorageDelete(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      localStorage.removeItem(key);
    } catch {}
    return;
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {}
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
