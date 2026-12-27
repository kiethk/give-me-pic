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
  preferredLanguage?: string | null;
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
  chunkId: string | null;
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

export const MAX_SOURCE_MEDIA = 20;
export const MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_DISPLAY_NAME_LENGTH = 100;
export const MAX_PASSWORD_LENGTH = 128;

export interface UpdateProfileInput {
  displayName: string;
  avatarUrl: string | null;
}

export interface SetPasswordInput {
  currentPassword?: string;
  newPassword: string;
}

export type StudioArtifactStatus = 'generating' | 'ready' | 'failed';
export type StudioArtifactType = 'guide' | 'deck' | 'quiz';

export interface StudyGuideSummary {
  id: string;
  subjectId: string;
  title: string;
  status: StudioArtifactStatus;
  errorMessage: string | null;
  updatedAt: string;
}

export interface StudyGuideDetail {
  id: string;
  subjectId: string;
  title: string;
  contentMarkdown: string;
  sourceMediaIds: string[];
  citations: ChatCitation[];
  status: StudioArtifactStatus;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FlashcardDeckSummary {
  id: string;
  subjectId: string;
  title: string;
  status: StudioArtifactStatus;
  errorMessage: string | null;
  cardCount: number;
  dueCount: number;
  updatedAt: string;
}

export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy';

export interface FlashcardItem {
  id: string;
  deckId: string;
  cardIndex: number;
  frontMarkdown: string;
  backMarkdown: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
  lastReviewedAt: string | null;
  citation: ChatCitation | null;
}

export interface FlashcardDeckDetail {
  id: string;
  subjectId: string;
  title: string;
  sourceMediaIds: string[];
  status: StudioArtifactStatus;
  errorMessage: string | null;
  cardCount: number;
  dueCount: number;
  cards: FlashcardItem[];
  createdAt: string;
  updatedAt: string;
}

export interface QuizSummary {
  id: string;
  subjectId: string;
  title: string;
  status: StudioArtifactStatus;
  errorMessage: string | null;
  questionCount: number;
  lastScore: number | null;
  lastTotal: number | null;
  updatedAt: string;
}

export interface QuizQuestionItem {
  id: string;
  questionIndex: number;
  questionMarkdown: string;
  options: string[];
  correctOptionIndex: number;
  explanationMarkdown: string;
  citation: ChatCitation | null;
}

export interface QuizAttemptAnswer {
  questionId: string;
  selectedOptionIndex: number;
  correct: boolean;
}

export interface QuizAttemptItem {
  id: string;
  quizId: string;
  score: number;
  totalQuestions: number;
  answers: QuizAttemptAnswer[];
  completedAt: string;
}

export interface QuizDetail {
  id: string;
  subjectId: string;
  title: string;
  sourceMediaIds: string[];
  status: StudioArtifactStatus;
  errorMessage: string | null;
  questions: QuizQuestionItem[];
  attempts: QuizAttemptItem[];
  createdAt: string;
  updatedAt: string;
}

export interface StudioOverview {
  dueFlashcardsCount: number;
  guides: StudyGuideSummary[];
  decks: FlashcardDeckSummary[];
  quizzes: QuizSummary[];
}
