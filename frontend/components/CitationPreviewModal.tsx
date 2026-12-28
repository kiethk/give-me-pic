"use client";

import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
    Download,
    ExternalLink,
    FileText,
    ImageIcon,
    Loader2,
    Presentation,
    X,
} from "lucide-react";
import {
    ChatCitation,
    getMediaBlocks,
    getMediaFileUrl,
    inferSourceType,
    MediaBlock,
} from "@/lib/api-client";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/components/I18nProvider";
import { ImageZoomViewer } from "@/components/preview/ImageZoomViewer";
import { PdfCanvasViewer } from "@/components/preview/PdfCanvasViewer";

interface CitationPreviewModalProps {
    citation: ChatCitation | null;
    onClose: () => void;
}

function CitationPreviewContent({
    citation,
    onClose,
}: {
    citation: ChatCitation;
    onClose: () => void;
}) {
    const { t } = useI18n();
    const sourceType = citation.sourceType ?? inferSourceType(citation.fileName, null);
    const isDocument = sourceType !== "image";
    const isPdf = sourceType === "pdf";

    const [blocks, setBlocks] = useState<MediaBlock[]>([]);
    const [isLoadingBlocks, setIsLoadingBlocks] = useState(isDocument && !isPdf);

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

    useEffect(() => {
        if (!isDocument || isPdf) return;
        let cancelled = false;

        getMediaBlocks(citation.mediaId)
            .then((result) => {
                if (!cancelled) {
                    setBlocks(result);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setBlocks([]);
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setIsLoadingBlocks(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [citation.mediaId, isDocument, isPdf]);

    const matchedBlock = useMemo(() => {
        if (blocks.length === 0) return null;
        if (citation.blockId) {
            const byId = blocks.find((b) => b.id === citation.blockId);
            if (byId) return byId;
        }
        if (citation.pageNumber != null) {
            return blocks.find((b) => b.pageNumber === citation.pageNumber) ?? null;
        }
        return blocks[0] ?? null;
    }, [blocks, citation.blockId, citation.pageNumber]);

    const openFileUrl = getMediaFileUrl(citation.mediaId, null, false);
    const downloadFileUrl = getMediaFileUrl(citation.mediaId, null, true);
    const DocIcon = sourceType === "pptx" ? Presentation : FileText;
    const headerTitle = isDocument ? citation.fileName : t("chat.sourcePhoto");

    const HeaderIcon = isDocument ? DocIcon : ImageIcon;

    return (
        <div
            className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-ink/40 p-0 md:p-6 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={headerTitle}
            onClick={onClose}
        >
            <div
                className="flex h-[92dvh] md:h-auto md:max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl md:rounded-2xl border border-border bg-surface shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex min-h-[60px] items-center justify-between gap-3 border-b border-border bg-surface px-4 md:px-5 py-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary-soft text-primary">
                            <HeaderIcon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-ink">
                                {headerTitle}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                <Badge variant="primary" className="uppercase">
                                    {isDocument ? sourceType : t("chat.photoLabel")}
                                </Badge>
                                {citation.pageNumber != null && (
                                    <Badge variant="neutral" className="font-mono tabular-nums">
                                        {t("chat.pageBadge", { page: citation.pageNumber })}
                                    </Badge>
                                )}
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label={t("chat.closeSourcePreviewAria")}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                    >
                        <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    </button>
                </div>

                {/* Body */}
                {!isDocument ? (
                    <div className="flex-1 min-h-0 overflow-y-auto bg-canvas/50 p-4 md:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                        <ImageZoomViewer
                            src={citation.imageUrl}
                            alt={t("chat.sourcePhoto")}
                            bbox={citation.bbox}
                        />
                    </div>
                ) : isPdf ? (
                    <div className="flex flex-1 min-h-0 flex-col gap-3 overflow-y-auto bg-canvas/50 p-4 md:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                        <PdfCanvasViewer
                            src={openFileUrl}
                            initialPage={citation.pageNumber ?? 1}
                            highlightPage={citation.pageNumber ?? 1}
                            highlightBbox={citation.bbox}
                        />

                        {citation.croppedImageUrl && (
                            <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={citation.croppedImageUrl}
                                    alt={t("chat.figurePreviewAlt", { name: citation.fileName })}
                                    className="h-16 w-24 shrink-0 rounded-lg border border-border bg-surface-subtle object-contain p-1"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold text-ink">{t("chat.citedFigurePreview")}</p>
                                    {citation.pageNumber != null && (
                                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                                            {t("chat.pageBadge", { page: citation.pageNumber })}
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                            <a
                                href={downloadFileUrl}
                                download={citation.fileName}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>{t("media.previewDownload")}</span>
                            </a>
                            <a
                                href={openFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>{t("chat.openSourceFile")}</span>
                            </a>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-1 min-h-0 flex-col gap-4 overflow-y-auto bg-canvas/50 p-4 md:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                        {citation.croppedImageUrl && (
                            <div className="overflow-hidden rounded-xl border border-border bg-surface">
                                <div className="flex items-center justify-between border-b border-border px-3.5 py-2">
                                    <span className="text-xs font-semibold text-ink-secondary">
                                        {t("chat.citedFigurePreview")}
                                    </span>
                                    {citation.pageNumber != null && (
                                        <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                                            {t("chat.pageBadge", { page: citation.pageNumber })}
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center justify-center bg-surface-subtle p-3">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={citation.croppedImageUrl}
                                        alt={t("chat.figurePreviewAlt", { name: citation.fileName })}
                                        className="max-h-60 max-w-full rounded-lg object-contain"
                                    />
                                </div>
                            </div>
                        )}

                        <div className="rounded-xl border border-border bg-surface p-4">
                            <p className="text-xs font-semibold text-ink-secondary">
                                {t("chat.referencedSnippet")}
                            </p>
                            {isLoadingBlocks ? (
                                <div className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                                    <span>{t("chat.loadingExcerpt")}</span>
                                </div>
                            ) : matchedBlock?.contentMarkdown ? (
                                <div className="prose prose-sm mt-2 max-w-none text-sm text-ink leading-relaxed prose-headings:font-semibold prose-headings:text-ink prose-strong:text-ink prose-code:text-ink prose-a:text-primary prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink">
                                    <ReactMarkdown
                                        remarkPlugins={[remarkGfm, remarkMath]}
                                        rehypePlugins={[rehypeKatex]}
                                    >
                                        {matchedBlock.contentMarkdown}
                                    </ReactMarkdown>
                                </div>
                            ) : (
                                <p className="mt-2 text-sm text-ink-secondary">
                                    {citation.pageNumber != null
                                        ? t("chat.referencedFromWithPage", {
                                              name: citation.fileName,
                                              page: citation.pageNumber,
                                          })
                                        : t("chat.referencedFrom", { name: citation.fileName })}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                            <a
                                href={downloadFileUrl}
                                download={citation.fileName}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>{t("media.previewDownload")}</span>
                            </a>
                            <a
                                href={openFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>{t("chat.openSourceFile")}</span>
                            </a>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export function CitationPreviewModal({ citation, onClose }: CitationPreviewModalProps) {
    if (!citation) return null;
    const citationKey =
        citation.chunkId ?? citation.blockId ?? `${citation.mediaId}:${citation.pageNumber ?? 0}`;
    return <CitationPreviewContent key={citationKey} citation={citation} onClose={onClose} />;
}
