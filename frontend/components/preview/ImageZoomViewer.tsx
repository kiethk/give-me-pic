"use client";

import { useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import { isValidBbox } from "@/lib/api-client";

export interface ImageZoomViewerProps {
    src: string;
    alt: string;
    bbox?: [number, number, number, number] | null;
    className?: string;
}

function clampUnit(value: number): number {
    return Math.min(1, Math.max(0, value));
}

export function ImageZoomViewer({ src, alt, bbox, className = "" }: ImageZoomViewerProps) {
    const { t } = useI18n();
    const [zoom, setZoom] = useState<number>(1);
    const [isFit, setIsFit] = useState(true);

    const validBbox = isValidBbox(bbox) ? bbox : null;
    const zoomPercent = Math.round(zoom * 100);

    return (
        <div className={`flex flex-col overflow-hidden rounded-xl border border-border bg-surface ${className}`}>
            {/* Zoom controls toolbar */}
            <div className="flex items-center justify-between gap-2 border-b border-border bg-canvas px-3 py-2">
                <span className="text-xs font-medium text-ink-muted">{t("media.previewImageViewLabel")}</span>
                <div
                    role="group"
                    aria-label={t("media.previewZoomControlsAria")}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5"
                >
                    <button
                        type="button"
                        onClick={() => {
                            setIsFit(false);
                            setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
                        }}
                        disabled={!isFit && zoom <= 0.5}
                        aria-label={t("media.previewZoomOut")}
                        title={t("media.previewZoomOut")}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                        <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setIsFit(true);
                            setZoom(1);
                        }}
                        aria-label={isFit ? t("media.previewFitToView") : t("media.previewResetZoomAria", { percent: zoomPercent })}
                        title={t("media.previewResetZoomTitle")}
                        className={`h-7 min-w-[44px] rounded-md px-2 font-mono text-[11px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            isFit
                                ? "bg-primary-soft text-primary"
                                : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                        }`}
                    >
                        {isFit ? t("media.previewFitShort") : `${zoomPercent}%`}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setIsFit(false);
                            setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
                        }}
                        disabled={!isFit && zoom >= 3}
                        aria-label={t("media.previewZoomIn")}
                        title={t("media.previewZoomIn")}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                        <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                </div>
            </div>

            {/* Image viewport */}
            <div className="flex min-h-[240px] max-h-[65vh] flex-1 items-center justify-center overflow-auto bg-surface-subtle p-4">
                <div
                    className="relative inline-block max-w-full transition-transform duration-150"
                    style={
                        isFit
                            ? undefined
                            : {
                                  transform: `scale(${zoom})`,
                                  transformOrigin: "center center",
                              }
                    }
                >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={src}
                        alt={alt}
                        className="block max-h-[58vh] max-w-full rounded-lg object-contain"
                    />
                    {validBbox && (() => {
                        const x1 = clampUnit(validBbox[0]);
                        const y1 = clampUnit(validBbox[1]);
                        const x2 = clampUnit(validBbox[2]);
                        const y2 = clampUnit(validBbox[3]);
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
                </div>
            </div>
        </div>
    );
}
