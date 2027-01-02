"use client";

import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
    AlertCircle,
    ArrowLeft,
    Camera,
    Check,
    ChevronDown,
    Clock,
    FileText,
    ImagePlus,
    Inbox,
    Loader2,
    Plus,
    Presentation,
    RotateCw,
    Upload,
    UploadCloud,
    WifiOff,
    X,
} from "lucide-react";
import {
    createSubject,
    getMedia,
    getMediaFileUrl,
    getSubjects,
    inferMediaMimeType,
    inferSourceType,
    MAX_DOCUMENT_SIZE_BYTES,
    MAX_IMAGE_SIZE_BYTES,
    MediaItem,
    MediaSourceType,
    QuotaExceededError,
    retryProcessing,
    Subject,
    updateMediaSubject,
    uploadMedia,
} from "@/lib/api-client";
import { useUploadQueue, type QueuedUploadItem } from "@/lib/use-upload-queue";
import { consumePendingUploadPayload, subscribePendingUploadPayload } from "@/lib/pending-upload-store";
import { DocumentDetailModal } from "@/components/DocumentDetailModal";
import { useI18n } from "@/components/I18nProvider";
import { MobileCaptureSheet } from "@/components/MobileCaptureSheet";
import { PdfThumbnail } from "@/components/preview/PdfThumbnail";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { formatRelativeTimeLocalized } from "@/lib/i18n-format";
import type { TranslateFn } from "@/lib/i18n";

const AUTO_SORT_VALUE = "__auto__";
const NEW_SUBJECT_VALUE = "__new__";
const ACCEPTED_UPLOAD_TYPES =
    "image/*,.pdf,.docx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation";

function Thumbnail({ buffer, type, alt }: { buffer: ArrayBuffer; type: string; alt: string }) {
    const [url, setUrl] = useState("");
    useEffect(() => {
        if (!buffer) return;
        const blob = new Blob([buffer], { type });
        const u = URL.createObjectURL(blob);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setUrl(u);
        return () => URL.revokeObjectURL(u);
    }, [buffer, type]);
    if (!url) return null;
    return (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
            src={url}
            alt={alt}
            className="h-full w-full object-cover"
            onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
            }}
        />
    );
}

function isSupportedImageFile(file: File): boolean {
    const lower = file.name.toLowerCase();
    return (
        file.type.startsWith("image/") ||
        lower.endsWith(".jpg") ||
        lower.endsWith(".jpeg") ||
        lower.endsWith(".png") ||
        lower.endsWith(".webp") ||
        lower.endsWith(".heic")
    );
}

