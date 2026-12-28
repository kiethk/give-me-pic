"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { updatePreferredLanguage, type UserProfile } from "@/lib/api-client";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  createBoundT,
  type TranslateFn,
  type UiLocale,
} from "@/lib/i18n";
import {
  LANDING_LOCALE_STORAGE_KEY,
  LOCALE_STORAGE_KEY,
  LOCALE_SYNC_EVENT,
  decideServerLanguageSync,
  normalizeUiLocale,
  readStoredWebLocale,
  shouldApplySyncResponse,
} from "@/lib/i18n-sync";

export interface I18nContextValue {
  locale: UiLocale;
  bcp47: string;
  t: TranslateFn;
  setLocale: (next: UiLocale, options?: { syncRemote?: boolean }) => Promise<void>;
  syncServerProfile: (profile: Pick<UserProfile, "userId" | "preferredLanguage"> | null) => void;
  syncError: string | null;
  clearSyncError: () => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

let inMemoryLocaleOverride: UiLocale | null = null;
let isDispatchingSelf = false;

function subscribeLocale(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === LOCALE_STORAGE_KEY ||
      event.key === LANDING_LOCALE_STORAGE_KEY
    ) {
      inMemoryLocaleOverride = null;
      onStoreChange();
    }
  };

  const handleSyncEvent = (event: Event) => {
    if (!isDispatchingSelf) {
      const detail =
        event instanceof CustomEvent
          ? (event.detail as { locale?: unknown } | null)?.locale
          : null;
      inMemoryLocaleOverride =
        typeof detail === "string" ? normalizeUiLocale(detail) : null;
    }
    onStoreChange();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(LOCALE_SYNC_EVENT, handleSyncEvent);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(LOCALE_SYNC_EVENT, handleSyncEvent);
  };
}

function getLocaleSnapshot(): UiLocale {
  if (inMemoryLocaleOverride !== null) {
    return inMemoryLocaleOverride;
  }
  if (typeof window === "undefined") {
    return DEFAULT_LOCALE;
  }
  let appRaw: string | null = null;
  let landingRaw: string | null = null;
  try {
    appRaw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    landingRaw = window.localStorage.getItem(LANDING_LOCALE_STORAGE_KEY);
  } catch {
    // Ignore storage access errors (e.g. Safari private mode).
  }
  const navigatorTag = typeof navigator !== "undefined" ? navigator.language : null;
  return readStoredWebLocale(appRaw, landingRaw, navigatorTag);
}

function getLocaleServerSnapshot(): UiLocale {
  return DEFAULT_LOCALE;
}

function writeLocalLocale(next: UiLocale): void {
  inMemoryLocaleOverride = next;
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    window.localStorage.setItem(LANDING_LOCALE_STORAGE_KEY, next);
  } catch {
    // In-memory override keeps the UI updated when storage writes throw.
  }
  isDispatchingSelf = true;
  try {
    window.dispatchEvent(new CustomEvent(LOCALE_SYNC_EVENT, { detail: { locale: next } }));
  } finally {
    isDispatchingSelf = false;
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const locale = useSyncExternalStore(
    subscribeLocale,
    getLocaleSnapshot,
    getLocaleServerSnapshot,
  );

  const [syncFailed, setSyncFailed] = useState(false);

  const localeRef = useRef<UiLocale>(locale);
  const currentUserIdRef = useRef<string | null>(null);
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const syncSeqRef = useRef(0);
  const inFlightSyncCountRef = useRef(0);
  const hasPendingSyncFailureRef = useRef(false);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    if (pathname === "/") {
      return;
    }
    document.documentElement.lang = locale;
  }, [locale, pathname]);

  useEffect(() => {
    const handleExternalSync = () => {
      if (isDispatchingSelf) {
        return;
      }
      syncSeqRef.current += 1;
      hasPendingSyncFailureRef.current = false;
      setSyncFailed(false);
    };
    window.addEventListener(LOCALE_SYNC_EVENT, handleExternalSync);
    return () => window.removeEventListener(LOCALE_SYNC_EVENT, handleExternalSync);
  }, []);

  const clearSyncError = useCallback(() => {
    setSyncFailed(false);
  }, []);

  const syncServerProfile = useCallback(
    (profile: Pick<UserProfile, "userId" | "preferredLanguage"> | null) => {
      const serverUserId = profile?.userId ?? null;
      const decision = decideServerLanguageSync({
        serverPreferred: profile?.preferredLanguage,
        serverUserId,
        lastSyncedUserId: lastSyncedUserIdRef.current,
        hasPendingSyncFailure: hasPendingSyncFailureRef.current,
        inFlightSyncCount: inFlightSyncCountRef.current,
        currentLocale: localeRef.current,
      });

      if (decision.shouldResetSyncState) {
        syncSeqRef.current += 1;
        hasPendingSyncFailureRef.current = false;
        setSyncFailed(false);
      }

      currentUserIdRef.current = serverUserId;
      lastSyncedUserIdRef.current = serverUserId;

      if (decision.nextLocale !== null && decision.shouldPersist) {
        localeRef.current = decision.nextLocale;
        writeLocalLocale(decision.nextLocale);
      }
    },
    [],
  );

  const setLocale = useCallback(async (next: UiLocale, options?: { syncRemote?: boolean }) => {
    const syncRemote = options?.syncRemote !== false;
    const requestUserId = currentUserIdRef.current;
    const requestId = ++syncSeqRef.current;

    hasPendingSyncFailureRef.current = false;
    setSyncFailed(false);
    localeRef.current = next;
    writeLocalLocale(next);

    if (!syncRemote || requestUserId === null) {
      return;
    }

    inFlightSyncCountRef.current += 1;
    try {
      await updatePreferredLanguage(next);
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
    } finally {
      inFlightSyncCountRef.current = Math.max(0, inFlightSyncCountRef.current - 1);
    }
  }, []);

  const t = useMemo(() => createBoundT(locale), [locale]);
  const bcp47 = useMemo(
    () => SUPPORTED_LOCALES.find((item) => item.code === locale)?.bcp47 ?? "en-US",
    [locale],
  );
  const syncError = syncFailed ? t("language.syncFailed") : null;

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      bcp47,
      t,
      setLocale,
      syncServerProfile,
      syncError,
      clearSyncError,
    }),
    [locale, bcp47, t, setLocale, syncServerProfile, syncError, clearSyncError],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return ctx;
}
