import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { ApiError } from './api-client';
import {
  FileSystemUploadType,
  copyAsync,
  deleteAsync,
  documentDirectory,
  makeDirectoryAsync,
  uploadAsync,
} from './fs-auth';
import { confirmUpload, getPresignedUploadUrl } from './media-api';
import {
  createUploadQueueEngine,
  getUserQueueStorageKey,
  type QueueItem,
  type UploadQueueDeps,
  type UploadQueueEngine,
} from './upload-queue';

export function createAsyncStorageQueueStore(userId: string) {
  const storageKey = getUserQueueStorageKey(userId);
  return {
    async load(): Promise<QueueItem[]> {
      const raw = await AsyncStorage.getItem(storageKey);
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as QueueItem[]) : [];
      } catch {
        return [];
      }
    },
    async save(items: QueueItem[]): Promise<void> {
      await AsyncStorage.setItem(storageKey, JSON.stringify(items));
    },
  };
}

export async function uploadFileToPresignedPutUrl(
  url: string,
  localUri: string,
  contentType: string,
): Promise<void> {
  const result = await uploadAsync(url, localUri, {
    httpMethod: 'PUT',
    uploadType: FileSystemUploadType.BINARY_CONTENT,
    headers: {
      'Content-Type': contentType,
    },
  });

  if (result.status < 200 || result.status >= 300) {
    if (result.status === 429) {
      const rawRetry =
        result.headers?.['Retry-After'] ?? result.headers?.['retry-after'];
      const parsed = rawRetry ? Number(rawRetry) : NaN;
      const retryAfterSeconds =
        Number.isFinite(parsed) && parsed >= 0 ? Math.max(1, Math.ceil(parsed)) : 15;
      throw new ApiError(
        'Too many upload requests. Pausing briefly.',
        429,
        undefined,
        retryAfterSeconds,
      );
    }
    throw new Error(`Storage upload failed with status ${result.status}.`);
  }
}

export function getUserQueueDirectory(userId: string): string {
  const base = documentDirectory ?? '';
  if (!base) return '';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${normalizedBase}upload-queue/${safeUser}`;
}

export async function purgeStorageForUser(userId: string): Promise<void> {
  const storageKey = getUserQueueStorageKey(userId);
  try {
    await AsyncStorage.removeItem(storageKey);
  } catch {
    // Best-effort AsyncStorage cleanup.
  }
  const userDir = getUserQueueDirectory(userId);
  if (userDir) {
    try {
      await deleteAsync(userDir, { idempotent: true });
    } catch {
      // Best-effort disk directory cleanup.
    }
  }
}

export function createRuntimeUploadQueueEngine(
  userId: string,
  callbacks: Pick<
    UploadQueueDeps,
    'isOnline' | 'onQuotaExceeded' | 'onRateLimited' | 'onUploadSuccess'
  >,
): UploadQueueEngine {
  return createUploadQueueEngine({
    documentDirectory: documentDirectory ?? '',
    userId,
    generateUuid: () => Crypto.randomUUID(),
    isOnline: callbacks.isOnline,
    storage: createAsyncStorageQueueStore(userId),
    fs: {
      makeDirectoryAsync: (dir, options) => makeDirectoryAsync(dir, options),
      copyAsync: (options) => copyAsync(options),
      deleteAsync: (path, options) => deleteAsync(path, options),
    },
    getPresignedUploadUrl,
    uploadFileToPresignedUrl: uploadFileToPresignedPutUrl,
    confirmUpload,
    onQuotaExceeded: callbacks.onQuotaExceeded,
    onRateLimited: callbacks.onRateLimited,
    onUploadSuccess: callbacks.onUploadSuccess,
  });
}
