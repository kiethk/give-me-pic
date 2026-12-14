"use client";

import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
    AlertCircle,
    Camera,
    Check,
    ChevronDown,
    Clock,
    FileText,
    ImagePlus,
    Inbox,
    Loader2,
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
    Subject,
    updateMediaSubject,
    uploadMedia,
} from "@/lib/api-client";
import { useUploadQueue } from "@/lib/use-upload-queue";
import { consumePendingUploadFiles, subscribePendingUploadFiles } from "@/lib/pending-upload-store";
import { DocumentDetailModal } from "@/components/DocumentDetailModal";
import { PdfThumbnail } from "@/components/preview/PdfThumbnail";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";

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

function formatRelativeTime(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function getFriendlyMediaTitle(item: MediaItem, sourceType: MediaSourceType): string {
    const trimmedCaption = item.caption?.trim();
    if (trimmedCaption) return trimmedCaption;
    if (sourceType === "image") return "Lecture photo";
    return item.fileName;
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
}

export default function UploadPage() {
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
    const [previewMedia, setPreviewMedia] = useState<MediaItem | null>(null);
    const [previewLocalFile, setPreviewLocalFile] = useState<File | null>(null);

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
        rateLimitMessage,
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
                setSubjects(subjectList.filter((s) => !s.archived));
                setRecentUploads(mediaList.slice(0, 8));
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
                    item.ocrStatus === "processing"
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
                setUploadError("Enter a subject name or switch Destination to Auto-sort by AI.");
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
                const message = err instanceof Error ? err.message : "Document upload failed.";
                setDocUploads((prev) =>
                    prev.map((d) =>
                        d.id === uploadId
                            ? { ...d, status: "failed", errorMessage: message }
                            : d,
                    ),
                );
            }
        },
        [handleUploadSuccess],
    );

    const handleIncomingFiles = useCallback(
        async (files: FileList | File[], options?: { fromPaste?: boolean }) => {
            try {
                const rawFiles = Array.from(files);
                if (rawFiles.length === 0) return;

                setUploadError(null);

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
                    setUploadError(
                        "Unsupported file format. Choose JPG, PNG, WEBP, HEIC images or PDF, DOCX, PPTX documents.",
                    );
                    return;
                }

                const oversizedMessages: string[] = [];
                const validFiles = supportedFiles.filter((f) => {
                    const sourceType = inferSourceType(f.name, f.type);
                    const cap = sourceType === "image" ? MAX_IMAGE_SIZE_BYTES : MAX_DOCUMENT_SIZE_BYTES;
                    if (f.size > cap) {
                        const capMb = Math.round(cap / (1024 * 1024));
                        oversizedMessages.push(`"${f.name}" exceeds the ${capMb} MB limit.`);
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
                    setUploadError(
                        "You are offline — documents (PDF, DOCX, PPTX) require an internet connection and bypass the offline photo queue.",
                    );
                }

                // 1-tap Instant Upload mode
                if (instantUpload) {
                    const hasUploadableDocs = docFiles.length > 0 && !offline;
                    if (imageFiles.length === 0 && !hasUploadableDocs) return;

                    const targetSubjectId = await resolveTargetSubjectId();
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
                        ? subjectMap.get(targetSubjectId)?.name || "selected subject"
                        : "AI auto-sort";
                    const uploadedCount = imageFiles.length + (hasUploadableDocs ? docFiles.length : 0);
                    showCaptureFeedback(
                        options?.fromPaste
                            ? `Pasted ${uploadedCount} ${uploadedCount === 1 ? "file" : "files"} from clipboard → ${destinationLabel}`
                            : `Started ${uploadedCount} upload${uploadedCount > 1 ? "s" : ""} → ${destinationLabel}`,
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
                        `Pasted ${staged.length} ${staged.length === 1 ? "file" : "files"} from clipboard`,
                    );
                }
            } catch (error) {
                setUploadError(
                    `Error reading files: ${
                        error instanceof Error ? error.message : String(error)
                    }`,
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

    useEffect(() => {
        const pending = consumePendingUploadFiles();
        if (pending.length > 0) {
            const timer = setTimeout(() => {
                void handleIncomingFiles(pending);
            }, 0);
            return () => clearTimeout(timer);
        }

        const unsubscribe = subscribePendingUploadFiles((files) => {
            if (files.length > 0) {
                const consumed = consumePendingUploadFiles();
                if (consumed.length > 0) {
                    void handleIncomingFiles(consumed);
                }
            }
        });

        return unsubscribe;
    }, [handleIncomingFiles]);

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
                setUploadError(
                    "Documents require an internet connection to upload and were kept staged.",
                );
            }

            setStagedFiles(remainingDocs);
            if (remainingDocs.length === 0) {
                setCaption("");
            }
            const startedCount = stagedFiles.length - remainingDocs.length;
            if (startedCount > 0) {
                showCaptureFeedback(
                    `Started ${startedCount} upload${startedCount > 1 ? "s" : ""}`,
                );
            }
        } catch (error) {
            setUploadError(
                `Upload failed: ${error instanceof Error ? error.message : String(error)}`,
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
            setUploadError(err instanceof Error ? err.message : "Could not update subject.");
        } finally {
            setMovingMediaId(null);
        }
    }

    const uploading = queue.filter((u) => u.status === "uploading" || u.status === "pending");
    const failed = queue.filter((u) => u.status === "failed");
    const uploadingDocs = docUploads.filter((d) => d.status === "uploading");
    const failedDocs = docUploads.filter((d) => d.status === "failed");
    const activeQuotaMessage = docQuotaError || quotaExceededMessage;
    const unassignedCount = recentUploads.filter((m) => !m.subjectId).length;
    const selectedSubjectColor =
        selectedSubjectId !== AUTO_SORT_VALUE && selectedSubjectId !== NEW_SUBJECT_VALUE
            ? subjectMap.get(selectedSubjectId)?.colorHex
            : undefined;

    return (
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-8 md:py-8">
            {/* Header */}
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-ink md:text-3xl">
                        Upload
                    </h1>
                    <p className="mt-0.5 text-sm text-ink-secondary">
                        Add lecture photos or study documents.
                    </p>
                </div>
                {unassignedCount > 0 && (
                    <Link
                        href="/dashboard/unsorted"
                        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
                    >
                        <Inbox className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} aria-hidden="true" />
                        <span>Unsorted</span>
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
                        Offline — photos queue locally. Documents require an internet connection.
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
                        aria-label="Dismiss error"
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

            {rateLimitMessage && (
                <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
                    <Clock className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{rateLimitMessage}</span>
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
                            <p className="font-semibold text-ink">Quota limit reached</p>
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
                            Upgrade Pro
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                clearQuotaError();
                                setDocQuotaError(null);
                            }}
                            aria-label="Dismiss quota alert"
                        >
                            Dismiss
                        </Button>
                    </div>
                </div>
            )}

            {/* Main Single-Column Workspace */}
            <div className="mt-5 space-y-5">
                {/* Compact 1-Row Inline Control Bar */}
                <div className="rounded-xl border border-border bg-surface px-4 py-2.5">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <label
                                htmlFor="upload-destination-select"
                                className="shrink-0 text-xs font-medium text-ink-secondary"
                            >
                                Destination
                            </label>
                            <div className="relative min-w-0 flex-1 sm:max-w-xs">
                                {selectedSubjectColor && (
                                    <span
                                        className="pointer-events-none absolute left-3 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full"
                                        style={{ backgroundColor: selectedSubjectColor }}
                                        aria-hidden="true"
                                    />
                                )}
                                <Select
                                    id="upload-destination-select"
                                    value={selectedSubjectId}
                                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                                    className={`h-9 appearance-none bg-canvas/70 pr-8 text-xs font-medium ${
                                        selectedSubjectColor ? "pl-7" : "pl-3"
                                    }`}
                                >
                                    <option value={AUTO_SORT_VALUE}>Auto-sort by AI</option>
                                    {subjects.map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                    <option value={NEW_SUBJECT_VALUE}>+ New subject</option>
                                </Select>
                                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-ink-muted">
                                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-2.5 sm:justify-end">
                            <span className="text-xs font-medium text-ink-secondary">
                                Instant upload
                            </span>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={instantUpload}
                                aria-label="Toggle instant upload"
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
                                placeholder="New subject name (e.g. Operating Systems)"
                                aria-label="New subject name"
                                className="h-9 bg-canvas/60 text-xs"
                            />
                        </div>
                    )}
                </div>

                {/* Mobile Capture Actions */}
                <div className="grid grid-cols-1 gap-2.5 md:hidden">
                    <Button
                        type="button"
                        variant="primary"
                        size="lg"
                        onClick={() => cameraInputRef.current?.click()}
                        className="h-12 w-full text-sm font-semibold"
                    >
                        <Camera className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        Take Photo
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-11 w-full text-sm"
                    >
                        <ImagePlus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        Choose from Gallery
                    </Button>
                </div>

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
                            Drag &amp; drop, browse, or press Ctrl+V to paste
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-canvas px-3 py-1 text-[11px] font-medium text-ink-secondary">
                            Photos · JPG, PNG, HEIC · 20 MB
                        </span>
                        <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-canvas px-3 py-1 text-[11px] font-medium text-ink-secondary">
                            Docs · PDF, DOCX, PPTX · 25 MB
                        </span>
                    </div>

                    <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <ImagePlus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        Choose Files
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
                                Selected files ({stagedFiles.length})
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
                                Clear all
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
                                        aria-label={`Preview staged photo ${idx + 1}`}
                                        className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-border bg-canvas transition-colors hover:border-primary cursor-pointer"
                                    >
                                        <Image
                                            src={item.previewUrl}
                                            alt={caption || `Staged photo ${idx + 1}`}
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
                                            aria-label="Remove file"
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
                                        aria-label={`Preview staged ${item.file.name}`}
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
                                            aria-label="Remove document"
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
                                placeholder="Optional caption (e.g. Chapter 3 — Deadlocks)"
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
                                    ? "Uploading…"
                                    : `Upload ${stagedFiles.length} ${stagedFiles.length === 1 ? "file" : "files"}`}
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
                                <p className="text-sm font-semibold text-ink">Uploading documents</p>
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
                                                    <span>·</span>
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
                                <p className="text-sm font-semibold text-danger-ink">Failed document uploads</p>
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
                                Clear
                            </Button>
                        </div>
                        <div className="space-y-2">
                            {failedDocs.map((doc) => (
                                <div
                                    key={doc.id}
                                    className="flex items-center gap-3 rounded-lg border border-danger/30 bg-danger-soft/40 px-3 py-2"
                                >
                                    <AlertCircle className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium text-danger-ink">
                                            {doc.caption?.trim() || doc.file.name}
                                        </p>
                                        {doc.errorMessage && (
                                            <p className="truncate text-xs text-ink-muted">
                                                {doc.errorMessage}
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
                                        aria-label="Retry document upload"
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink hover:bg-surface cursor-pointer"
                                    >
                                        <RotateCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDocUploads((prev) => prev.filter((d) => d.id !== doc.id))}
                                        aria-label="Dismiss failed document"
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-danger-ink hover:bg-danger-soft cursor-pointer"
                                    >
                                        <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* Active Photo Upload Queue */}
                {uploading.length > 0 && (
                    <Card className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin text-primary" strokeWidth={2} aria-hidden="true" />
                                <p className="text-sm font-semibold text-ink">Uploading</p>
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
                                            alt={item.caption?.trim() || `Photo ${idx + 1}`}
                                        />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium text-ink">
                                            {item.caption?.trim() || "Lecture photo"}
                                        </p>
                                        <p className="text-xs text-ink-muted">
                                            {item.status === "uploading" ? "Uploading…" : "Queued"} ·{" "}
                                            {item.subjectId
                                                ? subjectMap.get(item.subjectId)?.name || "Pinned subject"
                                                : "AI Auto-sort"}
                                        </p>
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
                                <p className="text-sm font-semibold text-danger-ink">Failed uploads</p>
                                <Badge variant="danger" className="font-mono tabular-nums">
                                    {failed.length}
                                </Badge>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button type="button" size="sm" variant="outline" onClick={retryFailed}>
                                    Retry all
                                </Button>
                                <Button type="button" size="sm" variant="ghost" onClick={clearFailed}>
                                    Clear
                                </Button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            {failed.map((item) => (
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
                                        <p className="truncate text-sm font-medium text-danger-ink">
                                            {item.caption?.trim() || "Lecture photo"}
                                        </p>
                                        {item.errorMessage && (
                                            <p className="truncate text-xs text-ink-muted">
                                                {item.errorMessage}
                                            </p>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => removeItem(item.clientUploadId)}
                                        aria-label="Dismiss failed upload"
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-danger-ink hover:bg-danger-soft cursor-pointer"
                                    >
                                        <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* Recent Uploads */}
                {recentUploads.length > 0 && (
                    <Card className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-semibold text-ink">Recent uploads</h2>
                            {hasPendingBackgroundWork && (
                                <Badge variant="warning" dot className="whitespace-nowrap">
                                    Processing…
                                </Badge>
                            )}
                        </div>

                        <div className="divide-y divide-border">
                            {recentUploads.map((item) => {
                                const assignedSubject = item.subjectId
                                    ? subjectMap.get(item.subjectId)
                                    : undefined;
                                const isSorting =
                                    !item.subjectId && item.classificationStatus === "pending";
                                const sourceType =
                                    item.sourceType ?? inferSourceType(item.fileName, item.contentType);
                                const isDocument = sourceType !== "image";
                                const DocIcon = sourceType === "pptx" ? Presentation : FileText;
                                const friendlyTitle = getFriendlyMediaTitle(item, sourceType);
                                const totalPages = item.totalPageCount ?? 1;

                                    return (
                                    <div
                                        key={item.id}
                                        className="flex flex-col gap-2.5 py-2.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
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
                                                <p className="truncate text-sm font-medium text-ink">
                                                    {friendlyTitle}
                                                </p>
                                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                                                    {isDocument && (
                                                        <>
                                                            <Badge variant="primary" className="px-1.5 py-0 text-[10px] uppercase">
                                                                {sourceType}
                                                            </Badge>
                                                            <span className="font-mono tabular-nums">
                                                                {totalPages}p
                                                            </span>
                                                            <span>·</span>
                                                        </>
                                                    )}
                                                    <span className="font-mono tabular-nums">
                                                        {formatRelativeTime(item.createdAt)}
                                                    </span>
                                                    {isSorting && (
                                                        <>
                                                            <span>·</span>
                                                            <span className="font-medium text-warning">
                                                                AI sorting…
                                                            </span>
                                                        </>
                                                    )}
                                                    {item.ocrStatus === "failed" && (
                                                        <>
                                                            <span>·</span>
                                                            <span className="font-medium text-danger">
                                                                OCR failed
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </button>

                                        {/* Single compact subject select with subtle color dot */}
                                        <div className="relative w-full shrink-0 sm:w-44">
                                            <span
                                                className="pointer-events-none absolute left-2.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full"
                                                style={{
                                                    backgroundColor:
                                                        assignedSubject?.colorHex || "#c2c6d8",
                                                }}
                                                aria-hidden="true"
                                            />
                                            <Select
                                                aria-label={`Assign subject for ${friendlyTitle}`}
                                                disabled={movingMediaId === item.id}
                                                value={item.subjectId ?? AUTO_SORT_VALUE}
                                                onChange={(e) =>
                                                    void handleMoveRecentMedia(item.id, e.target.value)
                                                }
                                                className="h-9 appearance-none bg-surface pl-6 pr-8 text-xs font-medium"
                                            >
                                                <option value={AUTO_SORT_VALUE}>Unsorted</option>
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
                media={previewMedia}
                localFile={previewLocalFile}
                onClose={() => {
                    setPreviewMedia(null);
                    setPreviewLocalFile(null);
                }}
            />
        </div>
    );
}
