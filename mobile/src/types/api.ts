export type AuthPayload = {
  email: string;
  password: string;
  displayName?: string;
};

export type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  displayName: string;
};

export interface UserProfile {
  userId: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  subscriptionTier: string;
  hasPassword: boolean;
}

export type BillingPlanCode = 'pro_monthly' | 'pro_yearly';
export type QuotaType = 'photos' | 'documents' | 'questions' | 'storage' | 'studio';

export interface BillingSummary {
  tier: string;
  activePlan: string | null;
  expiresAt: string | null;
  photosUsed: number;
  photosLimit: number;
  documentsUsed: number;
  documentsLimit: number;
  questionsUsed: number;
  questionsLimit: number;
  studioGenerationsUsed: number;
  studioGenerationsLimit: number;
  storageUsedBytes: number;
  storageQuotaBytes: number;
}

export interface BillingOrder {
  orderCode: number;
  plan: BillingPlanCode;
  amountVnd: number;
  status: string;
  qrCode: string;
  checkoutUrl: string;
  expiresAt: string | null;
}

export type Subject = {
  id: string;
  name: string;
  description: string | null;
  colorHex: string;
  semester: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CreateSubjectInput = {
  name: string;
  description?: string;
  colorHex?: string;
  semester?: string;
};

export type UpdateSubjectInput = {
  name: string;
  description?: string;
  colorHex?: string;
  semester?: string;
  archived?: boolean;
};

export const MAX_IMAGE_SIZE_BYTES = 20 * 1024 * 1024;
export const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024;

export type MediaSourceType = 'image' | 'pdf' | 'docx' | 'pptx';
export type MediaBlockType = 'title' | 'text' | 'table' | 'equation' | 'figure' | 'caption';

export type MediaBlock = {
  id: string;
  pageNumber: number;
  blockIndex: number;
  blockType: MediaBlockType;
  bbox: [number, number, number, number] | null;
  croppedImageUrl: string | null;
  contentMarkdown: string;
  ocrEngine: string;
  confidenceScore: number | null;
};

export type MediaItem = {
  id: string;
  subjectId: string | null;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
  caption: string | null;
  url: string;
  ocrStatus: string;
  ocrError: string | null;
  embeddingStatus: string;
  embeddingError: string | null;
  classificationStatus?: string;
  sourceType?: MediaSourceType;
  totalPageCount?: number;
  processedPageCount?: number;
  truncated?: boolean;
  ocrWarning?: string | null;
  fileUrl?: string | null;
  createdAt: string;
};

export type PresignedUploadResponse = {
  url: string;
  objectKey: string;
  contentType: string;
};

export type MessageResponse = {
  message: string;
};

export type ApiErrorPayload = {
  code?: string;
  message?: string;
  quotaType?: QuotaType;
};

export type ChatCitation = {
  chunkId: string;
  mediaId: string;
  fileName: string;
  imageUrl: string;
  similarityScore: number | null;
  sourceType?: MediaSourceType | null;
  pageNumber: number | null;
  blockId: string | null;
  bbox: [number, number, number, number] | null;
  croppedImageUrl: string | null;
};

export type ChatSession = {
  sessionId: string;
  subjectId: string | null;
  title: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ChatHistoryMessage = {
  messageId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  citations: ChatCitation[];
};

export type ChatStreamRequest = {
  question: string;
  sessionId?: string | null;
  subjectId?: string | null;
};

export type ChatStreamMetadataEvent = {
  sessionId: string;
  messageId: string;
  citations: ChatCitation[];
};
