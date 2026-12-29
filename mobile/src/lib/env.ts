export interface ApiBaseUrlResolution {
  url: string | null;
  warning: string | null;
}

export interface ResolveApiBaseUrlOptions {
  envUrl?: string;
  hostUri?: string;
  isDev: boolean;
  isWeb?: boolean;
}

function isRfc1918Ipv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;

  const [a, b] = nums;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function extractHostFromHostUri(hostUri: string): string | null {
  const trimmed = hostUri.trim();
  if (!trimmed) return null;

  const withoutScheme = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  const hostPort = withoutScheme.split('/')[0] ?? '';
  if (!hostPort) return null;

  // IPv6 literals won't match RFC-1918 IPv4 anyway
  if (hostPort.startsWith('[')) return null;
  const colonIdx = hostPort.indexOf(':');
  return colonIdx >= 0 ? hostPort.slice(0, colonIdx) : hostPort;
}

export function resolveApiBaseUrl(options: ResolveApiBaseUrlOptions): ApiBaseUrlResolution {
  const trimmedEnv = options.envUrl?.trim();
  if (trimmedEnv) {
    const normalized = trimmedEnv.replace(/\/+$/, '');
    if (!options.isDev) {
      if (!normalized.startsWith('https://')) {
        throw new Error(
          'EXPO_PUBLIC_API_URL must start with https:// in production builds.',
        );
      }
      let parsed: URL;
      try {
        parsed = new URL(normalized);
      } catch {
        throw new Error(
          'EXPO_PUBLIC_API_URL is not a valid HTTPS URL for production builds.',
        );
      }
      const host = parsed.hostname.toLowerCase();
      if (!host || host === 'localhost' || host === '127.0.0.1') {
        throw new Error(
          'EXPO_PUBLIC_API_URL must point to a public production host (not localhost).',
        );
      }
      if (parsed.username || parsed.password || parsed.search || parsed.hash) {
        throw new Error(
          'EXPO_PUBLIC_API_URL must not contain credentials, query params, or fragments.',
        );
      }
    }
    return { url: normalized, warning: null };
  }

  if (options.isDev && options.hostUri) {
    const host = extractHostFromHostUri(options.hostUri);
    if (host && isRfc1918Ipv4(host)) {
      return { url: `http://${host}:8080`, warning: null };
    }
    if (options.isWeb && (host === 'localhost' || host === '127.0.0.1')) {
      return { url: `http://${host}:8080`, warning: null };
    }
    return {
      url: null,
      warning:
        'Could not auto-detect your computer LAN IP (for example when using Expo tunnel). Set EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:8080 in mobile/.env and restart Expo.',
    };
  }

  return {
    url: null,
    warning: options.isDev
      ? 'Set EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:8080 or connect on the same LAN Wi-Fi as your backend.'
      : 'EXPO_PUBLIC_API_URL is missing for this production build.',
  };
}
