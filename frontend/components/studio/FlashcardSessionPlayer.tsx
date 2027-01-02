"use client";

import Link from "next/link";
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    HelpCircle,
    ImageIcon,
    Maximize2,
    Minimize2,
    RotateCcw,
    Shuffle,
    X,
} from "lucide-react";
import {
    ChatCitation,
    FlashcardItem,
    FlashcardRating,
    reviewFlashcard,
} from "@/lib/api-client";
import { formatSm2IntervalLocalized } from "@/lib/i18n-format";
import { useI18n } from "@/components/I18nProvider";
import { CitationPreviewModal } from "@/components/CitationPreviewModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export interface FlashcardSessionPlayerProps {
    title: string;
    backHref: string;
    cards: FlashcardItem[];
    mode: "due" | "practice";
    initialIndex?: number;
    onProgressChange?: (info: { current: number; total: number; percent: number }) => void;
    onCardReviewed?: (updatedCard: FlashcardItem, rating: FlashcardRating) => void;
    onSwitchToPractice?: () => void;
}

type PracticeStatus = "learning" | "known";

function shuffleCards(items: FlashcardItem[]): FlashcardItem[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function isShortSingleLineMarkdown(md: string): boolean {
    const trimmed = md.trim();
    if (/^(\d+[.)]|[-*+])\s+/.test(trimmed)) return false;
    return trimmed.length <= 140 && !trimmed.includes("\n") && !trimmed.includes("```");
}

function clampIndex(index: number | undefined, length: number): number {
    if (length <= 0) return 0;
    const raw = index ?? 0;
    return Math.max(0, Math.min(raw, length - 1));
}

