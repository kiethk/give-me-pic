import {
  ApiError,
  ConsentRequiredError,
  QuotaExceededError,
  createApiClient,
  type ApiClient,
  type ApiRequestOptions,
  type StoredTokens,
  type TokenStorage,
} from './api-client-core';
import { getRuntimeApiBaseUrl } from './runtime-env';
import { secureTokenStore } from './token-store';

let sessionInvalidatedListener: (() => void) | null = null;
let tokensRefreshedListener: ((accessToken: string) => void) | null = null;

export function setOnSessionInvalidatedListener(listener: (() => void) | null): void {
  sessionInvalidatedListener = listener;
}

export function setOnTokensRefreshedListener(
  listener: ((accessToken: string) => void) | null,
): void {
  tokensRefreshedListener = listener;
}

export const apiClient: ApiClient = createApiClient({
  getApiBaseUrl: getRuntimeApiBaseUrl,
  tokenStore: secureTokenStore,
  onSessionInvalidated: () => {
    sessionInvalidatedListener?.();
  },
  onTokensRefreshed: (accessToken: string) => {
    tokensRefreshedListener?.(accessToken);
  },
});

export function apiFetch<T>(path: string, options?: ApiRequestOptions): Promise<T> {
  return apiClient.apiFetch<T>(path, options);
}

export function setSessionTokens(accessToken: string, refreshToken: string): Promise<void> {
  return apiClient.setSessionTokens(accessToken, refreshToken);
}

export function clearSessionTokens(): Promise<void> {
  return apiClient.clearSessionTokens();
}

export function bumpAuthGeneration(): number {
  return apiClient.bumpAuthGeneration();
}

export function getAuthGeneration(): number {
  return apiClient.getAuthGeneration();
}

export function refreshAccessTokenSingleFlight(): Promise<string> {
  return apiClient.refreshAccessTokenSingleFlight();
}

export function getStoredTokens(): Promise<StoredTokens> {
  return apiClient.getStoredTokens();
}

export {
  ApiError,
  ConsentRequiredError,
  QuotaExceededError,
  createApiClient,
  type ApiClient,
  type ApiRequestOptions,
  type StoredTokens,
  type TokenStorage,
};
