"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
    AlertCircle,
    ArrowLeft,
    CheckCircle2,
    ImageIcon,
    Loader2,
    Trash2,
} from "lucide-react";
import {
    ChatCitation,
    deleteFlashcardDeck,
    FlashcardDeckDetail,
    FlashcardItem,
    FlashcardRating,
    getFlashcardDeck,
} from "@/lib/api-client";
import { formatNextReviewBadge } from "@/lib/sm2-preview";
import { CitationPreviewModal } from "@/components/CitationPreviewModal";
import { FlashcardSessionPlayer } from "@/components/studio/FlashcardSessionPlayer";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export default function FlashcardDeckPage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const deckId = params?.id ?? "";

    const [deck, setDeck] = useState<FlashcardDeckDetail | null>(null);
    const [loadedDeckId, setLoadedDeckId] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [mode, setMode] = useState<"due" | "practice">("due");
    const [initialPracticeIndex, setInitialPracticeIndex] = useState(0);
    const [sessionSeed, setSessionSeed] = useState(0);
    const [progress, setProgress] = useState({ current: 0, total: 0, percent: 0 });
    const [listFilter, setListFilter] = useState<"all" | "due">("all");
    const [previewCitation, setPreviewCitation] = useState<ChatCitation | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [nowMs, setNowMs] = useState(() => Date.now());

    const stageRef = useRef<HTMLElement | null>(null);
    const isLoading = Boolean(deckId) && loadedDeckId !== deckId;

    useEffect(() => {
        if (!deckId) return;
        let cancelled = false;
        getFlashcardDeck(deckId)
            .then((data) => {
                if (cancelled) return;
                const now = Date.now();
                setNowMs(now);
                setDeck(data);
                setError("");
                setInitialPracticeIndex(0);
                setListFilter("all");
                if (data.status === "ready") {
                    const hasDue = data.cards.some(
                        (c) => new Date(c.nextReviewAt).getTime() <= now,
                    );
                    setMode(hasDue ? "due" : "practice");
                    setSessionSeed((s) => s + 1);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setDeck(null);
                    setError(
                        err instanceof Error ? err.message : "Could not load flashcard deck.",
                    );
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadedDeckId(deckId);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [deckId]);

    const pollingDeckId = deck?.status === "generating" ? deck.id : null;
    useEffect(() => {
        if (!pollingDeckId) return;
        const timer = setInterval(() => {
            getFlashcardDeck(pollingDeckId)
                .then((data) => {
                    const now = Date.now();
                    setNowMs(now);
                    setDeck(data);
                    if (data.status === "ready") {
                        const hasDue = data.cards.some(
                            (c) => new Date(c.nextReviewAt).getTime() <= now,
                        );
                        setMode(hasDue ? "due" : "practice");
                        setInitialPracticeIndex(0);
                        setSessionSeed((s) => s + 1);
                    }
                    if (data.status !== "generating") {
                        window.dispatchEvent(new Event("billing-updated"));
                    }
                })
                .catch(() => {});
        }, 2000);
        return () => clearInterval(timer);
    }, [pollingDeckId]);

    const dueCards = useMemo(() => {
        if (!deck) return [];
        return deck.cards.filter((c) => new Date(c.nextReviewAt).getTime() <= nowMs);
    }, [deck, nowMs]);

    const earliestNextReviewLabel = useMemo(() => {
        if (!deck || deck.cards.length === 0 || dueCards.length > 0) return null;
        let earliestMs = Infinity;
        let earliestIso: string | null = null;
        for (const card of deck.cards) {
            const t = new Date(card.nextReviewAt).getTime();
            if (!Number.isNaN(t) && t < earliestMs) {
                earliestMs = t;
                earliestIso = card.nextReviewAt;
            }
        }
        if (!earliestIso) return null;
        const badge = formatNextReviewBadge(earliestIso, nowMs);
        return badge === "Due" ? null : badge.toLowerCase();
    }, [deck, dueCards.length, nowMs]);

    const visibleListCards = useMemo(() => {
        if (!deck) return [];
        if (listFilter === "due") {
            return dueCards;
        }
        return deck.cards;
    }, [deck, listFilter, dueCards]);

    function handleCardReviewed(updated: FlashcardItem, rating: FlashcardRating) {
        setNowMs(Date.now());
        setDeck((prev) => {
            if (!prev) return prev;
            const nextCards = prev.cards.map((c) => (c.id === updated.id ? updated : c));
            const nextDueCount =
                rating === "again" ? prev.dueCount : Math.max(0, prev.dueCount - 1);
            return {
                ...prev,
                dueCount: nextDueCount,
                cards: nextCards,
            };
        });
    }

    function handleSwitchMode(nextMode: "due" | "practice") {
        if (nextMode === "due" && dueCards.length === 0 && mode !== "due") {
            return;
        }
        setMode(nextMode);
        setInitialPracticeIndex(0);
        setSessionSeed((s) => s + 1);
    }

    function handleStudyCard(cardId: string) {
        if (!deck) return;
        const fullIndex = deck.cards.findIndex((c) => c.id === cardId);
        if (fullIndex < 0) return;
        setMode("practice");
        setInitialPracticeIndex(fullIndex);
        setSessionSeed((s) => s + 1);
        stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function handleDelete() {
        if (!deck || deck.status === "generating" || isDeleting) return;
        if (!confirm(`Delete "${deck.title}" permanently?`)) return;
        setIsDeleting(true);
        try {
            await deleteFlashcardDeck(deck.id);
            router.push("/dashboard/studio");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Could not delete deck.");
            setIsDeleting(false);
        }
    }

    if (isLoading) {
        return (
            <div className="min-h-full bg-canvas">
                <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
                    <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                        <Loader2
                            className="h-4 w-4 animate-spin text-primary"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span>Loading flashcard deck…</span>
                    </div>
                </div>
            </div>
        );
    }

    if (!deck) {
        return (
            <div className="min-h-full bg-canvas">
                <header className="sticky top-0 z-20 border-b border-border bg-surface">
                    <div className="flex min-h-[56px] items-center gap-3 px-3 py-1.5 sm:px-5">
                        <Link
                            href="/dashboard/studio"
                            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            <span>Study Studio</span>
                        </Link>
                    </div>
                </header>
                <div className="mx-auto max-w-2xl px-4 py-8 space-y-4">
                    <h1 className="text-xl font-bold tracking-tight text-ink">
                        Flashcard deck unavailable
                    </h1>
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger-ink"
                    >
                        <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span>{error || "Flashcard deck not found."}</span>
                    </div>
                </div>
            </div>
        );
    }

    const isReady = deck.status === "ready";
    const activeCards = mode === "due" ? dueCards : deck.cards;

    return (
        <div className="min-h-full bg-canvas">
            {/* Sticky Focus Topbar */}
            <header className="sticky top-0 z-20 border-b border-border bg-surface">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 sm:min-h-[56px] sm:flex-nowrap sm:px-5 sm:py-2">
                    {/* Left: Back link */}
                    <Link
                        href="/dashboard/studio"
                        className="order-1 inline-flex shrink-0 min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm sm:text-xs lg:text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                        <ArrowLeft
                            className="h-4 w-4 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span>Study Studio</span>
                    </Link>

                    {/* Right: Delete button (Row 1 right on mobile, far right on desktop) */}
                    <div className="order-2 ml-auto sm:order-4 sm:ml-0 shrink-0">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Delete"
                            disabled={deck.status === "generating" || isDeleting}
                            loading={isDeleting}
                            onClick={handleDelete}
                            className="min-h-[44px] sm:min-h-0 px-2.5 text-ink-muted hover:text-danger"
                        >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Delete</span>
                        </Button>
                    </div>

                    {/* Single Deck Title H1 */}
                    <div className="order-3 w-full min-w-0 sm:order-2 sm:w-auto sm:flex-1 flex items-center gap-2">
                        <span className="hidden sm:inline text-border-strong" aria-hidden="true">
                            /
                        </span>
                        <h1 className="min-w-0 flex-1 truncate text-sm lg:text-base font-bold tracking-tight text-ink">
                            {deck.title}
                        </h1>
                    </div>

                    {/* Counter (clean topbar — Smart schedule switch lives directly above the card stage) */}
                    {isReady && (
                        <div className="order-4 sm:order-3 flex items-center gap-2 shrink-0">
                            <span className="font-mono text-xs font-medium tabular-nums text-ink-muted">
                                {progress.current} / {progress.total}
                            </span>
                        </div>
                    )}
                </div>

                {/* Flush 3px Cobalt Ink Progress Hairline */}
                {isReady && (
                    <div
                        role="progressbar"
                        aria-label="Flashcard session progress"
                        aria-valuenow={progress.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-[3px] w-full bg-surface-subtle"
                    >
                        <div
                            className="h-full bg-primary transition-all duration-300"
                            style={{ width: `${progress.percent}%` }}
                        />
                    </div>
                )}
            </header>

            {error && (
                <div className="mx-auto max-w-3xl px-4 pt-5 sm:px-6">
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
                </div>
            )}

            {deck.status === "generating" ? (
                <div className="mx-auto max-w-xl px-4 py-12">
                    <Card className="p-8 text-center space-y-3">
                        <Loader2
                            className="mx-auto h-7 w-7 animate-spin text-primary"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <h2 className="text-lg font-semibold text-ink">{deck.title}</h2>
                        <p className="text-sm text-ink-muted">
                            Creating spaced-repetition flashcards from your notes…
                        </p>
                    </Card>
                </div>
            ) : deck.status === "failed" ? (
                <div className="mx-auto max-w-xl px-4 py-12">
                    <Card className="p-6 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-lg font-semibold text-ink">{deck.title}</h2>
                            <Badge variant="danger">Failed</Badge>
                        </div>
                        <p className="text-sm text-danger-ink">
                            {deck.errorMessage || "Flashcard deck generation failed."}
                        </p>
                    </Card>
                </div>
            ) : (
                <>
                    {/* Centered 3D Flip Stage */}
                    <section
                        ref={stageRef}
                        className="mx-auto w-full max-w-3xl px-4 pt-6 pb-8 sm:px-6 md:pt-8 space-y-4 scroll-mt-36 sm:scroll-mt-20"
                    >
                        {/* Unified Smart Schedule Switch Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-2.5">
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-ink">
                                    {mode === "due"
                                        ? "Smart schedule is on"
                                        : dueCards.length === 0
                                        ? "All caught up for today"
                                        : "Free practice"}
                                </p>
                                <p className="text-xs text-ink-muted">
                                    {mode === "due"
                                        ? "Saves progress and schedules each card right before you'd forget."
                                        : dueCards.length === 0
                                        ? `Practicing all ${deck.cards.length} cards freely without changing your schedule.`
                                        : `Flipping through all ${deck.cards.length} cards freely. Turn on Smart schedule to save progress (${dueCards.length} to review today).`}
                                </p>
                            </div>

                            {dueCards.length === 0 && mode !== "due" ? (
                                <Badge variant="success" className="shrink-0 py-1 px-2.5 text-xs">
                                    <CheckCircle2
                                        className="h-3.5 w-3.5 shrink-0"
                                        strokeWidth={2}
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Done for today
                                        {earliestNextReviewLabel ? (
                                            <>
                                                {" · "}
                                                <span className="font-mono tabular-nums">
                                                    Next {earliestNextReviewLabel}
                                                </span>
                                            </>
                                        ) : null}
                                    </span>
                                </Badge>
                            ) : (
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={mode === "due"}
                                    aria-label="Smart schedule"
                                    onClick={() =>
                                        handleSwitchMode(mode === "due" ? "practice" : "due")
                                    }
                                    className="inline-flex min-h-[44px] sm:min-h-[32px] shrink-0 items-center gap-2.5 rounded-lg px-1 text-xs font-semibold text-ink transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    <span>Smart schedule</span>
                                    <span
                                        aria-hidden="true"
                                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                                            mode === "due" ? "bg-primary" : "bg-border-strong"
                                        }`}
                                    >
                                        <span
                                            className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                                                mode === "due" ? "translate-x-[18px]" : "translate-x-[3px]"
                                            }`}
                                        />
                                    </span>
                                </button>
                            )}
                        </div>

                        <FlashcardSessionPlayer
                            key={`${mode}-${sessionSeed}`}
                            title={deck.title}
                            backHref="/dashboard/studio"
                            cards={activeCards}
                            mode={mode}
                            initialIndex={mode === "practice" ? initialPracticeIndex : 0}
                            onProgressChange={setProgress}
                            onCardReviewed={handleCardReviewed}
                            onSwitchToPractice={() => handleSwitchMode("practice")}
                        />
                    </section>

                    {/* Cards in this set */}
                    <section className="mx-auto w-full max-w-4xl px-4 pb-12 sm:px-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-8">
                            <h2 className="text-base sm:text-lg font-bold tracking-tight text-ink">
                                Cards in this set (
                                <span className="font-mono tabular-nums">
                                    {deck.cards.length}
                                </span>
                                )
                            </h2>

                            <div
                                role="group"
                                aria-label="Filter cards in set"
                                className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5"
                            >
                                <button
                                    type="button"
                                    aria-pressed={listFilter === "all"}
                                    onClick={() => setListFilter("all")}
                                    className={`inline-flex min-h-[32px] items-center rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        listFilter === "all"
                                            ? "bg-primary-soft text-primary"
                                            : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                    }`}
                                >
                                    All (
                                    <span className="font-mono tabular-nums ml-0.5">
                                        {deck.cards.length}
                                    </span>
                                    )
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={listFilter === "due"}
                                    onClick={() => setListFilter("due")}
                                    className={`inline-flex min-h-[32px] items-center rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        listFilter === "due"
                                            ? "bg-primary-soft text-primary"
                                            : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                    }`}
                                >
                                    To review (
                                    <span className="font-mono tabular-nums ml-0.5">
                                        {dueCards.length}
                                    </span>
                                    )
                                </button>
                            </div>
                        </div>

                        {visibleListCards.length === 0 ? (
                            <Card className="p-6 text-center text-sm text-ink-muted">
                                All caught up — no cards left to review today.
                            </Card>
                        ) : (
                            <div className="space-y-3">
                                {visibleListCards.map((card) => {
                                    const reviewBadge = formatNextReviewBadge(
                                        card.nextReviewAt,
                                        nowMs,
                                    );
                                    const isDueBadge = reviewBadge === "Due";
                                    return (
                                        <div
                                            key={card.id}
                                            className="rounded-xl border border-border bg-surface p-4 sm:p-5 transition-colors hover:border-border-strong"
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-stretch gap-4">
                                                {/* Prompt */}
                                                <div className="sm:w-[38%] sm:min-w-0 sm:pr-4 sm:border-r sm:border-border">
                                                    <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                                                        Prompt
                                                    </p>
                                                    <div className="prose prose-sm max-w-none min-w-0 overflow-x-auto break-words text-ink leading-relaxed prose-p:my-1 prose-headings:text-ink prose-strong:text-ink prose-code:text-ink">
                                                        <ReactMarkdown
                                                            remarkPlugins={[remarkGfm, remarkMath]}
                                                            rehypePlugins={[
                                                                [
                                                                    rehypeKatex,
                                                                    {
                                                                        trust: false,
                                                                        maxSize: 10,
                                                                        maxExpand: 1000,
                                                                    },
                                                                ],
                                                            ]}
                                                            components={{
                                                                img: () => null,
                                                                a: ({ children }) => (
                                                                    <span>{children}</span>
                                                                ),
                                                            }}
                                                        >
                                                            {card.frontMarkdown}
                                                        </ReactMarkdown>
                                                    </div>
                                                </div>

                                                <div className="border-t border-border sm:hidden" />

                                                {/* Answer */}
                                                <div className="sm:flex-1 sm:min-w-0">
                                                    <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                                                        Answer
                                                    </p>
                                                    <div className="prose prose-sm max-w-none min-w-0 overflow-x-auto break-words text-ink-secondary leading-relaxed prose-p:my-1 prose-headings:text-ink prose-strong:text-ink prose-code:text-ink">
                                                        <ReactMarkdown
                                                            remarkPlugins={[remarkGfm, remarkMath]}
                                                            rehypePlugins={[
                                                                [
                                                                    rehypeKatex,
                                                                    {
                                                                        trust: false,
                                                                        maxSize: 10,
                                                                        maxExpand: 1000,
                                                                    },
                                                                ],
                                                            ]}
                                                            components={{
                                                                img: () => null,
                                                                a: ({ children }) => (
                                                                    <span>{children}</span>
                                                                ),
                                                            }}
                                                        >
                                                            {card.backMarkdown}
                                                        </ReactMarkdown>
                                                    </div>
                                                </div>

                                                {/* Right utility column */}
                                                <div className="flex flex-wrap sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 shrink-0 pt-2 border-t border-border sm:border-t-0 sm:pt-0 sm:pl-2">
                                                    <Badge
                                                        variant={isDueBadge ? "warning" : "neutral"}
                                                        className="font-mono tabular-nums"
                                                    >
                                                        {reviewBadge}
                                                    </Badge>

                                                    <div className="flex items-center gap-1.5">
                                                        {card.citation && (
                                                            <button
                                                                type="button"
                                                                aria-label={`View source for card ${card.cardIndex + 1}`}
                                                                title="View source"
                                                                onClick={() =>
                                                                    setPreviewCitation(
                                                                        card.citation,
                                                                    )
                                                                }
                                                                className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] items-center justify-center rounded-lg border border-border bg-surface text-ink-secondary transition-colors hover:border-primary hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                            >
                                                                <ImageIcon
                                                                    className="h-4 w-4 text-primary"
                                                                    strokeWidth={1.75}
                                                                    aria-hidden="true"
                                                                />
                                                            </button>
                                                        )}

                                                        <button
                                                            type="button"
                                                            onClick={() => handleStudyCard(card.id)}
                                                            className="inline-flex min-h-[44px] sm:min-h-[34px] items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:border-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                        >
                                                            Study
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </>
            )}

            <CitationPreviewModal
                citation={previewCitation}
                onClose={() => setPreviewCitation(null)}
            />
        </div>
    );
}
