"use client";

import Image from "next/image";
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
    retryProcessing,
    Subject,
    updateMediaSubject,
} from "@/lib/api-client";

type StatusFilter = "all" | "pending" | "processing" | "failed";

function getOverallStatus(m: MediaItem): "pending" | "processing" | "completed" | "failed" {
    if (m.ocrStatus === "failed" || m.embeddingStatus === "failed") return "failed";
    if (m.ocrStatus === "completed" && m.embeddingStatus === "completed") return "completed";
    if (m.ocrStatus === "processing" || m.embeddingStatus === "processing") return "processing";
    return "pending";
}

const STATUS_META: Record<"pending" | "processing" | "failed", { label: string; variant: BadgeVariant; dotClass: string }> = {
    pending: { label: "Pending", variant: "neutral", dotClass: "bg-ink-muted" },
    processing: { label: "Processing", variant: "warning", dotClass: "bg-warning animate-pulse" },
    failed: { label: "Failed", variant: "danger", dotClass: "bg-danger" },
};

export default function SubjectDetailPage() {
    const { id } = useParams<{ id: string }>();
    const router = useRouter();
    const [subject, setSubject] = useState<Subject | null>(null);
    const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
    const [media, setMedia] = useState<MediaItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [filter, setFilter] = useState<StatusFilter>("all");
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

    async function handleDelete(mediaId: string) {
        if (!confirm("Delete this photo?")) return;
        setIsDeleting((p) => ({ ...p, [mediaId]: true }));
        try {
            await deleteMedia(mediaId);
            setMedia((prev) => prev.filter((m) => m.id !== mediaId));
        } finally {
            setIsDeleting((p) => ({ ...p, [mediaId]: false }));
        }
    }

    // Counts per status for filter chips
    const counts = media.reduce(
        (acc, m) => {
            acc[getOverallStatus(m)]++;
            return acc;
        },
        { pending: 0, processing: 0, completed: 0, failed: 0 } as Record<"pending" | "processing" | "completed" | "failed", number>,
    );

    const filtered = filter === "all" ? media : media.filter((m) => getOverallStatus(m) === filter);

    return (
        <div className="relative flex h-full flex-col bg-canvas">
            {/* Sticky Header */}
            <div className="sticky top-0 z-30 border-b border-border bg-surface px-4 py-3 md:px-8 md:py-4">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
                    {/* Mobile: Back button */}
                    <button
                        type="button"
                        onClick={() => router.push("/dashboard")}
                        aria-label="Back to subjects"
                        className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-surface-hover active:bg-surface-subtle md:hidden cursor-pointer"
                    >
                        <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </button>

                    {/* Mobile: Centered title */}
                    <div className="min-w-0 flex-1 px-2 text-center md:hidden">
                        {subject ? (
                            <h1 className="truncate text-base font-bold tracking-tight text-ink">
                                {subject.name}
                            </h1>
                        ) : (
                            <div className="mx-auto h-5 w-32 animate-pulse rounded bg-surface-tint" />
                        )}
                        {subject?.semester && (
                            <p className="text-[11px] text-ink-muted">Semester {subject.semester}</p>
                        )}
                    </div>

                    {/* Desktop: Breadcrumb + Title */}
                    <div className="hidden min-w-0 items-center gap-2.5 md:flex">
                        <button
                            type="button"
                            onClick={() => router.push("/dashboard")}
                            className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
                        >
                            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            Subjects
                        </button>
                        <span className="text-border-strong">/</span>
                        {subject ? (
                            <div className="flex min-w-0 items-center gap-2.5">
                                <h1 className="truncate text-xl font-bold tracking-tight text-ink">
                                    {subject.name}
                                </h1>
                                {subject.semester && (
                                    <Badge variant="primary" className="shrink-0">
                                        Semester {subject.semester}
                                    </Badge>
                                )}
                            </div>
                        ) : (
                            <div className="h-6 w-40 animate-pulse rounded bg-surface-tint" />
                        )}
                    </div>

                    {/* Mobile: + icon button */}
                    <button
                        type="button"
                        onClick={() => router.push("/dashboard/upload")}
                        aria-label="Upload"
                        className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-primary transition-colors hover:bg-primary-soft active:bg-primary-soft md:hidden cursor-pointer"
                    >
                        <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </button>

                    {/* Desktop: Upload photos Button */}
                    <Button
                        onClick={() => router.push("/dashboard/upload")}
                        className="hidden shrink-0 md:inline-flex"
                    >
                        <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        Upload photos
                    </Button>
                </div>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto px-4 py-5 md:px-8 md:py-6">
                <div className="mx-auto max-w-6xl">
                    {/* Status filter chips */}
                    {!isLoading && media.length > 0 && (
                        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 no-scrollbar md:mx-0 md:px-0">
                            <button
                                type="button"
                                onClick={() => setFilter("all")}
                                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                    filter === "all"
                                        ? "bg-primary text-white"
                                        : "border border-border bg-surface text-ink-secondary hover:bg-surface-hover"
                                }`}
                            >
                                All (<span className="font-mono tabular-nums">{media.length}</span>)
                            </button>
                            {(["processing", "failed", "pending"] as const).map((s) => {
                                if (counts[s] === 0) return null;
                                const meta = STATUS_META[s];
                                const active = filter === s;
                                return (
                                    <button
                                        key={s}
                                        type="button"
                                        onClick={() => setFilter(s)}
                                        className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                            active
                                                ? "border border-primary bg-primary-soft text-primary"
                                                : "border border-border bg-surface text-ink-secondary hover:bg-surface-hover"
                                        }`}
                                    >
                                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                                        {meta.label} (<span className="font-mono tabular-nums">{counts[s]}</span>)
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Loading skeleton */}
                    {isLoading && (
                        <div className="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {[...Array(10)].map((_, i) => (
                                <div key={i} className="aspect-square animate-pulse rounded-xl border border-border bg-surface-tint/60" />
                            ))}
                        </div>
                    )}

                    {/* Photo grid */}
                    {!isLoading && filtered.length > 0 && (
                        <div className="mt-5 grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {filtered.map((item) => {
                                const status = getOverallStatus(item);
                                const showStatusBadge = status === "pending" || status === "processing" || status === "failed";
                                const sourceType = item.sourceType ?? inferSourceType(item.fileName, item.contentType);
                                const isDocument = sourceType !== "image";
                                const DocIcon = sourceType === "pptx" ? Presentation : FileText;
                                const totalPages = item.totalPageCount ?? 1;
                                const processedPages = item.processedPageCount ?? totalPages;

                                return (
                                    <div
                                        key={item.id}
                                        onClick={() => setPreviewMedia(item)}
                                        className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border border-border transition-colors hover:border-primary/40 cursor-pointer ${
                                            isDocument
                                                ? "min-h-[210px] bg-surface"
                                                : "aspect-[4/3] sm:aspect-square bg-surface-subtle"
                                        }`}
                                    >
                                        {isDocument ? (
                                            <>
                                                {sourceType === "pdf" ? (
                                                    <div className="relative h-28 w-full overflow-hidden border-b border-border bg-surface-subtle">
                                                        <PdfThumbnail
                                                            cacheKey={item.id}
                                                            src={getMediaFileUrl(item.id, item.fileUrl, false)}
                                                        />
                                                        <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
                                                            <Badge variant="primary" className="uppercase shadow-sm">
                                                                PDF
                                                            </Badge>
                                                            {showStatusBadge && (
                                                                <Badge variant={STATUS_META[status].variant} dot className="shadow-sm">
                                                                    {STATUS_META[status].label}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-start justify-between gap-2 p-3 pb-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <Badge variant="primary" className="uppercase">
                                                                {sourceType}
                                                            </Badge>
                                                            {showStatusBadge && (
                                                                <Badge variant={STATUS_META[status].variant} dot>
                                                                    {STATUS_META[status].label}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}

                                                <div className={`flex flex-1 flex-col justify-center px-3 ${sourceType === "pdf" ? "py-2.5 text-left" : "items-center py-2 text-center"}`}>
                                                    {sourceType !== "pdf" && (
                                                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                                                            <DocIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                                                        </div>
                                                    )}
                                                    <p className={`${sourceType === "pdf" ? "" : "mt-2 "}line-clamp-2 w-full text-xs font-semibold text-ink`}>
                                                        {item.caption?.trim() || item.fileName}
                                                    </p>
                                                    <span className="mt-1 font-mono text-[11px] tabular-nums text-ink-muted">
                                                        {item.truncated
                                                            ? `${processedPages}/${totalPages} pages`
                                                            : `${totalPages} ${totalPages === 1 ? "page" : "pages"}`}
                                                    </span>
                                                </div>

                                                {item.truncated && status !== "failed" && (
                                                    <div
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="border-t border-warning/30 bg-warning-soft px-2.5 py-2 text-[11px] leading-snug text-warning"
                                                    >
                                                        <span>
                                                            Indexed{" "}
                                                            <span className="font-mono tabular-nums font-semibold">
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
                                                            className="font-semibold underline hover:text-ink cursor-pointer"
                                                        >
                                                            Upgrade to Pro to index the rest
                                                        </button>
                                                    </div>
                                                )}
                                            </>
                                        ) : (
                                            <>
                                                {/* Image */}
                                                <Image
                                                    src={item.url}
                                                    alt={item.caption || "Lecture note"}
                                                    fill
                                                    unoptimized
                                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                                />

                                                {/* Subtle hover gradient */}
                                                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/20 opacity-0 transition-opacity group-hover:opacity-100" />

                                                {/* Status badge ONLY for pending, processing, or failed */}
                                                {showStatusBadge && (
                                                    <Badge
                                                        variant={STATUS_META[status].variant}
                                                        dot
                                                        className="absolute left-2.5 top-2.5 shadow-sm backdrop-blur-md"
                                                    >
                                                        {STATUS_META[status].label}
                                                    </Badge>
                                                )}
                                            </>
                                        )}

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
                                                className="rounded-full bg-surface/90 p-1.5 text-ink shadow-sm backdrop-blur-md transition-opacity hover:bg-surface active:bg-surface md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                                                title="Options"
                                                aria-label={isDocument ? "Document options" : "Photo options"}
                                            >
                                                <MoreVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                            </button>

                                            {menuMediaId === item.id && (
                                                <div
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="absolute right-0 top-8 z-30 w-44 rounded-xl border border-border bg-surface py-1 text-left shadow-md"
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPreviewMedia(item);
                                                            setMenuMediaId(null);
                                                        }}
                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
                                                    >
                                                        <Eye className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                                        {isDocument ? "View details" : "View fullscreen"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setMoveMedia(item);
                                                            setMenuMediaId(null);
                                                        }}
                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
                                                    >
                                                        <FolderInput className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                                        Move to subject
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const targetUrl = isDocument
                                                                ? getMediaFileUrl(item.id, item.fileUrl, true)
                                                                : item.url;
                                                            window.open(targetUrl, "_blank");
                                                            setMenuMediaId(null);
                                                        }}
                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
                                                    >
                                                        <Download className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                                        {isDocument ? "Download file" : "Download image"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isDeleting[item.id]}
                                                        onClick={() => {
                                                            handleDelete(item.id);
                                                            setMenuMediaId(null);
                                                        }}
                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft disabled:opacity-50 cursor-pointer"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                                        {isDocument ? "Delete file" : "Delete photo"}
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        {/* Caption overlay for images (hidden if failed bar sits at bottom) */}
                                        {!isDocument && item.caption && status !== "failed" && (
                                            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 pt-6">
                                                <p className="truncate text-xs font-medium text-white drop-shadow-sm">
                                                    {item.caption}
                                                </p>
                                            </div>
                                        )}

                                        {/* Error + retry bar for failed items */}
                                        {status === "failed" && (
                                            <div
                                                onClick={(e) => e.stopPropagation()}
                                                className={`${
                                                    isDocument ? "" : "absolute inset-x-0 bottom-0 "
                                                }flex items-center justify-between gap-2 bg-danger/95 p-2.5 text-white backdrop-blur-sm`}
                                            >
                                                <span
                                                    className="flex-1 truncate text-[11px] font-medium"
                                                    title={item.ocrError || item.embeddingError || "Processing failed"}
                                                >
                                                    {item.ocrError || item.embeddingError || "Processing failed"}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRetry(item.id)}
                                                    disabled={isRetrying[item.id]}
                                                    className="shrink-0 rounded bg-surface px-2.5 py-1 text-[11px] font-bold text-danger transition-colors hover:bg-surface/90 active:scale-95 disabled:opacity-50 cursor-pointer"
                                                >
                                                    {isRetrying[item.id] ? "…" : "Retry"}
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Empty state */}
                    {!isLoading && media.length === 0 && (
                        <div className="mt-16 flex flex-col items-center text-center">
                            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-primary-soft text-primary">
                                <ImageIcon className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                            </div>
                            <h3 className="mt-4 text-base font-semibold text-ink">No photos yet</h3>
                            <p className="mt-1 text-sm text-ink-secondary">
                                Upload your first lecture image to get started.
                            </p>
                            <Button
                                onClick={() => router.push("/dashboard/upload")}
                                className="mt-4"
                            >
                                Upload now
                            </Button>
                        </div>
                    )}

                    {/* No filtered results */}
                    {!isLoading && media.length > 0 && filtered.length === 0 && (
                        <div className="mt-16 text-center text-sm text-ink-muted">
                            No photos with status &ldquo;{filter}&rdquo;.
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
                                    handleDelete(actionMedia.id);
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
                title="Move photo to subject"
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
                                    <span
                                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                                        style={{ backgroundColor: target.colorHex || "#0050cb" }}
                                    />
                                    <span className="min-w-0 flex-1 truncate">{target.name}</span>
                                </button>
                            ))}
                        <button
                            type="button"
                            disabled={isMoving}
                            onClick={() => void handleMoveToSubject(moveMedia.id, null)}
                            className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                        >
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-border-strong" />
                            <span className="min-w-0 flex-1 truncate">Move to Unsorted</span>
                        </button>
                    </div>
                )}
            </BottomSheet>
        </div>
    );
}