export function FlashcardSessionPlayer({
    title,
    backHref,
    cards,
    mode,
    initialIndex,
    onProgressChange,
    onCardReviewed,
    onSwitchToPractice,
}: FlashcardSessionPlayerProps) {
    const { t } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    // Shared UI state
    const [isFlipped, setIsFlipped] = useState(false);
    const [previewCitation, setPreviewCitation] = useState<ChatCitation | null>(null);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [showShortcuts, setShowShortcuts] = useState(false);

    // Due (SM-2) queue state
    const [dueInitialCount] = useState(cards.length);
    const [dueQueue, setDueQueue] = useState<FlashcardItem[]>(cards);
    const [dueCompletedCount, setDueCompletedCount] = useState(0);
    const [requeuedIds, setRequeuedIds] = useState<Record<string, boolean>>({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState("");

    // Practice (Quizlet finite indexed pass) state
    const [baseCards, setBaseCards] = useState<FlashcardItem[]>(cards);
    const [orderedCards, setOrderedCards] = useState<FlashcardItem[]>(cards);
    const [isShuffled, setIsShuffled] = useState(false);
    const [currentIndex, setCurrentIndex] = useState(() =>
        clampIndex(initialIndex, cards.length),
    );
    const [statuses, setStatuses] = useState<Record<string, PracticeStatus>>({});
    const [isRoundComplete, setIsRoundComplete] = useState(false);

    // Refs for focus hygiene, click-outside, and progress dedupe
    const playerRootRef = useRef<HTMLDivElement | null>(null);
    const frontFaceRef = useRef<HTMLDivElement | null>(null);
    const backFaceRef = useRef<HTMLDivElement | null>(null);
    const viewSourceBtnRef = useRef<HTMLButtonElement | null>(null);
    const shortcutsWrapperRef = useRef<HTMLDivElement | null>(null);
    const lastProgressRef = useRef<{ current: number; total: number; percent: number } | null>(
        null,
    );
    const onProgressChangeRef = useRef(onProgressChange);

    useEffect(() => {
        onProgressChangeRef.current = onProgressChange;
    }, [onProgressChange]);

    // Derived practice counters (never double-counted on step-back re-grade)
    const learningCount = useMemo(
        () => baseCards.filter((c) => statuses[c.id] === "learning").length,
        [baseCards, statuses],
    );
    const knownCount = useMemo(
        () => baseCards.filter((c) => statuses[c.id] === "known").length,
        [baseCards, statuses],
    );

    const currentCard =
        mode === "due" ? (dueQueue[0] ?? null) : (orderedCards[currentIndex] ?? null);

    const isEmptySession =
        mode === "due" ? dueInitialCount === 0 : baseCards.length === 0;

    const isFinished =
        mode === "due"
            ? dueInitialCount > 0 && dueQueue.length === 0
            : baseCards.length > 0 && isRoundComplete;

    // Progress info emitted safely when values change
    const progressInfo = useMemo(() => {
        if (isEmptySession) {
            return { current: 0, total: 0, percent: 0 };
        }
        if (mode === "due") {
            const total = dueInitialCount;
            if (dueQueue.length === 0) {
                return { current: total, total, percent: 100 };
            }
            const current = Math.min(dueCompletedCount + 1, total);
            const percent = Math.min(
                100,
                Math.round((dueCompletedCount / Math.max(1, total)) * 100),
            );
            return { current, total, percent };
        }

        const total = orderedCards.length;
        if (total === 0) {
            return { current: 0, total: 0, percent: 0 };
        }
        if (isRoundComplete) {
            return { current: total, total, percent: 100 };
        }
        const current = Math.min(currentIndex + 1, total);
        const percent = Math.min(
            100,
            Math.round((currentIndex / Math.max(1, total)) * 100),
        );
        return { current, total, percent };
    }, [
        isEmptySession,
        mode,
        dueInitialCount,
        dueQueue.length,
        dueCompletedCount,
        orderedCards.length,
        isRoundComplete,
        currentIndex,
    ]);

    useEffect(() => {
        const prev = lastProgressRef.current;
        if (
            prev &&
            prev.current === progressInfo.current &&
            prev.total === progressInfo.total &&
            prev.percent === progressInfo.percent
        ) {
            return;
        }
        lastProgressRef.current = progressInfo;
        onProgressChangeRef.current?.(progressInfo);
    }, [progressInfo]);

    // Never leave focus trapped on an aria-hidden card face after flip
    useEffect(() => {
        const active = document.activeElement;
        if (isFlipped && active === frontFaceRef.current) {
            backFaceRef.current?.focus({ preventScroll: true });
        } else if (!isFlipped && active === backFaceRef.current) {
            frontFaceRef.current?.focus({ preventScroll: true });
        }
    }, [isFlipped]);

    // Lock body scroll while in fullscreen mode
    useEffect(() => {
        if (!isFullscreen) return;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, [isFullscreen]);

    // Close shortcuts popover on outside pointer click
    useEffect(() => {
        if (!showShortcuts) return;
        function handlePointerDown(e: MouseEvent) {
            if (
                shortcutsWrapperRef.current &&
                !shortcutsWrapperRef.current.contains(e.target as Node)
            ) {
                setShowShortcuts(false);
            }
        }
        document.addEventListener("mousedown", handlePointerDown);
        return () => document.removeEventListener("mousedown", handlePointerDown);
    }, [showShortcuts]);

    const toggleFlip = useCallback(() => {
        setIsFlipped((prev) => !prev);
    }, []);

    function handleCardFaceKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
        if (e.key === "Enter" || e.key === " " || e.code === "Space") {
            e.preventDefault();
            e.stopPropagation();
            toggleFlip();
        }
    }

    async function handleRate(rating: FlashcardRating) {
        if (mode !== "due" || !currentCard || isSubmitting) return;
        setError("");
        setIsSubmitting(true);
        try {
            const updated = await reviewFlashcard(currentCard.id, rating);
            onCardReviewed?.(updated, rating);
            if (rating === "again") {
                setDueQueue((prev) => [...prev.slice(1), updated]);
                setRequeuedIds((prev) => ({ ...prev, [updated.id]: true }));
            } else {
                setDueQueue((prev) => prev.slice(1));
                setDueCompletedCount((c) => c + 1);
            }
            setIsFlipped(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : tRef.current("flashcards.reviewFailed"));
        } finally {
            setIsSubmitting(false);
        }
    }

    function handleDueRestart() {
        setDueQueue(cards);
        setDueCompletedCount(0);
        setRequeuedIds({});
        setIsFlipped(false);
        setError("");
    }

    function handleToggleShuffle() {
        const nextShuffled = !isShuffled;
        setIsShuffled(nextShuffled);
        setOrderedCards(nextShuffled ? shuffleCards(baseCards) : baseCards);
        setCurrentIndex(0);
        setIsFlipped(false);
    }

    function handlePracticeRestart() {
        setOrderedCards(isShuffled ? shuffleCards(baseCards) : baseCards);
        setCurrentIndex(0);
        setStatuses({});
        setIsRoundComplete(false);
        setIsFlipped(false);
    }

    function handlePrevious() {
        if (currentIndex <= 0) return;
        setCurrentIndex((i) => Math.max(0, i - 1));
        setIsFlipped(false);
    }

    function handleNext() {
        if (currentIndex >= orderedCards.length - 1) return;
        setCurrentIndex((i) => Math.min(orderedCards.length - 1, i + 1));
        setIsFlipped(false);
    }

    function handlePracticeMark(status: PracticeStatus) {
        if (mode !== "practice" || !currentCard) return;
        setStatuses((prev) => ({ ...prev, [currentCard.id]: status }));
        setIsFlipped(false);
        if (currentIndex + 1 >= orderedCards.length) {
            setIsRoundComplete(true);
        } else {
            setCurrentIndex((i) => i + 1);
        }
    }

    function handleStudyMissed() {
        const missed = baseCards.filter((c) => statuses[c.id] === "learning");
        if (missed.length === 0) return;
        setBaseCards(missed);
        setOrderedCards(isShuffled ? shuffleCards(missed) : missed);
        setCurrentIndex(0);
        setStatuses({});
        setIsRoundComplete(false);
        setIsFlipped(false);
    }

    function handlePracticeFullDeck() {
        setBaseCards(cards);
        setOrderedCards(isShuffled ? shuffleCards(cards) : cards);
        setCurrentIndex(0);
        setStatuses({});
        setIsRoundComplete(false);
        setIsFlipped(false);
    }

    function handleCloseCitation() {
        setPreviewCitation(null);
        const active = document.activeElement;
        if (
            active instanceof HTMLElement &&
            (active === viewSourceBtnRef.current ||
                (playerRootRef.current?.contains(active) &&
                    Boolean(active.closest("button, a"))))
        ) {
            active.blur();
        }
        viewSourceBtnRef.current?.blur();
    }

    const keyDownHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});

    useEffect(() => {
        keyDownHandlerRef.current = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                if (
                    previewCitation !== null ||
                    document.querySelector('[role="dialog"]') !== null
                ) {
                    return;
                }
                if (showShortcuts) {
                    e.preventDefault();
                    setShowShortcuts(false);
                    return;
                }
                if (isFullscreen) {
                    e.preventDefault();
                    setIsFullscreen(false);
                }
                return;
            }

            if (
                previewCitation !== null ||
                showShortcuts ||
                isSubmitting ||
                isFinished ||
                isEmptySession ||
                document.querySelector('[role="dialog"]') !== null
            ) {
                return;
            }

            if (e.metaKey || e.ctrlKey || e.altKey) return;

            const target = e.target as HTMLElement | null;
            if (
                target &&
                target.closest(
                    'input, textarea, select, [contenteditable="true"], [role="dialog"]',
                )
            ) {
                return;
            }

            if (e.code === "Space" || e.key === " ") {
                if (target && target.closest('button, a, [role="button"]')) {
                    return;
                }
                e.preventDefault();
                toggleFlip();
                return;
            }

            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                toggleFlip();
                return;
            }

            if (mode === "practice") {
                if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    handlePrevious();
                    return;
                }
                if (e.key === "ArrowRight") {
                    e.preventDefault();
                    handleNext();
                    return;
                }
            }

            if (!isFlipped) return;

            if (mode === "due") {
                if (e.key === "1") {
                    e.preventDefault();
                    void handleRate("again");
                } else if (e.key === "2") {
                    e.preventDefault();
                    void handleRate("good");
                }
                return;
            }

            if (e.key === "1") {
                e.preventDefault();
                handlePracticeMark("learning");
            } else if (e.key === "2") {
                e.preventDefault();
                handlePracticeMark("known");
            }
        };
    });

    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            keyDownHandlerRef.current(e);
        }
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, []);

    // Empty deck / no due cards state
    if (isEmptySession) {
        return (
            <Card className="p-8 text-center space-y-3">
                <CheckCircle2
                    className="mx-auto h-8 w-8 text-success"
                    strokeWidth={1.75}
                    aria-hidden="true"
                />
                <h2 className="text-lg font-semibold text-ink">
                    {mode === "due" ? t("studio.allCaughtUp") : t("flashcards.emptyDeck")}
                </h2>
                <p className="text-sm text-ink-muted">
                    {mode === "due"
                        ? t("flashcards.noDueCards")
                        : t("flashcards.noDueCardsBody")}
                </p>
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                    {mode === "due" && onSwitchToPractice && (
                        <Button
                            type="button"
                            variant="primary"
                            size="md"
                            onClick={onSwitchToPractice}
                            className="min-h-[44px] sm:min-h-[36px]"
                        >
                            {t("flashcards.practiceAllCards")}
                        </Button>
                    )}
                    <Link
                        href={backHref}
                        className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        {t("flashcards.backToStudio")}
                    </Link>
                </div>
            </Card>
        );
    }

    const wrapperClassName = isFullscreen
        ? "fixed inset-0 z-40 bg-canvas flex flex-col overflow-y-auto p-4 sm:p-8"
        : "";
    const innerClassName = isFullscreen ? "my-auto mx-auto w-full max-w-3xl space-y-4" : "space-y-4";

    if (isFinished) {
        const reviewedCount = mode === "due" ? dueCompletedCount : baseCards.length;
        return (
            <div ref={playerRootRef} className={wrapperClassName}>
                <div className={innerClassName}>
                    {isFullscreen && (
                        <div className="flex items-center justify-between gap-2 pb-1">
                            <span className="truncate text-sm font-semibold text-ink">{title}</span>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setIsFullscreen(false)}
                                className="min-h-[44px] sm:min-h-[32px]"
                            >
                                <Minimize2
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                                {t("flashcards.exitFullscreen")}
                            </Button>
                        </div>
                    )}

                    <Card className="p-8 text-center space-y-4">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success">
                            <CheckCircle2 className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold tracking-tight text-ink">
                                {t("flashcards.sessionComplete")}
                            </h2>
                            <p className="mt-1 text-sm text-ink-secondary">
                                {mode === "due"
                                    ? t("flashcards.sessionCompleteDueBody", {
                                          count: reviewedCount,
                                      })
                                    : t("flashcards.sessionCompletePracticeBody", {
                                          count: reviewedCount,
                                      })}
                            </p>
                        </div>

                        {mode === "practice" && (
                            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                <Badge variant="success" className="font-mono tabular-nums">
                                    {t("flashcards.knowCount", { count: knownCount })}
                                </Badge>
                                <Badge variant="warning" className="font-mono tabular-nums">
                                    {t("flashcards.stillLearningCount", { count: learningCount })}
                                </Badge>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                            {mode === "practice" && learningCount > 0 && (
                                <Button
                                    type="button"
                                    variant="primary"
                                    size="md"
                                    onClick={handleStudyMissed}
                                    className="min-h-[44px] sm:min-h-[36px]"
                                >
                                    {t("flashcards.studyMissedCards", { count: learningCount })}
                                </Button>
                            )}
                            {(mode === "practice" ? baseCards.length > 0 : cards.length > 0) && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="md"
                                    onClick={
                                        mode === "due" ? handleDueRestart : handlePracticeRestart
                                    }
                                    className="min-h-[44px] sm:min-h-[36px]"
                                >
                                    <RotateCcw
                                        className="h-4 w-4"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                    {t("flashcards.runAgain")}
                                </Button>
                            )}
                            {mode === "practice" && baseCards.length < cards.length && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="md"
                                    onClick={handlePracticeFullDeck}
                                    className="min-h-[44px] sm:min-h-[36px]"
                                >
                                    {t("flashcards.practiceFullDeck")}
                                </Button>
                            )}
                            {mode === "due" && onSwitchToPractice && (
                                <Button
                                    type="button"
                                    variant="primary"
                                    size="md"
                                    onClick={onSwitchToPractice}
                                    className="min-h-[44px] sm:min-h-[36px]"
                                >
                                    {t("flashcards.practiceAllCards")}
                                </Button>
                            )}
                            <Link
                                href={backHref}
                                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                {t("flashcards.backToStudio")}
                            </Link>
                        </div>
                    </Card>
                </div>
            </div>
        );
    }

    if (!currentCard) {
        return null;
    }

    const frontShort = isShortSingleLineMarkdown(currentCard.frontMarkdown);
    const backShort = isShortSingleLineMarkdown(currentCard.backMarkdown);
    const currentPracticeStatus =
        mode === "practice" ? statuses[currentCard.id] : undefined;

    return (
        <>
        <div ref={playerRootRef} className={wrapperClassName}>
            <div className={innerClassName}>
                {/* Fullscreen header bar */}
                {isFullscreen && (
                    <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                        <div className="min-w-0 flex items-center gap-2.5">
                            <span className="truncate text-sm font-semibold text-ink">{title}</span>
                            <span className="font-mono text-xs tabular-nums text-ink-muted shrink-0">
                                {progressInfo.current} / {progressInfo.total}
                            </span>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={t("flashcards.exitFullscreen")}
                            onClick={() => setIsFullscreen(false)}
                            className="min-h-[44px] sm:min-h-[32px] shrink-0"
                        >
                            <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>{t("flashcards.exitFullscreenShort")}</span>
                        </Button>
                    </div>
                )}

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

                {/* Practice Mode Live Counters + View Source on one clean strip */}
                {(mode === "practice" ||
                    (mode === "due" && requeuedIds[currentCard.id]) ||
                    currentCard.citation !== null) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            {mode === "practice" && (
                                <>
                                    <span className="inline-flex items-center rounded-full border border-warning/30 bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning">
                                        {t("flashcards.stillLearningCount", { count: learningCount })}
                                    </span>
                                    <span className="inline-flex items-center rounded-full border border-success/30 bg-success-soft px-2.5 py-1 text-xs font-medium text-success">
                                        {t("flashcards.knowCount", { count: knownCount })}
                                    </span>
                                </>
                            )}
                            {mode === "due" && requeuedIds[currentCard.id] && (
                                <Badge variant="warning">{t("flashcards.reviewAgainBadge")}</Badge>
                            )}
                        </div>

                        {currentCard.citation && (
                            <button
                                ref={viewSourceBtnRef}
                                type="button"
                                onClick={() => setPreviewCitation(currentCard.citation)}
                                className="ml-auto inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 rounded-full sm:rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-primary hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                            >
                                <ImageIcon
                                    className="h-3.5 w-3.5 text-primary"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                                <span>{t("flashcards.viewSource")}</span>
                            </button>
                        )}
                    </div>
                )}

                {/* Accessible CSS Grid 3D Flip Card */}
                <div className="studio-flip-scene">
                    <div className={`studio-flip-card ${isFlipped ? "is-flipped" : ""}`}>
                        {/* Front Face (Prompt) */}
                        <div
                            ref={frontFaceRef}
                            role="button"
                            aria-pressed={isFlipped}
                            tabIndex={!isFlipped ? 0 : -1}
                            aria-hidden={isFlipped}
                            onClick={toggleFlip}
                            onKeyDown={handleCardFaceKeyDown}
                            className={`studio-flip-face flex min-h-[280px] sm:min-h-[360px] min-w-0 w-full flex-col justify-between rounded-2xl border border-border bg-surface p-6 sm:p-10 text-left transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                !isFlipped ? "" : "pointer-events-none"
                            }`}
                        >
                            <div className="flex w-full items-center justify-between gap-2 text-[11px] text-ink-muted">
                                <span className="font-medium uppercase tracking-wider">{t("flashcards.promptLabel")}</span>
                            </div>

                            <div
                                className={`my-auto py-4 w-full min-w-0 overflow-x-auto break-words prose max-w-none text-ink leading-relaxed prose-headings:font-semibold prose-headings:text-ink prose-strong:text-ink prose-code:text-ink prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink ${
                                    frontShort
                                        ? "text-center text-lg sm:text-2xl font-medium prose-p:my-0"
                                        : "prose-sm sm:prose-base"
                                }`}
                            >
                                <ReactMarkdown
                                    remarkPlugins={[remarkGfm, remarkMath]}
                                    rehypePlugins={[
                                        [rehypeKatex, { trust: false, maxSize: 10, maxExpand: 1000 }],
                                    ]}
                                    components={{
                                        img: () => null,
                                        a: ({ children }) => <span>{children}</span>,
                                    }}
                                >
                                    {currentCard.frontMarkdown}
                                </ReactMarkdown>
                            </div>

                            <div className="flex w-full items-center justify-center sm:justify-start gap-2 text-[11px] text-ink-muted">
                                <span className="sm:hidden">{t("flashcards.tapToFlipMobile")}</span>
                                <span className="hidden sm:inline">{t("flashcards.clickOrSpaceFlipPrompt")}</span>
                            </div>
                        </div>

                        {/* Back Face (Answer) */}
                        <div
                            ref={backFaceRef}
                            role="button"
                            aria-pressed={isFlipped}
                            tabIndex={isFlipped ? 0 : -1}
                            aria-hidden={!isFlipped}
                            onClick={toggleFlip}
                            onKeyDown={handleCardFaceKeyDown}
                            className={`studio-flip-face studio-flip-back flex min-h-[280px] sm:min-h-[360px] min-w-0 w-full flex-col justify-between rounded-2xl border border-border bg-surface p-6 sm:p-10 text-left transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                isFlipped ? "" : "pointer-events-none"
                            }`}
                        >
                            <div className="flex w-full items-center justify-between gap-2 text-[11px] text-ink-muted">
                                <span className="font-medium uppercase tracking-wider text-primary">
                                    {t("flashcards.answerLabel")}
                                </span>
                            </div>

                            <div
                                className={`my-auto py-4 w-full min-w-0 overflow-x-auto break-words prose max-w-none text-ink leading-relaxed prose-headings:font-semibold prose-headings:text-ink prose-strong:text-ink prose-code:text-ink prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink ${
                                    backShort
                                        ? "text-center text-lg sm:text-2xl font-medium prose-p:my-0"
                                        : "prose-sm sm:prose-base"
                                }`}
                            >
                                <ReactMarkdown
                                    remarkPlugins={[remarkGfm, remarkMath]}
                                    rehypePlugins={[
                                        [rehypeKatex, { trust: false, maxSize: 10, maxExpand: 1000 }],
                                    ]}
                                    components={{
                                        img: () => null,
                                        a: ({ children }) => <span>{children}</span>,
                                    }}
                                >
                                    {currentCard.backMarkdown}
                                </ReactMarkdown>
                            </div>

                            <div className="flex w-full items-center justify-center sm:justify-start gap-2 text-[11px] text-ink-muted">
                                <span className="sm:hidden">{t("flashcards.tapToFlipBackMobile")}</span>
                                <span className="hidden sm:inline">{t("flashcards.clickOrSpaceFlipBack")}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Bottom Transport & Rating Dock */}
                {mode === "due" ? (
                    !isFlipped ? (
                        <div className="flex justify-center pt-1">
                            <Button
                                type="button"
                                variant="primary"
                                size="lg"
                                onClick={toggleFlip}
                                className="min-h-[44px] min-w-[200px]"
                            >
                                <span>{t("flashcards.showAnswer")}</span>
                                <kbd className="hidden sm:inline rounded bg-white/20 px-1.5 py-0.5 font-mono text-[11px] text-white">
                                    Space
                                </kbd>
                            </Button>
                        </div>
                    ) : (
                        <div className="mx-auto grid w-full max-w-lg grid-cols-2 gap-3 pt-1">
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => void handleRate("again")}
                                className="flex min-h-[54px] items-center justify-between gap-2 rounded-xl border border-warning/35 bg-surface px-4 py-2.5 text-left transition-colors hover:bg-warning-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                                <span className="flex items-center gap-2 min-w-0">
                                    <X
                                        className="h-4 w-4 shrink-0 text-warning"
                                        strokeWidth={2}
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-sm font-semibold text-warning leading-tight">
                                            {t("flashcards.stillLearning")}
                                        </span>
                                        <span className="mt-0.5 block text-[11px] font-medium text-ink-muted leading-tight">
                                            {t("flashcards.askAgainSoon")}
                                        </span>
                                    </span>
                                </span>
                                <kbd className="hidden sm:inline shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                                    1
                                </kbd>
                            </button>
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => void handleRate("good")}
                                className="flex min-h-[54px] items-center justify-between gap-2 rounded-xl border border-success/35 bg-surface px-4 py-2.5 text-left transition-colors hover:bg-success-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                                <span className="flex items-center gap-2 min-w-0">
                                    <Check
                                        className="h-4 w-4 shrink-0 text-success"
                                        strokeWidth={2}
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-sm font-semibold text-success leading-tight">
                                            {t("flashcards.knowLabel")}
                                        </span>
                                        <span className="mt-0.5 block text-[11px] font-medium text-ink-muted leading-tight">
                                            {t("flashcards.reviewIn", {
                                                interval: formatSm2IntervalLocalized(
                                                    currentCard,
                                                    "good",
                                                    t,
                                                ),
                                            })}
                                        </span>
                                    </span>
                                </span>
                                <kbd className="hidden sm:inline shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                                    2
                                </kbd>
                            </button>
                        </div>
                    )
                ) : (
                    <div className="pt-1">
                        {/* Mobile Practice Dock: 2 balanced rows, icon-only Shuffle/Restart, no Fullscreen/Shortcuts */}
                        <div className="sm:hidden space-y-2.5">
                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => handlePracticeMark("learning")}
                                    className={`inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        currentPracticeStatus === "learning"
                                            ? "border-warning bg-warning-soft text-warning"
                                            : "border-warning/35 bg-surface text-warning active:bg-warning-soft"
                                    }`}
                                >
                                    <X className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    <span>{t("flashcards.stillLearning")}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handlePracticeMark("known")}
                                    className={`inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        currentPracticeStatus === "known"
                                            ? "border-success bg-success-soft text-success"
                                            : "border-success/35 bg-surface text-success active:bg-success-soft"
                                    }`}
                                >
                                    <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    <span>{t("flashcards.knowLabel")}</span>
                                </button>
                            </div>

                            <div className="flex items-center justify-between pt-0.5">
                                <button
                                    type="button"
                                    aria-label={t("flashcards.previousCardAria")}
                                    title={t("flashcards.previousCardTitle")}
                                    disabled={currentIndex === 0}
                                    onClick={handlePrevious}
                                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border-strong bg-surface text-ink transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>

                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        aria-pressed={isShuffled}
                                        aria-label={t("flashcards.shuffle")}
                                        title={
                                            isShuffled
                                                ? t("flashcards.shuffleOffTitle")
                                                : t("flashcards.shuffleTitle")
                                        }
                                        onClick={handleToggleShuffle}
                                        className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                            isShuffled
                                                ? "border-primary bg-primary-soft text-primary"
                                                : "border-border-strong bg-surface text-ink-secondary active:bg-surface-hover"
                                        }`}
                                    >
                                        <Shuffle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                    </button>

                                    <button
                                        type="button"
                                        aria-label={t("flashcards.restartPracticeAria")}
                                        title={t("flashcards.restart")}
                                        onClick={handlePracticeRestart}
                                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border-strong bg-surface text-ink-secondary transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                    >
                                        <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    aria-label={t("flashcards.nextCardAria")}
                                    title={t("flashcards.nextCardTitle")}
                                    disabled={currentIndex >= orderedCards.length - 1}
                                    onClick={handleNext}
                                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border-strong bg-surface text-ink transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                            </div>
                        </div>

                        {/* Desktop Practice Dock: 3-zone layout (Shuffle icon-only with aria-label) */}
                        <div className="hidden sm:flex items-center justify-between gap-2">
                            {/* Left zone: Shuffle + Restart */}
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    aria-pressed={isShuffled}
                                    aria-label={t("flashcards.shuffle")}
                                    onClick={handleToggleShuffle}
                                    title={
                                        isShuffled
                                            ? t("flashcards.shuffleOffTitle")
                                            : t("flashcards.shuffleTitle")
                                    }
                                    className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        isShuffled
                                            ? "border-primary bg-primary-soft text-primary"
                                            : "border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                    }`}
                                >
                                    <Shuffle
                                        className="h-4 w-4 shrink-0"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                </button>

                                <button
                                    type="button"
                                    aria-label={t("flashcards.restartPracticeAria")}
                                    title={t("flashcards.restart")}
                                    onClick={handlePracticeRestart}
                                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    <RotateCcw
                                        className="h-3.5 w-3.5 shrink-0"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                    <span className="hidden md:inline">{t("flashcards.restart")}</span>
                                </button>
                            </div>

                            {/* Center zone: Previous, Still learning, Know, Next */}
                            <div className="flex items-center justify-center gap-2">
                                <button
                                    type="button"
                                    aria-label={t("flashcards.previousCardAria")}
                                    title={t("flashcards.previousCardTitle")}
                                    disabled={currentIndex === 0}
                                    onClick={handlePrevious}
                                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border-strong bg-surface text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => handlePracticeMark("learning")}
                                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        currentPracticeStatus === "learning"
                                            ? "border-warning bg-warning-soft text-warning"
                                            : "border-warning/35 bg-surface text-warning hover:bg-warning-soft"
                                    }`}
                                >
                                    <X className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    <span>{t("flashcards.stillLearning")}</span>
                                    <kbd className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                                        1
                                    </kbd>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => handlePracticeMark("known")}
                                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        currentPracticeStatus === "known"
                                            ? "border-success bg-success-soft text-success"
                                            : "border-success/35 bg-surface text-success hover:bg-success-soft"
                                    }`}
                                >
                                    <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    <span>{t("flashcards.knowLabel")}</span>
                                    <kbd className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                                        2
                                    </kbd>
                                </button>

                                <button
                                    type="button"
                                    aria-label={t("flashcards.nextCardAria")}
                                    title={t("flashcards.nextCardTitle")}
                                    disabled={currentIndex >= orderedCards.length - 1}
                                    onClick={handleNext}
                                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border-strong bg-surface text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                            </div>

                            {/* Right zone: Fullscreen + Keyboard Shortcuts popover */}
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    aria-pressed={isFullscreen}
                                    aria-label={
                                        isFullscreen
                                            ? t("flashcards.exitFullscreen")
                                            : t("flashcards.enterFullscreen")
                                    }
                                    title={
                                        isFullscreen
                                            ? t("flashcards.exitFullscreenTitle")
                                            : t("flashcards.fullscreenTitle")
                                    }
                                    onClick={() => setIsFullscreen((prev) => !prev)}
                                    className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        isFullscreen
                                            ? "border-primary bg-primary-soft text-primary"
                                            : "border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                    }`}
                                >
                                    {isFullscreen ? (
                                        <Minimize2
                                            className="h-4 w-4"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Maximize2
                                            className="h-4 w-4"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    )}
                                </button>

                                <div ref={shortcutsWrapperRef} className="relative">
                                    <button
                                        type="button"
                                        aria-expanded={showShortcuts}
                                        aria-label={t("flashcards.shortcutsTitle")}
                                        title={t("flashcards.shortcutsTitle")}
                                        onClick={() => setShowShortcuts((prev) => !prev)}
                                        className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                            showShortcuts
                                                ? "border-primary bg-primary-soft text-primary"
                                                : "border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                        }`}
                                    >
                                        <HelpCircle
                                            className="h-4 w-4"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    </button>

                                    {showShortcuts && (
                                        <div
                                            role="region"
                                            aria-label={t("flashcards.shortcutsTitle")}
                                            className="absolute right-0 bottom-full mb-2 z-30 w-64 rounded-xl border border-border bg-surface p-3.5 shadow-lg"
                                        >
                                            <div className="mb-2 flex items-center justify-between">
                                                <span className="text-xs font-semibold text-ink">
                                                    {t("flashcards.shortcutsTitle")}
                                                </span>
                                                <button
                                                    type="button"
                                                    aria-label={t("flashcards.closeShortcutsAria")}
                                                    onClick={() => setShowShortcuts(false)}
                                                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
                                                >
                                                    <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                                </button>
                                            </div>
                                            <dl className="space-y-1.5 text-xs">
                                                <div className="flex items-center justify-between gap-2">
                                                    <dt className="text-ink-secondary">{t("flashcards.shortcutFlip")}</dt>
                                                    <dd className="flex items-center gap-1">
                                                        <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                                                            Space
                                                        </kbd>
                                                        <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                                                            ↑/↓
                                                        </kbd>
                                                    </dd>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <dt className="text-ink-secondary">{t("flashcards.stillLearning")}</dt>
                                                    <dd>
                                                        <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                                                            1
                                                        </kbd>
                                                    </dd>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <dt className="text-ink-secondary">{t("flashcards.knowLabel")}</dt>
                                                    <dd>
                                                        <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                                                            2
                                                        </kbd>
                                                    </dd>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <dt className="text-ink-secondary">{t("flashcards.shortcutPrevNext")}</dt>
                                                    <dd>
                                                        <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                                                            ←/→
                                                        </kbd>
                                                    </dd>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <dt className="text-ink-secondary">{t("flashcards.shortcutCloseExit")}</dt>
                                                    <dd>
                                                        <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                                                            Esc
                                                        </kbd>
                                                    </dd>
                                                </div>
                                            </dl>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>

        <CitationPreviewModal citation={previewCitation} onClose={handleCloseCitation} />
        </>
    );
}
