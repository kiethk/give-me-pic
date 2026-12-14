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
    const sourceType = citation.sourceType ?? inferSourceType(citation.fileName, null);
    const isDocument = sourceType !== "image";
    const isPdf = sourceType === "pdf";

    const [blocks, setBlocks] = useState<MediaBlock[]>([]);
    const [isLoadingBlocks, setIsLoadingBlocks] = useState(isDocument && !isPdf);

    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") onClose();
        }
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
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
    const headerTitle = isDocument ? citation.fileName : "Source photo";

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 md:p-6 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={headerTitle}
            onClick={onClose}
        >
            <div
                className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {isDocument ? (
                            <DocIcon className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                            <ImageIcon className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        <p className="truncate text-sm font-semibold text-ink">
                            {headerTitle}
                        </p>
                        {isDocument && (
                            <Badge variant="primary" className="shrink-0 uppercase">
                                {sourceType}
                            </Badge>
                        )}
                        {citation.pageNumber != null && (
                            <Badge variant="neutral" className="shrink-0 font-mono tabular-nums">
                                Page {citation.pageNumber}
                            </Badge>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close source preview"
                        className="rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
                    >
                        <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                </div>

                {/* Body */}
                {!isDocument ? (
                    <div className="flex-1 min-h-0 overflow-y-auto bg-canvas/50 p-4">
                        <ImageZoomViewer
                            src={citation.imageUrl}
                            alt="Source photo"
                            bbox={citation.bbox}
                        />
                    </div>
                ) : isPdf ? (
                    <div className="flex flex-1 min-h-0 flex-col gap-3 overflow-y-auto bg-canvas/50 p-4 md:p-5">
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
                                    alt={`${citation.fileName} figure preview`}
                                    className="h-16 w-24 shrink-0 rounded-lg border border-border bg-surface-subtle object-contain p-1"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold text-ink">Cited figure preview</p>
                                    {citation.pageNumber != null && (
                                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                                            Page {citation.pageNumber}
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                            <a
                                href={downloadFileUrl}
                                download={citation.fileName}
                                className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-hover"
                            >
                                <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>Download</span>
                            </a>
                            <a
                                href={openFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                            >
                                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>Open source file</span>
                            </a>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-1 min-h-0 flex-col gap-4 overflow-y-auto bg-canvas/50 p-5">
                        {citation.croppedImageUrl && (
                            <div className="overflow-hidden rounded-xl border border-border bg-surface">
                                <div className="flex items-center justify-between border-b border-border px-3.5 py-2">
                                    <span className="text-xs font-semibold text-ink-secondary">
                                        Cited figure preview
                                    </span>
                                    {citation.pageNumber != null && (
                                        <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                                            Page {citation.pageNumber}
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center justify-center bg-surface-subtle p-3">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={citation.croppedImageUrl}
                                        alt={`${citation.fileName} figure preview`}
                                        className="max-h-60 max-w-full rounded-lg object-contain"
                                    />
                                </div>
                            </div>
                        )}

                        <div className="rounded-xl border border-border bg-surface p-4">
                            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                Referenced snippet
                            </p>
                            {isLoadingBlocks ? (
                                <div className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                                    <span>Loading excerpt…</span>
                                </div>
                            ) : matchedBlock?.contentMarkdown ? (
                                <div className="prose prose-sm mt-2 max-w-none text-sm text-ink leading-relaxed prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink">
                                    <ReactMarkdown
                                        remarkPlugins={[remarkGfm, remarkMath]}
                                        rehypePlugins={[rehypeKatex]}
                                    >
                                        {matchedBlock.contentMarkdown}
                                    </ReactMarkdown>
                                </div>
                            ) : (
                                <p className="mt-2 text-sm text-ink-secondary">
                                    Referenced from <span className="font-medium text-ink">{citation.fileName}</span>
                                    {citation.pageNumber != null ? ` (Page ${citation.pageNumber})` : ""}.
                                </p>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                            <a
                                href={downloadFileUrl}
                                download={citation.fileName}
                                className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-hover"
                            >
                                <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>Download</span>
                            </a>
                            <a
                                href={openFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                            >
                                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>Open source file</span>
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
    return <CitationPreviewContent key={citation.chunkId} citation={citation} onClose={onClose} />;
}
