import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { StoredTokens, TokenStorage } from './api-client-core';

const ACCESS_TOKEN_KEY = 'givemepic.access_token';
const REFRESH_TOKEN_KEY = 'givemepic.refresh_token';

// Dev-only in-memory + sessionStorage fallback for Expo Web UI preview.
// Native iOS/Android ALWAYS use hardware-backed expo-secure-store.
let webMemoryTokens: StoredTokens = { accessToken: null, refreshToken: null };

function getWebSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export const secureTokenStore: TokenStorage = {
  async getTokens(): Promise<StoredTokens> {
    if (Platform.OS === 'web') {
      const storage = getWebSessionStorage();
      if (storage) {
        return {
          accessToken: storage.getItem(ACCESS_TOKEN_KEY),
          refreshToken: storage.getItem(REFRESH_TOKEN_KEY),
        };
      }
      return { ...webMemoryTokens };
    }

    const [accessToken, refreshToken] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
    ]);
    return { accessToken, refreshToken };
  },

  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    if (Platform.OS === 'web') {
      webMemoryTokens = { accessToken, refreshToken };
      const storage = getWebSessionStorage();
      if (storage) {
        storage.setItem(ACCESS_TOKEN_KEY, accessToken);
        storage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      }
      return;
    }

    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken),
    ]);
  },

  async clearTokens(): Promise<void> {
    if (Platform.OS === 'web') {
      webMemoryTokens = { accessToken: null, refreshToken: null };
      const storage = getWebSessionStorage();
      if (storage) {
        storage.removeItem(ACCESS_TOKEN_KEY);
        storage.removeItem(REFRESH_TOKEN_KEY);
      }
      return;
    }

    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    ]);
  },
};
