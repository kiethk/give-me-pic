import { Platform } from 'react-native';
import { apiClient } from './api-client';
import { getAuthImageHeaders } from './auth-headers';
import {
  EncodingType,
  downloadAuthenticatedImageCached,
  getInfoAsync,
  readAsStringAsync,
} from './fs-auth';
import {
  MAX_GUIDE_CROP_BYTES,
  MAX_GUIDE_INLINE_CROPS,
  extractSafeCropPaths,
} from './guide-markdown';
import { getRuntimeApiBaseUrl } from './runtime-env';

const SAFE_DATA_URI_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

function inferMimeFromBase64Prefix(base64: string): string {
  if (base64.startsWith('iVBOR')) return 'image/png';
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('UklGR')) return 'image/webp';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  return 'image/png';
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode image as data URI.'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Failed to read image blob.'));
    };
    reader.readAsDataURL(blob);
  });
}

function normalizeWebDataUri(rawDataUrl: string): string | null {
  const commaIdx = rawDataUrl.indexOf(',');
  if (commaIdx <= 0) return null;
  const header = rawDataUrl.slice(0, commaIdx);
  const cleanB64 = rawDataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!cleanB64 || Math.floor((cleanB64.length * 3) / 4) > MAX_GUIDE_CROP_BYTES) return null;

  const mimeMatch = header.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64$/i);
  const mime = mimeMatch ? mimeMatch[1].toLowerCase() : inferMimeFromBase64Prefix(cleanB64);
  const candidate = `data:${mime};base64,${cleanB64}`;
  return SAFE_DATA_URI_REGEX.test(candidate) ? candidate : null;
}

async function loadSingleCropNative(
  path: string,
  startGen: number,
  signal?: AbortSignal,
): Promise<string | null> {
  if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
    return null;
  }

  const localUri = await downloadAuthenticatedImageCached(path);
  if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
    return null;
  }

  const info = await getInfoAsync(localUri);
  if (!info.exists || info.isDirectory || (info.size ?? 0) > MAX_GUIDE_CROP_BYTES) {
    return null;
  }

  const raw = await readAsStringAsync(localUri, { encoding: EncodingType.Base64 });
  if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
    return null;
  }

  const cleanB64 = raw.replace(/\s+/g, '');
  if (!cleanB64 || Math.floor((cleanB64.length * 3) / 4) > MAX_GUIDE_CROP_BYTES) {
    return null;
  }

  const mime = inferMimeFromBase64Prefix(cleanB64);
  const dataUri = `data:${mime};base64,${cleanB64}`;
  return SAFE_DATA_URI_REGEX.test(dataUri) ? dataUri : null;
}

async function loadSingleCropWeb(
  path: string,
  startGen: number,
  signal?: AbortSignal,
): Promise<string | null> {
  if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
    return null;
  }

  const fullUrl = apiClient.resolveUrl(path);
  const apiBaseUrl = getRuntimeApiBaseUrl();

  const attemptFetch = async (accessToken: string | null) => {
    const headers = getAuthImageHeaders(fullUrl, apiBaseUrl, accessToken);
    return fetch(fullUrl, {
      method: 'GET',
      credentials: 'omit',
      headers,
      signal,
    });
  };

  const { accessToken } = await apiClient.getStoredTokens();
  if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
    return null;
  }

  let response = await attemptFetch(accessToken);

  if (response.status === 401) {
    const refreshedAccess = await apiClient.refreshAccessTokenSingleFlight();
    if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
      return null;
    }
    response = await attemptFetch(refreshedAccess);
  }

  if (!response.ok) {
    return null;
  }

  const blob = await response.blob();
  if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
    return null;
  }

  if (
    blob.size <= 0 ||
    blob.size > MAX_GUIDE_CROP_BYTES ||
    !blob.type.startsWith('image/')
  ) {
    return null;
  }

  const lowerType = blob.type.toLowerCase();
  if (lowerType.includes('svg')) {
    return null;
  }

  const rawDataUrl = await readBlobAsDataUrl(blob);
  if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
    return null;
  }

  return normalizeWebDataUri(rawDataUrl);
}

export async function loadGuideCropDataUris(
  markdown: string,
  signal?: AbortSignal,
): Promise<{ dataUris: Record<string, string>; skippedCount: number }> {
  const allSafePaths = extractSafeCropPaths(markdown, Number.MAX_SAFE_INTEGER);
  const targetPaths = allSafePaths.slice(0, MAX_GUIDE_INLINE_CROPS);
  let skippedCount = Math.max(0, allSafePaths.length - targetPaths.length);

  if (targetPaths.length === 0 || signal?.aborted) {
    return { dataUris: {}, skippedCount };
  }

  const startGen = apiClient.getAuthGeneration();
  const dataUris: Record<string, string> = {};

  const results = await Promise.all(
    targetPaths.map(async (path) => {
      try {
        const uri =
          Platform.OS === 'web'
            ? await loadSingleCropWeb(path, startGen, signal)
            : await loadSingleCropNative(path, startGen, signal);
        return { path, uri };
      } catch {
        return { path, uri: null };
      }
    }),
  );

  if (signal?.aborted || apiClient.getAuthGeneration() !== startGen) {
    return { dataUris: {}, skippedCount: 0 };
  }

  for (const item of results) {
    if (item.uri) {
      dataUris[item.path] = item.uri;
    } else {
      skippedCount += 1;
    }
  }

  return { dataUris, skippedCount };
}
