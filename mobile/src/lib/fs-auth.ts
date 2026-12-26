import {
  EncodingType,
  FileSystemUploadType,
  cacheDirectory,
  copyAsync,
  deleteAsync,
  documentDirectory,
  downloadAsync,
  getInfoAsync,
  makeDirectoryAsync,
  readAsStringAsync,
  readDirectoryAsync,
  uploadAsync,
  writeAsStringAsync,
} from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  ApiError,
  QuotaExceededError,
  apiClient,
} from './api-client';
import { getAuthImageHeaders } from './auth-headers';
import { getRuntimeApiBaseUrl } from './runtime-env';
import type { ApiErrorPayload, MediaSourceType } from '../types/api';

const DOCS_CACHE_DIR = `${cacheDirectory ?? ''}docs/`;
const IMAGES_CACHE_DIR = `${cacheDirectory ?? ''}auth-images/`;

let cachedImageAuthGeneration = -1;
const memoryImageCache = new Map<string, string>();
const inFlightImageDownloads = new Map<string, Promise<string>>();

function hashImageKey(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(36)}_${h2.toString(36)}`;
}

export async function clearCachedAuthenticatedImages(): Promise<void> {
  memoryImageCache.clear();
  inFlightImageDownloads.clear();
  cachedImageAuthGeneration = apiClient.getAuthGeneration();
  if (!cacheDirectory) return;
  try {
    await deleteAsync(IMAGES_CACHE_DIR, { idempotent: true });
  } catch {
    // Ignore cache cleanup errors.
  }
}

export async function downloadAuthenticatedImageCached(uri: string): Promise<string> {
  if (!cacheDirectory) {
    throw new Error('Device cache directory is unavailable.');
  }

  const currentGen = apiClient.getAuthGeneration();
  if (cachedImageAuthGeneration !== currentGen) {
    memoryImageCache.clear();
    inFlightImageDownloads.clear();
    cachedImageAuthGeneration = currentGen;
  }

  const fullUrl = apiClient.resolveUrl(uri);
  const cached = memoryImageCache.get(fullUrl);
  if (cached) {
    const info = await getInfoAsync(cached).catch(() => ({ exists: false }));
    if (info.exists) {
      return cached;
    }
    memoryImageCache.delete(fullUrl);
  }

  const existingInFlight = inFlightImageDownloads.get(fullUrl);
  if (existingInFlight) {
    return existingInFlight;
  }

  const downloadPromise = (async () => {
    await makeDirectoryAsync(IMAGES_CACHE_DIR, { intermediates: true });
    const localUri = `${IMAGES_CACHE_DIR}${currentGen}_${hashImageKey(fullUrl)}.img`;
    const apiBaseUrl = getRuntimeApiBaseUrl();

    const attemptDownload = async (accessToken: string | null) => {
      const headers = getAuthImageHeaders(fullUrl, apiBaseUrl, accessToken);
      return downloadAsync(fullUrl, localUri, headers ? { headers } : undefined);
    };

    const { accessToken } = await apiClient.getStoredTokens();
    let result = await attemptDownload(accessToken);

    if (result.status === 401) {
      await deleteAsync(localUri, { idempotent: true });
      const refreshedAccess = await apiClient.refreshAccessTokenSingleFlight();
      if (apiClient.getAuthGeneration() !== currentGen) {
        throw new ApiError('Session changed while loading image.', 401);
      }
      result = await attemptDownload(refreshedAccess);
    }

    if (result.status < 200 || result.status >= 300) {
      await deleteAsync(localUri, { idempotent: true });
      throw new ApiError(
        `Failed to load image (status ${result.status}).`,
        result.status,
      );
    }

    if (apiClient.getAuthGeneration() !== currentGen) {
      await deleteAsync(localUri, { idempotent: true });
      throw new ApiError('Session changed while loading image.', 401);
    }

    memoryImageCache.set(fullUrl, result.uri);
    return result.uri;
  })().finally(() => {
    if (inFlightImageDownloads.get(fullUrl) === downloadPromise) {
      inFlightImageDownloads.delete(fullUrl);
    }
  });

  inFlightImageDownloads.set(fullUrl, downloadPromise);
  return downloadPromise;
}

function sanitizeMediaId(mediaId: string): string {
  const safe = mediaId.replace(/[^a-zA-Z0-9_-]/g, '');
  return safe || 'document';
}

function sanitizeExtension(ext: string): string {
  const normalized = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  return /^\.[a-z0-9]{1,10}$/.test(normalized) ? normalized : '.bin';
}

export function getSafeDocCachePath(mediaId: string, ext: string): string {
  if (!cacheDirectory) {
    throw new Error('Device cache directory is unavailable.');
  }
  return `${DOCS_CACHE_DIR}${sanitizeMediaId(mediaId)}${sanitizeExtension(ext)}`;
}

export function getMimeAndUtiForSourceType(
  sourceType?: MediaSourceType,
  fileName?: string,
): { ext: string; mimeType: string; uti: string } {
  const lower = (fileName ?? '').toLowerCase();
  if (sourceType === 'pdf' || lower.endsWith('.pdf')) {
    return {
      ext: '.pdf',
      mimeType: 'application/pdf',
      uti: 'com.adobe.pdf',
    };
  }
  if (sourceType === 'docx' || lower.endsWith('.docx')) {
    return {
      ext: '.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      uti: 'org.openxmlformats.wordprocessingml.document',
    };
  }
  if (sourceType === 'pptx' || lower.endsWith('.pptx')) {
    return {
      ext: '.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      uti: 'org.openxmlformats.presentationml.presentation',
    };
  }
  if (lower.endsWith('.png')) {
    return { ext: '.png', mimeType: 'image/png', uti: 'public.png' };
  }
  return { ext: '.jpg', mimeType: 'image/jpeg', uti: 'public.jpeg' };
}

export async function downloadAuthenticatedFile(
  path: string,
  mediaId: string,
  ext: string,
  _mimeType?: string,
): Promise<string> {
  if (!cacheDirectory) {
    throw new Error('Device cache directory is unavailable.');
  }
  await makeDirectoryAsync(DOCS_CACHE_DIR, { intermediates: true });

  const localUri = getSafeDocCachePath(mediaId, ext);
  const fullUrl = apiClient.resolveUrl(path);
  const apiBaseUrl = getRuntimeApiBaseUrl();

  const attemptDownload = async (accessToken: string | null) => {
    const headers = getAuthImageHeaders(fullUrl, apiBaseUrl, accessToken);
    return downloadAsync(fullUrl, localUri, headers ? { headers } : undefined);
  };

  const { accessToken } = await apiClient.getStoredTokens();
  let result = await attemptDownload(accessToken);

  if (result.status === 401) {
    await deleteAsync(localUri, { idempotent: true });
    const refreshedAccess = await apiClient.refreshAccessTokenSingleFlight();
    result = await attemptDownload(refreshedAccess);
  }

  if (result.status < 200 || result.status >= 300) {
    await deleteAsync(localUri, { idempotent: true });
    throw new ApiError(`Failed to download file (status ${result.status}).`, result.status);
  }

  return result.uri;
}

export async function cleanupOldCachedDocs(
  maxAgeMs = 24 * 60 * 60 * 1000,
): Promise<void> {
  if (!cacheDirectory) return;
  try {
    const dirInfo = await getInfoAsync(DOCS_CACHE_DIR);
    if (!dirInfo.exists || !dirInfo.isDirectory) return;
    const entries = await readDirectoryAsync(DOCS_CACHE_DIR);
    const now = Date.now();
    await Promise.all(
      entries.map(async (entry) => {
        try {
          const entryUri = `${DOCS_CACHE_DIR}${entry}`;
          const info = await getInfoAsync(entryUri);
          if (
            info.exists &&
            !info.isDirectory &&
            typeof info.modificationTime === 'number' &&
            now - info.modificationTime * 1000 > maxAgeMs
          ) {
            await deleteAsync(entryUri, { idempotent: true });
          }
        } catch {
          // Ignore individual cache cleanup failures.
        }
      }),
    );
  } catch {
    // Ignore cache directory cleanup failures.
  }
}

export async function uploadAuthenticatedMultipart(
  path: string,
  fileUri: string,
  fieldName = 'file',
  mimeType = 'image/jpeg',
): Promise<string> {
  const fullUrl = apiClient.resolveUrl(path);
  const apiBaseUrl = getRuntimeApiBaseUrl();

  const attemptUpload = async (accessToken: string | null) => {
    const headers = getAuthImageHeaders(fullUrl, apiBaseUrl, accessToken);
    return uploadAsync(fullUrl, fileUri, {
      httpMethod: 'POST',
      uploadType: FileSystemUploadType.MULTIPART,
      fieldName,
      mimeType,
      ...(headers ? { headers } : {}),
    });
  };

  const { accessToken } = await apiClient.getStoredTokens();
  let result = await attemptUpload(accessToken);

  if (result.status === 401) {
    const refreshedAccess = await apiClient.refreshAccessTokenSingleFlight();
    result = await attemptUpload(refreshedAccess);
  }

  if (result.status < 200 || result.status >= 300) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = JSON.parse(result.body) as ApiErrorPayload;
    } catch {
      payload = null;
    }
    if (result.status === 402 || payload?.code === 'QUOTA_EXCEEDED') {
      throw new QuotaExceededError(
        payload?.message || 'Quota limit reached. Upgrade to Pro to continue.',
        payload?.quotaType,
      );
    }
    throw new ApiError(
      payload?.message || `Upload failed with status ${result.status}.`,
      result.status,
      payload?.code,
    );
  }

  return result.body;
}

export async function openAuthenticatedFileOnWeb(
  path: string,
  fileName: string,
  mimeType: string,
  preferDownload = false,
): Promise<void> {
  const fullUrl = apiClient.resolveUrl(path);
  const apiBaseUrl = getRuntimeApiBaseUrl();

  const attemptFetch = async (accessToken: string | null) => {
    const headers = getAuthImageHeaders(fullUrl, apiBaseUrl, accessToken);
    return fetch(fullUrl, {
      method: 'GET',
      credentials: 'omit',
      headers,
    });
  };

  const { accessToken } = await apiClient.getStoredTokens();
  let response = await attemptFetch(accessToken);

  if (response.status === 401) {
    const refreshedAccess = await apiClient.refreshAccessTokenSingleFlight();
    response = await attemptFetch(refreshedAccess);
  }

  if (!response.ok) {
    throw new ApiError(
      `Failed to open document (status ${response.status}).`,
      response.status,
    );
  }

  const rawBlob = await response.blob();
  const typedBlob =
    rawBlob.type || !mimeType ? rawBlob : new Blob([rawBlob], { type: mimeType });
  const objectUrl = URL.createObjectURL(typedBlob);

  const opened =
    !preferDownload && typeof window !== 'undefined'
      ? window.open(objectUrl, '_blank', 'noopener,noreferrer')
      : null;

  if (!opened && typeof document !== 'undefined') {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName || 'document';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 60_000);
}

export async function shareCachedFile(
  localUri: string,
  mimeType: string,
  uti?: string,
): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('File sharing is not supported on this device.');
  }
  await Sharing.shareAsync(localUri, {
    mimeType,
    ...(uti ? { UTI: uti } : {}),
  });
}

export {
  EncodingType,
  FileSystemUploadType,
  cacheDirectory,
  copyAsync,
  deleteAsync,
  documentDirectory,
  downloadAsync,
  getInfoAsync,
  makeDirectoryAsync,
  readAsStringAsync,
  readDirectoryAsync,
  uploadAsync,
  writeAsStringAsync,
};
