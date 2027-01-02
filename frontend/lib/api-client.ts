import type { StudioOutputLanguageCode, UiLocale } from "./i18n-engine";

// API calls use relative paths — Next.js rewrites proxy them to the backend.
// This ensures Vercel cookies (auth) are properly set and sent.


type AuthPayload = {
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
    avatarUrl?: string;
    subscriptionTier: string;
    hasPassword: boolean;
    preferredLanguage?: string | null;
};

export type BillingPlanCode = "pro_monthly" | "pro_yearly";
export type QuotaType = "photos" | "documents" | "questions" | "storage" | "studio";

export class QuotaExceededError extends Error {
    readonly quotaType?: QuotaType;

    constructor(message: string, quotaType?: QuotaType) {
        super(message);
        this.name = "QuotaExceededError";
        this.quotaType = quotaType;
    }
}

export class ConsentRequiredError extends Error {
    readonly code = "CONSENT_REQUIRED";

    constructor(message: string) {
        super(message);
        this.name = "ConsentRequiredError";
    }
}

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

export const MAX_IMAGE_SIZE_BYTES = 20 * 1024 * 1024;
export const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024;

export type MediaSourceType = "image" | "pdf" | "docx" | "pptx";
export type MediaBlockType = "title" | "text" | "table" | "equation" | "figure" | "caption";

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

export type ChatCitation = {
    chunkId?: string | null;
    mediaId: string;
    fileName: string;
    imageUrl: string;
    similarityScore?: number | null;
    sourceType?: MediaSourceType;
    pageNumber?: number | null;
    blockId?: string | null;
    bbox?: [number, number, number, number] | null;
    croppedImageUrl?: string | null;
};

export type Citation = ChatCitation;

export type ChatSession = {
    sessionId: string;
    subjectId: string | null;
    title: string | null;
    createdAt: string;
    updatedAt: string;
};

export type ChatHistoryMessage = {
    messageId: string;
    role: "user" | "assistant";
    content: string;
    createdAt: string;
    citations: ChatCitation[];
};

export type ChatAnswer = {
    sessionId: string;
    messageId: string;
    answer: string;
    citations: ChatCitation[];
};

export type ChatRequestPayload = {
    question: string;
    sessionId?: string | null;
    subjectId?: string | null;
};

export interface StreamChatCallbacks {
    onMetadata?: (data: { sessionId: string; messageId: string; citations: ChatCitation[] }) => void;
    onDelta?: (deltaText: string) => void;
    onDone?: (fullText: string) => void;
    onError?: (error: Error) => void;
}

export async function askChat(payload: ChatRequestPayload) {
    const answer = await request<ChatAnswer>("/api/chat", {
        method: "POST",
        body: payload,
    });
    return {
        ...answer,
        citations: (answer.citations ?? []).map(normalizeCitation),
    };
}

