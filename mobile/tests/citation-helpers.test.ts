import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeBboxOverlayRect,
  computeContainedImageFrame,
  deduplicateCitations,
  inferCitationSourceType,
  isValidBbox,
  matchCitedBlock,
} from '../src/lib/citation-helpers.ts';
import type { ChatCitation, MediaBlock } from '../src/types/api.ts';

function makeCitation(overrides: Partial<ChatCitation> = {}): ChatCitation {
  return {
    chunkId: overrides.chunkId ?? 'chunk-1',
    mediaId: overrides.mediaId ?? 'media-1',
    fileName: overrides.fileName ?? 'lecture.jpg',
    imageUrl: overrides.imageUrl ?? '/api/media/media-1/image',
    similarityScore:
      'similarityScore' in overrides ? (overrides.similarityScore ?? null) : 0.3,
    sourceType: 'sourceType' in overrides ? overrides.sourceType : 'image',
    pageNumber: 'pageNumber' in overrides ? (overrides.pageNumber ?? null) : null,
    blockId: 'blockId' in overrides ? (overrides.blockId ?? null) : null,
    bbox: 'bbox' in overrides ? (overrides.bbox ?? null) : null,
    croppedImageUrl:
      'croppedImageUrl' in overrides ? (overrides.croppedImageUrl ?? null) : null,
  };
}

function makeBlock(overrides: Partial<MediaBlock> = {}): MediaBlock {
  return {
    id: overrides.id ?? 'block-1',
    pageNumber: overrides.pageNumber ?? 1,
    blockIndex: overrides.blockIndex ?? 0,
    blockType: overrides.blockType ?? 'text',
    bbox: overrides.bbox ?? null,
    croppedImageUrl: overrides.croppedImageUrl ?? null,
    contentMarkdown: overrides.contentMarkdown ?? 'Sample content',
    ocrEngine: overrides.ocrEngine ?? 'gemini',
    confidenceScore: overrides.confidenceScore ?? 0.95,
  };
}

describe('inferCitationSourceType', () => {
  it('prefers explicit sourceType when valid', () => {
    assert.equal(
      inferCitationSourceType({ sourceType: 'pdf', fileName: 'photo.jpg' }),
      'pdf',
    );
    assert.equal(
      inferCitationSourceType({ sourceType: 'docx', fileName: 'slides.pptx' }),
      'docx',
    );
    assert.equal(
      inferCitationSourceType({ sourceType: 'pptx', fileName: 'notes.pdf' }),
      'pptx',
    );
    assert.equal(
      inferCitationSourceType({ sourceType: 'image', fileName: 'deck.pdf' }),
      'image',
    );
  });

  it('falls back to fileName extension when sourceType is missing or null', () => {
    assert.equal(
      inferCitationSourceType({ sourceType: null, fileName: 'Chapter1.PDF' }),
      'pdf',
    );
    assert.equal(
      inferCitationSourceType({ sourceType: undefined, fileName: 'summary.docx' }),
      'docx',
    );
    assert.equal(
      inferCitationSourceType({ sourceType: null, fileName: 'Lecture04.PPTX' }),
      'pptx',
    );
    assert.equal(
      inferCitationSourceType({ sourceType: undefined, fileName: 'whiteboard.png' }),
      'image',
    );
    assert.equal(
      inferCitationSourceType({ sourceType: null, fileName: '' }),
      'image',
    );
  });
});

describe('isValidBbox', () => {
  it('accepts valid normalized bounding boxes including 1.0005 tolerance', () => {
    assert.equal(isValidBbox([0, 0, 1, 1]), true);
    assert.equal(isValidBbox([0.1, 0.2, 0.85, 0.9]), true);
    assert.equal(isValidBbox([0.05, 0.1, 1.0005, 1.0005]), true);
    assert.equal(isValidBbox([0, 0, 1.001, 1.001]), true);
  });

  it('rejects null, wrong shapes, inverted, negative, out-of-range, and NaN values', () => {
    assert.equal(isValidBbox(null), false);
    assert.equal(isValidBbox(undefined), false);
    assert.equal(isValidBbox([0.1, 0.2, 0.3]), false);
    assert.equal(isValidBbox([0.1, 0.2, 0.3, 0.4, 0.5]), false);
    assert.equal(isValidBbox([0.5, 0.2, 0.5, 0.8]), false);
    assert.equal(isValidBbox([0.6, 0.2, 0.4, 0.8]), false);
    assert.equal(isValidBbox([0.1, 0.7, 0.8, 0.3]), false);
    assert.equal(isValidBbox([-0.01, 0.1, 0.5, 0.5]), false);
    assert.equal(isValidBbox([0.1, -0.1, 0.5, 0.5]), false);
    assert.equal(isValidBbox([0.1, 0.1, 1.002, 0.9]), false);
    assert.equal(isValidBbox([0.1, 0.1, 0.9, 1.01]), false);
    assert.equal(isValidBbox([Number.NaN, 0.1, 0.5, 0.5]), false);
    assert.equal(isValidBbox([0.1, 0.1, Number.POSITIVE_INFINITY, 0.5]), false);
  });
});

