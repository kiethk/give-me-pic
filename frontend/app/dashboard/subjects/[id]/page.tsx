"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
    AlertCircle,
    AlertTriangle,
    ArrowLeft,
    Camera,
    Download,
    Eye,
    FileText,
    FolderInput,
    ImageIcon,
    Loader2,
    MoreVertical,
    Pencil,
    Plus,
    Presentation,
    RotateCw,
    Trash2,
    X,
} from "lucide-react";
import { BottomSheet } from "@/components/BottomSheet";
import { DocumentDetailModal } from "@/components/DocumentDetailModal";
import { useI18n } from "@/components/I18nProvider";
import { MobileCaptureSheet } from "@/components/MobileCaptureSheet";
import { Badge, BadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatRelativeTimeLocalized } from "@/lib/i18n-format";
import type { TranslateFn, TranslationKey } from "@/lib/i18n";
import {
    deleteMedia,
    getMedia,
    getMediaFileUrl,
    getSubjects,
    inferSourceType,
    MediaItem,
    MediaSourceType,
    retryProcessing,
    Subject,
    updateMediaSubject,
    updateSubject,
} from "@/lib/api-client";

type GridFilter = "all" | "photos" | "docs" | "pending" | "processing" | "failed";

function getOverallStatus(m: MediaItem): "pending" | "processing" | "completed" | "failed" {
    if (m.ocrStatus === "failed" || m.embeddingStatus === "failed") return "failed";
    if (m.ocrStatus === "completed" && m.embeddingStatus === "completed") return "completed";
    if (m.ocrStatus === "processing" || m.embeddingStatus === "processing") return "processing";
    return "pending";
}

function canRetryOcr(m: MediaItem): boolean {
    return (
        m.ocrStatus === "failed" ||
        m.embeddingStatus === "failed" ||
        Boolean(m.ocrWarning?.trim())
    );
}

function getFriendlyMediaTitle(
    item: MediaItem,
    sourceType: MediaSourceType,
    t: TranslateFn,
): string {
    const trimmed = item.caption?.trim();
    if (trimmed) return trimmed;
    if (sourceType === "image") return t("media.lecturePhoto");
    return item.fileName;
}

function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const STATUS_META: Record<
    "pending" | "processing" | "failed",
    { labelKey: TranslationKey; variant: BadgeVariant }
> = {
    pending: { labelKey: "media.statusPending", variant: "neutral" },
    processing: { labelKey: "media.statusProcessing", variant: "warning" },
    failed: { labelKey: "media.statusFailed", variant: "danger" },
};

const FILTER_LABEL_KEYS: Record<GridFilter, TranslationKey> = {
    all: "media.filterAll",
    photos: "media.filterPhotos",
    docs: "media.docsFilterShort",
    pending: "media.statusPending",
    processing: "media.statusProcessing",
    failed: "media.statusFailed",
};