export async function askChatStream(
    payload: ChatRequestPayload,
    callbacks: StreamChatCallbacks,
    signal?: AbortSignal,
): Promise<void> {
    const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        },
        credentials: "include",
        body: JSON.stringify(payload),
        signal,
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        const quotaErr = toQuotaExceededError(response.status, errorData);
        if (quotaErr) {
            throw quotaErr;
        }
        const err = new Error(errorData?.message ?? `Server error (${response.status})`);
        callbacks.onError?.(err);
        throw err;
    }

    if (!response.body) {
        const err = new Error("No data received from server.");
        callbacks.onError?.(err);
        throw err;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let currentEvent = "";
    let currentData = "";

    const dispatch = (event: string, data: string) => {
        if (!data) return;
        try {
            const parsed = JSON.parse(data);
            if (event === "metadata" || (!event && parsed.sessionId && parsed.citations)) {
                callbacks.onMetadata?.({
                    sessionId: parsed.sessionId,
                    messageId: parsed.messageId,
                    citations: (parsed.citations ?? []).map((c: ChatCitation) =>
                        normalizeCitation(c),
                    ),
                });
            } else if (event === "delta" || (!event && typeof parsed.text === "string")) {
                callbacks.onDelta?.(parsed.text ?? "");
            } else if (event === "done" || (!event && typeof parsed.fullContent === "string")) {
                callbacks.onDone?.(parsed.fullContent ?? "");
            } else if (event === "error" || (!event && parsed.message && !parsed.sessionId)) {
                const err = new Error(parsed.message ?? "An error occurred during processing.");
                callbacks.onError?.(err);
            }
        } catch {
            if (event === "delta") {
                callbacks.onDelta?.(data);
            }
        }
    };

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? "";

            for (const line of lines) {
                if (line.startsWith("event:")) {
                    currentEvent = (line.startsWith("event: ") ? line.slice(7) : line.slice(6)).trim();
                } else if (line.startsWith("data:")) {
                    const dataContent = line.startsWith("data: ") ? line.slice(6) : line.slice(5);
                    currentData = currentData ? currentData + "\n" + dataContent : dataContent;
                } else if (line.trim() === "") {
                    if (currentEvent || currentData) {
                        dispatch(currentEvent, currentData);
                        currentEvent = "";
                        currentData = "";
                    }
                }
            }
        }

        if (buffer.trim()) {
            const lines = buffer.split(/\r?\n/);
            for (const line of lines) {
                if (line.startsWith("event:")) {
                    currentEvent = (line.startsWith("event: ") ? line.slice(7) : line.slice(6)).trim();
                } else if (line.startsWith("data:")) {
                    const dataContent = line.startsWith("data: ") ? line.slice(6) : line.slice(5);
                    currentData = currentData ? currentData + "\n" + dataContent : dataContent;
                }
            }
            if (currentEvent || currentData) {
                dispatch(currentEvent, currentData);
            }
        }
    } catch (err: unknown) {
        if (signal?.aborted || (err as { name?: string })?.name === "AbortError") {
            return;
        }
        const error = err instanceof Error ? err : new Error(String(err));
        callbacks.onError?.(error);
        throw error;
    } finally {
        reader.releaseLock();
    }
}

export async function getChatSessions() {
    return request<ChatSession[]>("/api/chat/sessions", {
        method: "GET",
    });
}

export async function getChatSessionMessages(sessionId: string) {
    const messages = await request<ChatHistoryMessage[]>(`/api/chat/sessions/${sessionId}/messages`, {
        method: "GET",
    });
    return messages.map((msg) => ({
        ...msg,
        citations: (msg.citations ?? []).map(normalizeCitation),
    }));
}

export async function renameChatSession(sessionId: string, title: string) {
    return request<void>(`/api/chat/sessions/${sessionId}`, {
        method: "PATCH",
        body: { title },
    });
}

export async function register(payload: Required<AuthPayload> & { termsAccepted: boolean }) {
    return request<AuthResponse>("/api/auth/register", {
        method: "POST",
        body: payload,
    });
}

export async function login(payload: Omit<AuthPayload, "displayName">) {
    return request<AuthResponse>("/api/auth/login", {
        method: "POST",
        body: payload,
    });
}

export async function loginWithGoogle(idToken: string, termsAccepted?: boolean) {
    const body = termsAccepted === undefined ? { idToken } : { idToken, termsAccepted };
    return request<AuthResponse>("/api/auth/google", {
        method: "POST",
        body,
    });
}

export async function deleteAccount(payload: {
    currentPassword?: string;
    googleIdToken?: string;
    confirmationText: string;
}): Promise<void> {
    await request<null>("/api/auth/account", {
        method: "DELETE",
        body: payload,
    });
}

export async function getProfile() {
    const response = await fetch(`/api/auth/me`, {
        credentials: "include",
    });
    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw new Error(data?.message ?? "Invalid session.");
    }

    return data as UserProfile;
}

