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
    MoreHorizontal,
    Pencil,
    Trash2,
} from "lucide-react";
import {
    ChatCitation,
    deleteFlashcardDeck,
    FlashcardDeckDetail,
    FlashcardItem,
    FlashcardRating,
    getFlashcardDeck,
    updateFlashcardDeck,
} from "@/lib/api-client";
import {
    computeEarliestReviewInLocalized,
    formatNextReviewLocalized,
} from "@/lib/i18n-format";
import { useI18n } from "@/components/I18nProvider";
import { BottomSheet } from "@/components/BottomSheet";
import { CitationPreviewModal } from "@/components/CitationPreviewModal";
import { FlashcardSessionPlayer } from "@/components/studio/FlashcardSessionPlayer";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export default function FlashcardDeckPage() {
    const { t } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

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
    const [moreSheetOpen, setMoreSheetOpen] = useState(false);
    const [renameSheetOpen, setRenameSheetOpen] = useState(false);
    const [renameDraft, setRenameDraft] = useState("");
    const [renameError, setRenameError] = useState("");
    const [isRenaming, setIsRenaming] = useState(false);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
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
                        err instanceof Error ? err.message : tRef.current("flashcards.loadFailed"),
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
        return computeEarliestReviewInLocalized(deck.cards, t, nowMs);
    }, [deck, dueCards.length, nowMs, t]);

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

    async function executeDelete() {
        if (!deck || deck.status === "generating" || isDeleting) return;
        setIsDeleting(true);
        try {
            await deleteFlashcardDeck(deck.id);
            setDeleteConfirmOpen(false);
            router.push("/dashboard/studio");
        } catch (err) {
            setDeleteConfirmOpen(false);
            setError(err instanceof Error ? err.message : t("flashcards.deleteFailed"));
            setIsDeleting(false);
        }
    }

    function handleDelete() {
        if (!deck || deck.status === "generating" || isDeleting) return;
        setDeleteConfirmOpen(true);
    }

    function closeRenameSheet() {
        if (isRenaming) return;
        setRenameSheetOpen(false);
        setRenameDraft("");
        setRenameError("");
    }

    async function handleRenameSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!deck || isRenaming) return;
        const trimmed = renameDraft.trim();
        if (!trimmed) return;
        if (trimmed === deck.title) {
            closeRenameSheet();
            return;
        }
        setIsRenaming(true);
        setRenameError("");
        try {
            const updated = await updateFlashcardDeck(deck.id, { title: trimmed });
            setDeck(updated);
            setRenameSheetOpen(false);
            setRenameDraft("");
            setRenameError("");
        } catch (err) {
            setRenameError(err instanceof Error ? err.message : t("studio.renameFailed"));
        } finally {
            setIsRenaming(false);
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
                        <span>{t("flashcards.loadingDeck")}</span>
                    </div>
                </div>
            </div>
        );
    }

    if (!deck) {
        return (
            <div className="min-h-full bg-canvas pb-[env(safe-area-inset-bottom)]">
                <header className="sticky top-0 z-20 border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
                    <div className="flex min-h-[56px] items-center gap-3 px-3 py-1.5 sm:px-5">
                        <Link
                            href="/dashboard/studio"
                            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            <span>{t("studio.title")}</span>
                        </Link>
                    </div>
                </header>
                <div className="mx-auto max-w-2xl px-4 py-8 space-y-4">
                    <h1 className="text-xl font-bold tracking-tight text-ink">
                        {t("flashcards.unavailableTitle")}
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
                        <span>{error || t("flashcards.notFound")}</span>
                    </div>
                </div>
            </div>
        );
    }

    const isReady = deck.status === "ready";
    const activeCards = mode === "due" ? dueCards : deck.cards;

    return (
        <div className="min-h-full bg-canvas pb-[env(safe-area-inset-bottom)]">
            {/* Sticky Focus Topbar */}
            <header className="sticky top-0 z-20 border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
                {/* Mobile Single-Row Header: ← · Title · Counter · ⋯ */}
                <div className="flex md:hidden min-h-[52px] items-center gap-1.5 px-2 py-1.5">
                    <Link
                        href="/dashboard/studio"
                        aria-label={t("studio.title")}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-secondary transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                        <ArrowLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </Link>

                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                        {deck.title}
                    </span>

                    {isReady && (
                        <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-ink-muted">
                            {progress.current}/{progress.total}
                        </span>
                    )}

                    <button
                        type="button"
                        disabled={deck.status === "generating" || isDeleting}
                        aria-label={t("studio.moreActionsAria")}
                        onClick={() => setMoreSheetOpen(true)}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-secondary transition-colors active:bg-surface-hover disabled:opacity-40 cursor-pointer"
                    >
                        <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                </div>

                {/* Desktop Sticky Header */}
                <div className="hidden md:flex min-h-[56px] items-center gap-3 px-5 py-2">
                    {/* Left: Back link */}
                    <Link
                        href="/dashboard/studio"
                        className="order-1 inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs lg:text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                        <ArrowLeft
                            className="h-4 w-4 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span>{t("studio.title")}</span>
                    </Link>

                    {/* Right: Delete button */}
                    <div className="order-4 shrink-0">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={t("studio.deleteArtifact")}
                            disabled={deck.status === "generating" || isDeleting}
                            loading={isDeleting}
                            onClick={handleDelete}
                            className="px-2.5 text-ink-muted hover:text-danger"
                        >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>{t("studio.deleteArtifact")}</span>
                        </Button>
                    </div>

                    {/* Single Deck Title H1 */}
                    <div className="order-2 min-w-0 flex-1 flex items-center gap-2">
                        <span className="text-border-strong" aria-hidden="true">
                            /
                        </span>
                        <h1 className="min-w-0 flex-1 truncate text-sm lg:text-base font-bold tracking-tight text-ink">
                            {deck.title}
                        </h1>
                    </div>

                    {/* Counter */}
                    {isReady && (
                        <div className="order-3 flex items-center gap-2 shrink-0">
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
                        aria-label={t("flashcards.sessionProgressAria")}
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
                            {t("flashcards.creatingCards")}
                        </p>
                    </Card>
                </div>
            ) : deck.status === "failed" ? (
                <div className="mx-auto max-w-xl px-4 py-12">
                    <Card className="p-6 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-lg font-semibold text-ink">{deck.title}</h2>
                            <Badge variant="danger">{t("studio.statusFailed")}</Badge>
                        </div>
                        <p className="text-sm text-danger-ink">
                            {deck.errorMessage || t("flashcards.generationFailed")}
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
                        {/* Unified Smart Schedule Switch Bar (compact single-line on mobile) */}
                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 rounded-xl border border-border bg-surface px-3 py-2 sm:px-4 sm:py-2.5">
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-ink truncate">
                                    {mode === "due"
                                        ? t("flashcards.smartScheduleOn")
                                        : dueCards.length === 0
                                        ? t("flashcards.allCaughtUpToday")
                                        : t("flashcards.freePractice")}
                                </p>
                                <p className="hidden sm:block text-xs text-ink-muted">
                                    {mode === "due"
                                        ? t("flashcards.smartScheduleOnDesc")
                                        : dueCards.length === 0
                                        ? t("flashcards.allCaughtUpPracticeDesc", {
                                              count: deck.cards.length,
                                          })
                                        : t("flashcards.freePracticeDesc", {
                                              total: deck.cards.length,
                                              due: dueCards.length,
                                          })}
                                </p>
                            </div>

                            {dueCards.length === 0 && mode !== "due" ? (
                                <Badge variant="success" className="shrink-0 py-1 px-2.5 text-xs">
                                    <CheckCircle2
                                        className="h-3.5 w-3.5 shrink-0"
                                        strokeWidth={2}
                                        aria-hidden="true"
                                    />
                                    <span>{t("flashcards.doneForToday")}</span>
                                    {earliestNextReviewLabel ? (
                                        <span className="border-l border-success/30 pl-1.5 font-mono tabular-nums">
                                            {earliestNextReviewLabel}
                                        </span>
                                    ) : null}
                                </Badge>
                            ) : (
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={mode === "due"}
                                    aria-label={t("flashcards.smartSchedule")}
                                    onClick={() =>
                                        handleSwitchMode(mode === "due" ? "practice" : "due")
                                    }
                                    className="inline-flex min-h-[44px] sm:min-h-[32px] shrink-0 items-center gap-2.5 rounded-lg px-1 text-xs font-semibold text-ink transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    <span>{t("flashcards.smartSchedule")}</span>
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
                                {t("flashcards.cardsInSet")} (
                                <span className="font-mono tabular-nums">
                                    {deck.cards.length}
                                </span>
                                )
                            </h2>

                            <div
                                role="group"
                                aria-label={t("flashcards.filterCardsAria")}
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
                                    {t("flashcards.filterAllCount", { count: deck.cards.length })}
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
                                    {t("flashcards.filterDueCount", { count: dueCards.length })}
                                </button>
                            </div>
                        </div>

                        {visibleListCards.length === 0 ? (
                            <Card className="p-6 text-center text-sm text-ink-muted">
                                {t("flashcards.allCaughtUpNoCards")}
                            </Card>
                        ) : (
                            <div className="space-y-3">
                                {visibleListCards.map((card) => {
                                    const targetMs = Date.parse(card.nextReviewAt);
                                    const isDueBadge =
                                        !Number.isFinite(targetMs) || targetMs <= nowMs;
                                    const reviewBadge = formatNextReviewLocalized(
                                        card.nextReviewAt,
                                        t,
                                        nowMs,
                                    );
                                    return (
                                        <div
                                            key={card.id}
                                            className="rounded-xl border border-border bg-surface p-4 sm:p-5 transition-colors hover:border-border-strong"
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-stretch gap-4">
                                                {/* Prompt */}
                                                <div className="sm:w-[38%] sm:min-w-0 sm:pr-4 sm:border-r sm:border-border">
                                                    <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                                                        {t("flashcards.promptLabel")}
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
                                                        {t("flashcards.answerLabel")}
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
                                                                aria-label={t("flashcards.viewSourceForCardAria", {
                                                                    index: card.cardIndex + 1,
                                                                })}
                                                                title={t("flashcards.viewSource")}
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
                                                            {t("flashcards.studyCard")}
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

            {/* Deck More Actions Sheet (Rename / Delete) */}
            <BottomSheet
                open={moreSheetOpen}
                onClose={() => setMoreSheetOpen(false)}
                title={deck.title}
            >
                <div className="px-4 pb-6 pt-1 space-y-1">
                    <button
                        type="button"
                        onClick={() => {
                            setMoreSheetOpen(false);
                            setRenameDraft(deck.title);
                            setRenameError("");
                            setRenameSheetOpen(true);
                        }}
                        className="flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3.5 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-hover active:bg-surface-subtle cursor-pointer"
                    >
                        <Pencil className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("studio.renameArtifact")}</span>
                    </button>
                    <button
                        type="button"
                        disabled={deck.status === "generating" || isDeleting}
                        onClick={() => {
                            setMoreSheetOpen(false);
                            setDeleteConfirmOpen(true);
                        }}
                        className="flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3.5 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft/50 active:bg-danger-soft disabled:opacity-40 cursor-pointer"
                    >
                        <Trash2 className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("studio.deleteArtifact")}</span>
                    </button>
                </div>
            </BottomSheet>

            {/* Rename Deck Sheet */}
            <BottomSheet
                open={renameSheetOpen}
                onClose={closeRenameSheet}
                title={t("studio.renameTitle")}
            >
                <form onSubmit={handleRenameSubmit} className="px-4 pb-6 pt-2 space-y-4">
                    <div className="space-y-1.5">
                        <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            placeholder={t("studio.renamePlaceholder")}
                            aria-label={t("studio.renamePlaceholder")}
                            disabled={isRenaming}
                            maxLength={255}
                            autoFocus
                            className="h-11 w-full rounded-xl border border-border bg-canvas px-3.5 text-base text-ink placeholder:text-ink-muted outline-none focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
                        />
                        {renameError && (
                            <p role="alert" className="text-xs text-danger-ink">
                                {renameError}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isRenaming}
                            onClick={closeRenameSheet}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            loading={isRenaming}
                            disabled={isRenaming || !renameDraft.trim()}
                        >
                            {t("common.save")}
                        </Button>
                    </div>
                </form>
            </BottomSheet>

            {/* Confirm Delete Deck Sheet */}
            <BottomSheet
                open={deleteConfirmOpen}
                onClose={() => {
                    if (!isDeleting) setDeleteConfirmOpen(false);
                }}
                title={t("studio.deleteConfirmTitle")}
            >
                <div className="px-4 pb-6 pt-1 space-y-4">
                    <p className="text-sm text-ink-secondary">
                        {t("studio.deleteItemConfirm", { title: deck.title })}
                    </p>
                    <div className="flex items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isDeleting}
                            onClick={() => setDeleteConfirmOpen(false)}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            loading={isDeleting}
                            disabled={isDeleting}
                            onClick={() => void executeDelete()}
                        >
                            {t("studio.deleteConfirmAction")}
                        </Button>
                    </div>
                </div>
            </BottomSheet>
        </div>
    );
}
