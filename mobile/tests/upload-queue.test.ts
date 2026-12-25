import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError, QuotaExceededError } from '../src/lib/api-client-core.ts';
import {
  createUploadQueueEngine,
  getUserQueueDirectory,
  getUserQueueStorageKey,
  type QueueItem,
  type UploadQueueDeps,
} from '../src/lib/upload-queue.ts';
import { MAX_DOCUMENT_SIZE_BYTES, MAX_IMAGE_SIZE_BYTES, type MediaItem } from '../src/types/api.ts';

function makeMediaItem(id: string): MediaItem {
  return {
    id,
    subjectId: null,
    fileName: 'board.jpg',
    contentType: 'image/jpeg',
    sizeBytes: 1200,
    caption: null,
    url: `/api/media/${id}/image`,
    ocrStatus: 'pending',
    ocrError: null,
    embeddingStatus: 'pending',
    embeddingError: null,
    sourceType: 'image',
    createdAt: '2026-12-25T00:00:00Z',
  };
}

function createHarness(overrides: Partial<UploadQueueDeps> = {}) {
  let persisted: QueueItem[] = [];
  const files = new Map<string, string>();
  const deletedPaths: string[] = [];
  const copied: Array<{ from: string; to: string }> = [];
  const madeDirs: string[] = [];
  let uuidCounter = 0;
  let online = true;
  let currentTime = 1_000_000;

  const presignCalls: Array<{ fileName: string; contentType: string; sizeBytes: number }> = [];
  const putCalls: Array<{ url: string; localUri: string; contentType: string }> = [];
  const confirmCalls: Array<{ clientUploadId: string; objectKey: string; contentType: string }> = [];
  const quotaHits: QuotaExceededError[] = [];
  const rateLimitHits: number[] = [];

  const deps: UploadQueueDeps = {
    documentDirectory: 'file:///data/app/docs/',
    now: () => currentTime,
    generateUuid: () => {
      uuidCounter += 1;
      return `11111111-1111-4111-8111-00000000000${uuidCounter}`;
    },
    isOnline: () => online,
    storage: {
      async load() {
        return persisted.map((item) => ({ ...item }));
      },
      async save(items) {
        persisted = items.map((item) => ({ ...item }));
      },
    },
    fs: {
      async makeDirectoryAsync(dir) {
        madeDirs.push(dir);
      },
      async copyAsync({ from, to }) {
        copied.push({ from, to });
        files.set(to, files.get(from) ?? 'binary-content');
      },
      async deleteAsync(path) {
        deletedPaths.push(path);
        files.delete(path);
      },
    },
    getPresignedUploadUrl: async (params) => {
      presignCalls.push({
        fileName: params.fileName,
        contentType: params.contentType,
        sizeBytes: params.sizeBytes,
      });
      return {
        url: `https://s3.example.com/presigned-${presignCalls.length}`,
        objectKey: `users/u1/unsorted/key-${presignCalls.length}_${params.fileName}`,
        contentType: 'image/jpeg',
      };
    },
    uploadFileToPresignedUrl: async (url, localUri, contentType) => {
      putCalls.push({ url, localUri, contentType });
    },
    confirmUpload: async (params) => {
      confirmCalls.push({
        clientUploadId: params.clientUploadId,
        objectKey: params.objectKey,
        contentType: params.contentType,
      });
      return makeMediaItem(`media-${confirmCalls.length}`);
    },
    onQuotaExceeded: (err) => {
      quotaHits.push(err);
    },
    onRateLimited: (seconds) => {
      rateLimitHits.push(seconds);
    },
    ...overrides,
  };

  const engine = createUploadQueueEngine(deps);

  return {
    engine,
    files,
    deletedPaths,
    copied,
    madeDirs,
    presignCalls,
    putCalls,
    confirmCalls,
    quotaHits,
    rateLimitHits,
    setOnline: (value: boolean) => {
      online = value;
    },
    advanceTime: (ms: number) => {
      currentTime += ms;
    },
    setPersisted: (items: QueueItem[]) => {
      persisted = items;
    },
    getPersisted: () => persisted,
  };
}