export async function updateProfile(payload: { displayName: string; avatarUrl?: string }) {
    return request<UserProfile>("/api/auth/me", {
        method: "PATCH",
        body: payload,
    });
}

export async function updatePreferredLanguage(language: UiLocale): Promise<UserProfile> {
    return request<UserProfile>("/api/auth/language", {
        method: "PATCH",
        body: { language },
    });
}

export async function updatePassword(payload: { currentPassword?: string; newPassword: string }) {
    return request<UserProfile>("/api/auth/password", {
        method: "POST",
        body: payload,
    });
}

export async function requestPasswordReset(email: string) {
    return request<{ message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: { email },
    });
}

export async function resetPassword(payload: { token: string; newPassword: string }) {
    return request<{ message: string }>("/api/auth/reset-password", {
        method: "POST",
        body: payload,
    });
}

export async function uploadAvatar(file: File) {
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(`/api/auth/avatar`, {
        method: "POST",
        credentials: "include",
        body: formData,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw new Error(data?.message ?? "Could not upload image.");
    }

    return data as UserProfile;
}

export async function getSubjects() {
    return request<Subject[]>("/api/subjects", {
        method: "GET",
    });
}

export async function createSubject(payload: CreateSubjectInput) {
    return request<Subject>("/api/subjects", {
        method: "POST",
        body: payload,
    });
}

export type UpdateSubjectInput = {
    name: string;
    description?: string;
    colorHex?: string;
    semester?: string;
    archived?: boolean;
};

export async function updateSubject(id: string, payload: UpdateSubjectInput) {
    return request<Subject>(`/api/subjects/${id}`, {
        method: "PUT",
        body: payload,
    });
}

export async function deleteSubject(subjectId: string) {
    return request<void>(`/api/subjects/${subjectId}`, {
        method: "DELETE",
    });
}

export interface SuggestSubjectResponse {
    matchedSubjectId: string | null;
    suggestedName: string | null;
    isNew: boolean;
}

export async function suggestSubject(file: File): Promise<SuggestSubjectResponse> {
    const formData = new FormData();
    formData.append("file", file);

    try {
        const response = await fetch(`/api/subjects/suggest`, {
            method: "POST",
            credentials: "include",
            body: formData,
        });

        if (!response.ok) {
            return { matchedSubjectId: null, suggestedName: null, isNew: false };
        }

        return await response.json();
    } catch {
        return { matchedSubjectId: null, suggestedName: null, isNew: false };
    }
}

export const archiveSubject = deleteSubject;

// Media URLs from MinIO are already absolute (presigned URLs).
// This is a passthrough — kept for safety in case relative URLs ever appear.
function ensureAbsoluteUrl(url: string) {
    if (!url || url.startsWith("http")) return url;
    // Fallback: make relative URL absolute using current window origin
    if (typeof window !== "undefined") {
        return `${window.location.origin}${url.startsWith("/") ? "" : "/"}${url}`;
    }
    return url;
}

export function inferSourceType(fileName: string, contentType?: string | null): MediaSourceType {
    const lower = fileName.toLowerCase();
    const mime = (contentType || "").toLowerCase();
    if (lower.endsWith(".pdf") || mime === "application/pdf") return "pdf";
    if (
        lower.endsWith(".docx") ||
        mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
        return "docx";
    }
    if (
        lower.endsWith(".pptx") ||
        mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    ) {
        return "pptx";
    }
    return "image";
}

export function inferMediaMimeType(fileName: string, currentType?: string): string {
    const lower = fileName.toLowerCase();
    if (lower.endsWith(".pdf")) return "application/pdf";
    if (lower.endsWith(".docx")) {
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    }
    if (lower.endsWith(".pptx")) {
        return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    }
    if (currentType && (currentType.startsWith("image/") || currentType === "application/pdf")) {
        return currentType;
    }
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".heic")) return "image/heic";
    return currentType || "";
}

