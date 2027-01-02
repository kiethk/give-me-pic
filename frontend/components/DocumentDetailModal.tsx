"use client";

import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
    AlertTriangle,
    Download,
    ExternalLink,
    FileText,
    FolderInput,
    Image as ImageIcon,
    Loader2,
    Presentation,
    RotateCw,
    Sparkles,
    Trash2,
    X,
} from "lucide-react";
import {
    getMediaBlocks,
    getMediaFileUrl,
    inferSourceType,
    MediaBlock,
    MediaItem,
    MediaSourceType,
} from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import type { TranslateFn } from "@/lib/i18n";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DocxPreview } from "@/components/preview/DocxPreview";
import { ImageZoomViewer } from "@/components/preview/ImageZoomViewer";
import { PdfCanvasViewer } from "@/components/preview/PdfCanvasViewer";
import { PptxSlideDeck } from "@/components/preview/PptxSlideDeck";

export interface DocumentDetailModalProps {
    media?: MediaItem | null;
    localFile?: File | null;
    onClose: () => void;
    onRetry?: (mediaId: string) => Promise<void> | void;
    isRetrying?: boolean;
    onMove?: (media: MediaItem) => void;
    onDelete?: (media: MediaItem) => void;
}

type DetailTab = "preview" | "markdown" | "figures";

