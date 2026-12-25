import { ApiError, QuotaExceededError } from './api-client-core.ts';
import {
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_IMAGE_SIZE_BYTES,
  type MediaItem,
  type MediaSourceType,
  type PresignedUploadResponse,
} from '../types/api.ts';

export type QueueItemStatus =
  | 'staged'
  | 'queued'
  | 'uploading'
  | 'done'
  | 'failed'
  | 'quota_exceeded';

export interface QueueItem {
  id: string;
  clientUploadId: string;
  localUri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  subjectId: string | null;
  caption: string | null;
  status: QueueItemStatus;
  error: string | null;
  mediaId?: string;
  createdAt: string;
}

export interface EnqueuePhotoInput {
  sourceUri: string;
  fileName: string;
  mimeType?: string | null;
  sizeBytes: number;
  subjectId?: string | null;
  caption?: string | null;
  staged?: boolean;
}

export interface UploadDocumentInput {
  uri: string;
  fileName: string;
  mimeType?: string | null;
  sourceType: Exclude<MediaSourceType, 'image'>;
  sizeBytes: number;
  subjectId?: string | null;
  caption?: string | null;
}

export interface QueueStorage {
  load(): Promise<QueueItem[]>;
  save(items: QueueItem[]): Promise<void>;
}

export interface QueueFileSystem {
  makeDirectoryAsync(dir: string, options?: { intermediates?: boolean }): Promise<void>;
  copyAsync(options: { from: string; to: string }): Promise<void>;
  deleteAsync(path: string, options?: { idempotent?: boolean }): Promise<void>;
}

export interface UploadQueueDeps {
  documentDirectory: string;
  userId?: string;
  now?: () => number;
  generateUuid: () => string;
  isOnline: () => boolean;
  storage: QueueStorage;
  fs: QueueFileSystem;
  getPresignedUploadUrl: (params: {
    subjectId?: string | null;
    fileName: string;
    contentType: string;
    sourceType: MediaSourceType;
    sizeBytes: number;
  }) => Promise<PresignedUploadResponse>;
  uploadFileToPresignedUrl: (
    url: string,
    localUri: string,
    contentType: string,
  ) => Promise<void>;
  confirmUpload: (params: {
    subjectId?: string | null;
    caption?: string | null;
    clientUploadId: string;
    objectKey: string;
    fileName: string;
    contentType: string;
    sourceType: MediaSourceType;
    sizeBytes: number;
  }) => Promise<MediaItem>;
  onQuotaExceeded?: (err: QuotaExceededError) => void;
  onRateLimited?: (retryAfterSeconds: number) => void;
  onUploadSuccess?: (media: MediaItem) => void;
}

export interface UploadQueueEngine {
  hydrate(): Promise<void>;
  getItems(): QueueItem[];
  subscribe(listener: (items: QueueItem[]) => void): () => void;
  enqueuePhoto(input: EnqueuePhotoInput): Promise<QueueItem>;
  updateStagedDestination(id: string, subjectId: string | null, caption?: string | null): Promise<void>;
  uploadStagedItems(ids?: string[]): Promise<void>;
  processQueue(): Promise<void>;
  waitForIdle(): Promise<void>;
  retryItem(id: string): Promise<void>;
  dismissItem(id: string): Promise<void>;
  clearAll(): Promise<void>;
  uploadDocumentOnline(input: UploadDocumentInput): Promise<MediaItem>;
  getPausedUntilMs(): number;
}

function getSafeImageExtension(fileName: string, mimeType?: string | null): string {
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.png')) return '.png';
  if (lowerName.endsWith('.webp')) return '.webp';
  if (lowerName.endsWith('.heic')) return '.heic';
  if (lowerName.endsWith('.heif')) return '.heif';
  if (lowerName.endsWith('.jpeg')) return '.jpeg';
  if (lowerName.endsWith('.jpg')) return '.jpg';

  const lowerMime = (mimeType ?? '').toLowerCase();
  if (lowerMime.includes('png')) return '.png';
  if (lowerMime.includes('webp')) return '.webp';
  if (lowerMime.includes('heic')) return '.heic';
  if (lowerMime.includes('heif')) return '.heif';
  return '.jpg';
}

