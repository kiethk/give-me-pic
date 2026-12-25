import { apiFetch } from './api-client';
import type {
  MediaBlock,
  MediaItem,
  MediaSourceType,
  PresignedUploadResponse,
} from '../types/api';

export function listMedia(subjectId?: string): Promise<MediaItem[]> {
  const path = subjectId
    ? `/api/media?subjectId=${encodeURIComponent(subjectId)}`
    : '/api/media';
  return apiFetch<MediaItem[]>(path, { method: 'GET' });
}

export function listUnassignedMedia(): Promise<MediaItem[]> {
  return apiFetch<MediaItem[]>('/api/media?unassigned=true', { method: 'GET' });
}

export function listMediaBlocks(mediaId: string): Promise<MediaBlock[]> {
  return apiFetch<MediaBlock[]>(`/api/media/${encodeURIComponent(mediaId)}/blocks`, {
    method: 'GET',
  });
}

export function updateMediaSubject(
  mediaId: string,
  subjectId: string | null,
): Promise<MediaItem> {
  return apiFetch<MediaItem>(`/api/media/${encodeURIComponent(mediaId)}/subject`, {
    method: 'PATCH',
    body: { subjectId },
  });
}

export function retryMedia(mediaId: string): Promise<void> {
  return apiFetch<void>(`/api/media/${encodeURIComponent(mediaId)}/retry`, {
    method: 'POST',
  });
}

export function deleteMedia(mediaId: string): Promise<void> {
  return apiFetch<void>(`/api/media/${encodeURIComponent(mediaId)}`, {
    method: 'DELETE',
  });
}

export interface GetPresignedUploadUrlParams {
  subjectId?: string | null;
  fileName: string;
  contentType: string;
  sourceType: MediaSourceType;
  sizeBytes: number;
}

export function getPresignedUploadUrl(
  params: GetPresignedUploadUrlParams,
): Promise<PresignedUploadResponse> {
  const search = new URLSearchParams({
    fileName: params.fileName,
    contentType: params.contentType || 'application/octet-stream',
    sourceType: params.sourceType,
    sizeBytes: String(params.sizeBytes),
  });
  if (params.subjectId) {
    search.set('subjectId', params.subjectId);
  }
  return apiFetch<PresignedUploadResponse>(`/api/media/presigned-url?${search.toString()}`, {
    method: 'GET',
  });
}

export interface ConfirmUploadParams {
  subjectId?: string | null;
  caption?: string | null;
  clientUploadId: string;
  objectKey: string;
  fileName: string;
  contentType: string;
  sourceType: MediaSourceType;
  sizeBytes: number;
}

export function confirmUpload(params: ConfirmUploadParams): Promise<MediaItem> {
  const search = new URLSearchParams({
    objectKey: params.objectKey,
    fileName: params.fileName,
    contentType: params.contentType,
    sourceType: params.sourceType,
    sizeBytes: String(params.sizeBytes),
    clientUploadId: params.clientUploadId,
  });
  if (params.subjectId) {
    search.set('subjectId', params.subjectId);
  }
  if (params.caption && params.caption.trim()) {
    search.set('caption', params.caption.trim());
  }
  return apiFetch<MediaItem>(`/api/media/confirm-upload?${search.toString()}`, {
    method: 'POST',
  });
}
