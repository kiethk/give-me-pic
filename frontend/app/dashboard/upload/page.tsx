"use client";

import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
    AlertCircle,
    ArrowRight,
    Camera,
    Check,
    ChevronDown,
    Clock,
    FolderOpen,
    ImagePlus,
    Inbox,
    Loader2,
    Sparkles,
    Upload,
    UploadCloud,
    WifiOff,
    X,
    Zap,
} from "lucide-react";
import {
    createSubject,
    getMedia,
    getSubjects,
    MediaItem,
    Subject,
    updateMediaSubject,
} from "@/lib/api-client";
import { useUploadQueue } from "@/lib/use-upload-queue";
import { consumePendingUploadFiles, subscribePendingUploadFiles } from "@/lib/pending-upload-store";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";

const AUTO_SORT_VALUE = "__auto__";
const NEW_SUBJECT_VALUE = "__new__";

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

function inferMimeType(fileName: string, currentType?: string): string {
    if (currentType && currentType.startsWith("image/")) {
        return currentType;
    }
    const lower = fileName.toLowerCase();
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".heic")) return "image/heic";
    return currentType || "";
}

interface StagedFile {
    file: File;
    buffer: ArrayBuffer;
    previewUrl: string;
}

export default function UploadPage() {
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [selectedSubjectId, setSelectedSubjectId] = useState<string>(AUTO_SORT_VALUE);
    const [newSubjectName, setNewSubjectName] = useState("");
    const [instantUpload, setInstantUpload] = useState(true);
    const [caption, setCaption] = useState("");
    const [isDragging, setIsDragging] = useState(false);
    const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [captureFeedback, setCaptureFeedback] = useState("");
    const [recentUploads, setRecentUploads] = useState<MediaItem[]>([]);
    const [movingMediaId, setMovingMediaId] = useState<string | null>(null);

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

    const subjectNameMap = useMemo(() => {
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
                alert("Please enter a subject name first, or switch to Auto-sort by AI.");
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

    const handleIncomingFiles = useCallback(
        async (files: FileList | File[]) => {
            try {
                const rawFiles = Array.from(files);
                if (rawFiles.length === 0) return;

                const normalizedFiles = rawFiles.map((file, idx) => {
                    let fileName = file.name;
                    const lowerName = fileName.toLowerCase();
                    if (lowerName === "image.jpg" || lowerName === "image.jpeg") {
                        const ext = lowerName.endsWith(".jpeg") ? "jpeg" : "jpg";
                        fileName = `photo_${Date.now()}_${idx}.${ext}`;
                    }

                    const fileType = inferMimeType(fileName, file.type);
                    if (fileName !== file.name || fileType !== file.type) {
                        return new File([file], fileName, {
                            type: fileType,
                            lastModified: file.lastModified,
                        });
                    }
                    return file;
                });

                const validFiles = normalizedFiles.filter((f) => {
                    return (
                        f.type.startsWith("image/") ||
                        f.name.toLowerCase().endsWith(".jpg") ||
                        f.name.toLowerCase().endsWith(".jpeg") ||
                        f.name.toLowerCase().endsWith(".png") ||
                        f.name.toLowerCase().endsWith(".webp") ||
                        f.name.toLowerCase().endsWith(".heic")
                    );
                });

                if (validFiles.length === 0) {
                    alert(
                        "No valid images selected. Please select JPG, PNG, WEBP, or HEIC images."
                    );
                    return;
                }

                // 1-tap Instant Upload mode: enqueue directly with zero AI wait
                if (instantUpload) {
                    const targetSubjectId = await resolveTargetSubjectId();
                    if (targetSubjectId === "invalid") return;

                    const buffers = await Promise.all(validFiles.map((f) => f.arrayBuffer()));
                    for (let i = 0; i < validFiles.length; i++) {
                        const file = validFiles[i];
                        if (file.size > 20 * 1024 * 1024) {
                            alert("Warning: An image is larger than 20MB. Upload might fail.");
                        }
                        await addToQueue(
                            targetSubjectId,
                            file,
                            buffers[i],
                            caption.trim() || undefined
                        );
                    }

                    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                        try {
                            navigator.vibrate(10);
                        } catch {
                            // Ignore browsers that restrict vibrate
                        }
                    }

                    const destinationLabel = targetSubjectId
                        ? subjectNameMap.get(targetSubjectId)?.name || "selected subject"
                        : "AI auto-sort";
                    showCaptureFeedback(
                        `Queued ${validFiles.length} photo${validFiles.length > 1 ? "s" : ""} → ${destinationLabel}`
                    );
                    return;
                }

                // Review mode: stage locally so user can inspect or add a caption first
                const staged: StagedFile[] = await Promise.all(
                    validFiles.map(async (file) => {
                        const buffer = await file.arrayBuffer();
                        const previewUrl = URL.createObjectURL(file);
                        return { file, buffer, previewUrl };
                    })
                );

                setStagedFiles((prev) => [...prev, ...staged]);
            } catch (error) {
                alert(
                    `Error reading files: ${
                        error instanceof Error ? error.message : String(error)
                    }`
                );
            }
        },
        [addToQueue, caption, instantUpload, resolveTargetSubjectId, showCaptureFeedback, subjectNameMap]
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
            URL.revokeObjectURL(copy[index].previewUrl);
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

    async function handleStartUpload() {
        if (stagedFiles.length === 0) return;

        setIsSubmitting(true);
        try {
            const targetSubjectId = await resolveTargetSubjectId();
            if (targetSubjectId === "invalid") {
                setIsSubmitting(false);
                return;
            }

            for (const item of stagedFiles) {
                if (item.file.size > 20 * 1024 * 1024) {
                    alert("Warning: An image is larger than 20MB. Upload might fail.");
                }
                await addToQueue(targetSubjectId, item.file, item.buffer, caption.trim() || undefined);
            }

            stagedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
            setStagedFiles([]);
            setCaption("");
            showCaptureFeedback(
                `Queued ${stagedFiles.length} photo${stagedFiles.length > 1 ? "s" : ""} for upload`
            );
        } catch (error) {
            alert(`Upload failed: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleMoveRecentPhoto(mediaId: string, nextSubjectId: string) {
        setMovingMediaId(mediaId);
        try {
            const updated = await updateMediaSubject(
                mediaId,
                nextSubjectId === AUTO_SORT_VALUE ? null : nextSubjectId
            );
            setRecentUploads((prev) => prev.map((m) => (m.id === mediaId ? updated : m)));
        } catch (err) {
            alert(err instanceof Error ? err.message : "Could not move photo.");
        } finally {
            setMovingMediaId(null);
        }
    }

    const uploading = queue.filter((u) => u.status === "uploading" || u.status === "pending");
    const failed = queue.filter((u) => u.status === "failed");
    const unassignedCount = recentUploads.filter((m) => !m.subjectId).length;

    const activeDestinationLabel =
        selectedSubjectId === AUTO_SORT_VALUE
            ? "Auto-sort by AI"
            : selectedSubjectId === NEW_SUBJECT_VALUE
            ? newSubjectName.trim() || "New subject"
            : subjectNameMap.get(selectedSubjectId)?.name || "Selected subject";

    return (
        <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-ink">
                        Quick Capture
                    </h1>
                    <p className="mt-1 text-sm text-ink-secondary">
                        Shoot slides nonstop — photos upload immediately and AI sorts them into subjects in the background.
                    </p>
                </div>
                {unassignedCount > 0 && (
                    <Link
                        href="/dashboard/unsorted"
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
                    >
                        <Inbox className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                        <span>Unsorted</span>
                        <Badge variant="primary" className="font-mono tabular-nums">
                            {unassignedCount}
                        </Badge>
                    </Link>
                )}
            </div>

            {/* Alert banners */}
            {!isOnline && (
                <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
                    <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                        Offline mode — photos are safely queued on your device and will upload automatically when back online.
                    </span>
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

            {quotaExceededMessage && (
                <div className="mt-4 flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3.5 text-sm text-ink sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                        <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <div>
                            <p className="font-semibold text-ink">Quota limit reached</p>
                            <p className="mt-0.5 text-[13px] text-ink-secondary">
                                {quotaExceededMessage}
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
                                        detail: { message: quotaExceededMessage },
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
                            onClick={clearQuotaError}
                            aria-label="Dismiss quota alert"
                        >
                            Dismiss
                        </Button>
                    </div>
                </div>
            )}

            {/* 2-Column Workspace */}
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
                {/* Left Column: Capture Controls, Active Queue, Live Sorted Feed */}
                <div className="space-y-5 lg:col-span-7">
                    {/* Mobile Quick-Capture Hero (48-56px touch targets, >= 12px spacing) */}
                    <Card className="p-4 space-y-3 md:hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                Destination
                            </span>
                            <div className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">
                                {selectedSubjectId === AUTO_SORT_VALUE ? (
                                    <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                ) : (
                                    <FolderOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                )}
                                <span className="min-w-0 truncate whitespace-nowrap">
                                    {activeDestinationLabel}
                                </span>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3">
                            <Button
                                type="button"
                                variant="primary"
                                size="lg"
                                onClick={() => cameraInputRef.current?.click()}
                                className="h-14 w-full text-base font-semibold"
                            >
                                <Camera className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                {instantUpload ? "Take Photo (Instant Upload)" : "Take Photo"}
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                size="lg"
                                onClick={() => fileInputRef.current?.click()}
                                className="h-12 w-full bg-primary-soft text-primary border-transparent text-[15px]"
                            >
                                <ImagePlus className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                Choose from Gallery
                            </Button>
                        </div>
                    </Card>

                    {/* Desktop Drop zone */}
                    <div
                        onDragOver={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={handleDrop}
                        className={`hidden md:flex flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
                            isDragging
                                ? "border-primary bg-primary-soft"
                                : "border-border-strong bg-surface hover:border-primary hover:bg-surface-hover"
                        }`}
                    >
                        <div
                            className={`flex h-12 w-12 items-center justify-center rounded-xl transition-colors ${
                                isDragging
                                    ? "bg-primary text-white"
                                    : "bg-primary-soft text-primary"
                            }`}
                        >
                            <UploadCloud className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <div>
                            <p className="text-base font-semibold text-ink">
                                {instantUpload
                                    ? "Drop slides here — uploads instantly"
                                    : "Drop slides here to review before upload"}
                            </p>
                            <p className="mt-1 text-xs text-ink-muted">
                                Supports JPG, PNG, WEBP, HEIC (max 20 MB/file) · Multiple subjects in one batch supported
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                            <Button
                                type="button"
                                variant="primary"
                                size="md"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <ImagePlus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                Choose Photos
                            </Button>
                        </div>
                    </div>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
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

                    {/* Staged files preview strip (Review mode only) */}
                    {stagedFiles.length > 0 && (
                        <Card className="p-4">
                            <div className="flex items-center justify-between pb-3">
                                <span className="text-sm font-semibold text-ink">
                                    Ready to upload ({stagedFiles.length})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        stagedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
                                        setStagedFiles([]);
                                    }}
                                    className="text-xs font-medium text-danger hover:underline cursor-pointer"
                                >
                                    Clear all
                                </button>
                            </div>
                            <div className="flex gap-3 overflow-x-auto py-1">
                                {stagedFiles.map((item, idx) => (
                                    <div
                                        key={idx}
                                        className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-border bg-canvas"
                                    >
                                        <Image
                                            src={item.previewUrl}
                                            alt={caption || "Staged photo"}
                                            fill
                                            unoptimized
                                            className="object-cover"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => removeStagedFile(idx)}
                                            aria-label="Remove image"
                                            className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black cursor-pointer"
                                        >
                                            <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    )}

                    {/* Active Upload Queue */}
                    {uploading.length > 0 && (
                        <Card className="p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <Loader2 className="h-4 w-4 animate-spin text-primary" strokeWidth={2} aria-hidden="true" />
                                    <p className="text-sm font-semibold text-ink">Uploading in background</p>
                                </div>
                                <Badge variant="primary" className="font-mono tabular-nums">
                                    {uploading.length}
                                </Badge>
                            </div>
                            <div className="space-y-2">
                                {uploading.map((item) => (
                                    <div
                                        key={item.clientUploadId}
                                        className="flex items-center gap-3 rounded-lg border border-border bg-surface-subtle/60 px-3 py-2"
                                    >
                                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-canvas">
                                            <Thumbnail
                                                buffer={item.fileBuffer}
                                                type={item.fileType}
                                                alt={item.fileName}
                                            />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium text-ink">
                                                {item.caption?.trim() || item.fileName}
                                            </p>
                                            <p className="text-xs text-ink-muted">
                                                {item.status === "uploading" ? "Uploading…" : "Queued"} ·{" "}
                                                {item.subjectId
                                                    ? subjectNameMap.get(item.subjectId)?.name || "Pinned subject"
                                                    : "AI Auto-sort"}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    )}

                    {/* Failed Uploads */}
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
                                                {item.caption?.trim() || item.fileName}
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

                    {/* Recent Uploads & Live AI Auto-Sort Feed */}
                    {recentUploads.length > 0 && (
                        <Card className="p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h2 className="text-sm font-semibold text-ink">
                                        Recent uploads
                                    </h2>
                                    <p className="text-xs text-ink-muted">
                                        AI classifies new slides automatically — you can reassign any photo anytime.
                                    </p>
                                </div>
                                {hasPendingBackgroundWork && (
                                    <Badge variant="primary" dot className="whitespace-nowrap">
                                        Sorting in background…
                                    </Badge>
                                )}
                            </div>

                            <div className="divide-y divide-border">
                                {recentUploads.map((item) => {
                                    const assignedSubject = item.subjectId
                                        ? subjectNameMap.get(item.subjectId)
                                        : undefined;
                                    const isSorting =
                                        !item.subjectId && item.classificationStatus === "pending";
                                    const isUnassigned =
                                        !item.subjectId && item.classificationStatus !== "pending";

                                    return (
                                        <div
                                            key={item.id}
                                            className="flex flex-col gap-2.5 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center"
                                        >
                                            <div className="flex min-w-0 flex-1 items-center gap-3">
                                                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-subtle">
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img
                                                        src={item.url}
                                                        alt={item.caption || item.fileName}
                                                        className="h-full w-full object-cover"
                                                    />
                                                </div>
                                                <div className="min-w-0 flex-1 space-y-1">
                                                    <p className="truncate text-sm font-medium text-ink">
                                                        {item.caption?.trim() || item.fileName}
                                                    </p>
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        {isSorting && (
                                                            <Badge variant="warning" dot className="whitespace-nowrap">
                                                                AI sorting…
                                                            </Badge>
                                                        )}
                                                        {isUnassigned && (
                                                            <Badge variant="neutral" className="whitespace-nowrap">
                                                                Unsorted
                                                            </Badge>
                                                        )}
                                                        {assignedSubject && (
                                                            <Link
                                                                href={`/dashboard/subjects/${assignedSubject.id}`}
                                                                className="inline-flex min-w-0 max-w-[200px] items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-surface-hover"
                                                            >
                                                                <span
                                                                    className="h-2 w-2 shrink-0 rounded-full"
                                                                    style={{
                                                                        backgroundColor:
                                                                            assignedSubject.colorHex || "#0050cb",
                                                                    }}
                                                                />
                                                                <span className="min-w-0 truncate whitespace-nowrap">
                                                                    {assignedSubject.name}
                                                                </span>
                                                            </Link>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Quick subject override */}
                                            <div className="flex shrink-0 items-center gap-2 sm:w-44">
                                                <div className="relative w-full">
                                                    <Select
                                                        aria-label={`Assign subject for ${item.fileName}`}
                                                        disabled={movingMediaId === item.id}
                                                        value={item.subjectId ?? AUTO_SORT_VALUE}
                                                        onChange={(e) =>
                                                            void handleMoveRecentPhoto(item.id, e.target.value)
                                                        }
                                                        className="h-10 appearance-none bg-surface pr-8 text-xs"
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
                                        </div>
                                    );
                                })}
                            </div>
                        </Card>
                    )}
                </div>

                {/* Right Column: Capture Settings (Sticky) */}
                <div className="lg:col-span-5">
                    <Card className="p-5 space-y-5 lg:sticky lg:top-6">
                        {/* Instant Upload Mode Toggle */}
                        <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/60 p-3.5">
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                    <Zap className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                    <span className="text-sm font-semibold text-ink">
                                        1-tap instant upload
                                    </span>
                                </div>
                                <p className="mt-1 text-xs text-ink-muted leading-relaxed">
                                    Upload immediately right after taking or choosing a photo. Turn off if you want to preview or add a caption first.
                                </p>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={instantUpload}
                                aria-label="Toggle 1-tap instant upload"
                                onClick={() => setInstantUpload((prev) => !prev)}
                                className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                    instantUpload ? "bg-primary" : "bg-border-strong"
                                }`}
                            >
                                <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                                        instantUpload ? "translate-x-6" : "translate-x-1"
                                    }`}
                                />
                            </button>
                        </div>

                        {/* Subject Mode Selector */}
                        <div>
                            <label className="block text-sm font-medium text-ink-secondary">
                                Destination subject
                            </label>
                            <div className="relative mt-1.5">
                                <Select
                                    value={selectedSubjectId}
                                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                                    className="h-11 appearance-none pr-9 bg-surface"
                                >
                                    <option value={AUTO_SORT_VALUE}>
                                        Auto-sort by AI (recommended in class)
                                    </option>
                                    {subjects.map((s) => (
                                        <option key={s.id} value={s.id}>
                                            Pin to: {s.name}
                                        </option>
                                    ))}
                                    <option value={NEW_SUBJECT_VALUE}>+ Create new subject</option>
                                </Select>
                                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-ink-muted">
                                    <ChevronDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </div>
                            </div>
                            <p className="mt-1.5 text-xs text-ink-muted">
                                {selectedSubjectId === AUTO_SORT_VALUE
                                    ? "Each photo is sorted independently after OCR — great when snapping slides across different courses."
                                    : "All photos you capture will go straight to this subject without AI sorting."}
                            </p>
                        </div>

                        {/* Inline New Subject input */}
                        {selectedSubjectId === NEW_SUBJECT_VALUE && (
                            <div className="rounded-xl border border-primary/25 bg-primary-soft/40 p-3.5">
                                <label className="block text-xs font-semibold uppercase tracking-wider text-primary">
                                    New subject name
                                </label>
                                <Input
                                    value={newSubjectName}
                                    onChange={(e) => setNewSubjectName(e.target.value)}
                                    placeholder="e.g. Operating Systems"
                                    className="mt-1.5 bg-surface"
                                />
                            </div>
                        )}

                        {/* Caption input (shown when Review mode is active, or optional batch caption) */}
                        {!instantUpload && (
                            <>
                                <div>
                                    <label className="block text-sm font-medium text-ink-secondary">
                                        Caption (optional)
                                    </label>
                                    <Input
                                        value={caption}
                                        onChange={(e) => setCaption(e.target.value)}
                                        placeholder="e.g. Chapter 3 — Deadlocks"
                                        className="mt-1.5 bg-surface"
                                    />
                                </div>

                                <Button
                                    type="button"
                                    variant="primary"
                                    size="lg"
                                    loading={isSubmitting}
                                    disabled={stagedFiles.length === 0 || isSubmitting}
                                    onClick={handleStartUpload}
                                    className="h-12 w-full"
                                >
                                    {!isSubmitting && (
                                        <Upload className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                    )}
                                    {stagedFiles.length === 0
                                        ? "Select photos to upload"
                                        : isSubmitting
                                        ? "Queueing…"
                                        : `Upload ${stagedFiles.length} photo${
                                              stagedFiles.length > 1 ? "s" : ""
                                          }`}
                                </Button>
                            </>
                        )}

                        {/* Helpful classroom workflow hint */}
                        <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                                <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                <span>How background sorting works</span>
                            </div>
                            <ul className="space-y-1 text-xs text-ink-secondary leading-relaxed">
                                <li>• Photos upload in the background — no waiting between shots.</li>
                                <li>• AI reads slide text once (OCR) and assigns or creates the matching subject.</li>
                                <li>• Low-text charts within 15 minutes follow your active class; unreadable shots land in Unsorted.</li>
                            </ul>
                            <Link
                                href="/dashboard/unsorted"
                                className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-primary hover:underline"
                            >
                                <span>Open Unsorted inbox</span>
                                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </Link>
                        </div>
                    </Card>
                </div>
            </div>
        </div>
    );
}
