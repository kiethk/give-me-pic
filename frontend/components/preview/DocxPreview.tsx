"use client";

import { useEffect, useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";

export interface DocxPreviewProps {
    src: string | File;
    className?: string;
}

type DocxError =
    | { kind: "http"; status: number }
    | { kind: "renderFailed" }
    | { kind: "custom"; message: string };

class DocxHttpError extends Error {
    status: number;
    constructor(status: number) {
        super(`HTTP ${status}`);
        this.status = status;
    }
}

export function DocxPreview({ src, className = "" }: DocxPreviewProps) {
    const { t } = useI18n();
    const [sanitizedHtml, setSanitizedHtml] = useState<string>("");
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<DocxError | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function loadDocx() {
            setIsLoading(true);
            setError(null);
            setSanitizedHtml("");

            try {
                const arrayBuffer =
                    src instanceof File
                        ? await src.arrayBuffer()
                        : await fetch(src, { credentials: "include" }).then(async (res) => {
                              if (!res.ok) {
                                  throw new DocxHttpError(res.status);
                              }
                              return res.arrayBuffer();
                          });

                if (cancelled) return;

                const [{ default: mammoth }, { default: DOMPurify }] = await Promise.all([
                    import("mammoth"),
                    import("dompurify"),
                ]);

                if (cancelled) return;

                const result = await mammoth.convertToHtml({ arrayBuffer });
                const clean = DOMPurify.sanitize(result.value, {
                    USE_PROFILES: { html: true },
                    FORBID_TAGS: ["script", "iframe", "object", "embed", "form", "style"],
                    FORBID_ATTR: ["onerror", "onload", "onclick", "style"],
                });

                if (!cancelled) {
                    setSanitizedHtml(clean);
                }
            } catch (err) {
                if (!cancelled) {
                    if (err instanceof DocxHttpError) {
                        setError({ kind: "http", status: err.status });
                    } else if (err instanceof Error && err.message) {
                        setError({ kind: "custom", message: err.message });
                    } else {
                        setError({ kind: "renderFailed" });
                    }
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        }

        void loadDocx();

        return () => {
            cancelled = true;
        };
    }, [src]);

    if (isLoading) {
        return (
            <div className={`flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-16 text-ink-muted ${className}`}>
                <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                <p className="mt-2 text-xs">{t("media.previewDocxRendering")}</p>
            </div>
        );
    }

    if (error) {
        const errorText =
            error.kind === "http"
                ? t("media.previewDocxLoadFailedStatus", { status: error.status })
                : error.kind === "custom"
                ? error.message
                : t("media.previewDocxRenderFailed");
        return (
            <div className={`flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 px-4 text-center ${className}`}>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-ink">{t("media.previewDocxRenderErrorTitle")}</p>
                <p className="mt-1 max-w-sm text-xs text-ink-muted">{errorText}</p>
            </div>
        );
    }

    if (!sanitizedHtml.trim()) {
        return (
            <div className={`flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 text-center ${className}`}>
                <FileText className="h-7 w-7 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                <p className="mt-2 text-sm text-ink-secondary">{t("media.previewDocxEmpty")}</p>
            </div>
        );
    }

    return (
        <div className={`rounded-xl border border-border bg-surface p-5 md:p-6 ${className}`}>
            <div
                className="prose prose-sm max-w-none text-ink leading-relaxed prose-headings:font-semibold prose-headings:text-ink prose-strong:text-ink prose-code:text-ink prose-a:text-primary prose-table:border-collapse prose-th:border prose-th:border-border prose-th:bg-canvas prose-th:px-3 prose-th:py-1.5 prose-td:border prose-td:border-border prose-td:px-3 prose-td:py-1.5"
                dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
            />
        </div>
    );
}
