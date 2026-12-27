import {
  detectDeviceLocale,
  normalizeUiLocale,
  type UiLocale,
} from './i18n-engine.ts';

export interface InitialHydrationDecision {
  locale: UiLocale;
  shouldPersist: boolean;
}

export interface ServerLanguageSyncParams {
  serverPreferred: string | null | undefined;
  serverUserId: string | null;
  lastSyncedUserId: string | null;
  hasPendingSyncFailure: boolean;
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

export function decideInitialHydration(
  storedRaw: string | null | undefined,
  deviceTag?: string | null,
): InitialHydrationDecision {
  const normalizedStored = normalizeUiLocale(storedRaw);
  const locale = normalizedStored ?? detectDeviceLocale(deviceTag);
  return { locale, shouldPersist: false };
}

export function decideServerLanguageSync(
  params: ServerLanguageSyncParams,
): ServerLanguageSyncDecision {
  const {
    serverPreferred,
    serverUserId,
    lastSyncedUserId,
    hasPendingSyncFailure,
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

  // Keep unsynced local language choice during same-user refreshProfile() calls.
  if (!isUserChanged && hasPendingSyncFailure) {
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