export function inferDocumentSourceType(
  fileName: string,
  mimeType?: string | null,
): Exclude<MediaSourceType, 'image'> | null {
  const lower = fileName.toLowerCase();
  const ct = (mimeType ?? '').toLowerCase();
  if (lower.endsWith('.pdf') || ct === 'application/pdf') return 'pdf';
  if (
    lower.endsWith('.docx') ||
    ct === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (
    lower.endsWith('.pptx') ||
    ct === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return 'pptx';
  }
  return null;
}

export function sanitizeQueueUserId(userId: string): string {
  return userId.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function getUserQueueStorageKey(userId: string): string {
  const safe = sanitizeQueueUserId(userId);
  if (!safe) {
    throw new Error('A valid userId is required for upload queue storage.');
  }
  return `givemepic_upload_queue_v1:${safe}`;
}

export function getUserQueueDirectory(documentDirectory: string, userId?: string): string {
  const normalizedDocDir = documentDirectory.endsWith('/')
    ? documentDirectory
    : `${documentDirectory}/`;
  const safeUser = userId ? sanitizeQueueUserId(userId) : '';
  return safeUser
    ? `${normalizedDocDir}upload-queue/${safeUser}/`
    : `${normalizedDocDir}upload-queue/`;
}

export function createUploadQueueEngine(deps: UploadQueueDeps): UploadQueueEngine {
  const now = deps.now ?? (() => Date.now());
  const queueDir = getUserQueueDirectory(deps.documentDirectory, deps.userId);

  let items: QueueItem[] = [];
  let inFlightDrain: Promise<void> | null = null;
  let pausedUntilMs = 0;
  const listeners = new Set<(snapshot: QueueItem[]) => void>();

  function emit(): void {
    const snapshot = items.map((item) => ({ ...item }));
    for (const listener of listeners) {
      listener(snapshot);
    }
  }

  async function persist(): Promise<void> {
    await deps.storage.save(items);
  }

  async function safeDeleteLocal(path: string): Promise<void> {
    try {
      await deps.fs.deleteAsync(path, { idempotent: true });
    } catch {
      // Ignore cleanup errors for missing files.
    }
  }

  async function hydrate(): Promise<void> {
    const loaded = await deps.storage.load();
    let changed = false;
    items = loaded.map((item) => {
      if (item.status === 'uploading') {
        changed = true;
        return {
          ...item,
          status: 'failed',
          error: 'Upload was interrupted. Tap Retry to resume.',
        };
      }
      return item;
    });
    if (changed) {
      await persist();
    }
    emit();
  }

  async function enqueuePhoto(input: EnqueuePhotoInput): Promise<QueueItem> {
    if (input.sizeBytes > MAX_IMAGE_SIZE_BYTES) {
      throw new Error('Photo exceeds the 20 MB maximum size limit.');
    }
    if (!deps.documentDirectory) {
      throw new Error('Device persistent document directory is unavailable.');
    }

    const clientUploadId = deps.generateUuid();
    const ext = getSafeImageExtension(input.fileName, input.mimeType);
    const localUri = `${queueDir}${clientUploadId}${ext}`;

    await deps.fs.makeDirectoryAsync(queueDir, { intermediates: true });
    await deps.fs.copyAsync({ from: input.sourceUri, to: localUri });

    const newItem: QueueItem = {
      id: clientUploadId,
      clientUploadId,
      localUri,
      fileName: input.fileName || `photo_${clientUploadId.slice(0, 8)}${ext}`,
      mimeType: input.mimeType || 'image/jpeg',
      sizeBytes: input.sizeBytes,
      subjectId: input.subjectId ?? null,
      caption: input.caption ?? null,
      status: input.staged ? 'staged' : 'queued',
      error: null,
      createdAt: new Date(now()).toISOString(),
    };

    items = [newItem, ...items];
    await persist();
    emit();

    if (!input.staged && deps.isOnline()) {
      void processQueue();
    }

    return { ...newItem };
  }

  async function updateStagedDestination(
    id: string,
    subjectId: string | null,
    caption?: string | null,
  ): Promise<void> {
    items = items.map((item) =>
      item.id === id && item.status === 'staged'
        ? {
            ...item,
            subjectId,
            caption: caption !== undefined ? caption : item.caption,
          }
        : item,
    );
    await persist();
    emit();
  }

  async function uploadStagedItems(ids?: string[]): Promise<void> {
    const targetIds = ids ? new Set(ids) : null;
    let changed = false;
    items = items.map((item) => {
      if (item.status === 'staged' && (!targetIds || targetIds.has(item.id))) {
        changed = true;
        return { ...item, status: 'queued', error: null };
      }
      return item;
    });
    if (!changed) return;
    await persist();
    emit();
    if (deps.isOnline()) {
      await processQueue();
    }
  }

  function updateItem(id: string, patch: Partial<QueueItem>): boolean {
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) return false;
    items = [
      ...items.slice(0, index),
      { ...items[index], ...patch },
      ...items.slice(index + 1),
    ];
    return true;
  }

  async function drainQueue(): Promise<void> {
    while (true) {
      if (!deps.isOnline()) {
        break;
      }
      if (now() < pausedUntilMs) {
        break;
      }

      const next = items.find((item) => item.status === 'queued');
      if (!next) {
        break;
      }

      updateItem(next.id, { status: 'uploading', error: null });
      await persist();
      emit();

      try {
        // Mint a fresh presigned URL on every single upload attempt (never cache across retries).
        const presigned = await deps.getPresignedUploadUrl({
          subjectId: next.subjectId,
          fileName: next.fileName,
          contentType: next.mimeType || 'image/jpeg',
          sourceType: 'image',
          sizeBytes: next.sizeBytes,
        });

        await deps.uploadFileToPresignedUrl(
          presigned.url,
          next.localUri,
          presigned.contentType,
        );

        const media = await deps.confirmUpload({
          subjectId: next.subjectId,
          caption: next.caption,
          clientUploadId: next.clientUploadId,
          objectKey: presigned.objectKey,
          fileName: next.fileName,
          contentType: presigned.contentType,
          sourceType: 'image',
          sizeBytes: next.sizeBytes,
        });

        await safeDeleteLocal(next.localUri);

        if (updateItem(next.id, { status: 'done', error: null, mediaId: media.id })) {
          await persist();
          emit();
        }
        deps.onUploadSuccess?.(media);
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          if (updateItem(next.id, { status: 'quota_exceeded', error: err.message })) {
            await persist();
            emit();
          }
          deps.onQuotaExceeded?.(err);
          continue;
        }

        if (err instanceof ApiError && err.status === 429) {
          const retrySeconds = Math.max(1, err.retryAfterSeconds ?? 15);
          pausedUntilMs = now() + retrySeconds * 1000;
          if (
            updateItem(next.id, {
              status: 'queued',
              error: `Rate limited — retrying after ${retrySeconds}s`,
            })
          ) {
            await persist();
            emit();
          }
          deps.onRateLimited?.(retrySeconds);
          break;
        }

        const message =
          err instanceof Error && err.message ? err.message : 'Upload failed. Tap Retry.';
        if (updateItem(next.id, { status: 'failed', error: message })) {
          await persist();
          emit();
        }
      }
    }
  }

  function processQueue(): Promise<void> {
    if (inFlightDrain) {
      return inFlightDrain;
    }
    const current = drainQueue().finally(() => {
      if (inFlightDrain === current) {
        inFlightDrain = null;
      }
    });
    inFlightDrain = current;
    return current;
  }

  async function waitForIdle(): Promise<void> {
    if (inFlightDrain) {
      await inFlightDrain;
    }
  }

  async function retryItem(id: string): Promise<void> {
    const existing = items.find((item) => item.id === id);
    if (!existing || existing.status === 'done' || existing.status === 'uploading') {
      return;
    }
    pausedUntilMs = 0;
    updateItem(id, { status: 'queued', error: null });
    await persist();
    emit();
    await processQueue();
  }

  async function dismissItem(id: string): Promise<void> {
    const existing = items.find((item) => item.id === id);
    if (!existing) return;
    items = items.filter((item) => item.id !== id);
    await persist();
    emit();
    await safeDeleteLocal(existing.localUri);
  }

  async function clearAll(): Promise<void> {
    const toDelete = items.map((item) => item.localUri);
    items = [];
    await persist();
    emit();
    await Promise.all(toDelete.map((uri) => safeDeleteLocal(uri)));
  }

  async function uploadDocumentOnline(input: UploadDocumentInput): Promise<MediaItem> {
    try {
      if (!deps.isOnline()) {
        throw new Error('Document uploads require an internet connection.');
      }
      if (input.sizeBytes > MAX_DOCUMENT_SIZE_BYTES) {
        throw new Error('Document exceeds the 25 MB maximum size limit.');
      }

      const clientUploadId = deps.generateUuid();
      const presigned = await deps.getPresignedUploadUrl({
        subjectId: input.subjectId,
        fileName: input.fileName,
        contentType: input.mimeType || 'application/octet-stream',
        sourceType: input.sourceType,
        sizeBytes: input.sizeBytes,
      });

      await deps.uploadFileToPresignedUrl(presigned.url, input.uri, presigned.contentType);

      const media = await deps.confirmUpload({
        subjectId: input.subjectId,
        caption: input.caption,
        clientUploadId,
        objectKey: presigned.objectKey,
        fileName: input.fileName,
        contentType: presigned.contentType,
        sourceType: input.sourceType,
        sizeBytes: input.sizeBytes,
      });

      deps.onUploadSuccess?.(media);
      return media;
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        deps.onQuotaExceeded?.(err);
      }
      throw err;
    } finally {
      // Always clean up temporary expo-document-picker cache copy on both success and failure.
      await safeDeleteLocal(input.uri);
    }
  }

  return {
    hydrate,
    getItems: () => items.map((item) => ({ ...item })),
    subscribe: (listener) => {
      listeners.add(listener);
      listener(items.map((item) => ({ ...item })));
      return () => {
        listeners.delete(listener);
      };
    },
    enqueuePhoto,
    updateStagedDestination,
    uploadStagedItems,
    processQueue,
    waitForIdle,
    retryItem,
    dismissItem,
    clearAll,
    uploadDocumentOnline,
    getPausedUntilMs: () => pausedUntilMs,
  };
}
