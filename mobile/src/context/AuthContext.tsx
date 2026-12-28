import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  ApiError,
  clearSessionTokens,
  getStoredTokens,
  setOnSessionInvalidatedListener,
  setOnTokensRefreshedListener,
  setSessionTokens,
} from '../lib/api-client';
import {
  deleteAccountRequest,
  getMeRequest,
  googleLoginRequest,
  loginRequest,
  logoutRequest,
  registerRequest,
} from '../lib/auth-api';
import { clearCachedAuthenticatedImages } from '../lib/fs-auth';
import type { TranslationKey } from '../lib/i18n';
import { getRuntimeApiBaseUrlResolution } from '../lib/runtime-env';
import type { UserProfile } from '../types/api';

export interface AuthContextValue {
  user: UserProfile | null;
  accessToken: string | null;
  isLoading: boolean;
  apiBaseUrl: string | null;
  apiWarning: string | null;
  authNotice: TranslationKey | null;
  clearAuthNotice: () => void;
  invalidateLocalSession: (notice?: TranslationKey) => Promise<void>;
  updateUserPreferredLanguage: (language: string | null) => void;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (idToken: string, termsAccepted?: boolean) => Promise<void>;
  register: (
    email: string,
    password: string,
    displayName: string,
    termsAccepted: boolean,
  ) => Promise<void>;
  deleteAccount: (payload: {
    currentPassword?: string;
    googleIdToken?: string;
    confirmationText: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const resolution = getRuntimeApiBaseUrlResolution();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<TranslationKey | null>(null);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const invalidateLocalSession = useCallback(async (notice?: TranslationKey) => {
    await clearSessionTokens();
    void clearCachedAuthenticatedImages();
    setAuthNotice(notice ?? null);
    setUser(null);
    setAccessToken(null);
  }, []);

  const updateUserPreferredLanguage = useCallback((language: string | null) => {
    setUser((prev) => (prev ? { ...prev, preferredLanguage: language } : prev));
  }, []);

  const syncAccessToken = useCallback(async () => {
    const tokens = await getStoredTokens();
    setAccessToken(tokens.accessToken);
  }, []);

  const refreshProfile = useCallback(async () => {
    const profile = await getMeRequest();
    setUser(profile);
    await syncAccessToken();
  }, [syncAccessToken]);

  useEffect(() => {
    setOnSessionInvalidatedListener(() => {
      void clearCachedAuthenticatedImages();
      setUser(null);
      setAccessToken(null);
    });
    setOnTokensRefreshedListener((newToken) => {
      setAccessToken(newToken);
    });
    return () => {
      setOnSessionInvalidatedListener(null);
      setOnTokensRefreshedListener(null);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      try {
        const tokens = await getStoredTokens();
        if (!tokens.accessToken && !tokens.refreshToken) {
          return;
        }
        if (!resolution.url) {
          return;
        }
        const profile = await getMeRequest();
        const latestTokens = await getStoredTokens();
        if (!active) return;
        setUser(profile);
        setAccessToken(latestTokens.accessToken);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          await clearSessionTokens();
          setUser(null);
          setAccessToken(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void hydrateSession();
    return () => {
      active = false;
    };
  }, [resolution.url]);

  const login = useCallback(
    async (email: string, password: string) => {
      const auth = await loginRequest(email.trim(), password);
      await setSessionTokens(auth.accessToken, auth.refreshToken);
      setAuthNotice(null);
      setAccessToken(auth.accessToken);
      try {
        const profile = await getMeRequest();
        setUser(profile);
      } catch {
        setUser({
          userId: auth.userId,
          email: auth.email,
          displayName: auth.displayName,
          avatarUrl: null,
          subscriptionTier: 'free',
          hasPassword: true,
          preferredLanguage: null,
        });
      }
    },
    [],
  );

  const loginWithGoogle = useCallback(async (idToken: string, termsAccepted?: boolean) => {
    const auth = await googleLoginRequest(idToken, termsAccepted);
    await setSessionTokens(auth.accessToken, auth.refreshToken);
    setAuthNotice(null);
    setAccessToken(auth.accessToken);
    try {
      const profile = await getMeRequest();
      setUser(profile);
    } catch {
      setUser({
        userId: auth.userId,
        email: auth.email,
        displayName: auth.displayName,
        avatarUrl: null,
        subscriptionTier: 'free',
        hasPassword: false,
        preferredLanguage: null,
      });
    }
  }, []);

  const register = useCallback(
    async (
      email: string,
      password: string,
      displayName: string,
      termsAccepted: boolean,
    ) => {
      const auth = await registerRequest(
        email.trim(),
        password,
        displayName.trim(),
        termsAccepted,
      );
      await setSessionTokens(auth.accessToken, auth.refreshToken);
      setAuthNotice(null);
      setAccessToken(auth.accessToken);
      try {
        const profile = await getMeRequest();
        setUser(profile);
      } catch {
        setUser({
          userId: auth.userId,
          email: auth.email,
          displayName: auth.displayName,
          avatarUrl: null,
          subscriptionTier: 'free',
          hasPassword: true,
          preferredLanguage: null,
        });
      }
    },
    [],
  );

  const deleteAccount = useCallback(
    async (payload: {
      currentPassword?: string;
      googleIdToken?: string;
      confirmationText: string;
    }) => {
      await deleteAccountRequest(payload);
      await invalidateLocalSession('auth.accountDeletedNotice');
    },
    [invalidateLocalSession],
  );

  const logout = useCallback(async () => {
    const { refreshToken } = await getStoredTokens();
    // Bump authGeneration & wipe SecureStore first so any in-flight refresh cannot resurrect session.
    await clearSessionTokens();
    void clearCachedAuthenticatedImages();
    setAuthNotice(null);
    setUser(null);
    setAccessToken(null);

    if (resolution.url && refreshToken) {
      try {
        await logoutRequest(refreshToken);
      } catch {
        // Local logout always succeeds even if offline or token already expired.
      }
    }
  }, [resolution.url]);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        isLoading,
        apiBaseUrl: resolution.url,
        apiWarning: resolution.warning,
        authNotice,
        clearAuthNotice,
        invalidateLocalSession,
        updateUserPreferredLanguage,
        login,
        loginWithGoogle,
        register,
        deleteAccount,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return ctx;
}