export default function SubjectDetailPage() {
    const { id } = useParams<{ id: string }>();
    const router = useRouter();
    const { t, bcp47 } = useI18n();

    const [subject, setSubject] = useState<Subject | null>(null);
    const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
    const [media, setMedia] = useState<MediaItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [filter, setFilter] = useState<GridFilter>("all");
    const [isRetrying, setIsRetrying] = useState<Record<string, boolean>>({});
    const [isDeleting, setIsDeleting] = useState<Record<string, boolean>>({});
    const [isMoving, setIsMoving] = useState(false);
    const [previewMedia, setPreviewMedia] = useState<MediaItem | null>(null);
    const [actionMedia, setActionMedia] = useState<MediaItem | null>(null);
    const [moveMedia, setMoveMedia] = useState<MediaItem | null>(null);
    const [captureOpen, setCaptureOpen] = useState(false);
    const [menuMediaId, setMenuMediaId] = useState<string | null>(null);

    const [editOpen, setEditOpen] = useState(false);
    const [editName, setEditName] = useState("");
    const [editSemester, setEditSemester] = useState("");
    const [editDescription, setEditDescription] = useState("");
    const [editError, setEditError] = useState<string | null>(null);
    const [isSavingEdit, setIsSavingEdit] = useState(false);

    const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const longPressTriggeredRef = useRef(false);

    const clearLongPress = useCallback(() => {
        if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => clearLongPress();
    }, [clearLongPress]);

    useEffect(() => {
        function handleClickOutside() {
            setMenuMediaId(null);
        }
        if (menuMediaId) {
            document.addEventListener("click", handleClickOutside);
            return () => document.removeEventListener("click", handleClickOutside);
        }
    }, [menuMediaId]);

    useEffect(() => {
        if (!editOpen) return;
        function handleKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape" && !isSavingEdit) {
                setEditOpen(false);
            }
        }
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [editOpen, isSavingEdit]);

    const load = useCallback(async () => {
        try {
            const [subjects, items] = await Promise.all([getSubjects(), getMedia(id)]);
            const active = subjects.filter((s) => !s.archived);
            setAllSubjects(active);
            setSubject(active.find((s) => s.id === id) ?? null);
            setMedia(items);
        } finally {
            setIsLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void load();
    }, [load]);

    // Auto-poll while any item is pending/processing
    useEffect(() => {
        const inProgress = media.some((m) => {
            const s = getOverallStatus(m);
            return s === "pending" || s === "processing";
        });
        if (!inProgress) return;
        const timer = setInterval(() => {
            void getMedia(id).then(setMedia).catch(() => undefined);
        }, 4000);
        return () => clearInterval(timer);
    }, [media, id]);

    function openEditModal() {
        if (!subject) return;
        setEditName(subject.name);
        setEditSemester(subject.semester ?? "");
        setEditDescription(subject.description ?? "");
        setEditError(null);
        setEditOpen(true);
    }

    async function handleSaveEdit(e: FormEvent) {
        e.preventDefault();
        if (!subject) return;
        const trimmedName = editName.trim();
        if (!trimmedName) {
            setEditError(t("subjects.nameRequired"));
            return;
        }
        setIsSavingEdit(true);
        setEditError(null);
        try {
            const updated = await updateSubject(subject.id, {
                name: trimmedName,
                semester: editSemester.trim() || undefined,
                description: editDescription.trim() || undefined,
                colorHex: subject.colorHex,
                archived: subject.archived,
            });
            setSubject(updated);
            setAllSubjects((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
            setEditOpen(false);
            window.dispatchEvent(new Event("media-updated"));
        } catch (err) {
            setEditError(err instanceof Error ? err.message : t("subjects.updateFailed"));
        } finally {
            setIsSavingEdit(false);
        }
    }

    async function handleMoveToSubject(mediaId: string, targetSubjectId: string | null) {
        setIsMoving(true);
        try {
            await updateMediaSubject(mediaId, targetSubjectId);
            setMedia((prev) => prev.filter((m) => m.id !== mediaId));
            setMoveMedia(null);
            window.dispatchEvent(new Event("media-updated"));
        } catch (err) {
            alert(err instanceof Error ? err.message : t("subjects.couldNotMovePhoto"));
        } finally {
            setIsMoving(false);
        }
    }

    async function handleRetry(mediaId: string) {
        setIsRetrying((p) => ({ ...p, [mediaId]: true }));
        try {
            await retryProcessing(mediaId);
            const resetPatch = {
                ocrStatus: "pending" as const,
                ocrError: null,
                ocrWarning: null,
                embeddingStatus: "pending" as const,
                embeddingError: null,
            };
            setMedia((prev) =>
                prev.map((m) => (m.id === mediaId ? { ...m, ...resetPatch } : m)),
            );
            setPreviewMedia((prev) =>
                prev && prev.id === mediaId ? { ...prev, ...resetPatch } : prev,
            );
        } catch (err) {
            alert(err instanceof Error ? err.message : t("media.processingFailed"));
        } finally {
            setIsRetrying((p) => ({ ...p, [mediaId]: false }));
        }
    }

    async function handleDelete(mediaId: string, isDocument = false) {
        if (
            !confirm(
                isDocument
                    ? t("media.deleteDocConfirm")
                    : t("media.deletePhotoConfirm"),
            )
        ) {
            return;
        }
        setIsDeleting((p) => ({ ...p, [mediaId]: true }));
        try {
            await deleteMedia(mediaId);
            setMedia((prev) => prev.filter((m) => m.id !== mediaId));
            window.dispatchEvent(new Event("media-updated"));
        } finally {
            setIsDeleting((p) => ({ ...p, [mediaId]: false }));
        }
    }

    // Counts per status and media type for filter chips
    const counts = media.reduce(
        (acc, m) => {
            acc[getOverallStatus(m)]++;
            const st = m.sourceType ?? inferSourceType(m.fileName, m.contentType);
            if (st === "image") acc.photos++;
            else acc.docs++;
            return acc;
        },
        {
            pending: 0,
            processing: 0,
            completed: 0,
            failed: 0,
            photos: 0,
            docs: 0,
        } as Record<"pending" | "processing" | "completed" | "failed" | "photos" | "docs", number>,
    );

    const hasStatusChips = counts.processing > 0 || counts.failed > 0 || counts.pending > 0;

    const filtered = media.filter((m) => {
        if (filter === "all") return true;
        if (filter === "photos") return (m.sourceType ?? inferSourceType(m.fileName, m.contentType)) === "image";
        if (filter === "docs") return (m.sourceType ?? inferSourceType(m.fileName, m.contentType)) !== "image";
        return getOverallStatus(m) === filter;
    });

    const photoItems = filtered.filter(
        (m) => (m.sourceType ?? inferSourceType(m.fileName, m.contentType)) === "image",
    );
    const docItems = filtered.filter(
        (m) => (m.sourceType ?? inferSourceType(m.fileName, m.contentType)) !== "image",
    );

    function renderDropdownMenu(item: MediaItem, isDocument: boolean, align: "left" | "right") {
        return (
            <div
                role="menu"
                onClick={(e) => e.stopPropagation()}
                className={`absolute ${align === "left" ? "left-0" : "right-0"} top-9 z-40 w-44 rounded-xl border border-border bg-surface py-1 text-left shadow-md`}
            >
                <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                        setPreviewMedia(item);
                        setMenuMediaId(null);
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none cursor-pointer"
                >
                    <Eye className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                    {isDocument ? t("media.viewDetails") : t("media.viewFullscreen")}
                </button>
                <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                        setMoveMedia(item);
                        setMenuMediaId(null);
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none cursor-pointer"
                >
                    <FolderInput className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                    {t("subjects.moveToSubject")}
                </button>
                {canRetryOcr(item) && (
                    <button
                        type="button"
                        role="menuitem"
                        disabled={isRetrying[item.id]}
                        onClick={() => {
                            void handleRetry(item.id);
                            setMenuMediaId(null);
                        }}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none disabled:opacity-50 cursor-pointer"
                    >
                        <RotateCw
                            className={`h-3.5 w-3.5 text-ink-muted ${isRetrying[item.id] ? "animate-spin" : ""}`}
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        {isRetrying[item.id] ? t("media.retryingOcr") : t("media.retryOcr")}
                    </button>
                )}
                <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                        const targetUrl = isDocument
                            ? getMediaFileUrl(item.id, item.fileUrl, true)
                            : item.url;
                        window.open(targetUrl, "_blank");
                        setMenuMediaId(null);
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none cursor-pointer"
                >
                    <Download className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                    {isDocument ? t("media.downloadFile") : t("media.downloadImage")}
                </button>
                <button
                    type="button"
                    role="menuitem"
                    disabled={isDeleting[item.id]}
                    onClick={() => {
                        void handleDelete(item.id, isDocument);
                        setMenuMediaId(null);
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft focus-visible:bg-danger-soft focus-visible:outline-none disabled:opacity-50 cursor-pointer"
                >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {isDocument ? t("media.deleteFile") : t("media.deletePhoto")}
                </button>
            </div>
        );
    }

    const uploadUrl = `/dashboard/upload?subjectId=${encodeURIComponent(id)}`;
    const livePreviewMedia = previewMedia
        ? (media.find((m) => m.id === previewMedia.id) ?? previewMedia)
        : null;

    return (
        <div className="mx-auto max-w-5xl px-4 pb-6 md:px-8 md:py-7">
            {/* Compact sticky mobile-style top bar */}
            <div className="sticky top-0 z-20 -mx-4 mb-3 border-b border-border bg-surface px-4 pt-[env(safe-area-inset-top)] md:static md:mx-0 md:mb-0 md:border-0 md:bg-transparent md:p-0">
            <div className="flex items-center gap-3 py-2.5 md:py-0">
                <Link
                    href="/dashboard"
                    aria-label={t("nav.subjects")}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                    <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>

                <div className="min-w-0 flex-1">
                    {isLoading ? (
                        <div className="space-y-1.5">
                            <div className="h-6 w-44 animate-pulse rounded bg-surface-tint" />
                            <div className="h-3.5 w-20 animate-pulse rounded bg-surface-subtle" />
                        </div>
                    ) : (
                        <>
                            <h1 className="truncate text-xl font-bold tracking-tight text-ink md:text-2xl">
                                {subject?.name || t("subjects.defaultTitle")}
                            </h1>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2">
                                {subject?.semester && (
                                    <Badge variant="neutral" className="shrink-0">
                                        {subject.semester}
                                    </Badge>
                                )}
                                <span className="font-mono text-xs tabular-nums text-ink-muted">
                                    {t("subjects.itemCount", { count: media.length })}
                                </span>
                            </div>
                        </>
                    )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                    {subject && (
                        <button
                            type="button"
                            onClick={openEditModal}
                            aria-label={t("subjects.editSubject")}
                            title={t("subjects.editSubject")}
                            className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                        >
                            <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setCaptureOpen(true)}
                        aria-label={t("nav.captureFabLabel")}
                        className="flex md:hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary transition-colors hover:bg-surface-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                    >
                        <Camera className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                    </button>

                    <div className="hidden md:block">
                        <Button
                            onClick={() => router.push(uploadUrl)}
                            aria-label={t("subjects.uploadPhotos")}
                            className="h-9 shrink-0 rounded-lg px-4"
                        >
                            <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>{t("subjects.uploadPhotos")}</span>
                        </Button>
                    </div>
                </div>
            </div>
            </div>

            {!isLoading && subject?.description?.trim() && (
                <p className="mt-2 pl-12 text-sm text-ink-secondary">
                    {subject.description.trim()}
                </p>
            )}

            {/* Filter strip */}
            {!isLoading && media.length > 0 && (
                <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                    <button
                        type="button"
                        onClick={() => setFilter("all")}
                        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            filter === "all"
                                ? "bg-primary text-white"
                                : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                        }`}
                    >
                        {t("media.filterAll")} (<span className="font-mono tabular-nums">{media.length}</span>)
                    </button>

                    <button
                        type="button"
                        onClick={() => setFilter("photos")}
                        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            filter === "photos"
                                ? "border border-primary bg-primary-soft text-primary"
                                : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                        }`}
                    >
                        {t("media.filterPhotos")}
                    </button>

                    <button
                        type="button"
                        onClick={() => setFilter("docs")}
                        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            filter === "docs"
                                ? "border border-primary bg-primary-soft text-primary"
                                : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                        }`}
                    >
                        {t("media.docsFilterShort")}
                    </button>

                    {hasStatusChips && (
                        <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
                    )}

                    {(["processing", "failed", "pending"] as const).map((s) => {
                        if (counts[s] === 0 && filter !== s) return null;
                        const meta = STATUS_META[s];
                        const active = filter === s;
                        return (
                            <button
                                key={s}
                                type="button"
                                onClick={() => setFilter(s)}
                                className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    active
                                        ? "border border-primary bg-primary-soft text-primary"
                                        : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                                }`}
                            >
                                {t(meta.labelKey)}
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Loading skeleton */}
            {isLoading && (
                <div className="mt-4 grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                    {[...Array(12)].map((_, i) => (
                        <div
                            key={i}
                            className="aspect-square w-full animate-pulse rounded-lg bg-surface-subtle"
                        />
                    ))}
                </div>
            )}

            {/* Content split into Photos grid + Documents row list */}
            {!isLoading && filtered.length > 0 && (
                <div className="mt-4 space-y-6">
                    {photoItems.length > 0 && (
                        <section aria-label={t("media.photos")}>
                            {docItems.length > 0 && (
                                <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                    {t("media.photos")} (<span className="font-mono tabular-nums">{photoItems.length}</span>)
                                </h2>
                            )}
                            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                                {photoItems.map((item) => {
                                    const status = getOverallStatus(item);
                                    const hasWarning = Boolean(item.ocrWarning?.trim());
                                    const isFailed = status === "failed";
                                    const isBusy = status === "pending" || status === "processing";
                                    const friendlyTitle = getFriendlyMediaTitle(item, "image", t);

                                    return (
                                        <div
                                            key={item.id}
                                            className={`group relative aspect-square ${
                                                menuMediaId === item.id ? "z-30" : "z-0"
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                aria-label={friendlyTitle}
                                                onClick={() => {
                                                    if (longPressTriggeredRef.current) {
                                                        longPressTriggeredRef.current = false;
                                                        return;
                                                    }
                                                    setPreviewMedia(item);
                                                }}
                                                onTouchStart={() => {
                                                    longPressTriggeredRef.current = false;
                                                    clearLongPress();
                                                    longPressTimerRef.current = setTimeout(() => {
                                                        longPressTriggeredRef.current = true;
                                                        setActionMedia(item);
                                                    }, 450);
                                                }}
                                                onTouchEnd={clearLongPress}
                                                onTouchMove={clearLongPress}
                                                onTouchCancel={clearLongPress}
                                                className="relative h-full w-full overflow-hidden rounded-lg bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
                                            >
                                                <Image
                                                    src={item.url}
                                                    alt={friendlyTitle}
                                                    fill
                                                    unoptimized
                                                    className="object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                                />

                                                {isFailed ? (
                                                    <span
                                                        title={item.ocrError || item.embeddingError || t("media.statusFailed")}
                                                        className="pointer-events-none absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-danger text-white shadow-sm"
                                                    >
                                                        <AlertCircle className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                                                    </span>
                                                ) : hasWarning ? (
                                                    <span
                                                        title={item.ocrWarning ?? undefined}
                                                        className="pointer-events-none absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-warning text-white shadow-sm"
                                                    >
                                                        <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                                                    </span>
                                                ) : isBusy ? (
                                                    <span
                                                        title={t(STATUS_META[status].labelKey)}
                                                        className="pointer-events-none absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink/75 text-white shadow-sm"
                                                    >
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.25} aria-hidden="true" />
                                                    </span>
                                                ) : null}
                                            </button>

                                            {/* Desktop-only hover overflow menu (top-left, clear of status badge) */}
                                            <div className="absolute left-1.5 top-1.5 hidden md:block">
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setMenuMediaId(menuMediaId === item.id ? null : item.id);
                                                    }}
                                                    className={`flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface/95 text-ink shadow-sm transition-opacity duration-150 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                                        menuMediaId === item.id
                                                            ? "opacity-100"
                                                            : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                                                    }`}
                                                    title={t("media.optionsTitle")}
                                                    aria-label={t("media.photoOptionsAria")}
                                                    aria-expanded={menuMediaId === item.id}
                                                    aria-haspopup="menu"
                                                >
                                                    <MoreVertical className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                                </button>
                                                {menuMediaId === item.id && renderDropdownMenu(item, false, "left")}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    {docItems.length > 0 && (
                        <section aria-label={t("media.documents")}>
                            {photoItems.length > 0 && (
                                <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                    {t("media.documents")} (<span className="font-mono tabular-nums">{docItems.length}</span>)
                                </h2>
                            )}
                            <div className="space-y-2.5">
                                {docItems.map((item) => {
                                    const status = getOverallStatus(item);
                                    const showStatusBadge = status === "pending" || status === "processing" || status === "failed";
                                    const sourceType = item.sourceType ?? inferSourceType(item.fileName, item.contentType);
                                    const DocIcon = sourceType === "pptx" ? Presentation : FileText;
                                    const totalPages = item.totalPageCount ?? 1;
                                    const processedPages = item.processedPageCount ?? totalPages;
                                    const friendlyTitle = getFriendlyMediaTitle(item, sourceType, t);
                                    const showCaptionLine =
                                        Boolean(item.caption?.trim()) && item.caption!.trim() !== item.fileName;

                                    return (
                                        <div
                                            key={item.id}
                                            className={`relative rounded-xl border border-border bg-surface transition-colors duration-150 hover:border-border-strong ${
                                                menuMediaId === item.id ? "z-30" : "z-0"
                                            }`}
                                        >
                                            <div className="flex items-center gap-1 pr-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setPreviewMedia(item)}
                                                    className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-xl cursor-pointer"
                                                >
                                                    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-border bg-primary-soft text-primary">
                                                        <DocIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                                        <span className="font-mono text-[9px] font-bold uppercase leading-none">
                                                            {sourceType}
                                                        </span>
                                                    </div>

                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-2">
                                                            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                                                                {item.fileName}
                                                            </p>
                                                            {showStatusBadge && (
                                                                <Badge variant={STATUS_META[status].variant} className="shrink-0">
                                                                    {t(STATUS_META[status].labelKey)}
                                                                </Badge>
                                                            )}
                                                        </div>

                                                        {showCaptionLine && (
                                                            <p className="mt-0.5 truncate text-xs text-ink-secondary">
                                                                {friendlyTitle}
                                                            </p>
                                                        )}

                                                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                                                            <span>{formatBytes(item.sizeBytes)}</span>
                                                            <span>
                                                                {item.truncated
                                                                    ? t("media.pagesProgress", {
                                                                          processed: processedPages,
                                                                          total: totalPages,
                                                                      })
                                                                    : t("media.pageCount", { count: totalPages })}
                                                            </span>
                                                            <span>
                                                                {formatRelativeTimeLocalized(item.createdAt, t, bcp47)}
                                                            </span>
                                                        </div>

                                                        {status === "failed" && (item.ocrError || item.embeddingError) && (
                                                            <p className="mt-1 line-clamp-2 text-[11px] font-medium text-danger">
                                                                {item.ocrError || item.embeddingError}
                                                            </p>
                                                        )}
                                                    </div>
                                                </button>

                                                <div className="relative shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            if (typeof window !== "undefined" && window.innerWidth >= 768) {
                                                                setMenuMediaId(menuMediaId === item.id ? null : item.id);
                                                            } else {
                                                                setActionMedia(item);
                                                            }
                                                        }}
                                                        className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                        title={t("media.optionsTitle")}
                                                        aria-label={t("media.docOptionsAria")}
                                                        aria-expanded={menuMediaId === item.id}
                                                        aria-haspopup="menu"
                                                    >
                                                        <MoreVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                                    </button>
                                                    {menuMediaId === item.id && renderDropdownMenu(item, true, "right")}
                                                </div>
                                            </div>

                                            {status === "failed" ? (
                                                <div className="flex items-center justify-between gap-2 rounded-b-[11px] border-t border-danger/25 bg-danger-soft px-3.5 py-2 text-danger-ink">
                                                    <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
                                                        {item.ocrError || item.embeddingError || t("media.processingFailed")}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleRetry(item.id)}
                                                        disabled={isRetrying[item.id]}
                                                        className="shrink-0 rounded-md border border-danger/30 bg-surface px-2.5 py-1 text-[11px] font-semibold text-danger transition-colors hover:bg-surface/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30 disabled:opacity-50 cursor-pointer"
                                                    >
                                                        {isRetrying[item.id] ? "…" : t("common.retry")}
                                                    </button>
                                                </div>
                                            ) : item.truncated ? (
                                                <div className="rounded-b-[11px] border-t border-warning/30 bg-warning-soft px-3.5 py-2 text-[11px] leading-snug text-warning">
                                                    <span>
                                                        {t("media.indexedPagesPrefix", {
                                                            processed: processedPages,
                                                            total: totalPages,
                                                        })}{" "}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            window.dispatchEvent(
                                                                new CustomEvent("open-upgrade-modal", {
                                                                    detail: {
                                                                        quotaType: "documents",
                                                                        message: t("media.indexedPagesUpgradeMessage", {
                                                                            processed: processedPages,
                                                                            total: totalPages,
                                                                        }),
                                                                    },
                                                                }),
                                                            )
                                                        }
                                                        className="font-semibold underline hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded cursor-pointer"
                                                    >
                                                        {t("media.indexedPagesUpgradeCta")}
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}
                </div>
            )}

            {/* Empty state */}
            {!isLoading && media.length === 0 && (
                <div className="mt-10 flex flex-col items-center justify-center rounded-xl border border-border bg-surface px-6 py-14 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                        <ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-ink">{t("subjects.emptyMaterialsTitle")}</h3>
                    <p className="mt-1 max-w-sm text-sm text-ink-secondary">
                        {t("subjects.emptyMaterialsBody")}
                    </p>
                    <Button onClick={() => router.push(uploadUrl)} className="mt-5">
                        <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        {t("subjects.uploadNow")}
                    </Button>
                </div>
            )}

            {/* No filtered results */}
            {!isLoading && media.length > 0 && filtered.length === 0 && (
                <div className="mt-10 flex flex-col items-center justify-center rounded-xl border border-border bg-surface px-6 py-10 text-center">
                    <p className="text-sm font-medium text-ink-secondary">
                        {t("subjects.noFilterMatch", { filter: t(FILTER_LABEL_KEYS[filter]) })}
                    </p>
                    <Button
                        variant="outline"
                        size="sm"
                        className="mt-3"
                        onClick={() => setFilter("all")}
                    >
                        {t("subjects.showAllItems")}
                    </Button>
                </div>
            )}

            {/* Preview / Document Detail modal */}
            <DocumentDetailModal
                media={livePreviewMedia}
                onClose={() => setPreviewMedia(null)}
                onRetry={handleRetry}
                isRetrying={livePreviewMedia ? Boolean(isRetrying[livePreviewMedia.id]) : false}
                onMove={(item) => {
                    setPreviewMedia(null);
                    setMoveMedia(item);
                }}
                onDelete={(item) => {
                    const isDoc =
                        (item.sourceType ?? inferSourceType(item.fileName, item.contentType)) !== "image";
                    setPreviewMedia(null);
                    void handleDelete(item.id, isDoc);
                }}
            />

            {/* Edit Subject Modal */}
            {editOpen && subject && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={t("subjects.editSubject")}
                    onClick={() => !isSavingEdit && setEditOpen(false)}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm"
                >
                    <form
                        onSubmit={(e) => void handleSaveEdit(e)}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-xl"
                    >
                        <div className="flex items-center justify-between gap-3">
                            <h2 className="text-base font-semibold text-ink">
                                {t("subjects.editSubject")}
                            </h2>
                            <button
                                type="button"
                                disabled={isSavingEdit}
                                onClick={() => setEditOpen(false)}
                                aria-label={t("common.close")}
                                className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-subtle text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
                            >
                                <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                            </button>
                        </div>

                        <div className="mt-4 space-y-3.5">
                            <div>
                                <label
                                    htmlFor="edit-subject-name"
                                    className="mb-1.5 block text-xs font-medium text-ink-secondary"
                                >
                                    {t("subjects.nameLabel")}
                                </label>
                                <Input
                                    id="edit-subject-name"
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    placeholder={t("subjects.namePlaceholder")}
                                    disabled={isSavingEdit}
                                    autoFocus
                                />
                            </div>

                            <div>
                                <label
                                    htmlFor="edit-subject-semester"
                                    className="mb-1.5 block text-xs font-medium text-ink-secondary"
                                >
                                    {t("subjects.semesterLabel")}
                                </label>
                                <Input
                                    id="edit-subject-semester"
                                    value={editSemester}
                                    onChange={(e) => setEditSemester(e.target.value)}
                                    placeholder={t("subjects.semesterPlaceholder")}
                                    disabled={isSavingEdit}
                                />
                            </div>

                            <div>
                                <label
                                    htmlFor="edit-subject-description"
                                    className="mb-1.5 block text-xs font-medium text-ink-secondary"
                                >
                                    {t("subjects.descriptionLabel")}
                                </label>
                                <textarea
                                    id="edit-subject-description"
                                    rows={3}
                                    value={editDescription}
                                    onChange={(e) => setEditDescription(e.target.value)}
                                    placeholder={t("subjects.descriptionPlaceholder")}
                                    disabled={isSavingEdit}
                                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
                                />
                            </div>

                            {editError && (
                                <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger-ink">
                                    {editError}
                                </p>
                            )}
                        </div>

                        <div className="mt-5 flex items-center justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={isSavingEdit}
                                onClick={() => setEditOpen(false)}
                            >
                                {t("common.cancel")}
                            </Button>
                            <Button type="submit" disabled={isSavingEdit}>
                                {isSavingEdit && (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                                )}
                                {t("subjects.saveChanges")}
                            </Button>
                        </div>
                    </form>
                </div>
            )}

            {/* Media Action Sheet (Mobile long-press on photo or tap ⋮ on document) */}
            <BottomSheet
                open={!!actionMedia}
                onClose={() => setActionMedia(null)}
                title={
                    actionMedia &&
                    (actionMedia.sourceType ?? inferSourceType(actionMedia.fileName, actionMedia.contentType)) !==
                        "image"
                        ? t("media.docActionsTitle")
                        : t("media.photoActionsTitle")
                }
            >
                {actionMedia && (() => {
                    const actionSourceType = actionMedia.sourceType ?? inferSourceType(actionMedia.fileName, actionMedia.contentType);
                    const isActionDoc = actionSourceType !== "image";
                    return (
                        <div className="space-y-1 px-4 py-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setPreviewMedia(actionMedia);
                                    setActionMedia(null);
                                }}
                                className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-[15px] font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
                            >
                                <Eye className="h-5 w-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                {isActionDoc ? t("media.viewDetails") : t("media.viewFullscreen")}
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setMoveMedia(actionMedia);
                                    setActionMedia(null);
                                }}
                                className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-[15px] font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
                            >
                                <FolderInput className="h-5 w-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                {t("subjects.moveToSubject")}
                            </button>

                            {canRetryOcr(actionMedia) && (
                                <button
                                    type="button"
                                    disabled={isRetrying[actionMedia.id]}
                                    onClick={() => {
                                        void handleRetry(actionMedia.id);
                                        setActionMedia(null);
                                    }}
                                    className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-[15px] font-medium text-ink transition-colors hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                                >
                                    <RotateCw
                                        className={`h-5 w-5 text-ink-muted ${isRetrying[actionMedia.id] ? "animate-spin" : ""}`}
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                    {isRetrying[actionMedia.id] ? t("media.retryingOcr") : t("media.retryOcr")}
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => {
                                    const targetUrl = isActionDoc
                                        ? getMediaFileUrl(actionMedia.id, actionMedia.fileUrl, true)
                                        : actionMedia.url;
                                    window.open(targetUrl, "_blank");
                                    setActionMedia(null);
                                }}
                                className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-[15px] font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
                            >
                                <Download className="h-5 w-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                {isActionDoc ? t("media.downloadFile") : t("media.downloadImage")}
                            </button>

                            <button
                                type="button"
                                disabled={isDeleting[actionMedia.id]}
                                onClick={() => {
                                    void handleDelete(actionMedia.id, isActionDoc);
                                    setActionMedia(null);
                                }}
                                className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-[15px] font-medium text-danger transition-colors hover:bg-danger-soft disabled:opacity-50 cursor-pointer"
                            >
                                <Trash2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                                {isActionDoc ? t("media.deleteFile") : t("media.deletePhoto")}
                            </button>
                        </div>
                    );
                })()}
            </BottomSheet>

            {/* Move to Subject Sheet */}
            <BottomSheet
                open={!!moveMedia}
                onClose={() => !isMoving && setMoveMedia(null)}
                title={
                    moveMedia &&
                    (moveMedia.sourceType ?? inferSourceType(moveMedia.fileName, moveMedia.contentType)) !==
                        "image"
                        ? t("subjects.moveDocTitle")
                        : t("subjects.movePhotoTitle")
                }
            >
                {moveMedia && (
                    <div className="space-y-1.5 px-4 py-2">
                        {allSubjects
                            .filter((s) => s.id !== id)
                            .map((target) => (
                                <button
                                    key={target.id}
                                    type="button"
                                    disabled={isMoving}
                                    onClick={() => void handleMoveToSubject(moveMedia.id, target.id)}
                                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                                >
                                    <span className="min-w-0 flex-1 truncate">{target.name}</span>
                                </button>
                            ))}
                        <button
                            type="button"
                            disabled={isMoving}
                            onClick={() => void handleMoveToSubject(moveMedia.id, null)}
                            className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                        >
                            <span className="min-w-0 flex-1 truncate">{t("subjects.moveToUnsorted")}</span>
                        </button>
                    </div>
                )}
            </BottomSheet>

            <MobileCaptureSheet
                open={captureOpen}
                onClose={() => setCaptureOpen(false)}
                initialSubjectId={id}
            />
        </div>
    );
}