describe('upload-queue engine', () => {
  it('copies photo into documentDirectory/upload-queue with stable clientUploadId, mints fresh presigned URL with normalized contentType, and deletes local file on done', async () => {
    const h = createHarness();
    h.setOnline(false);

    const item = await h.engine.enqueuePhoto({
      sourceUri: 'file:///var/mobile/Containers/tmp/photo.jpg',
      fileName: 'board.jpg',
      mimeType: 'image/jpg',
      sizeBytes: 2048,
      subjectId: null,
      caption: 'Week 3 board',
    });

    assert.equal(item.clientUploadId, '11111111-1111-4111-8111-000000000001');
    assert.ok(item.localUri.startsWith('file:///data/app/docs/upload-queue/11111111-1111-4111-8111-000000000001'));
    assert.equal(h.copied.length, 1);
    assert.equal(h.copied[0].to, item.localUri);
    assert.equal(item.status, 'queued');

    h.setOnline(true);
    await h.engine.processQueue();

    assert.equal(h.presignCalls.length, 1);
    assert.equal(h.putCalls.length, 1);
    assert.equal(h.putCalls[0].localUri, item.localUri);
    assert.equal(h.putCalls[0].contentType, 'image/jpeg');
    assert.equal(h.confirmCalls.length, 1);
    assert.equal(h.confirmCalls[0].clientUploadId, item.clientUploadId);
    assert.equal(h.confirmCalls[0].contentType, 'image/jpeg');

    const finalItem = h.engine.getItems().find((entry) => entry.id === item.id);
    assert.equal(finalItem?.status, 'done');
    assert.ok(h.deletedPaths.includes(item.localUri));
  });

  it('recovers items stuck in "uploading" on cold-start hydrate() to "failed" and mints a fresh presigned URL on retry with the exact same clientUploadId', async () => {
    const h = createHarness();
    const stuckUri = 'file:///data/app/docs/upload-queue/abc-123.jpg';
    h.setPersisted([
      {
        id: 'abc-123',
        clientUploadId: 'abc-123',
        localUri: stuckUri,
        fileName: 'lecture.jpg',
        mimeType: 'application/octet-stream',
        sizeBytes: 4096,
        subjectId: 'sub-1',
        caption: null,
        status: 'uploading',
        error: null,
        createdAt: '2026-12-25T00:00:00Z',
      },
    ]);

    await h.engine.hydrate();
    const hydrated = h.engine.getItems();
    assert.equal(hydrated.length, 1);
    assert.equal(hydrated[0].status, 'failed');
    assert.equal(h.getPersisted()[0].status, 'failed');

    await h.engine.retryItem('abc-123');
    assert.equal(h.presignCalls.length, 1);
    assert.equal(h.putCalls[0].url, 'https://s3.example.com/presigned-1');
    assert.equal(h.putCalls[0].contentType, 'image/jpeg');
    assert.equal(h.confirmCalls[0].clientUploadId, 'abc-123');
    assert.equal(h.engine.getItems()[0].status, 'done');
  });

  it('never caches presigned URL across failed retry attempts', async () => {
    let putAttempts = 0;
    const h = createHarness({
      uploadFileToPresignedUrl: async (url, localUri, contentType) => {
        putAttempts += 1;
        if (putAttempts === 1) {
          throw new Error('Expired presigned URL');
        }
        assert.equal(url, 'https://s3.example.com/presigned-2');
        assert.equal(contentType, 'image/jpeg');
        assert.ok(localUri.includes('upload-queue/'));
      },
    });

    const item = await h.engine.enqueuePhoto({
      sourceUri: 'file:///tmp/p.jpg',
      fileName: 'p.jpg',
      mimeType: 'image/jpg',
      sizeBytes: 1000,
    });
    await h.engine.waitForIdle();

    assert.equal(h.engine.getItems()[0].status, 'failed');
    assert.equal(h.presignCalls.length, 1);

    await h.engine.retryItem(item.id);
    assert.equal(h.presignCalls.length, 2);
    assert.equal(h.engine.getItems()[0].status, 'done');
  });

  it('pauses queue without deleting item on 429 Retry-After and resumes after delay', async () => {
    let attempts = 0;
    const h = createHarness({
      getPresignedUploadUrl: async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new ApiError('Too many requests', 429, undefined, 10);
        }
        return {
          url: 'https://s3.example.com/presigned-after-429',
          objectKey: 'users/u1/unsorted/key_p.jpg',
          contentType: 'image/jpeg',
        };
      },
    });

    const item = await h.engine.enqueuePhoto({
      sourceUri: 'file:///tmp/p.jpg',
      fileName: 'p.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1000,
    });
    await h.engine.waitForIdle();

    assert.deepEqual(h.rateLimitHits, [10]);
    assert.equal(h.engine.getItems()[0].status, 'queued');
    assert.equal(h.deletedPaths.includes(item.localUri), false);

    // Still paused before 10s elapses
    h.advanceTime(5_000);
    await h.engine.processQueue();
    assert.equal(attempts, 1);

    // Resumes after 10s elapses
    h.advanceTime(6_000);
    await h.engine.processQueue();
    assert.equal(attempts, 2);
    assert.equal(h.engine.getItems()[0].status, 'done');
  });

  it('marks item quota_exceeded and triggers onQuotaExceeded on 402 without deleting local file', async () => {
    const h = createHarness({
      getPresignedUploadUrl: async () => {
        throw new QuotaExceededError('Monthly photo quota reached', 'photos');
      },
    });

    const item = await h.engine.enqueuePhoto({
      sourceUri: 'file:///tmp/p.jpg',
      fileName: 'p.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1000,
    });
    await h.engine.waitForIdle();

    assert.equal(h.quotaHits.length, 1);
    assert.equal(h.quotaHits[0].quotaType, 'photos');
    assert.equal(h.engine.getItems()[0].status, 'quota_exceeded');
    assert.equal(h.deletedPaths.includes(item.localUri), false);
  });

  it('deletes local documentDirectory files on dismissItem and clearAll', async () => {
    const h = createHarness();
    h.setOnline(false);

    const a = await h.engine.enqueuePhoto({
      sourceUri: 'file:///tmp/a.jpg',
      fileName: 'a.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1000,
    });
    const b = await h.engine.enqueuePhoto({
      sourceUri: 'file:///tmp/b.jpg',
      fileName: 'b.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1000,
    });

    await h.engine.dismissItem(a.id);
    assert.ok(h.deletedPaths.includes(a.localUri));
    assert.equal(h.engine.getItems().length, 1);

    await h.engine.clearAll();
    assert.ok(h.deletedPaths.includes(b.localUri));
    assert.equal(h.engine.getItems().length, 0);
  });

  it('rejects oversized photos (>20 MB) and offline documents, and cleans up document picker cache copy in finally on both success and failure', async () => {
    const h = createHarness();

    await assert.rejects(
      () =>
        h.engine.enqueuePhoto({
          sourceUri: 'file:///tmp/huge.jpg',
          fileName: 'huge.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: MAX_IMAGE_SIZE_BYTES + 1,
        }),
      /20 MB/i,
    );

    h.setOnline(false);
    await assert.rejects(
      () =>
        h.engine.uploadDocumentOnline({
          uri: 'file:///cache/doc1.pdf',
          fileName: 'doc1.pdf',
          mimeType: 'application/pdf',
          sourceType: 'pdf',
          sizeBytes: 5000,
        }),
      /internet connection|offline/i,
    );
    assert.ok(h.deletedPaths.includes('file:///cache/doc1.pdf'));

    h.setOnline(true);
    await assert.rejects(
      () =>
        h.engine.uploadDocumentOnline({
          uri: 'file:///cache/huge.pdf',
          fileName: 'huge.pdf',
          mimeType: 'application/pdf',
          sourceType: 'pdf',
          sizeBytes: MAX_DOCUMENT_SIZE_BYTES + 1,
        }),
      /25 MB/i,
    );
    assert.ok(h.deletedPaths.includes('file:///cache/huge.pdf'));

    const uploaded = await h.engine.uploadDocumentOnline({
      uri: 'file:///cache/slides.pdf',
      fileName: 'slides.pdf',
      mimeType: 'application/pdf',
      sourceType: 'pdf',
      sizeBytes: 8000,
    });
    assert.equal(uploaded.id, 'media-1');
    assert.ok(h.deletedPaths.includes('file:///cache/slides.pdf'));
  });

  it('isolates upload queue storage keys and documentDirectory subdirectories per userId', async () => {
    assert.equal(getUserQueueStorageKey('user-a'), 'givemepic_upload_queue_v1:user-a');
    assert.equal(getUserQueueStorageKey('user-b'), 'givemepic_upload_queue_v1:user-b');
    assert.notEqual(getUserQueueStorageKey('user-a'), getUserQueueStorageKey('user-b'));
    assert.equal(
      getUserQueueDirectory('file:///data/app/docs/', 'user-a'),
      'file:///data/app/docs/upload-queue/user-a/',
    );
    assert.equal(
      getUserQueueDirectory('file:///data/app/docs/', 'user-b'),
      'file:///data/app/docs/upload-queue/user-b/',
    );

    const perUserStorage = new Map<string, QueueItem[]>();
    const makeUserStore = (uid: string) => ({
      async load() {
        return (perUserStorage.get(getUserQueueStorageKey(uid)) ?? []).map((it) => ({ ...it }));
      },
      async save(items: QueueItem[]) {
        perUserStorage.set(
          getUserQueueStorageKey(uid),
          items.map((it) => ({ ...it })),
        );
      },
    });

    const userA = createHarness({
      userId: 'user-a',
      storage: makeUserStore('user-a'),
    });
    userA.setOnline(false);

    const itemA = await userA.engine.enqueuePhoto({
      sourceUri: 'file:///tmp/a.jpg',
      fileName: 'a.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1024,
    });
    assert.ok(
      itemA.localUri.startsWith('file:///data/app/docs/upload-queue/user-a/'),
    );

    const userB = createHarness({
      userId: 'user-b',
      storage: makeUserStore('user-b'),
    });
    await userB.engine.hydrate();
    assert.deepEqual(userB.engine.getItems(), []);
    assert.equal(userB.presignCalls.length, 0);
  });
});
