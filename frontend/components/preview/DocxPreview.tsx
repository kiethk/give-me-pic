"use client";

import { useEffect, useState } from "react";
import { FileText, Loader2 } from "lucide-react";

export interface DocxPreviewProps {
    src: string | File;
    className?: string;
}

export function DocxPreview({ src, className = "" }: DocxPreviewProps) {
    const [sanitizedHtml, setSanitizedHtml] = useState<string>("");
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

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
                                  throw new Error(`Could not load document (${res.status}).`);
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
                    setError(err instanceof Error ? err.message : "Could not render DOCX preview.");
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
                <p className="mt-2 text-xs">Rendering document…</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className={`flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 px-4 text-center ${className}`}>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-ink">Unable to preview DOCX</p>
                <p className="mt-1 max-w-sm text-xs text-ink-muted">{error}</p>
            </div>
        );
    }

    if (!sanitizedHtml.trim()) {
        return (
            <div className={`flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 text-center ${className}`}>
                <FileText className="h-7 w-7 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                <p className="mt-2 text-sm text-ink-secondary">This document has no readable text content.</p>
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