function formatFileSize(bytes: number): string {
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFriendlyMediaTitle(
    item: MediaItem,
    sourceType: MediaSourceType,
    t: TranslateFn,
): string {
    const trimmedCaption = item.caption?.trim();
    if (trimmedCaption) return trimmedCaption;
    if (sourceType === "image") return t("media.lecturePhoto");
    return item.fileName;
}

const DEFAULT_QUOTA_MESSAGE = "Quota limit reached. Upgrade to Pro to continue.";

function localizeUploadErrorMessage(message: string, t: TranslateFn): string {
    const fileLimitMatch = /^File "(.+)" exceeds the (\d+) MB limit\.$/.exec(message);
    if (fileLimitMatch) {
        return t("upload.fileExceedsLimit", {
            name: fileLimitMatch[1],
            limitMb: fileLimitMatch[2],
        });
    }
    if (message === "Could not upload file to storage server.") {
        return t("upload.storageUploadFailed");
    }
    return message;
}

function getQueueItemErrorLabel(item: QueuedUploadItem, t: TranslateFn): string | null {
    if (item.errorCode === "interrupted") {
        return t("upload.queueInterrupted");
    }
    if (item.errorCode === "quota") {
        return item.errorMessage && item.errorMessage !== DEFAULT_QUOTA_MESSAGE
            ? item.errorMessage
            : t("upload.queueQuotaExceeded");
    }
    if (item.errorCode === "upload_failed") {
        const msg = item.errorMessage ?? "";
        const statusMatch = /^Upload failed \((\d+)\)$/.exec(msg);
        if (statusMatch) {
            return t("upload.queueUploadFailedStatus", { status: statusMatch[1] });
        }
        if (!msg || msg === "Upload failed.") {
            return t("upload.failed");
        }
        return msg;
    }
    return item.errorMessage ? localizeUploadErrorMessage(item.errorMessage, t) : null;
}

interface StagedFile {
    file: File;
    sourceType: MediaSourceType;
    buffer: ArrayBuffer | null;
    previewUrl: string | null;
}

interface DocUploadItem {
    id: string;
    file: File;
    sourceType: Exclude<MediaSourceType, "image">;
    subjectId: string | null;
    caption?: string;
    progress: number;
    status: "uploading" | "failed";
    errorMessage?: string;
    errorFallback?: boolean;
}

export default function UploadPage() {
    const { t, bcp47 } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [selectedSubjectId, setSelectedSubjectId] = useState<string>(AUTO_SORT_VALUE);
    const [newSubjectName, setNewSubjectName] = useState("");
    const [instantUpload, setInstantUpload] = useState(true);
    const [caption, setCaption] = useState("");
    const [isDragging, setIsDragging] = useState(false);
    const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
    const [docUploads, setDocUploads] = useState<DocUploadItem[]>([]);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [docQuotaError, setDocQuotaError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [captureFeedback, setCaptureFeedback] = useState("");
    const [recentUploads, setRecentUploads] = useState<MediaItem[]>([]);
    const [movingMediaId, setMovingMediaId] = useState<string | null>(null);
    const [retryingRecentId, setRetryingRecentId] = useState<string | null>(null);
    const [previewMedia, setPreviewMedia] = useState<MediaItem | null>(null);
    const [previewLocalFile, setPreviewLocalFile] = useState<File | null>(null);
    const [showCaptureSheet, setShowCaptureSheet] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);
    const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const refreshSubjectsAndRecent = useCallback(async () => {
        try {
            const [subjectList, mediaList] = await Promise.all([getSubjects(), getMedia()]);
            setSubjects(subjectList.filter((s) => !s.archived));
            setRecentUploads(mediaList.slice(0, 8));
        } catch {
            // Ignore transient refresh errors
        }
    }, []);

    const handleUploadSuccess = useCallback(
        (uploaded?: MediaItem) => {
            if (uploaded) {
                setRecentUploads((prev) => {
                    const filtered = prev.filter((m) => m.id !== uploaded.id);
                    return [uploaded, ...filtered].slice(0, 8);
                });
            }
            void refreshSubjectsAndRecent();
        },
        [refreshSubjectsAndRecent]
    );

    const {
        queue,
        isOnline,
        rateLimitSeconds,
        quotaExceededMessage,
        clearQuotaError,
        addToQueue,
        retryFailed,
        removeItem,
        clearFailed,
    } = useUploadQueue(handleUploadSuccess);

    useEffect(() => {
        let active = true;
        Promise.all([getSubjects(), getMedia()])
            .then(([subjectList, mediaList]) => {
                if (!active) return;
                const activeSubjects = subjectList.filter((s) => !s.archived);
                setSubjects(activeSubjects);
                setRecentUploads(mediaList.slice(0, 8));
                if (typeof window !== "undefined") {
                    const requestedSubjectId = new URLSearchParams(window.location.search).get("subjectId");
                    if (requestedSubjectId && activeSubjects.some((s) => s.id === requestedSubjectId)) {
                        setSelectedSubjectId(requestedSubjectId);
                    }
                }
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);

    // Auto-poll while any recent upload is still being classified or OCR'd in background
    const hasPendingBackgroundWork = useMemo(
        () =>
            recentUploads.some(
                (item) =>
                    item.classificationStatus === "pending" ||
                    item.ocrStatus === "pending" ||
                    item.ocrStatus === "processing" ||
                    item.embeddingStatus === "pending" ||
                    item.embeddingStatus === "processing"
            ),
        [recentUploads]
    );

    useEffect(() => {
        if (!hasPendingBackgroundWork) return;
        const timer = setInterval(() => {
            void refreshSubjectsAndRecent();
        }, 3500);
        return () => clearInterval(timer);
    }, [hasPendingBackgroundWork, refreshSubjectsAndRecent]);

    useEffect(() => {
        return () => {
            if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
        };
    }, []);

    const showCaptureFeedback = useCallback((message: string) => {
        setCaptureFeedback(message);
        if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = setTimeout(() => setCaptureFeedback(""), 3200);
    }, []);

    const subjectMap = useMemo(() => {
        const map = new Map<string, Subject>();
        subjects.forEach((s) => map.set(s.id, s));
        return map;
    }, [subjects]);

    const resolveTargetSubjectId = useCallback(async (): Promise<string | null | "invalid"> => {
        if (selectedSubjectId === AUTO_SORT_VALUE) {
            return null;
        }
        if (selectedSubjectId === NEW_SUBJECT_VALUE) {
            const nameToCreate = newSubjectName.trim();
            if (!nameToCreate) {
                setUploadError(tRef.current("upload.enterSubjectOrAutoSort"));
                return "invalid";
            }
            const created = await createSubject({ name: nameToCreate });
            setSubjects((prev) => [created, ...prev]);
            setSelectedSubjectId(created.id);
            setNewSubjectName("");
            return created.id;
        }
        return selectedSubjectId || null;
    }, [newSubjectName, selectedSubjectId]);

    const startDocumentUpload = useCallback(
        async (
            targetSubjectId: string | null,
            file: File,
            sourceType: Exclude<MediaSourceType, "image">,
            itemCaption?: string,
            existingId?: string,
        ) => {
            const uploadId =
                existingId ??
                (typeof crypto !== "undefined" && crypto.randomUUID
                    ? crypto.randomUUID()
                    : `doc-${Date.now()}-${Math.random().toString(16).slice(2)}`);

            setDocUploads((prev) => {
                const rest = prev.filter((d) => d.id !== uploadId);
                return [
                    {
                        id: uploadId,
                        file,
                        sourceType,
                        subjectId: targetSubjectId,
                        caption: itemCaption,
                        progress: 5,
                        status: "uploading",
                    },
                    ...rest,
                ];
            });

            try {
                const uploaded = await uploadMedia(
                    targetSubjectId,
                    file,
                    itemCaption,
                    uploadId,
                    (percent) => {
                        setDocUploads((prev) =>
                            prev.map((d) => (d.id === uploadId ? { ...d, progress: percent } : d)),
                        );
                    },
                );
                setDocUploads((prev) => prev.filter((d) => d.id !== uploadId));
                setDocQuotaError(null);
                handleUploadSuccess(uploaded);
            } catch (err) {
                if (err instanceof QuotaExceededError) {
                    setDocUploads((prev) => prev.filter((d) => d.id !== uploadId));
                    setDocQuotaError(err.message);
                    window.dispatchEvent(
                        new CustomEvent("open-upgrade-modal", {
                            detail: {
                                message: err.message,
                                quotaType: err.quotaType ?? "documents",
                            },
                        }),
                    );
                    return;
                }
                const isGeneric = !(err instanceof Error && err.message);
                const message = err instanceof Error && err.message ? err.message : undefined;
                setDocUploads((prev) =>
                    prev.map((d) =>
                        d.id === uploadId
                            ? { ...d, status: "failed", errorMessage: message, errorFallback: isGeneric }
                            : d,
                    ),
                );
            }
        },
        [handleUploadSuccess],
    );

    const handleIncomingFiles = useCallback(
        async (
            files: FileList | File[],
            options?: { fromPaste?: boolean; subjectIdOverride?: string | null },
        ) => {
            try {
                const rawFiles = Array.from(files);
                if (rawFiles.length === 0) return;

                setUploadError(null);
                const hasSubjectOverride =
                    options !== undefined && Object.prototype.hasOwnProperty.call(options, "subjectIdOverride");
                if (hasSubjectOverride) {
                    setSelectedSubjectId(options.subjectIdOverride ?? AUTO_SORT_VALUE);
                }

                const normalizedFiles = rawFiles.map((file, idx) => {
                    let fileName = file.name;
                    const lowerName = fileName.toLowerCase();
                    if (lowerName === "image.jpg" || lowerName === "image.jpeg") {
                        const ext = lowerName.endsWith(".jpeg") ? "jpeg" : "jpg";
                        fileName = `photo_${Date.now()}_${idx}.${ext}`;
                    }

                    const fileType = inferMediaMimeType(fileName, file.type);
                    if (fileName !== file.name || fileType !== file.type) {
                        return new File([file], fileName, {
                            type: fileType,
                            lastModified: file.lastModified,
                        });
                    }
                    return file;
                });

                const supportedFiles = normalizedFiles.filter((f) => {
                    const sourceType = inferSourceType(f.name, f.type);
                    return sourceType !== "image" || isSupportedImageFile(f);
                });

                if (supportedFiles.length === 0) {
                    setUploadError(tRef.current("upload.unsupportedFormatsDetail"));
                    return;
                }

                const oversizedMessages: string[] = [];
                const validFiles = supportedFiles.filter((f) => {
                    const sourceType = inferSourceType(f.name, f.type);
                    const cap = sourceType === "image" ? MAX_IMAGE_SIZE_BYTES : MAX_DOCUMENT_SIZE_BYTES;
                    if (f.size > cap) {
                        const capMb = Math.round(cap / (1024 * 1024));
                        oversizedMessages.push(
                            tRef.current("upload.fileExceedsLimit", { name: f.name, limitMb: capMb }),
                        );
                        return false;
                    }
                    return true;
                });

                if (oversizedMessages.length > 0) {
                    setUploadError(oversizedMessages.join(" "));
                }
                if (validFiles.length === 0) return;

                const imageFiles = validFiles.filter(
                    (f) => inferSourceType(f.name, f.type) === "image",
                );
                const docFiles = validFiles.filter(
                    (f) => inferSourceType(f.name, f.type) !== "image",
                );

                const offline = typeof navigator !== "undefined" && !navigator.onLine;
                if (docFiles.length > 0 && offline) {
                    setUploadError(tRef.current("upload.offlineDocsError"));
                }

                // 1-tap Instant Upload mode
                if (instantUpload) {
                    const hasUploadableDocs = docFiles.length > 0 && !offline;
                    if (imageFiles.length === 0 && !hasUploadableDocs) return;

                    const targetSubjectId = hasSubjectOverride
                        ? (options.subjectIdOverride ?? null)
                        : await resolveTargetSubjectId();
                    if (targetSubjectId === "invalid") return;

                    const trimmedCaption = caption.trim() || undefined;

                    if (imageFiles.length > 0) {
                        const buffers = await Promise.all(imageFiles.map((f) => f.arrayBuffer()));
                        for (let i = 0; i < imageFiles.length; i++) {
                            await addToQueue(
                                targetSubjectId,
                                imageFiles[i],
                                buffers[i],
                                trimmedCaption,
                            );
                        }
                    }

                    if (hasUploadableDocs) {
                        for (const docFile of docFiles) {
                            const sourceType = inferSourceType(docFile.name, docFile.type);
                            if (sourceType !== "image") {
                                void startDocumentUpload(
                                    targetSubjectId,
                                    docFile,
                                    sourceType,
                                    trimmedCaption,
                                );
                            }
                        }
                    }

                    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                        try {
                            navigator.vibrate(10);
                        } catch {
                            // Ignore browsers that restrict vibrate
                        }
                    }

                    const destinationLabel = targetSubjectId
                        ? subjectMap.get(targetSubjectId)?.name || tRef.current("upload.selectedSubject")
                        : tRef.current("upload.aiAutoSortLabel");
                    const uploadedCount = imageFiles.length + (hasUploadableDocs ? docFiles.length : 0);
                    showCaptureFeedback(
                        options?.fromPaste
                            ? tRef.current("upload.pastedFeedback", {
                                  count: uploadedCount,
                                  destination: destinationLabel,
                              })
                            : tRef.current("upload.startedFeedback", {
                                  count: uploadedCount,
                                  destination: destinationLabel,
                              }),
                    );
                    return;
                }

                // Review mode: stage locally so user can inspect or add a caption first
                const filesToStage = offline ? imageFiles : validFiles;
                if (filesToStage.length === 0) return;

                const staged: StagedFile[] = await Promise.all(
                    filesToStage.map(async (file) => {
                        const sourceType = inferSourceType(file.name, file.type);
                        if (sourceType === "image") {
                            const buffer = await file.arrayBuffer();
                            const previewUrl = URL.createObjectURL(file);
                            return { file, sourceType, buffer, previewUrl };
                        }
                        return { file, sourceType, buffer: null, previewUrl: null };
                    }),
                );

                setStagedFiles((prev) => [...prev, ...staged]);
                if (options?.fromPaste) {
                    showCaptureFeedback(
                        tRef.current("upload.pastedStagedFeedback", { count: staged.length }),
                    );
                }
            } catch (error) {
                setUploadError(
                    tRef.current("upload.readFilesError", {
                        error: error instanceof Error ? error.message : String(error),
                    }),
                );
            }
        },
        [
            addToQueue,
            caption,
            instantUpload,
            resolveTargetSubjectId,
            showCaptureFeedback,
            startDocumentUpload,
            subjectMap,
        ],
    );

    function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
        if (e.target.files) void handleIncomingFiles(e.target.files);
        if (fileInputRef.current) fileInputRef.current.value = "";
        if (cameraInputRef.current) cameraInputRef.current.value = "";
    }

    function handleDrop(e: DragEvent) {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files) void handleIncomingFiles(e.dataTransfer.files);
    }

    function removeStagedFile(index: number) {
        setStagedFiles((prev) => {
            const copy = [...prev];
            if (copy[index]?.previewUrl) {
                URL.revokeObjectURL(copy[index].previewUrl);
            }
            copy.splice(index, 1);
            return copy;
        });
    }

    const handleIncomingFilesRef = useRef(handleIncomingFiles);
    useEffect(() => {
        handleIncomingFilesRef.current = handleIncomingFiles;
    }, [handleIncomingFiles]);

    useEffect(() => {
        const pending = consumePendingUploadPayload();
        if (pending.files.length > 0) {
            const hasOverride = Object.prototype.hasOwnProperty.call(pending, "subjectId");
            const timer = setTimeout(() => {
                void handleIncomingFilesRef.current(
                    pending.files,
                    hasOverride ? { subjectIdOverride: pending.subjectId ?? null } : undefined,
                );
            }, 0);
            return () => clearTimeout(timer);
        }

        const unsubscribe = subscribePendingUploadPayload((payload) => {
            if (payload.files.length > 0) {
                const consumed = consumePendingUploadPayload();
                if (consumed.files.length > 0) {
                    const hasOverride = Object.prototype.hasOwnProperty.call(consumed, "subjectId");
                    void handleIncomingFilesRef.current(
                        consumed.files,
                        hasOverride ? { subjectIdOverride: consumed.subjectId ?? null } : undefined,
                    );
                }
            }
        });

        return unsubscribe;
    }, []);

    useEffect(() => {
        function handlePaste(e: ClipboardEvent) {
            if (previewMedia || previewLocalFile) return;

            const itemFiles = Array.from(e.clipboardData?.items ?? [])
                .filter((item) => item.kind === "file")
                .map((item) => item.getAsFile())
                .filter((f): f is File => f !== null);

            const rawPastedFiles =
                itemFiles.length > 0
                    ? itemFiles
                    : Array.from(e.clipboardData?.files ?? []);

            if (rawPastedFiles.length === 0) return;

            const targetEl = (e.target as HTMLElement | null) ?? document.activeElement;
            const isTextInput =
                targetEl?.tagName === "INPUT" ||
                targetEl?.tagName === "TEXTAREA" ||
                Boolean(targetEl instanceof HTMLElement && targetEl.isContentEditable);
            const hasPlainText = Boolean(e.clipboardData?.getData("text/plain"));
            if (isTextInput && hasPlainText) {
                return;
            }

            e.preventDefault();

            const normalizedPasted = rawPastedFiles.map((file, idx) => {
                const lower = (file.name || "").toLowerCase();
                if (
                    !lower ||
                    lower === "image.png" ||
                    lower === "image.jpg" ||
                    lower === "image.jpeg"
                ) {
                    const ext = lower.endsWith(".jpg")
                        ? "jpg"
                        : lower.endsWith(".jpeg")
                        ? "jpeg"
                        : file.type === "image/jpeg"
                        ? "jpg"
                        : file.type === "image/webp"
                        ? "webp"
                        : "png";
                    return new File([file], `pasted_${Date.now()}_${idx}.${ext}`, {
                        type: file.type || `image/${ext === "jpg" ? "jpeg" : ext}`,
                        lastModified: file.lastModified || Date.now(),
                    });
                }
                return file;
            });

            void handleIncomingFiles(normalizedPasted, { fromPaste: true });
        }

        window.addEventListener("paste", handlePaste);
        return () => window.removeEventListener("paste", handlePaste);
    }, [handleIncomingFiles, previewMedia, previewLocalFile]);

    async function handleStartUpload() {
        if (stagedFiles.length === 0) return;

        setIsSubmitting(true);
        setUploadError(null);
        try {
            const targetSubjectId = await resolveTargetSubjectId();
            if (targetSubjectId === "invalid") {
                setIsSubmitting(false);
                return;
            }

            const offline = typeof navigator !== "undefined" && !navigator.onLine;
            const trimmedCaption = caption.trim() || undefined;
            const remainingDocs: StagedFile[] = [];

            for (const item of stagedFiles) {
                if (item.sourceType === "image") {
                    const buffer = item.buffer ?? (await item.file.arrayBuffer());
                    await addToQueue(targetSubjectId, item.file, buffer, trimmedCaption);
                    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
                } else if (offline) {
                    remainingDocs.push(item);
                } else {
                    void startDocumentUpload(
                        targetSubjectId,
                        item.file,
                        item.sourceType,
                        trimmedCaption,
                    );
                }
            }

            if (remainingDocs.length > 0) {
                setUploadError(tRef.current("upload.docsRequireInternet"));
            }

            setStagedFiles(remainingDocs);
            if (remainingDocs.length === 0) {
                setCaption("");
            }
            const startedCount = stagedFiles.length - remainingDocs.length;
            if (startedCount > 0) {
                showCaptureFeedback(
                    tRef.current("upload.startedStagedFeedback", { count: startedCount }),
                );
            }
        } catch (error) {
            setUploadError(
                tRef.current("upload.uploadFailedDetail", {
                    error: error instanceof Error ? error.message : String(error),
                }),
            );
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleMoveRecentMedia(mediaId: string, nextSubjectId: string) {
        setMovingMediaId(mediaId);
        try {
            const updated = await updateMediaSubject(
                mediaId,
                nextSubjectId === AUTO_SORT_VALUE ? null : nextSubjectId
            );
            setRecentUploads((prev) => prev.map((m) => (m.id === mediaId ? updated : m)));
        } catch (err) {
            setUploadError(err instanceof Error ? err.message : tRef.current("subjects.couldNotAssignSubject"));
        } finally {
            setMovingMediaId(null);
        }
    }

    async function handleRetryRecent(mediaId: string) {
        setRetryingRecentId(mediaId);
        try {
            await retryProcessing(mediaId);
            const resetPatch = {
                ocrStatus: "pending" as const,
                ocrError: null,
                ocrWarning: null,
                embeddingStatus: "pending" as const,
                embeddingError: null,
            };
            setRecentUploads((prev) =>
                prev.map((m) => (m.id === mediaId ? { ...m, ...resetPatch } : m))
            );
            setPreviewMedia((prev) =>
                prev && prev.id === mediaId ? { ...prev, ...resetPatch } : prev
            );
        } catch (err) {
            setUploadError(err instanceof Error ? err.message : tRef.current("media.processingFailed"));
        } finally {
            setRetryingRecentId(null);
        }
    }

    const uploading = queue.filter((u) => u.status === "uploading" || u.status === "pending");
    const failed = queue.filter((u) => u.status === "failed");
    const uploadingDocs = docUploads.filter((d) => d.status === "uploading");
    const failedDocs = docUploads.filter((d) => d.status === "failed");
    const localizedQuotaFallback =
        quotaExceededMessage === DEFAULT_QUOTA_MESSAGE
            ? t("upload.queueQuotaExceeded")
            : quotaExceededMessage;
    const activeQuotaMessage = docQuotaError || localizedQuotaFallback;
    const unassignedCount = recentUploads.filter((m) => !m.subjectId).length;

    return (
        <div className="mx-auto max-w-5xl px-4 pb-6 md:px-8 md:py-8">
            {/* Mobile sticky top bar matching Expo app */}
            <div className="sticky top-0 z-20 -mx-4 mb-4 flex items-center justify-between gap-3 border-b border-border bg-surface px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] md:hidden">
                <div className="flex min-w-0 items-center gap-3">
                    <Link
                        href="/dashboard"
                        aria-label={t("nav.subjects")}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink transition-colors hover:bg-surface-hover"
                    >
                        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                    <h1 className="truncate text-lg font-bold tracking-tight text-ink">
                        {t("upload.pageTitle")}
                    </h1>
                </div>
                <button
                    type="button"
                    onClick={() => setShowCaptureSheet(true)}
                    aria-label={t("upload.addNotes")}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white shadow-sm transition-colors hover:bg-primary-hover cursor-pointer"
                >
                    <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                </button>
            </div>

            {/* Desktop Header */}
            <div className="hidden md:flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-ink">
                        {t("upload.pageTitle")}
                    </h1>
                    <p className="mt-1 text-sm text-ink-secondary">
                        {t("upload.pageSubtitle")}
                    </p>
                </div>
                {unassignedCount > 0 && (
                    <Link
                        href="/dashboard/unsorted"
                        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
                    >
                        <Inbox className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("subjects.unsortedTitle")}</span>
                        <Badge variant="primary" className="font-mono tabular-nums">
                            {unassignedCount}
                        </Badge>
                    </Link>
                )}
            </div>

            {/* Alert banners */}
            {!isOnline && (
                <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
                    <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                        {t("upload.offlineDocsNotice")}
                    </span>
                </div>
            )}

            {uploadError && (
                <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-ink">
                    <div className="flex items-start gap-2.5">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                        <span>{uploadError}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setUploadError(null)}
                        aria-label={t("upload.dismissErrorAria")}
                        className="rounded p-1 text-danger-ink hover:bg-danger/10 cursor-pointer"
                    >
                        <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    </button>
                </div>
            )}

            {captureFeedback && (
                <div
                    role="status"
                    aria-live="polite"
                    className="mt-4 flex items-center gap-2.5 rounded-xl border border-success/25 bg-success-soft px-4 py-2.5 text-sm font-medium text-success"
                >
                    <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{captureFeedback}</span>
                </div>
            )}

            {rateLimitSeconds !== null && (
                <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
                    <Clock className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{t("upload.rateLimitBanner", { count: rateLimitSeconds })}</span>
                </div>
            )}

            {activeQuotaMessage && (
                <div className="mt-4 flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                        <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <div>
                            <p className="font-semibold text-ink">{t("upload.quotaLimitTitle")}</p>
                            <p className="mt-0.5 text-[13px] text-ink-secondary">
                                {activeQuotaMessage}
                            </p>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                        <Button
                            type="button"
                            size="sm"
                            onClick={() =>
                                window.dispatchEvent(
                                    new CustomEvent("open-upgrade-modal", {
                                        detail: {
                                            message: activeQuotaMessage,
                                            quotaType: docQuotaError ? "documents" : undefined,
                                        },
                                    })
                                )
                            }
                        >
                            {t("nav.upgradePro")}
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                clearQuotaError();
                                setDocQuotaError(null);
                            }}
                            aria-label={t("upload.dismissQuotaAria")}
                        >
                            {t("upload.dismiss")}
                        </Button>
                    </div>
                </div>
            )}

            {/* Main Single-Column Workspace */}
            <div className="mt-5 space-y-5">
                {/* Compact 1-Row Inline Control Bar (Desktop only — MobileCaptureSheet handles destination) */}
                <div className="hidden md:block rounded-xl border border-border bg-surface px-4 py-2.5">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <label
                                htmlFor="upload-destination-select"
                                className="shrink-0 text-xs font-medium text-ink-secondary"
                            >
                                {t("upload.destinationLabel")}
                            </label>
                            <div className="relative min-w-0 flex-1 sm:max-w-xs">
                                <Select
                                    id="upload-destination-select"
                                    value={selectedSubjectId}
                                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                                    className="h-9 appearance-none bg-canvas/70 pl-3 pr-8 text-xs font-medium"
                                >
                                    <option value={AUTO_SORT_VALUE}>{t("upload.autoSortOption")}</option>
                                    {subjects.map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                    <option value={NEW_SUBJECT_VALUE}>{t("upload.newSubjectOption")}</option>
                                </Select>
                                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-ink-muted">
                                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-2.5 sm:justify-end">
                            <span className="text-xs font-medium text-ink-secondary">
                                {t("upload.instantUploadLabel")}
                            </span>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={instantUpload}
                                aria-label={t("upload.instantUploadAria")}
                                onClick={() => setInstantUpload((prev) => !prev)}
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                    instantUpload ? "bg-primary" : "bg-border-strong"
                                }`}
                            >
                                <span
                                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                        instantUpload ? "translate-x-[18px]" : "translate-x-[3px]"
                                    }`}
                                />
                            </button>
                        </div>
                    </div>

                    {selectedSubjectId === NEW_SUBJECT_VALUE && (
                        <div className="mt-2.5 border-t border-border pt-2.5">
                            <Input
                                value={newSubjectName}
                                onChange={(e) => setNewSubjectName(e.target.value)}
                                placeholder={t("upload.newSubjectPlaceholder")}
                                aria-label={t("subjects.newSubjectNameAria")}
                                className="h-9 bg-canvas/60 text-xs"
                            />
                        </div>
                    )}
                </div>

                {/* Mobile-only empty state when no queue, staged, or recent items exist */}
                {uploading.length === 0 &&
                    failed.length === 0 &&
                    uploadingDocs.length === 0 &&
                    failedDocs.length === 0 &&
                    stagedFiles.length === 0 &&
                    recentUploads.length === 0 && (
                        <div className="flex md:hidden flex-col items-center justify-center rounded-2xl border border-border bg-surface px-6 py-12 text-center">
                            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                                <Camera className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                            </div>
                            <p className="mt-3 text-sm font-semibold text-ink">
                                {t("upload.addNotes")}
                            </p>
                            <p className="mt-1 text-xs text-ink-secondary">
                                {t("upload.camera")} / {t("upload.photos")} / {t("upload.files")}
                            </p>
                            <Button
                                type="button"
                                onClick={() => setShowCaptureSheet(true)}
                                className="mt-4"
                            >
                                <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                {t("upload.addNotes")}
                            </Button>
                        </div>
                    )}

                {/* Desktop Dropzone */}
                <div
                    onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`hidden md:flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed px-8 py-11 text-center transition-colors ${
                        isDragging
                            ? "border-primary bg-primary-soft/70"
                            : "border-border-strong bg-surface hover:border-primary/60 hover:bg-surface-hover/50"
                    }`}
                >
                    <div
                        className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                            isDragging
                                ? "bg-primary text-white"
                                : "bg-primary-soft text-primary"
                        }`}
                    >
                        <UploadCloud className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </div>

                    <div>
                        <p className="text-base font-semibold text-ink">
                            {t("upload.dropzoneHeading")}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-canvas px-3 py-1 text-[11px] font-medium text-ink-secondary">
                            {t("upload.photosHint")}
                        </span>
                        <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-canvas px-3 py-1 text-[11px] font-medium text-ink-secondary">
                            {t("upload.docsHint")}
                        </span>
                    </div>

                    <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <ImagePlus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        {t("upload.chooseFiles")}
                    </Button>
                </div>

                <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_UPLOAD_TYPES}
                    multiple
                    className="hidden"
                    onChange={handleFileChange}
                />
                <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handleFileChange}
                />

                {/* Staged files preview strip (Review mode when Instant upload is OFF) */}
                {!instantUpload && stagedFiles.length > 0 && (
                    <Card className="p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-ink">
                                {t("upload.selectedFilesCount", { count: stagedFiles.length })}
                            </span>
                            <button
                                type="button"
                                onClick={() => {
                                    stagedFiles.forEach((f) => {
                                        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
                                    });
                                    setStagedFiles([]);
                                }}
                                className="text-xs font-medium text-danger hover:underline cursor-pointer"
                            >
                                {t("upload.clearAll")}
                            </button>
                        </div>

                        <div className="flex gap-3 overflow-x-auto py-1">
                            {stagedFiles.map((item, idx) =>
                                item.sourceType === "image" && item.previewUrl ? (
                                    <div
                                        key={idx}
                                        onClick={() => {
                                            setPreviewMedia(null);
                                            setPreviewLocalFile(item.file);
                                        }}
                                        role="button"
                                        tabIndex={0}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                setPreviewMedia(null);
                                                setPreviewLocalFile(item.file);
                                            }
                                        }}
                                        aria-label={t("upload.previewStagedPhotoAria", { index: idx + 1 })}
                                        className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-border bg-canvas transition-colors hover:border-primary cursor-pointer"
                                    >
                                        <Image
                                            src={item.previewUrl}
                                            alt={caption || t("upload.stagedPhotoAlt", { index: idx + 1 })}
                                            fill
                                            unoptimized
                                            className="object-cover"
                                        />
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                removeStagedFile(idx);
                                            }}
                                            aria-label={t("upload.removeFileAria")}
                                            className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/70 text-white hover:bg-ink cursor-pointer"
                                        >
                                            <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                        </button>
                                    </div>
                                ) : (
                                    <div
                                        key={idx}
                                        onClick={() => {
                                            setPreviewMedia(null);
                                            setPreviewLocalFile(item.file);
                                        }}
                                        role="button"
                                        tabIndex={0}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                setPreviewMedia(null);
                                                setPreviewLocalFile(item.file);
                                            }
                                        }}
                                        aria-label={t("upload.previewStagedFileAria", { name: item.file.name })}
                                        className="relative flex h-20 w-36 shrink-0 flex-col justify-between overflow-hidden rounded-xl border border-border bg-canvas p-2.5 transition-colors hover:border-primary cursor-pointer"
                                    >
                                        {item.sourceType === "pdf" ? (
                                            <>
                                                <div className="relative h-10 w-full overflow-hidden rounded-md border border-border bg-surface-subtle">
                                                    <PdfThumbnail
                                                        cacheKey={`local-${item.file.name}-${item.file.size}-${item.file.lastModified}`}
                                                        src={item.file}
                                                    />
                                                    <Badge variant="primary" className="absolute left-1 top-1 uppercase text-[9px] px-1 py-0">
                                                        PDF
                                                    </Badge>
                                                </div>
                                                <p className="truncate text-[11px] font-medium text-ink">
                                                    {item.file.name}
                                                </p>
                                            </>
                                        ) : (
                                            <>
                                                <div className="flex items-center justify-between gap-1 pr-5">
                                                    {item.sourceType === "pptx" ? (
                                                        <Presentation className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                                    ) : (
                                                        <FileText className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                                    )}
                                                    <Badge variant="primary" className="uppercase text-[10px] px-1.5 py-0">
                                                        {item.sourceType}
                                                    </Badge>
                                                </div>
                                                <p className="truncate text-[11px] font-medium text-ink">
                                                    {item.file.name}
                                                </p>
                                            </>
                                        )}
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                removeStagedFile(idx);
                                            }}
                                            aria-label={t("upload.removeDocumentAria")}
                                            className="absolute top-1 right-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-surface-subtle text-ink-secondary hover:bg-danger-soft hover:text-danger cursor-pointer"
                                        >
                                            <X className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                                        </button>
                                    </div>
                                )
                            )}
                        </div>

                        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                            <Input
                                value={caption}
                                onChange={(e) => setCaption(e.target.value)}
                                placeholder={t("upload.captionPlaceholder")}
                                className="h-10 flex-1 bg-canvas/60"
                            />
                            <Button
                                type="button"
                                variant="primary"
                                size="md"
                                loading={isSubmitting}
                                disabled={isSubmitting}
                                onClick={handleStartUpload}
                                className="h-10 shrink-0"
                            >
                                {!isSubmitting && (
                                    <Upload className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                )}
                                {isSubmitting
                                    ? t("upload.uploading")
                                    : t("upload.uploadFilesCount", { count: stagedFiles.length })}
                            </Button>
                        </div>
                    </Card>
                )}

                {/* Direct Presigned Document Uploads */}
                {uploadingDocs.length > 0 && (
                    <Card className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin text-primary" strokeWidth={2} aria-hidden="true" />
                                <p className="text-sm font-semibold text-ink">{t("upload.uploadingDocsTitle")}</p>
                            </div>
                            <Badge variant="primary" className="font-mono tabular-nums">
                                {uploadingDocs.length}
                            </Badge>
                        </div>
                        <div className="space-y-2.5">
                            {uploadingDocs.map((doc) => {
                                const DocIcon = doc.sourceType === "pptx" ? Presentation : FileText;
                                return (
                                    <div
                                        key={doc.id}
                                        className="space-y-2 rounded-lg border border-border bg-surface-subtle/60 px-3 py-2.5"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                                <DocIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="truncate text-sm font-medium text-ink">
                                                        {doc.caption?.trim() || doc.file.name}
                                                    </p>
                                                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-primary">
                                                        {doc.progress}%
                                                    </span>
                                                </div>
                                                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted">
                                                    <span className="uppercase">{doc.sourceType}</span>
                                                    <span aria-hidden="true">—</span>
                                                    <span className="font-mono tabular-nums">
                                                        {formatFileSize(doc.file.size)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                                            <div
                                                className="h-full rounded-full bg-primary transition-all duration-200"
                                                style={{ width: `${doc.progress}%` }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </Card>
                )}

                {/* Failed Document Uploads */}
                {failedDocs.length > 0 && (
                    <Card className="p-4 space-y-3 border-danger/30">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold text-danger-ink">{t("upload.failedDocsTitle")}</p>
                                <Badge variant="danger" className="font-mono tabular-nums">
                                    {failedDocs.length}
                                </Badge>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setDocUploads((prev) => prev.filter((d) => d.status !== "failed"))}
                            >
                                {t("common.clear")}
                            </Button>
                        </div>
                        <div className="space-y-2">
                            {failedDocs.map((doc) => {
                                const docErrText = doc.errorFallback
                                    ? t("upload.documentUploadFailed")
                                    : doc.errorMessage
                                    ? localizeUploadErrorMessage(doc.errorMessage, t)
                                    : null;
                                return (
                                <div
                                    key={doc.id}
                                    className="flex items-center gap-3 rounded-lg border border-danger/30 bg-danger-soft/40 px-3 py-2"
                                >
                                    <AlertCircle className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium text-danger-ink">
                                            {doc.caption?.trim() || doc.file.name}
                                        </p>
                                        {docErrText && (
                                            <p className="truncate text-xs text-ink-muted">
                                                {docErrText}
                                            </p>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            void startDocumentUpload(
                                                doc.subjectId,
                                                doc.file,
                                                doc.sourceType,
                                                doc.caption,
                                                doc.id,
                                            )
                                        }
                                        aria-label={t("upload.retryDocAria")}
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink hover:bg-surface cursor-pointer"
                                    >
                                        <RotateCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDocUploads((prev) => prev.filter((d) => d.id !== doc.id))}
                                        aria-label={t("upload.dismissFailedDocAria")}
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-danger-ink hover:bg-danger-soft cursor-pointer"
                                    >
                                        <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                                    </button>
                                </div>
                                );
                            })}
                        </div>
                    </Card>
                )}

                {/* Active Photo Upload Queue */}
                {uploading.length > 0 && (
                    <Card className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin text-primary" strokeWidth={2} aria-hidden="true" />
                                <p className="text-sm font-semibold text-ink">{t("upload.uploadingPhotosTitle")}</p>
                            </div>
                            <Badge variant="primary" className="font-mono tabular-nums">
                                {uploading.length}
                            </Badge>
                        </div>
                        <div className="space-y-2">
                            {uploading.map((item, idx) => (
                                <div
                                    key={item.clientUploadId}
                                    className="flex items-center gap-3 rounded-lg border border-border bg-surface-subtle/60 px-3 py-2"
                                >
                                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-canvas">
                                        <Thumbnail
                                            buffer={item.fileBuffer}
                                            type={item.fileType}
                                            alt={item.caption?.trim() || t("upload.photoAltIndex", { index: idx + 1 })}
                                        />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        {item.caption?.trim() ? (
                                            <>
                                                <p className="truncate text-sm font-medium text-ink">
                                                    {item.caption.trim()}
                                                </p>
                                                <p className="text-xs text-ink-muted">
                                                    {item.status === "uploading" ? t("upload.uploading") : t("upload.queuedStatus")} —{" "}
                                                    {item.subjectId
                                                        ? subjectMap.get(item.subjectId)?.name || t("upload.pinnedSubject")
                                                        : t("upload.aiAutoSortLabel")}
                                                </p>
                                            </>
                                        ) : (
                                            <p className="text-xs font-medium text-ink-secondary">
                                                {item.status === "uploading" ? t("upload.uploading") : t("upload.queuedStatus")} —{" "}
                                                {item.subjectId
                                                    ? subjectMap.get(item.subjectId)?.name || t("upload.pinnedSubject")
                                                    : t("upload.aiAutoSortLabel")}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* Failed Photo Uploads */}
                {failed.length > 0 && (
                    <Card className="p-4 space-y-3 border-danger/30">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold text-danger-ink">{t("upload.failedUploadsTitle")}</p>
                                <Badge variant="danger" className="font-mono tabular-nums">
                                    {failed.length}
                                </Badge>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button type="button" size="sm" variant="outline" onClick={retryFailed}>
                                    {t("upload.retryAll")}
                                </Button>
                                <Button type="button" size="sm" variant="ghost" onClick={clearFailed}>
                                    {t("common.clear")}
                                </Button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            {failed.map((item) => {
                                const errLabel = getQueueItemErrorLabel(item, t);
                                return (
                                <div
                                    key={item.clientUploadId}
                                    className="flex items-center gap-3 rounded-lg border border-danger/30 bg-danger-soft/40 px-3 py-2"
                                >
                                    <AlertCircle
                                        className="h-4 w-4 shrink-0 text-danger"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                    <div className="min-w-0 flex-1">
                                        {item.caption?.trim() ? (
                                            <>
                                                <p className="truncate text-sm font-medium text-danger-ink">
                                                    {item.caption.trim()}
                                                </p>
                                                {errLabel && (
                                                    <p className="truncate text-xs text-ink-muted">
                                                        {errLabel}
                                                    </p>
                                                )}
                                            </>
                                        ) : (
                                            <p className="truncate text-sm font-medium text-danger-ink">
                                                {errLabel || t("upload.failed")}
                                            </p>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => removeItem(item.clientUploadId)}
                                        aria-label={t("upload.dismissFailedAria")}
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-danger-ink hover:bg-danger-soft cursor-pointer"
                                    >
                                        <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                                    </button>
                                </div>
                                );
                            })}
                        </div>
                    </Card>
                )}

                {/* Recent Uploads */}
                {recentUploads.length > 0 && (
                    <Card className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-semibold text-ink">{t("upload.recentUploadsTitle")}</h2>
                            {hasPendingBackgroundWork && (
                                <Badge variant="warning" className="whitespace-nowrap">
                                    {t("media.statusProcessing")}
                                </Badge>
                            )}
                        </div>

                        <div className="divide-y divide-border">
                            {recentUploads.map((item) => {
                                const isSorting =
                                    !item.subjectId && item.classificationStatus === "pending";
                                const sourceType =
                                    item.sourceType ?? inferSourceType(item.fileName, item.contentType);
                                const isDocument = sourceType !== "image";
                                const DocIcon = sourceType === "pptx" ? Presentation : FileText;
                                const friendlyTitle = getFriendlyMediaTitle(item, sourceType, t);
                                const visibleTitle = isDocument
                                    ? (item.caption?.trim() || item.fileName)
                                    : (item.caption?.trim() || null);
                                const totalPages = item.totalPageCount ?? 1;

                                    return (
                                    <div
                                        key={item.id}
                                        className="flex flex-row items-center justify-between gap-2.5 py-2.5 first:pt-1 last:pb-1"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPreviewLocalFile(null);
                                                setPreviewMedia(item);
                                            }}
                                            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left transition-colors hover:bg-surface-hover/60 p-1 -m-1 cursor-pointer"
                                        >
                                            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-subtle">
                                                {sourceType === "pdf" ? (
                                                    <PdfThumbnail
                                                        cacheKey={item.id}
                                                        src={getMediaFileUrl(item.id, item.fileUrl, false)}
                                                    />
                                                ) : isDocument ? (
                                                    <DocIcon className="h-5 w-5 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                                ) : (
                                                    /* eslint-disable-next-line @next/next/no-img-element */
                                                    <img
                                                        src={item.url}
                                                        alt={friendlyTitle}
                                                        className="h-full w-full object-cover"
                                                    />
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                {visibleTitle && (
                                                    <p className="truncate text-sm font-medium text-ink">
                                                        {visibleTitle}
                                                    </p>
                                                )}
                                                <div className={`${visibleTitle ? "mt-0.5 " : ""}flex flex-wrap items-center gap-1.5 text-xs text-ink-muted`}>
                                                    {isDocument && (
                                                        <>
                                                            <Badge variant="primary" className="px-1.5 py-0 text-[10px] uppercase">
                                                                {sourceType}
                                                            </Badge>
                                                            <span className="font-mono tabular-nums">
                                                                {t("media.pagesShort", { count: totalPages })}
                                                            </span>
                                                            <span aria-hidden="true">—</span>
                                                        </>
                                                    )}
                                                    <span className="font-mono tabular-nums">
                                                        {formatRelativeTimeLocalized(item.createdAt, t, bcp47)}
                                                    </span>
                                                    {isSorting && (
                                                        <>
                                                            <span aria-hidden="true">—</span>
                                                            <span className="font-medium text-warning">
                                                                {t("subjects.aiSortingBadge")}
                                                            </span>
                                                        </>
                                                    )}
                                                    {item.ocrStatus === "failed" && (
                                                        <>
                                                            <span aria-hidden="true">—</span>
                                                            <span className="font-medium text-danger">
                                                                {t("media.ocrFailedShort")}
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </button>

                                        {/* Single compact subject select */}
                                        <div className="relative w-[136px] shrink-0 sm:w-44">
                                            <Select
                                                aria-label={t("upload.assignSubjectForAria", { title: friendlyTitle })}
                                                disabled={movingMediaId === item.id}
                                                value={item.subjectId ?? AUTO_SORT_VALUE}
                                                onChange={(e) =>
                                                    void handleMoveRecentMedia(item.id, e.target.value)
                                                }
                                                className="h-9 appearance-none bg-surface pl-3 pr-8 text-xs font-medium"
                                            >
                                                <option value={AUTO_SORT_VALUE}>{t("subjects.unsortedTitle")}</option>
                                                {subjects.map((s) => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.name}
                                                    </option>
                                                ))}
                                            </Select>
                                            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-ink-muted">
                                                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </Card>
                )}
            </div>

            <DocumentDetailModal
                media={previewMedia ? (recentUploads.find((m) => m.id === previewMedia.id) ?? previewMedia) : null}
                localFile={previewLocalFile}
                onClose={() => {
                    setPreviewMedia(null);
                    setPreviewLocalFile(null);
                }}
                onRetry={handleRetryRecent}
                isRetrying={previewMedia ? retryingRecentId === previewMedia.id : false}
            />

            <MobileCaptureSheet
                open={showCaptureSheet}
                onClose={() => setShowCaptureSheet(false)}
                hideQueueLink
            />
        </div>
    );
}
