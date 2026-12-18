"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { FlashcardItem, FlashcardRating, getDueFlashcards } from "@/lib/api-client";
import { FlashcardSessionPlayer } from "@/components/studio/FlashcardSessionPlayer";
import { Badge } from "@/components/ui/Badge";

function DueReviewContent() {
    const searchParams = useSearchParams();
    const subjectId = searchParams.get("subjectId") ?? undefined;
    const scopeKey = subjectId ?? "__all__";

    const [cards, setCards] = useState<FlashcardItem[]>([]);
    const [loadedScopeKey, setLoadedScopeKey] = useState<string | null>(null);
    const [loadSeed, setLoadSeed] = useState(0);
    const [error, setError] = useState("");
    const [progress, setProgress] = useState({ current: 0, total: 0, percent: 0 });

    const isLoading = loadedScopeKey !== scopeKey;
    const displayProgress = isLoading ? { current: 0, total: 0, percent: 0 } : progress;

    useEffect(() => {
        let cancelled = false;
        getDueFlashcards(subjectId)
            .then((result) => {
                if (!cancelled) {
                    setCards(result);
                    setLoadSeed((s) => s + 1);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setCards([]);
                    setError(
                        err instanceof Error ? err.message : "Could not load due flashcards.",
                    );
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadedScopeKey(scopeKey);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [subjectId, scopeKey]);

    return (
        <div className="min-h-full bg-canvas">
            {/* Sticky Focus Topbar */}
            <header className="sticky top-0 z-20 border-b border-border bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-1.5 sm:min-h-[56px] sm:flex-nowrap sm:px-5 sm:py-2">
                    <div className="flex min-w-0 items-center gap-2">
                        <Link
                            href="/dashboard/studio"
                            className="inline-flex shrink-0 min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm sm:text-xs lg:text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            <ArrowLeft
                                className="h-4 w-4 shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                            <span>Study Studio</span>
                        </Link>
                        <span className="hidden sm:inline text-border-strong" aria-hidden="true">
                            /
                        </span>
                        <h1 className="truncate text-sm sm:text-base font-bold tracking-tight text-ink">
                            Daily Review
                        </h1>
                        <Badge variant="primary" className="shrink-0">
                            Today&apos;s review
                        </Badge>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-xs font-medium tabular-nums text-ink-muted">
                            {displayProgress.current} / {displayProgress.total}
                        </span>
                    </div>
                </div>

                {/* Flush 3px Cobalt Ink Progress Hairline */}
                <div
                    role="progressbar"
                    aria-label="Daily review progress"
                    aria-valuenow={displayProgress.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-[3px] w-full bg-surface-subtle"
                >
                    <div
                        className="h-full bg-primary transition-all duration-300"
                        style={{ width: `${displayProgress.percent}%` }}
                    />
                </div>
            </header>

            <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 md:py-10 space-y-5">
                {error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger-ink"
                    >
                        <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span>{error}</span>
                    </div>
                )}

                {isLoading ? (
                    <div className="flex items-center gap-2.5 py-8 text-sm text-ink-muted">
                        <Loader2
                            className="h-4 w-4 animate-spin text-primary"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span>Loading today&apos;s flashcards…</span>
                    </div>
                ) : (
                    <FlashcardSessionPlayer
                        key={`${subjectId ?? "all"}-${loadSeed}`}
                        title="Today's Review"
                        backHref="/dashboard/studio"
                        cards={cards}
                        mode="due"
                        onCardReviewed={(updated, rating: FlashcardRating) => {
                            if (rating !== "again") {
                                setCards((prev) => prev.filter((c) => c.id !== updated.id));
                            }
                        }}
                        onProgressChange={setProgress}
                    />
                )}
            </div>
        </div>
    );
}

export default function StudioReviewPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-full bg-canvas">
                    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
                        <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                            <Loader2
                                className="h-4 w-4 animate-spin text-primary"
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                            <span>Loading due flashcards…</span>
                        </div>
                    </div>
                </div>
            }
        >
            <DueReviewContent />
        </Suspense>
    );
}