export function isValidBbox(bbox: unknown): bbox is [number, number, number, number] {
    if (!Array.isArray(bbox) || bbox.length !== 4) return false;
    if (!bbox.every((v) => typeof v === "number" && Number.isFinite(v))) return false;
    const [x1, y1, x2, y2] = bbox;
    return x1 >= 0 && y1 >= 0 && x2 <= 1.001 && y2 <= 1.001 && x2 > x1 && y2 > y1;
}

export function getMediaFileUrl(mediaId: string, fileUrl?: string | null, download = false): string {
    const base = fileUrl ? ensureAbsoluteUrl(fileUrl) : ensureAbsoluteUrl(`/api/media/${mediaId}/file`);
    if (!download) return base;
    return base.includes("?") ? `${base}&download=true` : `${base}?download=true`;
}

function normalizeMediaItem(m: MediaItem): MediaItem {
    return {
        ...m,
        url: ensureAbsoluteUrl(m.url),
        fileUrl: m.fileUrl ? ensureAbsoluteUrl(m.fileUrl) : ensureAbsoluteUrl(`/api/media/${m.id}/file`),
    };
}

function normalizeCitation(c: ChatCitation): ChatCitation {
    return {
        ...c,
        imageUrl: ensureAbsoluteUrl(c.imageUrl),
        croppedImageUrl: c.croppedImageUrl ? ensureAbsoluteUrl(c.croppedImageUrl) : null,
    };
}

export async function getMedia(subjectId?: string) {
    const query = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : "";
    const response = await request<MediaItem[]>(`/api/media${query}`, {
        method: "GET",
    });
    return response.map(normalizeMediaItem);
}

export async function getUnassignedMedia() {
    const response = await request<MediaItem[]>("/api/media?unassigned=true", {
        method: "GET",
    });
    return response.map(normalizeMediaItem);
}

export async function getMediaBlocks(mediaId: string): Promise<MediaBlock[]> {
    const blocks = await request<MediaBlock[]>(`/api/media/${encodeURIComponent(mediaId)}/blocks`, {
        method: "GET",
    });
    if (!Array.isArray(blocks)) return [];
    return blocks.map((b) => ({
        ...b,
        croppedImageUrl: b.croppedImageUrl ? ensureAbsoluteUrl(b.croppedImageUrl) : null,
    }));
}

export async function updateMediaSubject(mediaId: string, subjectId: string | null) {
    const response = await request<MediaItem>(`/api/media/${mediaId}/subject`, {
        method: "PATCH",
        body: { subjectId },
    });
    return normalizeMediaItem(response);
}

function uploadFileToPresignedUrl(
    url: string,
    file: File,
    contentType: string,
    onProgress?: (percent: number) => void,
): Promise<void> {
    if (!onProgress) {
        return fetch(url, {
            method: "PUT",
            headers: { "Content-Type": contentType },
            body: file,
        }).then((res) => {
            if (!res.ok) {
                throw new Error("Could not upload file to storage server.");
            }
        });
    }

    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", url);
        xhr.setRequestHeader("Content-Type", contentType);
        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) {
                onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
            }
        };
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                onProgress(100);
                resolve();
            } else {
                reject(new Error("Could not upload file to storage server."));
            }
        };
        xhr.onerror = () => reject(new Error("Could not upload file to storage server."));
        xhr.send(file);
    });
}

