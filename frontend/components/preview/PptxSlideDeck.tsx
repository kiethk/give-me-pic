"use client";

import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { ChevronLeft, ChevronRight, Loader2, Presentation } from "lucide-react";
import type { MediaBlock } from "@/lib/api-client";
import { Badge } from "@/components/ui/Badge";

const MAX_PPTX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const MAX_PPTX_ENTRIES = 1000;

interface ParsedLocalSlide {
    slideNumber: number;
    paragraphs: string[];
}

export interface PptxSlideDeckProps {
    blocks?: MediaBlock[];
    file?: File | null;
    isLoading?: boolean;
    className?: string;
}

function extractSlideParagraphsFromXml(xmlText: string): string[] {
    const doc = new DOMParser().parseFromString(xmlText, "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) {
        return [];
    }

    const paragraphs: string[] = [];
    const pNodes = Array.from(doc.getElementsByTagName("*")).filter(
        (el) => el.localName === "p",
    );

    for (const p of pNodes) {
        const tNodes = Array.from(p.getElementsByTagName("*")).filter(
            (el) => el.localName === "t",
        );
        const line = tNodes
            .map((t) => t.textContent ?? "")
            .join("")
            .trim();
        if (line) {
            paragraphs.push(line);
        }
    }

    if (paragraphs.length === 0) {
        const allTextNodes = Array.from(doc.getElementsByTagName("*")).filter(
            (el) => el.localName === "t",
        );
        const combined = allTextNodes
            .map((t) => t.textContent ?? "")
            .join(" ")
            .trim();
        if (combined) {
            paragraphs.push(combined);
        }
    }

    return paragraphs;
}

