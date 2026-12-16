"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
    ChevronLeft,
    Download,
    Eye,
    FileText,
    FolderInput,
    ImageIcon,
    MoreVertical,
    Plus,
    Presentation,
    Trash2,
} from "lucide-react";
import { BottomSheet } from "@/components/BottomSheet";
import { DocumentDetailModal } from "@/components/DocumentDetailModal";
import { PdfThumbnail } from "@/components/preview/PdfThumbnail";
import { Badge, BadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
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
} from "@/lib/api-client";

type GridFilter = "all" | "photos" | "docs" | "pending" | "processing" | "failed";

function getOverallStatus(m: MediaItem): "pending" | "processing" | "completed" | "failed" {
    if (m.ocrStatus === "failed" || m.embeddingStatus === "failed") return "failed";
    if (m.ocrStatus === "completed" && m.embeddingStatus === "completed") return "completed";
    if (m.ocrStatus === "processing" || m.embeddingStatus === "processing") return "processing";
    return "pending";
}

function getFriendlyMediaTitle(item: MediaItem, sourceType: MediaSourceType): string {
    const trimmed = item.caption?.trim();
    if (trimmed) return trimmed;
    if (sourceType === "image") return "Lecture photo";
    return item.fileName;
}

function relativeTime(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1) return "Just now";
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d ago`;
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const STATUS_META: Record<"pending" | "processing" | "failed", { label: string; variant: BadgeVariant }> = {
    pending: { label: "Pending", variant: "neutral" },
    processing: { label: "Processing", variant: "warning" },
    failed: { label: "Failed", variant: "danger" },
};

export default function SubjectDetailPage() {
    const { id } = useParams<{ id: string }>();
    const router = useRouter();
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
    const [menuMediaId, setMenuMediaId] = useState<string | null>(null);

    useEffect(() => {
        function handleClickOutside() {
            setMenuMediaId(null);
        }
        if (menuMediaId) {
            document.addEventListener("click", handleClickOutside);
            return () => document.removeEventListener("click", handleClickOutside);
        }
    }, [menuMediaId]);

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

    useEffect(() => { load(); }, [load]);

    // Auto-poll while any item is pending/processing
    useEffect(() => {
        const inProgress = media.some((m) => {
            const s = getOverallStatus(m);
            return s === "pending" || s === "processing";
        });
        if (!inProgress) return;
        const t = setInterval(() => getMedia(id).then(setMedia).catch(() => undefined), 4000);
        return () => clearInterval(t);
    }, [media, id]);

    async function handleMoveToSubject(mediaId: string, targetSubjectId: string | null) {
        setIsMoving(true);
        try {
            await updateMediaSubject(mediaId, targetSubjectId);
            setMedia((prev) => prev.filter((m) => m.id !== mediaId));
            setMoveMedia(null);
            window.dispatchEvent(new Event("media-updated"));
        } catch (err) {
            alert(err instanceof Error ? err.message : "Could not move photo.");
        } finally {
            setIsMoving(false);
        }
    }

    async function handleRetry(mediaId: string) {
        setIsRetrying((p) => ({ ...p, [mediaId]: true }));
        try {
            await retryProcessing(mediaId);
            setMedia((prev) =>
                prev.map((m) =>
                    m.id === mediaId
                        ? { ...m, ocrStatus: "pending", ocrError: null, embeddingStatus: "pending", embeddingError: null }
                        : m,
                ),
            );
        } finally {
            setIsRetrying((p) => ({ ...p, [mediaId]: false }));
        }
    }

    async function handleDelete(mediaId: string, isDocument = false) {
        if (!confirm(isDocument ? "Delete this document?" : "Delete this photo?")) return;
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

    const hasBothTypes = counts.photos > 0 && counts.docs > 0;
    const hasStatusChips = counts.processing > 0 || counts.failed > 0 || counts.pending > 0;

    const filtered = media.filter((m) => {
        if (filter === "all") return true;
        if (filter === "photos") return (m.sourceType ?? inferSourceType(m.fileName, m.contentType)) === "image";
        if (filter === "docs") return (m.sourceType ?? inferSourceType(m.fileName, m.contentType)) !== "image";
        return getOverallStatus(m) === filter;
    });

    return (
        <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
            {/* Breadcrumb */}
            <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 rounded-md text-xs font-medium text-ink-secondary transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Subjects
            </Link>

            {/* Header */}
            <div className="mt-2 flex items-start justify-between gap-4">
                <div className="min-w-0">
                    {isLoading ? (
                        <div className="h-8 w-48 animate-pulse rounded bg-surface-tint" />
                    ) : (
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="truncate text-2xl font-bold tracking-tight text-ink">
                                {subject?.name || "Subject"}
                            </h1>
                            {subject?.semester && (
                                <Badge variant="neutral" className="shrink-0 font-mono tabular-nums">
                                    Semester {subject.semester}
                                </Badge>
                            )}
                        </div>
                    )}
                    <p className="mt-1 text-sm text-ink-secondary">
                        {subject?.description?.trim() || "Lecture photos, slides, and study materials."}
                    </p>
                </div>

                <Button
                    onClick={() => router.push("/dashboard/upload")}
                    aria-label="Upload photos"
                    className="h-9 w-9 shrink-0 rounded-full p-0 md:w-auto md:rounded-lg md:px-4"
                >
                    <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="hidden md:inline">Upload photos</span>
                </Button>
            </div>

            {/* Content */}
            <div className="mt-5">
                <div>
                    {/* Filter chips */}
                    {!isLoading && media.length > 0 && (
                        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                            <button
                                type="button"
                                onClick={() => setFilter("all")}
                                className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    filter === "all"
                                        ? "bg-primary text-white"
                                        : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                                }`}
                            >
                                All (<span className="font-mono tabular-nums">{media.length}</span>)
                            </button>

                            {hasBothTypes && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setFilter("photos")}
                                        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                            filter === "photos"
                                                ? "border border-primary bg-primary-soft text-primary"
                                                : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                                        }`}
                                    >
                                        Photos (<span className="font-mono tabular-nums">{counts.photos}</span>)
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
                                        Docs (<span className="font-mono tabular-nums">{counts.docs}</span>)
                                    </button>
                                </>
                            )}

                            {hasBothTypes && hasStatusChips && (
                                <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
                            )}

                            {(["processing", "failed", "pending"] as const).map((s) => {
                                if (counts[s] === 0) return null;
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
                                        {meta.label} (<span className="font-mono tabular-nums">{counts[s]}</span>)
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Loading skeleton */}
                    {isLoading && (
                        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {[...Array(10)].map((_, i) => (
                                <div key={i} className="overflow-hidden rounded-xl border border-border bg-surface">
                                    <div className="aspect-[4/3] w-full animate-pulse bg-surface-subtle" />
                                    <div className="space-y-1.5 p-3">
                                        <div className="h-3.5 w-3/4 animate-pulse rounded bg-surface-subtle" />
                                        <div className="h-3 w-1/2 animate-pulse rounded bg-surface-subtle" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Media grid */}
                    {!isLoading && filtered.length > 0 && (
                        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {filtered.map((item) => {
                                const status = getOverallStatus(item);
                                const showStatusBadge = status === "pending" || status === "processing" || status === "failed";
                                const sourceType = item.sourceType ?? inferSourceType(item.fileName, item.contentType);
                                const isDocument = sourceType !== "image";
                                const DocIcon = sourceType === "pptx" ? Presentation : FileText;
                                const totalPages = item.totalPageCount ?? 1;
                                const processedPages = item.processedPageCount ?? totalPages;
                                const friendlyTitle = getFriendlyMediaTitle(item, sourceType);
                                const hasBottomStrip = status === "failed" || (isDocument && item.truncated);

                                return (
                                    <div
                                        key={item.id}
                                        className={`group relative flex flex-col rounded-xl border border-border bg-surface transition-colors duration-150 hover:border-border-strong focus-within:border-primary/50 ${
                                            menuMediaId === item.id ? "z-30" : "z-0"
                                        }`}
                                    >
                                        {/* Primary card click target */}
                                        <button
                                            type="button"
                                            onClick={() => setPreviewMedia(item)}
                                            className={`flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                                hasBottomStrip ? "rounded-t-[11px]" : "rounded-[11px]"
                                            }`}
                                        >
                                            {/* Harmonized 4:3 media stage */}
                                            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-t-[11px] border-b border-border bg-surface-subtle">
                                                {sourceType === "pdf" ? (
                                                    <PdfThumbnail
                                                        cacheKey={item.id}
                                                        src={getMediaFileUrl(item.id, item.fileUrl, false)}
                                                    />
                                                ) : isDocument ? (
                                                    <div className="flex h-full w-full items-center justify-center bg-surface-subtle/70">
                                                        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                                                            <DocIcon className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <Image
                                                        src={item.url}
                                                        alt={friendlyTitle}
                                                        fill
                                                        unoptimized
                                                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                                    />
                                                )}

                                                {/* Top-left badges: type pill for documents + status ONLY for pending/processing/failed */}
                                                {(isDocument || showStatusBadge) && (
                                                    <div className="absolute left-2.5 top-2.5 flex max-w-[calc(100%-3.25rem)] flex-wrap items-center gap-1.5">
                                                        {isDocument && (
                                                            <Badge variant="primary" className="border border-primary/20 uppercase">
                                                                {sourceType}
                                                            </Badge>
                                                        )}
                                                        {showStatusBadge && (
                                                            <Badge
                                                                variant={STATUS_META[status].variant}
                                                                className="border border-border/60"
                                                            >
                                                                {STATUS_META[status].label}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Harmonized footer */}
                                            <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
                                                <p className="line-clamp-1 text-xs font-semibold text-ink">
                                                    {friendlyTitle}
                                                </p>
                                                <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-ink-muted">
                                                    <span>
                                                        {isDocument
                                                            ? item.truncated
                                                                ? `${processedPages}/${totalPages} pages`
                                                                : `${totalPages} ${totalPages === 1 ? "page" : "pages"}`
                                                            : relativeTime(item.createdAt)}
                                                    </span>
                                                </div>
                                            </div>
                                        </button>

                                        {/* Top-right actions: Dropdown on Desktop, BottomSheet on Mobile */}
                                        <div className="absolute right-2 top-2 z-20">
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
                                                className={`flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface/95 text-ink shadow-sm transition-opacity duration-150 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 cursor-pointer ${
                                                    menuMediaId === item.id ? "md:opacity-100" : ""
                                                }`}
                                                title="Options"
                                                aria-label={isDocument ? "Document options" : "Photo options"}
                                                aria-expanded={menuMediaId === item.id}
                                                aria-haspopup="menu"
                                            >
                                                <MoreVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                            </button>

                                            {menuMediaId === item.id && (
                                                <div
                                                    role="menu"
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="absolute right-0 top-9 z-30 w-44 rounded-xl border border-border bg-surface py-1 text-left shadow-md"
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
                                                        {isDocument ? "View details" : "View fullscreen"}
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
                                                        Move to subject
                                                    </button>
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
                                                        {isDocument ? "Download file" : "Download image"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        role="menuitem"
                                                        disabled={isDeleting[item.id]}
                                                        onClick={() => {
                                                            handleDelete(item.id, isDocument);
                                                            setMenuMediaId(null);
                                                        }}
                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft focus-visible:bg-danger-soft focus-visible:outline-none disabled:opacity-50 cursor-pointer"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                                        {isDocument ? "Delete file" : "Delete photo"}
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        {/* Error + retry bar for failed items */}
                                        {status === "failed" ? (
                                            <div
                                                onClick={(e) => e.stopPropagation()}
                                                className="flex items-center justify-between gap-2 rounded-b-[11px] border-t border-danger/25 bg-danger-soft px-3 py-2 text-danger-ink"
                                            >
                                                <span
                                                    className="min-w-0 flex-1 truncate text-[11px] font-medium"
                                                    title={item.ocrError || item.embeddingError || "Processing failed"}
                                                >
                                                    {item.ocrError || item.embeddingError || "Processing failed"}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRetry(item.id)}
                                                    disabled={isRetrying[item.id]}
                                                    className="shrink-0 rounded-md border border-danger/30 bg-surface px-2.5 py-1 text-[11px] font-semibold text-danger transition-colors hover:bg-surface/80 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30 disabled:opacity-50 cursor-pointer"
                                                >
                                                    {isRetrying[item.id] ? "…" : "Retry"}
                                                </button>
                                            </div>
                                        ) : isDocument && item.truncated ? (
                                            <div
                                                onClick={(e) => e.stopPropagation()}
                                                className="rounded-b-[11px] border-t border-warning/30 bg-warning-soft px-3 py-2 text-[11px] leading-snug text-warning"
                                            >
                                                <span>
                                                    Indexed{" "}
                                                    <span className="font-mono font-semibold tabular-nums">
                                                        {processedPages}/{totalPages}
                                                    </span>{" "}
                                                    pages —{" "}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        window.dispatchEvent(
                                                            new CustomEvent("open-upgrade-modal", {
                                                                detail: {
                                                                    quotaType: "documents",
                                                                    message: `Indexed ${processedPages}/${totalPages} pages. Upgrade to Pro to index the rest.`,
                                                                },
                                                            }),
                                                        )
                                                    }
                                                    className="font-semibold underline hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded cursor-pointer"
                                                >
                                                    Upgrade to Pro to index the rest
                                                </button>
                                            </div>
                                        ) : null}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Empty state */}
                    {!isLoading && media.length === 0 && (
                        <div className="mt-10 flex flex-col items-center justify-center rounded-xl border border-border bg-surface px-6 py-14 text-center">
                            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                                <ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                            </div>
                            <h3 className="mt-4 text-base font-semibold text-ink">No materials yet</h3>
                            <p className="mt-1 max-w-sm text-sm text-ink-secondary">
                                Upload your first lecture photo or document to study with Ask AI.
                            </p>
                            <Button
                                onClick={() => router.push("/dashboard/upload")}
                                className="mt-5"
                            >
                                <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                Upload now
                            </Button>
                        </div>
                    )}

                    {/* No filtered results */}
                    {!isLoading && media.length > 0 && filtered.length === 0 && (
                        <div className="mt-10 flex flex-col items-center justify-center rounded-xl border border-border bg-surface px-6 py-10 text-center">
                            <p className="text-sm font-medium text-ink-secondary">
                                No items match &ldquo;{filter}&rdquo;.
                            </p>
                            <Button
                                variant="outline"
                                size="sm"
                                className="mt-3"
                                onClick={() => setFilter("all")}
                            >
                                Show all items
                            </Button>
                        </div>
                    )}
                </div>
            </div>

            {/* Preview / Document Detail modal */}
            <DocumentDetailModal
                media={previewMedia}
                onClose={() => setPreviewMedia(null)}
            />

            {/* Media Action Sheet */}
            <BottomSheet
                open={!!actionMedia}
                onClose={() => setActionMedia(null)}
                title={actionMedia && (actionMedia.sourceType ?? inferSourceType(actionMedia.fileName, actionMedia.contentType)) !== "image" ? "Document Actions" : "Photo Actions"}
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
                                {isActionDoc ? "View details" : "View fullscreen"}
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
                                Move to subject
                            </button>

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
                                {isActionDoc ? "Download file" : "Download image"}
                            </button>

                            <button
                                type="button"
                                disabled={isDeleting[actionMedia.id]}
                                onClick={() => {
                                    handleDelete(actionMedia.id, isActionDoc);
                                    setActionMedia(null);
                                }}
                                className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-[15px] font-medium text-danger transition-colors hover:bg-danger-soft disabled:opacity-50 cursor-pointer"
                            >
                                <Trash2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                                {isActionDoc ? "Delete file" : "Delete photo"}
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
                    moveMedia && (moveMedia.sourceType ?? inferSourceType(moveMedia.fileName, moveMedia.contentType)) !== "image"
                        ? "Move document to subject"
                        : "Move photo to subject"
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
                            <span className="min-w-0 flex-1 truncate">Move to Unsorted</span>
                        </button>
                    </div>
                )}
            </BottomSheet>
        </div>
    );
}