export async function uploadMedia(
    subjectId: string | null,
    file: File,
    caption?: string,
    clientUploadId?: string,
    onProgress?: (percent: number) => void,
) {
    const contentType = inferMediaMimeType(file.name, file.type) || "application/octet-stream";
    const sourceType = inferSourceType(file.name, contentType);
    const maxBytes = sourceType === "image" ? MAX_IMAGE_SIZE_BYTES : MAX_DOCUMENT_SIZE_BYTES;

    if (file.size > maxBytes) {
        const capMb = Math.round(maxBytes / (1024 * 1024));
        throw new Error(`File "${file.name}" exceeds the ${capMb} MB limit.`);
    }

    // 1. Get presigned URL
    const presignedParams = new URLSearchParams({
        fileName: file.name,
        contentType,
        sizeBytes: file.size.toString(),
        sourceType,
    });
    if (subjectId) {
        presignedParams.set("subjectId", subjectId);
    }

    const presignedResponse = await request<{ url: string; objectKey: string }>(
        `/api/media/presigned-url?${presignedParams.toString()}`,
        { method: "GET" },
    );

    // 2. Upload directly to S3 (bypasses Vercel 4.5 MB proxy limit)
    await uploadFileToPresignedUrl(presignedResponse.url, file, contentType, onProgress);

    // 3. Confirm upload with backend
    const confirmParams = new URLSearchParams({
        objectKey: presignedResponse.objectKey,
        fileName: file.name,
        contentType,
        sizeBytes: file.size.toString(),
        sourceType,
    });
    if (subjectId) confirmParams.set("subjectId", subjectId);
    if (caption) confirmParams.set("caption", caption);
    if (clientUploadId) confirmParams.set("clientUploadId", clientUploadId);

    const data = await request<MediaItem>(`/api/media/confirm-upload?${confirmParams.toString()}`, {
        method: "POST",
    });

    return normalizeMediaItem(data);
}

export async function deleteMedia(mediaId: string) {
    return request<void>(`/api/media/${mediaId}`, {
        method: "DELETE",
    });
}

export async function retryProcessing(mediaId: string) {
    return request<void>(`/api/media/${mediaId}/retry`, {
        method: "POST",
    });
}

export async function logout() {
    await fetch(`/api/auth/logout`, {
        method: "POST",
        credentials: "include",
    });
}

export type StudioArtifactStatus = "generating" | "ready" | "failed";

export type StudyGuideSummary = {
    id: string;
    subjectId: string | null;
    title: string;
    status: StudioArtifactStatus;
    errorMessage: string | null;
    sourceCount?: number;
    createdAt?: string;
    updatedAt: string;
};

export type StudyGuideDetail = {
    id: string;
    subjectId: string | null;
    title: string;
    contentMarkdown: string;
    sourceMediaIds: string[];
    citations: ChatCitation[];
    status: StudioArtifactStatus;
    errorMessage: string | null;
    createdAt: string;
    updatedAt: string;
};

export type FlashcardDeckSummary = {
    id: string;
    subjectId: string | null;
    title: string;
    status: StudioArtifactStatus;
    errorMessage: string | null;
    cardCount: number;
    dueCount: number;
    createdAt?: string;
    updatedAt: string;
};

export type FlashcardRating = "again" | "hard" | "good" | "easy";

export type FlashcardItem = {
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
};

export type FlashcardDeckDetail = {
    id: string;
    subjectId: string | null;
    title: string;
    sourceMediaIds: string[];
    status: StudioArtifactStatus;
    errorMessage: string | null;
    cardCount: number;
    dueCount: number;
    cards: FlashcardItem[];
    createdAt: string;
    updatedAt: string;
};

export type QuizSummary = {
    id: string;
    subjectId: string | null;
    title: string;
    status: StudioArtifactStatus;
    errorMessage: string | null;
    questionCount: number;
    lastScore: number | null;
    lastTotal: number | null;
    createdAt?: string;
    updatedAt: string;
};

export type QuizQuestionItem = {
    id: string;
    questionIndex: number;
    questionMarkdown: string;
    options: string[];
    correctOptionIndex: number;
    explanationMarkdown: string;
    citation: ChatCitation | null;
};

export type QuizAttemptItem = {
    id: string;
    quizId: string;
    score: number;
    totalQuestions: number;
    completedAt: string;
};

export type QuizDetail = {
    id: string;
    subjectId: string | null;
    title: string;
    sourceMediaIds: string[];
    status: StudioArtifactStatus;
    errorMessage: string | null;
    questionCount?: number;
    questions: QuizQuestionItem[];
    attempts: QuizAttemptItem[];
    createdAt: string;
    updatedAt: string;
};

