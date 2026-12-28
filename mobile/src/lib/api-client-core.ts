import type { ApiErrorPayload, AuthResponse, QuotaType } from '../types/api.ts';

export class QuotaExceededError extends Error {
  readonly quotaType?: QuotaType;

  constructor(message: string, quotaType?: QuotaType) {
    super(message);
    this.name = 'QuotaExceededError';
    this.quotaType = quotaType;
  }
}

export class ConsentRequiredError extends Error {
  readonly code = 'CONSENT_REQUIRED';

  constructor(message: string) {
    super(message);
    this.name = 'ConsentRequiredError';
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfterSeconds?: number;

  constructor(message: string, status: number, code?: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface StoredTokens {
  accessToken: string | null;
  refreshToken: string | null;
}

export interface TokenStorage {
  getTokens(): Promise<StoredTokens>;
  setTokens(accessToken: string, refreshToken: string): Promise<void>;
  clearTokens(): Promise<void>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ApiClientDeps {
  getApiBaseUrl: () => string | null;
  tokenStore: TokenStorage;
  fetchImpl?: FetchLike;
  onSessionInvalidated?: () => void;
  onTokensRefreshed?: (accessToken: string) => void;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  skipAuth?: boolean;
}

export interface ApiClient {
  apiFetch<T>(path: string, options?: ApiRequestOptions): Promise<T>;
  setSessionTokens(accessToken: string, refreshToken: string): Promise<void>;
  clearSessionTokens(): Promise<void>;
  bumpAuthGeneration(): number;
  getAuthGeneration(): number;
  refreshAccessTokenSingleFlight(): Promise<string>;
  getStoredTokens(): Promise<StoredTokens>;
  resolveUrl(pathOrUrl: string): string;
}

export function createApiClient(deps: ApiClientDeps): ApiClient {
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((input, init) => fetch(input, init));

  let authGeneration = 0;
  let refreshInFlight: Promise<string> | null = null;

  function bumpAuthGeneration(): number {
    authGeneration += 1;
    refreshInFlight = null;
    return authGeneration;
  }

  function getAuthGeneration(): number {
    return authGeneration;
  }

  function resolveUrl(pathOrUrl: string): string {
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
      return pathOrUrl;
    }
    const base = deps.getApiBaseUrl();
    if (!base) {
      throw new ApiError(
        'API server URL is not configured. Check your LAN Wi-Fi or EXPO_PUBLIC_API_URL.',
        503,
      );
    }
    const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
    return `${base}${normalizedPath}`;
  }

  async function setSessionTokens(accessToken: string, refreshToken: string): Promise<void> {
    bumpAuthGeneration();
    await deps.tokenStore.setTokens(accessToken, refreshToken);
  }

  async function clearSessionTokens(): Promise<void> {
    bumpAuthGeneration();
    await deps.tokenStore.clearTokens();
  }

  async function getStoredTokens(): Promise<StoredTokens> {
    return deps.tokenStore.getTokens();
  }

  async function performRefresh(): Promise<string> {
    const capturedGeneration = authGeneration;
    const { refreshToken } = await deps.tokenStore.getTokens();
    if (!refreshToken) {
      throw new ApiError('Session expired. Please sign in again.', 401);
    }

    const url = resolveUrl('/api/auth/refresh');
    // Never auto-retry a timed-out or failed /api/auth/refresh request (prevents replay revocation).
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ refreshToken }),
    });

    const data = (await response.json().catch(() => null)) as
      | (AuthResponse & ApiErrorPayload)
      | null;

    if (!response.ok) {
      if ((response.status === 401 || response.status === 403) && capturedGeneration === authGeneration) {
        await deps.tokenStore.clearTokens();
        deps.onSessionInvalidated?.();
      }
      throw new ApiError(
        data?.message || 'Session expired. Please sign in again.',
        response.status,
        data?.code,
      );
    }

    if (!data?.accessToken || !data?.refreshToken) {
      throw new ApiError('Invalid refresh response from server.', 500);
    }

    // Guard against logout / account switch / password change occurring while refresh was in flight.
    if (capturedGeneration !== authGeneration) {
      throw new ApiError('Session changed during token refresh.', 401);
    }

    await deps.tokenStore.setTokens(data.accessToken, data.refreshToken);
    deps.onTokensRefreshed?.(data.accessToken);
    return data.accessToken;
  }

  function refreshAccessTokenSingleFlight(): Promise<string> {
    if (refreshInFlight) {
      return refreshInFlight;
    }

    const currentPromise = performRefresh().finally(() => {
      if (refreshInFlight === currentPromise) {
        refreshInFlight = null;
      }
    });

    refreshInFlight = currentPromise;
    return currentPromise;
  }

  async function executeFetch(
    url: string,
    options: ApiRequestOptions,
    accessToken: string | null,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      ...(options.headers ?? {}),
    };

    let serializedBody: BodyInit | undefined;
    if (options.body !== undefined) {
      if (typeof FormData !== 'undefined' && options.body instanceof FormData) {
        serializedBody = options.body;
      } else if (typeof options.body === 'string') {
        if (!headers['Content-Type']) {
          headers['Content-Type'] = 'application/json';
        }
        serializedBody = options.body;
      } else {
        if (!headers['Content-Type']) {
          headers['Content-Type'] = 'application/json';
        }
        serializedBody = JSON.stringify(options.body);
      }
    }

    if (!options.skipAuth && accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    return fetchImpl(url, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'omit',
      body: serializedBody,
      signal: options.signal,
    });
  }

  async function parseErrorAndThrow(response: Response): Promise<never> {
    const data = (await response.json().catch(() => null)) as ApiErrorPayload | null;
    if (response.status === 402 || data?.code === 'QUOTA_EXCEEDED') {
      throw new QuotaExceededError(
        data?.message || 'Quota limit reached. Upgrade to Pro to continue.',
        data?.quotaType,
      );
    }
    let retryAfterSeconds: number | undefined;
    if (response.status === 429) {
      const retryHeader = response.headers?.get?.('Retry-After');
      if (retryHeader) {
        const parsed = Number(retryHeader);
        if (Number.isFinite(parsed) && parsed >= 0) {
          retryAfterSeconds = Math.max(1, Math.ceil(parsed));
        }
      }
    }
    if (response.status === 428 || data?.code === 'CONSENT_REQUIRED') {
      throw new ConsentRequiredError(
        data?.message || 'Please accept the Terms of Service and Privacy Policy to create your account.',
      );
    }
    throw new ApiError(
      data?.message || `Request failed with status ${response.status}`,
      response.status,
      data?.code,
      retryAfterSeconds,
    );
  }

  async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const url = resolveUrl(path);
    const tokens = options.skipAuth ? { accessToken: null, refreshToken: null } : await deps.tokenStore.getTokens();
    let response = await executeFetch(url, options, tokens.accessToken);

    if (response.status === 401 && !options.skipAuth) {
      const refreshedAccess = await refreshAccessTokenSingleFlight();
      response = await executeFetch(url, options, refreshedAccess);
    }

    if (!response.ok) {
      return parseErrorAndThrow(response);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    if (!text) {
      return undefined as T;
    }
    return JSON.parse(text) as T;
  }

  return {
    apiFetch,
    setSessionTokens,
    clearSessionTokens,
    bumpAuthGeneration,
    getAuthGeneration,
    refreshAccessTokenSingleFlight,
    getStoredTokens,
    resolveUrl,
  };
}