function formatFileSize(bytes: number): string {
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getDisplayTitle(
    media: MediaItem | null | undefined,
    localFile: File | null | undefined,
    sourceType: MediaSourceType,
    t: TranslateFn,
): string {
    if (media) {
        const caption = media.caption?.trim();
        if (caption) return caption;
        return sourceType === "image" ? t("media.lecturePhoto") : media.fileName;
    }
    if (localFile) {
        return sourceType === "image" ? t("media.stagedPhoto") : localFile.name;
    }
    return t("media.previewFallbackTitle");
}

function DocumentDetailContent({
    media,
    localFile,
    onClose,
    onRetry,
    isRetrying = false,
    onMove,
    onDelete,
}: {
    media?: MediaItem | null;
    localFile?: File | null;
    onClose: () => void;
    onRetry?: (mediaId: string) => Promise<void> | void;
    isRetrying?: boolean;
    onMove?: (media: MediaItem) => void;
    onDelete?: (media: MediaItem) => void;
}) {
    const { t } = useI18n();
    const sourceType: MediaSourceType = media
        ? (media.sourceType ?? inferSourceType(media.fileName, media.contentType))
        : localFile
        ? inferSourceType(localFile.name, localFile.type)
        : "image";
    const isDocument = sourceType !== "image";
    const isLocal = Boolean(localFile && !media);

    const [activeTab, setActiveTab] = useState<DetailTab>("preview");
    const [blocks, setBlocks] = useState<MediaBlock[]>([]);
    const [hasFetchedBlocks, setHasFetchedBlocks] = useState(false);
    const [isLoadingBlocks, setIsLoadingBlocks] = useState(false);
    const [blocksError, setBlocksError] = useState<{ message?: string } | null>(null);
    const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);

    useEffect(() => {
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        function handleKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") onClose();
        }
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.body.style.overflow = prevOverflow;
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [onClose]);

    // Object URL for local staged image preview with cleanup
    useEffect(() => {
        if (!localFile || sourceType !== "image") return;
        const url = URL.createObjectURL(localFile);
        const frame = requestAnimationFrame(() => setLocalImageUrl(url));
        return () => {
            cancelAnimationFrame(frame);
            URL.revokeObjectURL(url);
        };
    }, [localFile, sourceType]);

    // Load blocks eagerly for uploaded PPTX (needed for slide deck) or lazily when switching to Extracted Text / Figures
    const needsBlocks =
        Boolean(media) &&
        !isLocal &&
        ((sourceType === "pptx" && activeTab === "preview") ||
            activeTab === "markdown" ||
            activeTab === "figures");

    useEffect(() => {
        if (!media || !needsBlocks || hasFetchedBlocks) return;
        let cancelled = false;
        const frame = requestAnimationFrame(() => {
            if (!cancelled) {
                setIsLoadingBlocks(true);
                setBlocksError(null);
            }
        });

        getMediaBlocks(media.id)
            .then((result) => {
                if (!cancelled) {
                    setBlocks(result);
                    setHasFetchedBlocks(true);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setBlocksError({
                        message: err instanceof Error && err.message ? err.message : undefined,
                    });
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setIsLoadingBlocks(false);
                }
            });

        return () => {
            cancelled = true;
            cancelAnimationFrame(frame);
        };
    }, [media, needsBlocks, hasFetchedBlocks]);

    const figureBlocks = useMemo(
        () => blocks.filter((b) => b.blockType === "figure" || Boolean(b.croppedImageUrl)),
        [blocks],
    );

    const assembledMarkdown = useMemo(() => {
        if (blocks.length === 0) return "";
        const sections: string[] = [];
        let lastPage = -1;
        for (const block of blocks) {
            const md = block.contentMarkdown?.trim();
            if (!md) continue;
            if (block.pageNumber !== lastPage) {
                if (lastPage !== -1) {
                    sections.push(`\n---\n\n*${t("media.previewMarkdownPageDivider", { page: block.pageNumber })}*\n`);
                }
                lastPage = block.pageNumber;
            }
            sections.push(md);
        }
        return sections.join("\n\n");
    }, [blocks, t]);

    const displayTitle = getDisplayTitle(media, localFile, sourceType, t);
    const visibleTitle = isDocument
        ? (media ? (media.caption?.trim() || media.fileName) : (localFile?.name ?? null))
        : (media?.caption?.trim() || null);
    const totalPages = media?.totalPageCount ?? 1;
    const processedPages = media?.processedPageCount ?? totalPages;
    const fileSizeBytes = media?.sizeBytes ?? localFile?.size ?? 0;

    const openUrl = media ? getMediaFileUrl(media.id, media.fileUrl, false) : null;
    const downloadUrl = media ? getMediaFileUrl(media.id, media.fileUrl, true) : null;
    const HeaderIcon =
        sourceType === "pptx" ? Presentation : isDocument ? FileText : ImageIcon;

    return (
        <div
            className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-ink/40 p-0 md:p-6 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={displayTitle}
            onClick={onClose}
        >
            <div
                className="flex h-[92dvh] md:h-auto md:max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl md:rounded-2xl border border-border bg-surface shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex min-h-[60px] flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 md:px-5 py-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary-soft text-primary">
                            <HeaderIcon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                            {visibleTitle && (
                                <p className="truncate text-sm font-semibold text-ink">
                                    {visibleTitle}
                                </p>
                            )}
                            <div className={`${visibleTitle ? "mt-0.5 " : ""}flex flex-wrap items-center gap-1.5`}>
                                <Badge variant="primary" className="uppercase">
                                    {sourceType}
                                </Badge>
                                {media && isDocument && (
                                    <Badge variant="neutral" className="font-mono tabular-nums">
                                        {media.truncated
                                            ? t("media.pagesProgress", { processed: processedPages, total: totalPages })
                                            : t("media.pageCount", { count: totalPages })}
                                    </Badge>
                                )}
                                {fileSizeBytes > 0 && (
                                    <Badge variant="neutral" className="font-mono tabular-nums">
                                        {formatFileSize(fileSizeBytes)}
                                    </Badge>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        {media && !isLocal && onMove && (
                            <button
                                type="button"
                                onClick={() => onMove(media)}
                                title={t("subjects.moveToSubject")}
                                aria-label={t("subjects.moveToSubject")}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                            >
                                <FolderInput className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                        )}
                        {media && !isLocal && !isDocument && downloadUrl && (
                            <a
                                href={downloadUrl}
                                download={media.fileName}
                                title={t("media.downloadImage")}
                                aria-label={t("media.downloadImage")}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </a>
                        )}
                        {media && !isLocal && onDelete && (
                            <button
                                type="button"
                                onClick={() => onDelete(media)}
                                title={isDocument ? t("media.deleteFile") : t("media.deletePhoto")}
                                aria-label={isDocument ? t("media.deleteFile") : t("media.deletePhoto")}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30 cursor-pointer"
                            >
                                <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                        )}
                        {media && openUrl && downloadUrl && isDocument && (
                            <>
                                <a
                                    href={openUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                >
                                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    <span className="hidden sm:inline">{t("common.open")}</span>
                                </a>
                                <a
                                    href={downloadUrl}
                                    download={media.fileName}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                >
                                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    <span className="hidden sm:inline">{t("media.previewDownload")}</span>
                                </a>
                            </>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label={t("media.previewCloseAria")}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                        >
                            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                        </button>
                    </div>
                </div>

                {/* Notices */}
                {media?.truncated && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/25 bg-warning-soft px-5 py-2.5 text-xs text-warning">
                        <div className="flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                                {t("media.indexedPagesPrefix", { processed: processedPages, total: totalPages })}{" "}
                                {t("media.indexedPagesUpgradeCta")}
                            </span>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            onClick={() =>
                                window.dispatchEvent(
                                    new CustomEvent("open-upgrade-modal", {
                                        detail: {
                                            quotaType: "documents",
                                            message: t("media.indexedPagesProLimitMessage", {
                                                processed: processedPages,
                                                total: totalPages,
                                            }),
                                        },
                                    }),
                                )
                            }
                        >
                            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            {t("nav.upgradePro")}
                        </Button>
                    </div>
                )}

                {media && (media.ocrStatus === "failed" || media.embeddingStatus === "failed") && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-danger/25 bg-danger-soft px-5 py-2.5 text-xs text-danger-ink">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span className="truncate" title={media.ocrError || media.embeddingError || t("media.ocrFailedBody")}>
                                {media.ocrError || media.embeddingError || t("media.ocrFailedBody")}
                            </span>
                        </div>
                        {onRetry && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isRetrying}
                                onClick={() => void onRetry(media.id)}
                                className="shrink-0 border-danger/30 bg-surface text-danger hover:bg-surface/80"
                            >
                                <RotateCw
                                    className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                                {isRetrying ? t("media.retryingOcr") : t("media.retryOcr")}
                            </Button>
                        )}
                    </div>
                )}

                {media && Boolean(media.ocrWarning?.trim()) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/20 bg-warning-soft/60 px-5 py-2 text-xs text-warning">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>{media.ocrWarning}</span>
                        </div>
                        {onRetry && media.ocrStatus !== "failed" && media.embeddingStatus !== "failed" && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isRetrying}
                                onClick={() => void onRetry(media.id)}
                                className="shrink-0"
                            >
                                <RotateCw
                                    className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                                {isRetrying ? t("media.retryingOcr") : t("media.retryOcr")}
                            </Button>
                        )}
                    </div>
                )}

                {/* Tabs (hidden only when viewing a local staged file before upload) */}
                {!isLocal && (
                    <div
                        aria-label={t("media.previewTabsAria")}
                        className="flex items-center gap-1 border-b border-border bg-canvas px-4 md:px-5 pt-1.5"
                    >
                        <button
                            type="button"
                            aria-pressed={activeTab === "preview"}
                            onClick={() => setActiveTab("preview")}
                            className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                activeTab === "preview"
                                    ? "border-primary text-primary"
                                    : "border-transparent text-ink-secondary hover:text-ink"
                            }`}
                        >
                            {t("media.previewTabPreview")}
                        </button>
                        <button
                            type="button"
                            aria-pressed={activeTab === "markdown"}
                            onClick={() => setActiveTab("markdown")}
                            className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                activeTab === "markdown"
                                    ? "border-primary text-primary"
                                    : "border-transparent text-ink-secondary hover:text-ink"
                            }`}
                        >
                            {t("media.previewTabExtractedText")}
                        </button>
                        {isDocument && (
                            <button
                                type="button"
                                aria-pressed={activeTab === "figures"}
                                onClick={() => setActiveTab("figures")}
                                className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    activeTab === "figures"
                                        ? "border-primary text-primary"
                                        : "border-transparent text-ink-secondary hover:text-ink"
                                }`}
                            >
                                <span>{t("media.previewTabFigures")}</span>
                                <span className="rounded-full bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                                    {figureBlocks.length}
                                </span>
                            </button>
                        )}
                    </div>
                )}

                {/* Body */}
                <div className="flex-1 min-h-0 overflow-y-auto bg-canvas/50 p-4 md:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                    {activeTab === "preview" ? (
                        sourceType === "image" ? (
                            isLocal ? (
                                localImageUrl ? (
                                    <ImageZoomViewer src={localImageUrl} alt={displayTitle} />
                                ) : (
                                    <div className="flex items-center justify-center py-12">
                                        <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                                    </div>
                                )
                            ) : (
                                media && <ImageZoomViewer src={media.url} alt={displayTitle} />
                            )
                        ) : sourceType === "pdf" ? (
                            <PdfCanvasViewer
                                src={isLocal && localFile ? localFile : openUrl || ""}
                                initialPage={1}
                            />
                        ) : sourceType === "docx" ? (
                            <DocxPreview src={isLocal && localFile ? localFile : openUrl || ""} />
                        ) : (
                            <PptxSlideDeck
                                file={isLocal ? localFile : undefined}
                                blocks={!isLocal ? blocks : undefined}
                                isLoading={!isLocal && isLoadingBlocks}
                            />
                        )
                    ) : isLoadingBlocks ? (
                        <div className="flex flex-col items-center justify-center py-12 text-ink-muted">
                            <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                            <p className="mt-2 text-xs">{t("media.previewLoadingContent")}</p>
                        </div>
                    ) : blocksError ? (
                        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger-ink">
                            {blocksError.message ?? t("media.previewBlocksLoadFailed")}
                        </div>
                    ) : activeTab === "markdown" ? (
                        assembledMarkdown ? (
                            <div className="prose prose-sm max-w-none rounded-xl border border-border bg-surface p-5 text-ink leading-relaxed prose-headings:font-semibold prose-headings:text-ink prose-strong:text-ink prose-code:text-ink prose-a:text-primary prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink">
                                <ReactMarkdown
                                    remarkPlugins={[remarkGfm, remarkMath]}
                                    rehypePlugins={[rehypeKatex]}
                                >
                                    {assembledMarkdown}
                                </ReactMarkdown>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 text-center">
                                <FileText className="h-8 w-8 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                <p className="mt-2 text-sm font-medium text-ink">
                                    {media?.ocrStatus === "completed"
                                        ? t("media.previewNoTextBlocks")
                                        : t("media.previewStillExtracting")}
                                </p>
                            </div>
                        )
                    ) : figureBlocks.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 text-center">
                            <ImageIcon className="h-8 w-8 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                            <p className="mt-2 text-sm font-medium text-ink">
                                {t("media.previewNoFigures")}
                            </p>
                        </div>
                    ) : (
                        <div className="grid gap-4 sm:grid-cols-2">
                            {figureBlocks.map((fig) => (
                                <div
                                    key={fig.id}
                                    className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface"
                                >
                                    {fig.croppedImageUrl && (
                                        <div className="flex items-center justify-center border-b border-border bg-surface-subtle p-3">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={fig.croppedImageUrl}
                                                alt={t("media.previewFigureOnPageAlt", { page: fig.pageNumber })}
                                                className="max-h-48 w-full rounded-lg object-contain"
                                            />
                                        </div>
                                    )}
                                    <div className="flex flex-1 flex-col gap-2 p-3.5">
                                        <div className="flex items-center justify-between">
                                            <Badge variant="primary" className="font-mono tabular-nums">
                                                {t("media.previewPageLabel", { page: fig.pageNumber })}
                                            </Badge>
                                            <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                                                {fig.ocrEngine}
                                            </span>
                                        </div>
                                        {fig.contentMarkdown && (
                                            <div className="prose prose-xs max-w-none text-xs text-ink-secondary leading-relaxed">
                                                <ReactMarkdown
                                                    remarkPlugins={[remarkGfm, remarkMath]}
                                                    rehypePlugins={[rehypeKatex]}
                                                >
                                                    {fig.contentMarkdown}
                                                </ReactMarkdown>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export function DocumentDetailModal({ media, localFile, onClose, onRetry, isRetrying, onMove, onDelete }: DocumentDetailModalProps) {
    if (!media && !localFile) return null;
    const modalKey = media
        ? `media-${media.id}-${media.ocrStatus}-${media.embeddingStatus}-${media.ocrWarning ?? ""}`
        : `local-${localFile!.name}-${localFile!.size}-${localFile!.lastModified}`;
    return (
        <DocumentDetailContent
            key={modalKey}
            media={media}
            localFile={localFile}
            onClose={onClose}
            onRetry={onRetry}
            isRetrying={isRetrying}
            onMove={onMove}
            onDelete={onDelete}
        />
    );
}