export type StudioOverview = {
    dueFlashcardsCount: number;
    guides: StudyGuideSummary[];
    decks: FlashcardDeckSummary[];
    quizzes: QuizSummary[];
};

function normalizeStudyGuideDetail(guide: StudyGuideDetail): StudyGuideDetail {
    return {
        ...guide,
        citations: (guide.citations ?? []).map(normalizeCitation),
    };
}

function normalizeFlashcardItem(card: FlashcardItem): FlashcardItem {
    return {
        ...card,
        citation: card.citation ? normalizeCitation(card.citation) : null,
    };
}

function normalizeFlashcardDeckDetail(deck: FlashcardDeckDetail): FlashcardDeckDetail {
    return {
        ...deck,
        cards: (deck.cards ?? []).map(normalizeFlashcardItem),
    };
}

function normalizeQuizQuestionItem(q: QuizQuestionItem): QuizQuestionItem {
    return {
        ...q,
        citation: q.citation ? normalizeCitation(q.citation) : null,
    };
}

function normalizeQuizDetail(quiz: QuizDetail): QuizDetail {
    return {
        ...quiz,
        questions: (quiz.questions ?? []).map(normalizeQuizQuestionItem),
        attempts: quiz.attempts ?? [],
    };
}

export async function getStudioOverview(subjectId?: string): Promise<StudioOverview> {
    const query = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : "";
    return request<StudioOverview>(`/api/studio/overview${query}`, {
        method: "GET",
        cache: "no-store",
    });
}

export async function generateStudyGuide(payload: {
    subjectId: string;
    mediaIds?: string[];
    title?: string;
    outputLanguage?: StudioOutputLanguageCode;
}): Promise<StudyGuideDetail> {
    const guide = await request<StudyGuideDetail>("/api/studio/guides/generate", {
        method: "POST",
        body: payload,
    });
    return normalizeStudyGuideDetail(guide);
}

export async function getStudyGuide(id: string): Promise<StudyGuideDetail> {
    const guide = await request<StudyGuideDetail>(`/api/studio/guides/${encodeURIComponent(id)}`, {
        method: "GET",
        cache: "no-store",
    });
    return normalizeStudyGuideDetail(guide);
}

