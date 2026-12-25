import type { BadgeVariant } from '../components/ui/Badge.tsx';
import type { MediaItem } from '../types/api.ts';

export type MediaFilterKey = 'all' | 'photos' | 'docs' | 'processing' | 'failed' | 'pending';

export interface MediaStatusBadge {
  label: 'Pending' | 'Processing' | 'Failed';
  variant: BadgeVariant;
}

export function isDocumentMedia(item: Pick<MediaItem, 'sourceType'>): boolean {
  return (
    item.sourceType === 'pdf' ||
    item.sourceType === 'docx' ||
    item.sourceType === 'pptx'
  );
}

export function isMediaProcessing(item: Pick<MediaItem, 'ocrStatus'>): boolean {
  const status = item.ocrStatus.toLowerCase();
  return status === 'pending' || status === 'processing';
}

export function getMediaStatusBadge(
  ocrStatus: string,
  embeddingStatus?: string,
): MediaStatusBadge | null {
  const ocr = ocrStatus.toLowerCase();
  const embedding = (embeddingStatus ?? '').toLowerCase();

  if (ocr === 'failed' || embedding === 'failed') {
    return { label: 'Failed', variant: 'danger' };
  }
  if (ocr === 'processing') {
    return { label: 'Processing', variant: 'primary' };
  }
  if (ocr === 'pending') {
    return { label: 'Pending', variant: 'warning' };
  }
  return null;
}

export function filterMediaItems(
  items: readonly MediaItem[],
  filter: MediaFilterKey,
): MediaItem[] {
  switch (filter) {
    case 'all':
      return [...items];
    case 'photos':
      return items.filter((item) => !isDocumentMedia(item));
    case 'docs':
      return items.filter((item) => isDocumentMedia(item));
    case 'processing':
      return items.filter((item) => item.ocrStatus.toLowerCase() === 'processing');
    case 'pending':
      return items.filter((item) => item.ocrStatus.toLowerCase() === 'pending');
    case 'failed':
      return items.filter(
        (item) =>
          item.ocrStatus.toLowerCase() === 'failed' ||
          item.embeddingStatus.toLowerCase() === 'failed',
      );
  }
}
