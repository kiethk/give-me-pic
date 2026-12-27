import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { updateLanguageRequest } from '../lib/auth-api';
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  createBoundT,
  type TranslateFn,
  type UiLocale,
} from '../lib/i18n';
import {
  decideInitialHydration,
  decideServerLanguageSync,
  shouldApplySyncResponse,
} from '../lib/i18n-sync';
import { useAuth } from './AuthContext';

export interface I18nContextValue {
  locale: UiLocale;
  bcp47: string;
  isHydrated: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  t: TranslateFn;
  setLocale: (next: UiLocale) => Promise<void>;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: isAuthLoading, updateUserPreferredLanguage } = useAuth();

  const [locale, setLocaleState] = useState<UiLocale>(DEFAULT_LOCALE);
  const [isStorageSettled, setIsStorageSettled] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);

  const didUserSetRef = useRef(false);
  const syncSeqRef = useRef(0);
  const currentUserIdRef = useRef<string | null>(null);
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const hasPendingSyncFailureRef = useRef(false);
  const localeRef = useRef<UiLocale>(DEFAULT_LOCALE);

  // Keep refs updated synchronously so async callbacks never read stale values.
  currentUserIdRef.current = user?.userId ?? null;
  localeRef.current = locale;

  useEffect(() => {
    let active = true;

    async function hydrateFromStorage() {
      let raw: string | null = null;
      try {
        raw = await AsyncStorage.getItem(LOCALE_STORAGE_KEY);
      } catch {
        raw = null;
      }

      if (!active) return;

      if (!didUserSetRef.current) {
        const decision = decideInitialHydration(raw);
        localeRef.current = decision.locale;
        setLocaleState(decision.locale);
      }
      setIsStorageSettled(true);
    }

    void hydrateFromStorage();
    return () => {
      active = false;
    };
  }, []);

  // Wait for BOTH AsyncStorage and AuthProvider before flipping isHydrated = true (zero flash).
  useEffect(() => {
    if (!isStorageSettled || isAuthLoading) {
      return;
    }

    const serverUserId = user?.userId ?? null;
    const decision = decideServerLanguageSync({
      serverPreferred: user?.preferredLanguage,
      serverUserId,
      lastSyncedUserId: lastSyncedUserIdRef.current,
      hasPendingSyncFailure: hasPendingSyncFailureRef.current,
      currentLocale: localeRef.current,
    });

    if (decision.shouldResetSyncState) {
      hasPendingSyncFailureRef.current = false;
      setSyncFailed(false);
    }

    if (decision.nextLocale !== null) {
      localeRef.current = decision.nextLocale;
      setLocaleState(decision.nextLocale);
    }

    if (decision.shouldPersist && decision.nextLocale !== null) {
      void AsyncStorage.setItem(LOCALE_STORAGE_KEY, decision.nextLocale).catch(() => {});
    }

    lastSyncedUserIdRef.current = serverUserId;

    if (!isHydrated) {
      setIsHydrated(true);
    }
  }, [isAuthLoading, isHydrated, isStorageSettled, user?.preferredLanguage, user?.userId]);

  const clearSyncError = useCallback(() => {
    setSyncFailed(false);
  }, []);

  const setLocale = useCallback(
    async (next: UiLocale) => {
      didUserSetRef.current = true;
      localeRef.current = next;
      setLocaleState(next);
      setSyncFailed(false);
      hasPendingSyncFailureRef.current = false;

      const requestUserId = currentUserIdRef.current;
      const requestId = ++syncSeqRef.current;

      // Guard storage writes separately so restricted web storage never aborts account PATCH.
      try {
        await AsyncStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // Keep in-memory choice and still attempt server sync.
      }

      if (
        !requestUserId ||
        !shouldApplySyncResponse({
          requestId,
          latestRequestId: syncSeqRef.current,
          requestUserId,
          currentUserId: currentUserIdRef.current,
        })
      ) {
        return;
      }

      try {
        await updateLanguageRequest(next);
        if (
          shouldApplySyncResponse({
            requestId,
            latestRequestId: syncSeqRef.current,
            requestUserId,
            currentUserId: currentUserIdRef.current,
          })
        ) {
          hasPendingSyncFailureRef.current = false;
          setSyncFailed(false);
          updateUserPreferredLanguage(next);
        }
      } catch {
        if (
          shouldApplySyncResponse({
            requestId,
            latestRequestId: syncSeqRef.current,
            requestUserId,
            currentUserId: currentUserIdRef.current,
          })
        ) {
          hasPendingSyncFailureRef.current = true;
          setSyncFailed(true);
        }
      }
    },
    [updateUserPreferredLanguage],
  );

  const bcp47 = useMemo(() => {
    const matched = SUPPORTED_LOCALES.find((item) => item.code === locale);
    return matched ? matched.bcp47 : SUPPORTED_LOCALES[0].bcp47;
  }, [locale]);

  const t = useMemo(() => createBoundT(locale), [locale]);

  const syncError = syncFailed ? t('language.syncFailed') : null;

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      bcp47,
      isHydrated,
      syncError,
      clearSyncError,
      t,
      setLocale,
    }),
    [bcp47, clearSyncError, isHydrated, locale, setLocale, syncError, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside <I18nProvider>.');
  }
  return ctx;
}