export async function updateStudyGuide(
    id: string,
    payload: { title?: string; contentMarkdown?: string },
): Promise<StudyGuideDetail> {
    const guide = await request<StudyGuideDetail>(`/api/studio/guides/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: payload,
    });
    return normalizeStudyGuideDetail(guide);
}

export async function deleteStudyGuide(id: string): Promise<void> {
    return request<void>(`/api/studio/guides/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
}

export async function generateFlashcardDeck(payload: {
    subjectId: string;
    mediaIds?: string[];
    title?: string;
    cardCount?: number;
    outputLanguage?: StudioOutputLanguageCode;
}): Promise<FlashcardDeckDetail> {
    const deck = await request<FlashcardDeckDetail>("/api/studio/decks/generate", {
        method: "POST",
        body: payload,
    });
    return normalizeFlashcardDeckDetail(deck);
}

export async function getFlashcardDeck(id: string): Promise<FlashcardDeckDetail> {
    const deck = await request<FlashcardDeckDetail>(`/api/studio/decks/${encodeURIComponent(id)}`, {
        method: "GET",
        cache: "no-store",
    });
    return normalizeFlashcardDeckDetail(deck);
}

export async function getDueFlashcards(subjectId?: string): Promise<FlashcardItem[]> {
    const query = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : "";
    const cards = await request<FlashcardItem[]>(`/api/studio/flashcards/due${query}`, {
        method: "GET",
        cache: "no-store",
    });
    return (cards ?? []).map(normalizeFlashcardItem);
}

export async function reviewFlashcard(
    cardId: string,
    rating: FlashcardRating,
): Promise<FlashcardItem> {
    const card = await request<FlashcardItem>(
        `/api/studio/flashcards/${encodeURIComponent(cardId)}/review`,
        {
            method: "POST",
            body: { rating },
        },
    );
    return normalizeFlashcardItem(card);
}

export async function updateFlashcardDeck(
    id: string,
    payload: { title: string },
): Promise<FlashcardDeckDetail> {
    const deck = await request<FlashcardDeckDetail>(`/api/studio/decks/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: payload,
    });
    return normalizeFlashcardDeckDetail(deck);
}

export async function deleteFlashcardDeck(id: string): Promise<void> {
    return request<void>(`/api/studio/decks/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
}

export async function generateQuiz(payload: {
    subjectId: string;
    mediaIds?: string[];
    title?: string;
    questionCount?: number;
    outputLanguage?: StudioOutputLanguageCode;
}): Promise<QuizDetail> {
    const quiz = await request<QuizDetail>("/api/studio/quizzes/generate", {
        method: "POST",
        body: payload,
    });
    return normalizeQuizDetail(quiz);
}

export async function getQuiz(id: string): Promise<QuizDetail> {
    const quiz = await request<QuizDetail>(`/api/studio/quizzes/${encodeURIComponent(id)}`, {
        method: "GET",
        cache: "no-store",
    });
    return normalizeQuizDetail(quiz);
}

export async function submitQuizAttempt(
    quizId: string,
    answers: Array<{ questionId: string; selectedOptionIndex: number }>,
): Promise<QuizAttemptItem> {
    return request<QuizAttemptItem>(`/api/studio/quizzes/${encodeURIComponent(quizId)}/attempts`, {
        method: "POST",
        body: { answers },
    });
}

export async function updateQuiz(
    id: string,
    payload: { title: string },
): Promise<QuizDetail> {
    const quiz = await request<QuizDetail>(`/api/studio/quizzes/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: payload,
    });
    return normalizeQuizDetail(quiz);
}

export async function deleteQuiz(id: string): Promise<void> {
    return request<void>(`/api/studio/quizzes/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
}

export async function getBillingSummary(): Promise<BillingSummary> {
    return request<BillingSummary>("/api/billing/summary", {
        method: "GET",
    });
}

export async function createBillingOrder(plan: BillingPlanCode): Promise<BillingOrder> {
    return request<BillingOrder>("/api/billing/orders", {
        method: "POST",
        body: { plan },
    });
}

export async function getBillingOrderStatus(orderCode: number): Promise<BillingOrder> {
    return request<BillingOrder>(`/api/billing/orders/${orderCode}`, {
        method: "GET",
    });
}

interface ApiErrorPayload {
    code?: string;
    message?: string;
    quotaType?: QuotaType;
}

function toQuotaExceededError(status: number, data: ApiErrorPayload | null): QuotaExceededError | null {
    if (status === 402 || data?.code === "QUOTA_EXCEEDED") {
        return new QuotaExceededError(
            data?.message || "Quota limit reached. Upgrade to Pro to continue.",
            data?.quotaType,
        );
    }
    return null;
}

async function request<T>(
    path: string,
    options: {
        method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
        body?: unknown;
        cache?: RequestCache;
    },
): Promise<T> {
    const response = await fetch(`${path}`, {
        method: options.method,
        headers: options.body ? { "Content-Type": "application/json" } : undefined,
        credentials: "include",
        cache: options.cache,
        body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        const quotaErr = toQuotaExceededError(response.status, data);
        if (quotaErr) {
            throw quotaErr;
        }
        if (response.status === 428 || data?.code === "CONSENT_REQUIRED") {
            throw new ConsentRequiredError(
                data?.message || "Please accept the Terms of Service and Privacy Policy to create your account.",
            );
        }
        if (response.status === 401) {
            throw new Error(data?.message || "Unauthorized: Session expired or invalid.");
        }
        throw new Error(data?.message || `Request failed with status ${response.status}`);
    }

    return data as T;
}
