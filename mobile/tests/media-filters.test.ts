import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filterMediaItems,
  getMediaStatusBadge,
  isDocumentMedia,
  isMediaProcessing,
  type MediaFilterKey,
} from '../src/lib/media-filters.ts';
import type { MediaItem } from '../src/types/api.ts';

function makeMedia(overrides: Partial<MediaItem> = {}): MediaItem {
  return {
    id: overrides.id ?? 'm1',
    subjectId: overrides.subjectId ?? 's1',
    fileName: overrides.fileName ?? 'lecture.jpg',
    contentType: overrides.contentType ?? 'image/jpeg',
    sizeBytes: overrides.sizeBytes ?? 1024,
    caption: overrides.caption ?? null,
    url: overrides.url ?? '/api/media/m1/image',
    ocrStatus: overrides.ocrStatus ?? 'completed',
    ocrError: overrides.ocrError ?? null,
    embeddingStatus: overrides.embeddingStatus ?? 'completed',
    embeddingError: overrides.embeddingError ?? null,
    sourceType: overrides.sourceType ?? 'image',
    createdAt: overrides.createdAt ?? '2026-12-25T00:00:00Z',
    ...overrides,
  };
}

describe('filterMediaItems', () => {
  const photoCompleted = makeMedia({ id: 'p1', sourceType: 'image', ocrStatus: 'completed' });
  const photoProcessing = makeMedia({ id: 'p2', sourceType: 'image', ocrStatus: 'processing' });
  const photoLegacyNoSource = makeMedia({ id: 'p3', sourceType: undefined, ocrStatus: 'pending' });
  const docPdf = makeMedia({ id: 'd1', fileName: 'slides.pdf', sourceType: 'pdf', ocrStatus: 'completed' });
  const docDocx = makeMedia({ id: 'd2', fileName: 'notes.docx', sourceType: 'docx', ocrStatus: 'failed' });
  const docPptx = makeMedia({ id: 'd3', fileName: 'deck.pptx', sourceType: 'pptx', ocrStatus: 'completed', embeddingStatus: 'failed' });

  const allItems = [photoCompleted, photoProcessing, photoLegacyNoSource, docPdf, docDocx, docPptx];

  it('returns all items for "all"', () => {
    assert.deepEqual(
      filterMediaItems(allItems, 'all').map((m) => m.id),
      ['p1', 'p2', 'p3', 'd1', 'd2', 'd3'],
    );
  });

  it('filters photos including items with undefined sourceType', () => {
    assert.deepEqual(
      filterMediaItems(allItems, 'photos').map((m) => m.id),
      ['p1', 'p2', 'p3'],
    );
  });

  it('filters documents (pdf, docx, pptx)', () => {
    assert.deepEqual(
      filterMediaItems(allItems, 'docs').map((m) => m.id),
      ['d1', 'd2', 'd3'],
    );
  });

  it('filters processing, failed, and pending items accurately', () => {
    const cases: Array<[MediaFilterKey, string[]]> = [
      ['processing', ['p2']],
      ['pending', ['p3']],
      ['failed', ['d2', 'd3']],
    ];
    for (const [filter, expectedIds] of cases) {
      assert.deepEqual(
        filterMediaItems(allItems, filter).map((m) => m.id),
        expectedIds,
      );
    }
  });
});

describe('getMediaStatusBadge', () => {
  it('returns null for completed OCR and embedding so no clutter badge renders', () => {
    assert.equal(getMediaStatusBadge('completed', 'completed'), null);
    assert.equal(getMediaStatusBadge('completed'), null);
  });

  it('returns Pending, Processing, and Failed badges', () => {
    assert.deepEqual(getMediaStatusBadge('pending'), {
      label: 'Pending',
      variant: 'warning',
    });
    assert.deepEqual(getMediaStatusBadge('processing'), {
      label: 'Processing',
      variant: 'primary',
    });
    assert.deepEqual(getMediaStatusBadge('failed'), {
      label: 'Failed',
      variant: 'danger',
    });
    assert.deepEqual(getMediaStatusBadge('completed', 'failed'), {
      label: 'Failed',
      variant: 'danger',
    });
  });
});

describe('media helpers', () => {
  it('detects document media and processing state', () => {
    assert.equal(isDocumentMedia(makeMedia({ sourceType: 'pdf' })), true);
    assert.equal(isDocumentMedia(makeMedia({ sourceType: 'docx' })), true);
    assert.equal(isDocumentMedia(makeMedia({ sourceType: 'pptx' })), true);
    assert.equal(isDocumentMedia(makeMedia({ sourceType: 'image' })), false);

    assert.equal(isMediaProcessing(makeMedia({ ocrStatus: 'pending' })), true);
    assert.equal(isMediaProcessing(makeMedia({ ocrStatus: 'processing' })), true);
    assert.equal(isMediaProcessing(makeMedia({ ocrStatus: 'completed' })), false);
    assert.equal(isMediaProcessing(makeMedia({ ocrStatus: 'failed' })), false);
  });
});
