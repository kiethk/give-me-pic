"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, FileText, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import { isValidBbox } from "@/lib/api-client";
import { openPdfDocument } from "./pdfLoader";

type PdfError = { kind: "loadFailed" | "renderFailed"; message?: string };

export interface PdfCanvasViewerProps {
    src: string | File;
    initialPage?: number;
    highlightBbox?: [number, number, number, number] | null;
    highlightPage?: number | null;
    className?: string;
}

function clampUnit(value: number): number {
    return Math.min(1, Math.max(0, value));
}

export function PdfCanvasViewer({
    src,
    initialPage = 1,
    highlightBbox,
    highlightPage,
    className = "",
}: PdfCanvasViewerProps) {
    const { t } = useI18n();
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const renderTaskRef = useRef<RenderTask | null>(null);

    const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
    const [numPages, setNumPages] = useState(0);
    const [currentPage, setCurrentPage] = useState(Math.max(1, initialPage));
    const [zoomMode, setZoomMode] = useState<"fit" | "manual">("fit");
    const [manualScale, setManualScale] = useState(1);
    const [containerWidth, setContainerWidth] = useState(640);
    const [isLoadingDoc, setIsLoadingDoc] = useState(true);
    const [isRenderingPage, setIsRenderingPage] = useState(false);
    const [error, setError] = useState<PdfError | null>(null);

    useEffect(() => {
        const el = containerRef.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const updateWidth = () => {
            if (el.clientWidth > 0) {
                setContainerWidth(Math.max(240, el.clientWidth - 32));
            }
        };
        updateWidth();
        const observer = new ResizeObserver(updateWidth);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        let cancelled = false;
        let loadedDoc: PDFDocumentProxy | null = null;
        let activeTask: { destroy: () => Promise<void> } | null = null;

        async function load() {
            setIsLoadingDoc(true);
            setError(null);
            setDoc(null);
            setNumPages(0);

            try {
                const { loadingTask, doc: pdfDoc } = await openPdfDocument(src);
                activeTask = loadingTask;
                if (cancelled) {
                    await loadingTask.destroy();
                    return;
                }
                loadedDoc = pdfDoc;
                setDoc(pdfDoc);
                setNumPages(pdfDoc.numPages);
                setCurrentPage(Math.min(pdfDoc.numPages, Math.max(1, initialPage)));
            } catch (err) {
                if (!cancelled) {
                    setError({
                        kind: "loadFailed",
                        message: err instanceof Error && err.message ? err.message : undefined,
                    });
                }
            } finally {
                if (!cancelled) {
                    setIsLoadingDoc(false);
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
            if (loadedDoc) {
                void loadedDoc.loadingTask.destroy().catch(() => {});
            } else if (activeTask) {
                void activeTask.destroy().catch(() => {});
            }
        };
    }, [src, initialPage]);

    useEffect(() => {
        if (!doc || !canvasRef.current) return;
        let cancelled = false;

        async function renderPage() {
            if (!doc || !canvasRef.current) return;
            if (renderTaskRef.current) {
                try {
                    renderTaskRef.current.cancel();
                } catch {
                    // Ignore cancel race
                }
                renderTaskRef.current = null;
            }

            setIsRenderingPage(true);
            try {
                const page = await doc.getPage(currentPage);
                if (cancelled || !canvasRef.current) return;

                const baseViewport = page.getViewport({ scale: 1 });
                const scale =
                    zoomMode === "fit"
                        ? Math.min(2, Math.max(0.5, containerWidth / baseViewport.width))
                        : manualScale;
                const viewport = page.getViewport({ scale });
                const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;

                const canvas = canvasRef.current;
                const ctx = canvas.getContext("2d");
                if (!ctx) return;

                canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
                canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
                canvas.style.width = `${Math.floor(viewport.width)}px`;
                canvas.style.height = `${Math.floor(viewport.height)}px`;

                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

                const task = page.render({
                    canvas,
                    canvasContext: ctx,
                    viewport,
                });
                renderTaskRef.current = task;
                await task.promise;
            } catch (err) {
                const name = (err as { name?: string })?.name;
                if (!cancelled && name !== "RenderingCancelledException") {
                    setError({
                        kind: "renderFailed",
                        message: err instanceof Error && err.message ? err.message : undefined,
                    });
                }
            } finally {
                if (!cancelled) {
                    setIsRenderingPage(false);
                }
            }
        }

        void renderPage();

        return () => {
            cancelled = true;
            if (renderTaskRef.current) {
                try {
                    renderTaskRef.current.cancel();
                } catch {
                    // Ignore cancel race
                }
                renderTaskRef.current = null;
            }
        };
    }, [doc, currentPage, zoomMode, manualScale, containerWidth]);

    const showBbox =
        isValidBbox(highlightBbox) &&
        highlightPage != null &&
        currentPage === highlightPage;

    const zoomPercent = Math.round(manualScale * 100);

    return (
        <div className={`flex flex-col rounded-xl border border-border bg-surface overflow-hidden ${className}`}>
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-canvas px-3 py-2">
                <div
                    role="group"
                    aria-label={t("media.previewPdfPageNavAria")}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5"
                >
                    <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage <= 1 || numPages === 0}
                        aria-label={t("media.previewPdfPrevPage")}
                        title={t("media.previewPdfPrevPage")}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <span className="px-2 font-mono text-xs font-medium tabular-nums text-ink">
                        {t("media.previewPdfPageCounter", { current: numPages > 0 ? currentPage : 0, total: numPages })}
                    </span>
                    <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                        disabled={currentPage >= numPages || numPages === 0}
                        aria-label={t("media.previewPdfNextPage")}
                        title={t("media.previewPdfNextPage")}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                        <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                </div>

                <div
                    role="group"
                    aria-label={t("media.previewZoomControlsAria")}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5"
                >
                    <button
                        type="button"
                        onClick={() => {
                            setZoomMode("manual");
                            setManualScale((s) => Math.max(0.5, Number((s - 0.25).toFixed(2))));
                        }}
                        disabled={zoomMode === "manual" && manualScale <= 0.5}
                        aria-label={t("media.previewZoomOut")}
                        title={t("media.previewZoomOut")}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                        <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setZoomMode("fit");
                            setManualScale(1);
                        }}
                        aria-label={zoomMode === "fit" ? t("media.previewFitToWidth") : t("media.previewResetZoomWidthAria", { percent: zoomPercent })}
                        title={t("media.previewResetZoomWidthTitle")}
                        className={`h-7 min-w-[44px] rounded-md px-2 font-mono text-[11px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            zoomMode === "fit"
                                ? "bg-primary-soft text-primary"
                                : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                        }`}
                    >
                        {zoomMode === "fit" ? t("media.previewFitShort") : `${zoomPercent}%`}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setZoomMode("manual");
                            setManualScale((s) => Math.min(3, Number((s + 0.25).toFixed(2))));
                        }}
                        disabled={zoomMode === "manual" && manualScale >= 3}
                        aria-label={t("media.previewZoomIn")}
                        title={t("media.previewZoomIn")}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                        <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                </div>
            </div>

            {/* Canvas Viewport */}
            <div
                ref={containerRef}
                className="relative flex min-h-[280px] max-h-[60vh] flex-1 items-start justify-center overflow-auto bg-surface-subtle p-4"
            >
                {isLoadingDoc ? (
                    <div className="flex flex-col items-center justify-center py-16 text-ink-muted">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                        <p className="mt-2 text-xs">{t("media.previewPdfLoading")}</p>
                    </div>
                ) : error ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                            <FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <p className="mt-3 text-sm font-medium text-ink">{t("media.previewPdfRenderErrorTitle")}</p>
                        <p className="mt-1 max-w-sm text-xs text-ink-muted">
                            {error.message ??
                                (error.kind === "renderFailed"
                                    ? t("media.previewPdfPageRenderFailed")
                                    : t("media.previewPdfLoadFailed"))}
                        </p>
                    </div>
                ) : (
                    <div className="relative inline-block rounded-lg border border-border bg-surface shadow-sm">
                        <canvas
                            ref={canvasRef}
                            data-testid="pdf-canvas"
                            className="block rounded-lg"
                        />
                        {showBbox && highlightBbox && (() => {
                            const x1 = clampUnit(highlightBbox[0]);
                            const y1 = clampUnit(highlightBbox[1]);
                            const x2 = clampUnit(highlightBbox[2]);
                            const y2 = clampUnit(highlightBbox[3]);
                            return (
                                <div
                                    data-testid="citation-bbox-highlight"
                                    aria-hidden="true"
                                    className="pointer-events-none absolute rounded-sm border-2 border-primary bg-primary/15 ring-2 ring-primary/25"
                                    style={{
                                        left: `${x1 * 100}%`,
                                        top: `${y1 * 100}%`,
                                        width: `${(x2 - x1) * 100}%`,
                                        height: `${(y2 - y1) * 100}%`,
                                    }}
                                />
                            );
                        })()}
                        {isRenderingPage && (
                            <div className="pointer-events-none absolute right-2 top-2 rounded-full bg-surface/90 p-1 text-primary shadow-sm">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