describe('computeContainedImageFrame', () => {
  it('preserves aspect ratio for wide images (1600x900)', () => {
    const frame = computeContainedImageFrame(
      { width: 320, height: 320 },
      { width: 1600, height: 900 },
    );
    assert.equal(frame.width, 320);
    assert.equal(frame.height, 180);
    assert.ok(Math.abs(frame.width / frame.height - 1600 / 900) < 1e-6);
  });

  it('preserves aspect ratio for tall images (900x1600)', () => {
    const frame = computeContainedImageFrame(
      { width: 320, height: 320 },
      { width: 900, height: 1600 },
    );
    assert.equal(frame.width, 180);
    assert.equal(frame.height, 320);
    assert.ok(Math.abs(frame.width / frame.height - 900 / 1600) < 1e-6);
  });
});

describe('computeBboxOverlayRect', () => {
  it('computes exact pixel coordinates on 400x200 frame', () => {
    assert.deepEqual(
      computeBboxOverlayRect([0.25, 0.5, 0.75, 1.0], { width: 400, height: 200 }),
      { left: 100, top: 100, width: 200, height: 100 },
    );
  });

  it('clamps out-of-bound values to [0, 1]', () => {
    assert.deepEqual(
      computeBboxOverlayRect([-0.1, 0.25, 1.0005, 1.001], { width: 400, height: 200 }),
      { left: 0, top: 50, width: 400, height: 150 },
    );
  });
});

describe('deduplicateCitations', () => {
  it('deduplicates by (mediaId, blockId, pageNumber) keeping the lowest similarityScore', () => {
    const list: ChatCitation[] = [
      makeCitation({
        chunkId: 'c1',
        mediaId: 'm1',
        blockId: 'b1',
        pageNumber: 2,
        similarityScore: 0.45,
      }),
      makeCitation({
        chunkId: 'c2',
        mediaId: 'm1',
        blockId: 'b1',
        pageNumber: 2,
        similarityScore: 0.18,
      }),
      makeCitation({
        chunkId: 'c3',
        mediaId: 'm1',
        blockId: 'b2',
        pageNumber: 2,
        similarityScore: 0.31,
      }),
    ];

    const deduped = deduplicateCitations(list);
    assert.equal(deduped.length, 2);
    assert.equal(deduped[0]?.chunkId, 'c2');
    assert.equal(deduped[0]?.similarityScore, 0.18);
    assert.equal(deduped[1]?.chunkId, 'c3');
  });

  it('treats null similarityScore as Infinity so it never beats a finite score like 0.25', () => {
    const nullFirst = deduplicateCitations([
      makeCitation({
        chunkId: 'null-first',
        mediaId: 'm1',
        blockId: null,
        pageNumber: 1,
        similarityScore: null,
      }),
      makeCitation({
        chunkId: 'finite-second',
        mediaId: 'm1',
        blockId: null,
        pageNumber: 1,
        similarityScore: 0.25,
      }),
    ]);
    assert.equal(nullFirst.length, 1);
    assert.equal(nullFirst[0]?.chunkId, 'finite-second');
    assert.equal(nullFirst[0]?.similarityScore, 0.25);

    const finiteFirst = deduplicateCitations([
      makeCitation({
        chunkId: 'finite-first',
        mediaId: 'm1',
        blockId: null,
        pageNumber: 1,
        similarityScore: 0.25,
      }),
      makeCitation({
        chunkId: 'null-second',
        mediaId: 'm1',
        blockId: null,
        pageNumber: 1,
        similarityScore: null,
      }),
    ]);
    assert.equal(finiteFirst.length, 1);
    assert.equal(finiteFirst[0]?.chunkId, 'finite-first');
    assert.equal(finiteFirst[0]?.similarityScore, 0.25);
  });
});

describe('matchCitedBlock', () => {
  const blocks: MediaBlock[] = [
    makeBlock({ id: 'b-p1-0', pageNumber: 1, blockIndex: 0 }),
    makeBlock({ id: 'b-p2-0', pageNumber: 2, blockIndex: 0 }),
    makeBlock({ id: 'b-p2-1', pageNumber: 2, blockIndex: 1 }),
  ];

  it('prefers exact blockId over pageNumber match', () => {
    const matched = matchCitedBlock(blocks, { blockId: 'b-p2-1', pageNumber: 2 });
    assert.equal(matched?.id, 'b-p2-1');
  });

  it('falls back to matching pageNumber when blockId is null or not found', () => {
    const byPage = matchCitedBlock(blocks, { blockId: null, pageNumber: 2 });
    assert.equal(byPage?.id, 'b-p2-0');

    const staleBlockId = matchCitedBlock(blocks, {
      blockId: 'missing-id',
      pageNumber: 2,
    });
    assert.equal(staleBlockId?.id, 'b-p2-0');
  });

  it('returns null when pageNumber is missing (truncated PDF) instead of showing wrong page', () => {
    const missingPage = matchCitedBlock(blocks, { blockId: null, pageNumber: 15 });
    assert.equal(missingPage, null);

    const missingBothOnTruncated = matchCitedBlock(blocks, {
      blockId: 'missing-id',
      pageNumber: 15,
    });
    assert.equal(missingBothOnTruncated, null);
  });

  it('falls back to blocks[0] only when both blockId and pageNumber are null', () => {
    const bothNull = matchCitedBlock(blocks, { blockId: null, pageNumber: null });
    assert.equal(bothNull?.id, 'b-p1-0');

    const missingBlockIdOnly = matchCitedBlock(blocks, {
      blockId: 'missing-id',
      pageNumber: null,
    });
    assert.equal(missingBlockIdOnly, null);

    assert.equal(matchCitedBlock([], { blockId: null, pageNumber: null }), null);
  });
});
