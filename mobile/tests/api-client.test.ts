import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveApiBaseUrl } from '../src/lib/env.ts';
import { getAuthImageHeaders } from '../src/lib/auth-headers.ts';
import {
  ApiError,
  QuotaExceededError,
  createApiClient,
  type TokenStorage,
} from '../src/lib/api-client-core.ts';

function createMemoryTokenStorage(initial?: { accessToken: string | null; refreshToken: string | null }): TokenStorage & {
  reads: number;
  writes: Array<{ accessToken: string; refreshToken: string }>;
  clears: number;
} {
  let access = initial?.accessToken ?? null;
  let refresh = initial?.refreshToken ?? null;
  const store = {
    reads: 0,
    writes: [] as Array<{ accessToken: string; refreshToken: string }>,
    clears: 0,
    async getTokens() {
      store.reads += 1;
      return { accessToken: access, refreshToken: refresh };
    },
    async setTokens(accessToken: string, refreshToken: string) {
      access = accessToken;
      refresh = refreshToken;
      store.writes.push({ accessToken, refreshToken });
    },
    async clearTokens() {
      access = null;
      refresh = null;
      store.clears += 1;
    },
  };
  return store;
}

describe('resolveApiBaseUrl', () => {
  it('auto-derives LAN HTTP URL in dev when hostUri is RFC-1918 IPv4', () => {
    const result = resolveApiBaseUrl({ hostUri: '192.168.1.42:8081', isDev: true });
    assert.deepEqual(result, {
      url: 'http://192.168.1.42:8080',
      warning: null,
    });
  });

  it('accepts 10.x and 172.16-31.x RFC-1918 hosts in dev', () => {
    assert.equal(resolveApiBaseUrl({ hostUri: '10.0.2.15:8081', isDev: true }).url, 'http://10.0.2.15:8080');
    assert.equal(resolveApiBaseUrl({ hostUri: '172.16.5.10:8081', isDev: true }).url, 'http://172.16.5.10:8080');
    assert.equal(resolveApiBaseUrl({ hostUri: '172.31.255.1:8081', isDev: true }).url, 'http://172.31.255.1:8080');
    assert.equal(resolveApiBaseUrl({ hostUri: '172.32.0.1:8081', isDev: true }).url, null);
  });

  it('accepts localhost in dev only when running Expo Web preview', () => {
    assert.deepEqual(
      resolveApiBaseUrl({ hostUri: 'localhost:8081', isDev: true, isWeb: true }),
      { url: 'http://localhost:8080', warning: null },
    );
    assert.equal(
      resolveApiBaseUrl({ hostUri: 'localhost:8081', isDev: true, isWeb: false }).url,
      null,
    );
  });

  it('returns null + actionable warning on Expo tunnel host without EXPO_PUBLIC_API_URL', () => {
    const result = resolveApiBaseUrl({ hostUri: 'abc-xyz.exp.direct:80', isDev: true });
    assert.equal(result.url, null);
    assert.ok(result.warning && result.warning.includes('EXPO_PUBLIC_API_URL'));
  });

  it('throws in production when EXPO_PUBLIC_API_URL is non-HTTPS', () => {
    assert.throws(
      () => resolveApiBaseUrl({ envUrl: 'http://insecure.example.com', isDev: false }),
      /https:\/\//i,
    );
  });

  it('accepts HTTPS EXPO_PUBLIC_API_URL in production and strips trailing slash', () => {
    const result = resolveApiBaseUrl({ envUrl: 'https://api.givemepic.app/', isDev: false });
    assert.deepEqual(result, {
      url: 'https://api.givemepic.app',
      warning: null,
    });
  });
});

describe('getAuthImageHeaders', () => {
  const apiBase = 'http://192.168.1.42:8080';

  it('attaches Bearer token for relative /api paths', () => {
    assert.deepEqual(getAuthImageHeaders('/api/media/123/image', apiBase, 'tok'), {
      Authorization: 'Bearer tok',
    });
  });

  it('attaches Bearer token when URI strictly matches apiBaseUrl origin', () => {
    assert.deepEqual(
      getAuthImageHeaders('http://192.168.1.42:8080/api/media/123/image', apiBase, 'tok'),
      { Authorization: 'Bearer tok' },
    );
  });

  it('omits Bearer token for third-party hosts (Supabase S3, MinIO, Google avatars)', () => {
    assert.equal(
      getAuthImageHeaders('https://lh3.googleusercontent.com/a/photo', apiBase, 'tok'),
      undefined,
    );
    assert.equal(
      getAuthImageHeaders('https://xyz.supabase.co/storage/v1/object/sign/bucket/key', apiBase, 'tok'),
      undefined,
    );
    assert.equal(
      getAuthImageHeaders('http://192.168.1.42:9000/bucket/key', apiBase, 'tok'),
      undefined,
    );
  });

  it('omits headers when accessToken is null', () => {
    assert.equal(getAuthImageHeaders('/api/media/123/image', apiBase, null), undefined);
  });
});

