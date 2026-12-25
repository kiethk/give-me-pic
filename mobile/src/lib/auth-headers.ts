export function getAuthImageHeaders(
  uri: string,
  apiBaseUrl: string | null,
  accessToken: string | null,
): Record<string, string> | undefined {
  if (!uri || !accessToken) {
    return undefined;
  }

  // Relative /api/... path is always same-origin with the API backend (reject protocol-relative //evil.com)
  if (uri.startsWith('/') && !uri.startsWith('//')) {
    return uri === '/api' || uri.startsWith('/api/')
      ? { Authorization: `Bearer ${accessToken}` }
      : undefined;
  }

  if (!apiBaseUrl) {
    return undefined;
  }

  try {
    const targetUrl = new URL(uri);
    const baseUrl = new URL(apiBaseUrl);
    if (targetUrl.origin === baseUrl.origin) {
      return { Authorization: `Bearer ${accessToken}` };
    }
  } catch {
    return undefined;
  }

  return undefined;
}
