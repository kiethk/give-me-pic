"use client";

import { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import { openPdfDocument } from "./pdfLoader";

const MAX_THUMB_CACHE = 60;
const thumbnailCache = new Map<string, string>();

function getCachedThumb(key: string): string | undefined {
    const val = thumbnailCache.get(key);
    if (val !== undefined) {
        thumbnailCache.delete(key);
        thumbnailCache.set(key, val);
    }
    return val;
}

function setCachedThumb(key: string, dataUrl: string): void {
    if (thumbnailCache.has(key)) {
        thumbnailCache.delete(key);
    } else if (thumbnailCache.size >= MAX_THUMB_CACHE) {
        const oldestKey = thumbnailCache.keys().next().value;
        if (oldestKey !== undefined) {
            thumbnailCache.delete(oldestKey);
        }
    }
    thumbnailCache.set(key, dataUrl);
}

export interface PdfThumbnailProps {
    cacheKey: string;
    src: string | File;
    alt?: string;
    className?: string;
}

function PdfThumbnailInner({ cacheKey, src, alt, className = "" }: PdfThumbnailProps) {
    const { t } = useI18n();
    const resolvedAlt = alt ?? t("media.previewPdfThumbAlt");
    const containerRef = useRef<HTMLDivElement>(null);
    const [dataUrl, setDataUrl] = useState<string | null>(() => getCachedThumb(cacheKey) ?? null);
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        if (dataUrl) return;
        const el = containerRef.current;
        if (!el) return;
        if (typeof IntersectionObserver === "undefined") {
            const frame = requestAnimationFrame(() => setIsVisible(true));
            return () => cancelAnimationFrame(frame);
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setIsVisible(true);
                    observer.disconnect();
                }
            },
            { rootMargin: "120px" },
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [dataUrl]);

    useEffect(() => {
        if (!isVisible || dataUrl) return;

        let cancelled = false;

        async function renderThumb() {
            const cached = getCachedThumb(cacheKey);
            if (cached) {
                if (!cancelled) setDataUrl(cached);
                return;
            }
            let loadingTask = null;
            try {
                const opened = await openPdfDocument(src);
                loadingTask = opened.loadingTask;
                const doc = opened.doc;
                if (cancelled) return;

                const page = await doc.getPage(1);
                if (cancelled) return;

                const baseViewport = page.getViewport({ scale: 1 });
                const scale = Math.min(1.5, Math.max(0.25, 280 / baseViewport.width));
                const viewport = page.getViewport({ scale });

                const canvas = document.createElement("canvas");
                canvas.width = Math.max(1, Math.floor(viewport.width));
                canvas.height = Math.max(1, Math.floor(viewport.height));
                const ctx = canvas.getContext("2d");
                if (!ctx) return;

                await page.render({ canvas, canvasContext: ctx, viewport }).promise;
                if (cancelled) return;

                const url = canvas.toDataURL("image/png");
                setCachedThumb(cacheKey, url);
                setDataUrl(url);
            } catch {
                // Keep clean FileText fallback on error
            } finally {
                if (loadingTask) {
                    void loadingTask.destroy().catch(() => {});
                }
            }
        }

        void renderThumb();

        return () => {
            cancelled = true;
        };
    }, [isVisible, dataUrl, cacheKey, src]);

    return (
        <div
            ref={containerRef}
            className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-surface-subtle ${className}`}
        >
            {dataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                    src={dataUrl}
                    alt={resolvedAlt}
                    className="h-full w-full object-cover object-top"
                />
            ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </div>
            )}
        </div>
    );
}

export function PdfThumbnail(props: PdfThumbnailProps) {
    return <PdfThumbnailInner key={props.cacheKey} {...props} />;
}