describe('createApiClient', () => {
  it('passes credentials: "omit" on every fetch call', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const tokenStore = createMemoryTokenStorage({ accessToken: 'a1', refreshToken: 'r1' });
    const client = createApiClient({
      getApiBaseUrl: () => 'http://192.168.1.42:8080',
      tokenStore,
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    await client.apiFetch('/api/subjects');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init?.credentials, 'omit');
  });

  it('deduplicates concurrent 401 refreshes via single-flight mutex and retries both calls', async () => {
    const tokenStore = createMemoryTokenStorage({ accessToken: 'old-access', refreshToken: 'r1' });
    let refreshCalls = 0;
    const authHeadersSeen: string[] = [];

    const client = createApiClient({
      getApiBaseUrl: () => 'http://192.168.1.42:8080',
      tokenStore,
      fetchImpl: async (url, init) => {
        const target = String(url);
        const headers = new Headers(init?.headers);
        if (target.endsWith('/api/auth/refresh')) {
          refreshCalls += 1;
          await new Promise((r) => setTimeout(r, 15));
          return new Response(
            JSON.stringify({ accessToken: 'new-access', refreshToken: 'r2', userId: 'u1', email: 'a@b.com', displayName: 'A' }),
            { status: 200 },
          );
        }
        const auth = headers.get('Authorization') ?? '';
        authHeadersSeen.push(auth);
        if (auth === 'Bearer old-access') {
          return new Response(JSON.stringify({ message: 'Expired' }), { status: 401 });
        }
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      },
    });

    const [res1, res2] = await Promise.all([
      client.apiFetch<{ items: unknown[] }>('/api/subjects'),
      client.apiFetch<{ items: unknown[] }>('/api/media'),
    ]);

    assert.deepEqual(res1, { items: [] });
    assert.deepEqual(res2, { items: [] });
    assert.equal(refreshCalls, 1);
    assert.equal(tokenStore.writes.length, 1);
    assert.deepEqual(tokenStore.writes[0], { accessToken: 'new-access', refreshToken: 'r2' });
    assert.ok(authHeadersSeen.includes('Bearer new-access'));
  });

  it('refuses to persist refreshed tokens if clearSessionTokens() bumps authGeneration mid-refresh', async () => {
    const tokenStore = createMemoryTokenStorage({ accessToken: 'old-access', refreshToken: 'r1' });
    let resolveRefresh!: (res: Response) => void;

    const client = createApiClient({
      getApiBaseUrl: () => 'http://192.168.1.42:8080',
      tokenStore,
      fetchImpl: async (url) => {
        const target = String(url);
        if (target.endsWith('/api/auth/refresh')) {
          return new Promise<Response>((resolve) => {
            resolveRefresh = resolve;
          });
        }
        return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
      },
    });

    const reqPromise = client.apiFetch('/api/subjects').catch((err) => err);
    // Allow request + refresh call to start
    await new Promise((r) => setTimeout(r, 10));
    const genBeforeLogout = client.getAuthGeneration();
    await client.clearSessionTokens();
    assert.equal(client.getAuthGeneration(), genBeforeLogout + 1);

    resolveRefresh(
      new Response(
        JSON.stringify({ accessToken: 'stale-new', refreshToken: 'r2', userId: 'u1', email: 'a@b.com', displayName: 'A' }),
        { status: 200 },
      ),
    );

    const result = await reqPromise;
    assert.ok(result instanceof Error);
    assert.equal(tokenStore.writes.length, 0);
    const current = await tokenStore.getTokens();
    assert.equal(current.accessToken, null);
    assert.equal(current.refreshToken, null);
  });

  it('never auto-retries a timed-out or network-failed POST /api/auth/refresh', async () => {
    const tokenStore = createMemoryTokenStorage({ accessToken: 'old-access', refreshToken: 'r1' });
    let refreshAttempts = 0;

    const client = createApiClient({
      getApiBaseUrl: () => 'http://192.168.1.42:8080',
      tokenStore,
      fetchImpl: async (url) => {
        if (String(url).endsWith('/api/auth/refresh')) {
          refreshAttempts += 1;
          throw new Error('Network request timed out');
        }
        return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
      },
    });

    await assert.rejects(() => client.apiFetch('/api/subjects'), /Network request timed out|Session expired/i);
    assert.equal(refreshAttempts, 1);
  });

  it('throws QuotaExceededError on 402 response with quotaType', async () => {
    const tokenStore = createMemoryTokenStorage({ accessToken: 'a1', refreshToken: 'r1' });
    const client = createApiClient({
      getApiBaseUrl: () => 'http://192.168.1.42:8080',
      tokenStore,
      fetchImpl: async () =>
        new Response(JSON.stringify({ message: 'Photo limit reached', quotaType: 'photos' }), { status: 402 }),
    });

    await assert.rejects(
      () => client.apiFetch('/api/media/confirm-upload', { method: 'POST', body: {} }),
      (err: unknown) => err instanceof QuotaExceededError && err.quotaType === 'photos',
    );
  });

  it('throws ApiError with status on non-401/402 errors', async () => {
    const tokenStore = createMemoryTokenStorage({ accessToken: 'a1', refreshToken: 'r1' });
    const client = createApiClient({
      getApiBaseUrl: () => 'http://192.168.1.42:8080',
      tokenStore,
      fetchImpl: async () =>
        new Response(JSON.stringify({ message: 'Validation failed' }), { status: 400 }),
    });

    await assert.rejects(
      () => client.apiFetch('/api/subjects', { method: 'POST', body: { name: '' } }),
      (err: unknown) => err instanceof ApiError && err.status === 400 && err.message === 'Validation failed',
    );
  });

  it('invokes onTokensRefreshed on silent 401 refresh and skips it if authGeneration changed', async () => {
    const tokenStore = createMemoryTokenStorage({ accessToken: 'old-access', refreshToken: 'r1' });
    const refreshedTokens: string[] = [];

    const client = createApiClient({
      getApiBaseUrl: () => 'http://192.168.1.42:8080',
      tokenStore,
      onTokensRefreshed: (token) => {
        refreshedTokens.push(token);
      },
      fetchImpl: async (url, init) => {
        const target = String(url);
        if (target.endsWith('/api/auth/refresh')) {
          return new Response(
            JSON.stringify({ accessToken: 'rotated-access', refreshToken: 'r2', userId: 'u1', email: 'a@b.com', displayName: 'A' }),
            { status: 200 },
          );
        }
        const auth = new Headers(init?.headers).get('Authorization');
        if (auth === 'Bearer old-access') {
          return new Response(JSON.stringify({ message: 'Expired' }), { status: 401 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    await client.apiFetch('/api/subjects');
    assert.deepEqual(refreshedTokens, ['rotated-access']);

    // Now test stale refresh after logout bumps authGeneration
    const tokenStore2 = createMemoryTokenStorage({ accessToken: 'old-2', refreshToken: 'r1' });
    const refreshedTokens2: string[] = [];
    let resolveRefresh!: (res: Response) => void;

    const client2 = createApiClient({
      getApiBaseUrl: () => 'http://192.168.1.42:8080',
      tokenStore: tokenStore2,
      onTokensRefreshed: (token) => {
        refreshedTokens2.push(token);
      },
      fetchImpl: async (url) => {
        if (String(url).endsWith('/api/auth/refresh')) {
          return new Promise<Response>((resolve) => {
            resolveRefresh = resolve;
          });
        }
        return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
      },
    });

    const req = client2.apiFetch('/api/subjects').catch((err) => err);
    await new Promise((r) => setTimeout(r, 10));
    await client2.clearSessionTokens();
    resolveRefresh(
      new Response(
        JSON.stringify({ accessToken: 'stale-token', refreshToken: 'r2', userId: 'u1', email: 'a@b.com', displayName: 'A' }),
        { status: 200 },
      ),
    );
    await req;
    assert.deepEqual(refreshedTokens2, []);
  });
});
