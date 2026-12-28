import {
  DEFAULT_LOCALE,
  LANDING_LOCALE_STORAGE_KEY,
  LOCALE_STORAGE_KEY,
  normalizeUiLocale,
  type UiLocale,
} from './i18n-engine.ts';

export const LOCALE_SYNC_EVENT = 'givemepic-locale-sync';

export { LANDING_LOCALE_STORAGE_KEY, LOCALE_STORAGE_KEY, normalizeUiLocale };

export interface ServerLanguageSyncParams {
  serverPreferred: string | null | undefined;
  serverUserId: string | null;
  lastSyncedUserId: string | null;
  hasPendingSyncFailure: boolean;
  inFlightSyncCount: number;
  currentLocale: UiLocale;
}

export interface ServerLanguageSyncDecision {
  nextLocale: UiLocale | null;
  shouldPersist: boolean;
  shouldResetSyncState: boolean;
}

export interface ShouldApplySyncResponseParams {
  requestId: number;
  latestRequestId: number;
  requestUserId: string | null;
  currentUserId: string | null;
}

export function readStoredWebLocale(
  appRaw: string | null | undefined,
  landingRaw: string | null | undefined,
  navigatorTag?: string | null,
): UiLocale {
  return (
    normalizeUiLocale(appRaw) ??
    normalizeUiLocale(landingRaw) ??
    normalizeUiLocale(navigatorTag) ??
    DEFAULT_LOCALE
  );
}

export function decideServerLanguageSync(
  params: ServerLanguageSyncParams,
): ServerLanguageSyncDecision {
  const {
    serverPreferred,
    serverUserId,
    lastSyncedUserId,
    hasPendingSyncFailure,
    inFlightSyncCount,
    currentLocale,
  } = params;

  const isUserChanged = serverUserId !== lastSyncedUserId;

  if (serverUserId === null) {
    return {
      nextLocale: null,
      shouldPersist: false,
      shouldResetSyncState: isUserChanged,
    };
  }

  // Keep unsynced or in-flight local language choice during same-user refreshes.
  if (!isUserChanged && (hasPendingSyncFailure || inFlightSyncCount > 0)) {
    return {
      nextLocale: null,
      shouldPersist: false,
      shouldResetSyncState: false,
    };
  }

  const normalizedServer = normalizeUiLocale(serverPreferred);
  if (normalizedServer === null || normalizedServer === currentLocale) {
    return {
      nextLocale: null,
      shouldPersist: false,
      shouldResetSyncState: isUserChanged,
    };
  }

  return {
    nextLocale: normalizedServer,
    shouldPersist: true,
    shouldResetSyncState: isUserChanged,
  };
}

export function shouldApplySyncResponse(
  params: ShouldApplySyncResponseParams,
): boolean {
  return (
    params.requestId === params.latestRequestId &&
    params.requestUserId === params.currentUserId
  );
}