function PptxSlideDeckInner({
    blocks,
    file,
    isLoading = false,
    className = "",
}: PptxSlideDeckProps) {
    const [activeIndex, setActiveIndex] = useState(0);
    const [localSlides, setLocalSlides] = useState<ParsedLocalSlide[]>([]);
    const [isParsingLocal, setIsParsingLocal] = useState(Boolean(file));
    const [localError, setLocalError] = useState<string | null>(null);

    useEffect(() => {
        if (!file) return;

        let cancelled = false;

        async function parseLocalPptx(targetFile: File) {

            try {
                const JSZip = (await import("jszip")).default;
                const zip = await JSZip.loadAsync(await targetFile.arrayBuffer());
                if (cancelled) return;

                const entries = Object.values(zip.files);
                if (entries.length > MAX_PPTX_ENTRIES) {
                    throw new Error("Presentation archive exceeds maximum entry limit.");
                }

                let totalUncompressed = 0;
                for (const entry of entries) {
                    if (
                        entry.name.includes("..") ||
                        entry.name.startsWith("/") ||
                        entry.name.startsWith("\\")
                    ) {
                        throw new Error("Unsafe file path inside presentation archive.");
                    }
                    const declaredSize = (entry as unknown as { _data?: { uncompressedSize?: number } })
                        ._data?.uncompressedSize;
                    if (typeof declaredSize === "number" && declaredSize > 0) {
                        totalUncompressed += declaredSize;
                        if (totalUncompressed > MAX_PPTX_UNCOMPRESSED_BYTES) {
                            throw new Error("Presentation exceeds 100 MB uncompressed size limit.");
                        }
                    }
                }

                const slideMatches = entries
                    .map((entry) => {
                        const match = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(entry.name);
                        return match ? { entry, slideNumber: Number(match[1]) } : null;
                    })
                    .filter((item): item is { entry: (typeof entries)[number]; slideNumber: number } => item !== null)
                    .sort((a, b) => a.slideNumber - b.slideNumber);

                const parsed: ParsedLocalSlide[] = [];
                let readBytes = 0;

                for (const { entry, slideNumber } of slideMatches) {
                    const xmlText = await entry.async("string");
                    readBytes += xmlText.length * 2;
                    if (readBytes > MAX_PPTX_UNCOMPRESSED_BYTES) {
                        throw new Error("Presentation exceeds 100 MB uncompressed size limit.");
                    }
                    if (cancelled) return;
                    parsed.push({
                        slideNumber,
                        paragraphs: extractSlideParagraphsFromXml(xmlText),
                    });
                }

                if (!cancelled) {
                    setLocalSlides(parsed);
                }
            } catch (err) {
                if (!cancelled) {
                    setLocalError(
                        err instanceof Error ? err.message : "Could not read PPTX slides.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setIsParsingLocal(false);
                }
            }
        }

        void parseLocalPptx(file);

        return () => {
            cancelled = true;
        };
    }, [file]);

    const uploadedSlides = useMemo(() => {
        if (!blocks || blocks.length === 0) return [];
        const byPage = new Map<number, MediaBlock[]>();
        for (const block of blocks) {
            const existing = byPage.get(block.pageNumber) ?? [];
            existing.push(block);
            byPage.set(block.pageNumber, existing);
        }
        return Array.from(byPage.entries())
            .sort(([a], [b]) => a - b)
            .map(([pageNumber, pageBlocks]) => ({
                slideNumber: pageNumber,
                blocks: [...pageBlocks].sort((a, b) => a.blockIndex - b.blockIndex),
            }));
    }, [blocks]);

    const isLocalMode = Boolean(file);
    const totalSlides = isLocalMode ? localSlides.length : uploadedSlides.length;
    const safeIndex = totalSlides > 0 ? Math.min(activeIndex, totalSlides - 1) : 0;

    if (isLoading || isParsingLocal) {
        return (
            <div className={`flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-16 text-ink-muted ${className}`}>
                <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                <p className="mt-2 text-xs">Loading slides…</p>
            </div>
        );
    }

    if (localError) {
        return (
            <div className={`flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 px-4 text-center ${className}`}>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <Presentation className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-ink">Unable to preview presentation</p>
                <p className="mt-1 max-w-sm text-xs text-ink-muted">{localError}</p>
            </div>
        );
    }

    if (totalSlides === 0) {
        return (
            <div className={`flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 text-center ${className}`}>
                <Presentation className="h-7 w-7 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                <p className="mt-2 text-sm text-ink-secondary">No slides available to preview yet.</p>
            </div>
        );
    }

    const activeUploaded = !isLocalMode ? uploadedSlides[safeIndex] : null;
    const activeLocal = isLocalMode ? localSlides[safeIndex] : null;

    return (
        <div className={`flex flex-col gap-3 ${className}`}>
            {/* Slide navigation header */}
            <div className="flex items-center justify-between rounded-xl border border-border bg-canvas px-3 py-2">
                <span className="text-xs font-medium text-ink-muted">Slides</span>
                <div
                    role="group"
                    aria-label="Slide navigation"
                    className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5"
                >
                    <button
                        type="button"
                        onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                        disabled={safeIndex === 0}
                        aria-label="Previous slide"
                        title="Previous slide"
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <span className="px-2 font-mono text-xs font-medium tabular-nums text-ink">
                        Slide {safeIndex + 1} / {totalSlides}
                    </span>
                    <button
                        type="button"
                        onClick={() => setActiveIndex((i) => Math.min(totalSlides - 1, i + 1))}
                        disabled={safeIndex >= totalSlides - 1}
                        aria-label="Next slide"
                        title="Next slide"
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                        <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                </div>
            </div>

            {/* 16:9 Slide Card */}
            <div className="aspect-video w-full overflow-y-auto rounded-xl border border-border bg-surface p-5 md:p-6">
                <div className="mb-3 flex items-center justify-between">
                    <Badge variant="primary" className="font-mono tabular-nums">
                        Slide {isLocalMode ? activeLocal?.slideNumber : activeUploaded?.slideNumber}
                    </Badge>
                </div>

                {isLocalMode && activeLocal ? (
                    activeLocal.paragraphs.length > 0 ? (
                        <div className="space-y-2.5 text-sm text-ink leading-relaxed">
                            {activeLocal.paragraphs.map((line, i) => (
                                <p key={i} className={i === 0 ? "text-base font-semibold text-ink" : "text-ink-secondary"}>
                                    {line}
                                </p>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs text-ink-muted">Blank slide</p>
                    )
                ) : (
                    activeUploaded && (
                        <div className="space-y-3">
                            {activeUploaded.blocks.map((block) => (
                                <div key={block.id} className="space-y-2">
                                    {block.croppedImageUrl && (
                                        <div className="flex items-center justify-center rounded-lg border border-border bg-surface-subtle p-2.5">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={block.croppedImageUrl}
                                                alt={`Slide ${activeUploaded.slideNumber} figure`}
                                                className="max-h-44 rounded object-contain"
                                            />
                                        </div>
                                    )}
                                    {block.contentMarkdown && (
                                        <div className="prose prose-sm max-w-none text-ink leading-relaxed prose-headings:text-ink prose-strong:text-ink prose-code:text-ink prose-a:text-primary">
                                            <ReactMarkdown
                                                remarkPlugins={[remarkGfm, remarkMath]}
                                                rehypePlugins={[rehypeKatex]}
                                            >
                                                {block.contentMarkdown}
                                            </ReactMarkdown>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )
                )}
            </div>

            {/* Slide jump strip */}
            {totalSlides > 1 && (
                <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Slide selector">
                    {Array.from({ length: totalSlides }, (_, idx) => (
                        <button
                            key={idx}
                            type="button"
                            onClick={() => setActiveIndex(idx)}
                            aria-label={`Go to slide ${idx + 1}`}
                            aria-current={idx === safeIndex ? "step" : undefined}
                            className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                idx === safeIndex
                                    ? "border-primary bg-primary-soft font-semibold text-primary"
                                    : "border-border bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink"
                            }`}
                        >
                            {idx + 1}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export function PptxSlideDeck(props: PptxSlideDeckProps) {
    const key = props.file
        ? `file-${props.file.name}-${props.file.size}-${props.file.lastModified}`
        : "uploaded";
    return <PptxSlideDeckInner key={key} {...props} />;
}
