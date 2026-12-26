import type { ChatCitation, MediaBlock, MediaSourceType } from '../types/api.ts';

const VALID_SOURCE_TYPES: ReadonlySet<string> = new Set<MediaSourceType>([
  'image',
  'pdf',
  'docx',
  'pptx',
]);

export function inferCitationSourceType(
  citation: Pick<ChatCitation, 'sourceType' | 'fileName'>,
): MediaSourceType {
  if (citation.sourceType && VALID_SOURCE_TYPES.has(citation.sourceType)) {
    return citation.sourceType;
  }
  const lower = (citation.fileName ?? '').trim().toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.pptx')) return 'pptx';
  return 'image';
}

export function isValidBbox(
  bbox: unknown,
): bbox is [number, number, number, number] {
  if (!Array.isArray(bbox) || bbox.length !== 4) {
    return false;
  }
  const [x1, y1, x2, y2] = bbox;
  if (
    typeof x1 !== 'number' ||
    typeof y1 !== 'number' ||
    typeof x2 !== 'number' ||
    typeof y2 !== 'number'
  ) {
    return false;
  }
  if (
    !Number.isFinite(x1) ||
    !Number.isFinite(y1) ||
    !Number.isFinite(x2) ||
    !Number.isFinite(y2)
  ) {
    return false;
  }
  return (
    x1 >= 0 &&
    y1 >= 0 &&
    x2 <= 1.001 &&
    y2 <= 1.001 &&
    x2 > x1 &&
    y2 > y1
  );
}

export function computeContainedImageFrame(
  container: { width: number; height: number },
  natural: { width: number; height: number },
): { width: number; height: number } {
  if (
    !Number.isFinite(container.width) ||
    !Number.isFinite(container.height) ||
    container.width <= 0 ||
    container.height <= 0
  ) {
    return { width: 0, height: 0 };
  }
  if (
    !Number.isFinite(natural.width) ||
    !Number.isFinite(natural.height) ||
    natural.width <= 0 ||
    natural.height <= 0
  ) {
    return { width: container.width, height: container.height };
  }
  const scale = Math.min(
    container.width / natural.width,
    container.height / natural.height,
  );
  return {
    width: natural.width * scale,
    height: natural.height * scale,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function computeBboxOverlayRect(
  bbox: [number, number, number, number],
  imageFrame: { width: number; height: number },
): { left: number; top: number; width: number; height: number } {
  const x1 = clamp01(bbox[0]);
  const y1 = clamp01(bbox[1]);
  const x2 = clamp01(bbox[2]);
  const y2 = clamp01(bbox[3]);
  const frameWidth =
    Number.isFinite(imageFrame.width) && imageFrame.width > 0 ? imageFrame.width : 0;
  const frameHeight =
    Number.isFinite(imageFrame.height) && imageFrame.height > 0 ? imageFrame.height : 0;

  return {
    left: x1 * frameWidth,
    top: y1 * frameHeight,
    width: Math.max(0, (x2 - x1) * frameWidth),
    height: Math.max(0, (y2 - y1) * frameHeight),
  };
}

function normalizeSimilarityScore(score: number | null | undefined): number {
  return typeof score === 'number' && Number.isFinite(score)
    ? score
    : Number.POSITIVE_INFINITY;
}

export function deduplicateCitations(citations: ChatCitation[]): ChatCitation[] {
  const byKey = new Map<string, ChatCitation>();

  for (const citation of citations) {
    const key = `${citation.mediaId}\u0000${citation.blockId ?? ''}\u0000${citation.pageNumber ?? ''}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, citation);
      continue;
    }
    const candidateScore = normalizeSimilarityScore(citation.similarityScore);
    const existingScore = normalizeSimilarityScore(existing.similarityScore);
    if (candidateScore < existingScore) {
      byKey.set(key, citation);
    }
  }

  return Array.from(byKey.values());
}

export function matchCitedBlock(
  blocks: MediaBlock[],
  citation: Pick<ChatCitation, 'blockId' | 'pageNumber'>,
): MediaBlock | null {
  if (blocks.length === 0) {
    return null;
  }
  if (citation.blockId != null) {
    const exactMatch = blocks.find((block) => block.id === citation.blockId);
    if (exactMatch) {
      return exactMatch;
    }
  }
  if (citation.pageNumber != null) {
    return blocks.find((block) => block.pageNumber === citation.pageNumber) ?? null;
  }
  if (citation.blockId == null) {
    return blocks[0] ?? null;
  }
  return null;
}
