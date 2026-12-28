"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
    ArrowRight,
    CheckCircle2,
    ImageIcon,
    XCircle,
} from "lucide-react";
import type { ChatCitation, QuizQuestionItem } from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export interface QuizLearnPlayerProps {
    questions: QuizQuestionItem[];
    isDrillRound?: boolean;
    isSubmitting?: boolean;
    isModalOpen: boolean;
    onProgressChange: (info: {
        current: number;
        total: number;
        percent: number;
    }) => void;
    onComplete: (selectedAnswers: Record<string, number>) => void;
    onPreviewCitation: (citation: ChatCitation) => void;
}

const KATEX_OPTIONS = { trust: false, maxSize: 10, maxExpand: 1000 } as const;

export function QuizLearnPlayer({
    questions,
    isDrillRound = false,
    isSubmitting = false,
    isModalOpen,
    onProgressChange,
    onComplete,
    onPreviewCitation,
}: QuizLearnPlayerProps) {
    const { t } = useI18n();
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>(
        {},
    );

    const lastProgressRef = useRef<{
        current: number;
        total: number;
        percent: number;
    } | null>(null);
    const onProgressChangeRef = useRef(onProgressChange);
    const completingRef = useRef(false);

    useEffect(() => {
        onProgressChangeRef.current = onProgressChange;
    }, [onProgressChange]);

    useEffect(() => {
        if (!isSubmitting) {
            completingRef.current = false;
        }
    }, [isSubmitting]);

    const { correctCount, missedCount, answeredCount } = useMemo(() => {
        let correct = 0;
        let missed = 0;
        for (const q of questions) {
            const chosen = selectedAnswers[q.id];
            if (chosen === undefined) continue;
            if (chosen === q.correctOptionIndex) {
                correct += 1;
            } else {
                missed += 1;
            }
        }
        return {
            correctCount: correct,
            missedCount: missed,
            answeredCount: correct + missed,
        };
    }, [questions, selectedAnswers]);

    const total = questions.length;
    const safeIndex =
        total > 0 ? Math.max(0, Math.min(currentIndex, total - 1)) : 0;
    const currentQuestion = total > 0 ? questions[safeIndex] : null;

    const progressInfo = useMemo(() => {
        if (total === 0) {
            return { current: 0, total: 0, percent: 0 };
        }
        return {
            current: Math.min(safeIndex + 1, total),
            total,
            percent: Math.min(100, Math.round((answeredCount / total) * 100)),
        };
    }, [total, safeIndex, answeredCount]);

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
        onProgressChangeRef.current(progressInfo);
    }, [progressInfo]);

    const chosenOption = currentQuestion
        ? selectedAnswers[currentQuestion.id]
        : undefined;
    const hasAnswered = chosenOption !== undefined;
    const isCorrect =
        hasAnswered &&
        currentQuestion !== null &&
        chosenOption === currentQuestion.correctOptionIndex;
    const isLastQuestion = total > 0 && safeIndex >= total - 1;

    const handleSelectOption = useCallback(
        (questionId: string, optionIndex: number) => {
            setSelectedAnswers((prev) => {
                if (prev[questionId] !== undefined) return prev;
                return { ...prev, [questionId]: optionIndex };
            });
        },
        [],
    );

    const handleAdvance = useCallback(() => {
        if (!currentQuestion || !hasAnswered) return;
        if (isLastQuestion) {
            if (isSubmitting || completingRef.current) return;
            completingRef.current = true;
            onComplete(selectedAnswers);
            return;
        }
        setCurrentIndex((idx) => Math.min(total - 1, idx + 1));
    }, [
        currentQuestion,
        hasAnswered,
        isLastQuestion,
        isSubmitting,
        onComplete,
        selectedAnswers,
        total,
    ]);

    const keyDownHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});

    useEffect(() => {
        keyDownHandlerRef.current = (e: KeyboardEvent) => {
            if (
                isModalOpen ||
                isSubmitting ||
                document.querySelector('[role="dialog"]') !== null
            ) {
                return;
            }

            if (e.metaKey || e.ctrlKey || e.altKey) return;
            if (!currentQuestion) return;

            const target = e.target as HTMLElement | null;
            if (
                target &&
                target.closest(
                    'input, textarea, select, [contenteditable="true"], [role="dialog"]',
                )
            ) {
                return;
            }

            if (!hasAnswered && ["1", "2", "3", "4"].includes(e.key)) {
                const optIdx = Number(e.key) - 1;
                if (optIdx >= 0 && optIdx < currentQuestion.options.length) {
                    e.preventDefault();
                    handleSelectOption(currentQuestion.id, optIdx);
                }
                return;
            }

            if (
                hasAnswered &&
                (e.key === "Enter" || e.key === " " || e.code === "Space")
            ) {
                if (target && target.closest("button, a")) {
                    return;
                }
                e.preventDefault();
                handleAdvance();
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

    if (questions.length === 0 || !currentQuestion) {
        return (
            <Card className="mx-auto max-w-3xl p-8 text-center space-y-2">
                <h2 className="text-lg font-semibold text-ink">
                    {t("quiz.noQuestionsTitle")}
                </h2>
                <p className="text-sm text-ink-muted">
                    {t("quiz.emptyQuiz")}
                </p>
            </Card>
        );
    }

    const advanceLabel = !isLastQuestion
        ? t("quiz.continue")
        : isDrillRound
          ? t("quiz.finishDrill")
          : t("quiz.finishAndSave");

    return (
        <div className="mx-auto w-full max-w-3xl rounded-2xl border border-border bg-surface p-6 sm:p-8 space-y-6">
            {/* Top Row: Question counter + Live Correct / Missed pills */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold tabular-nums text-ink-secondary">
                        {t("quiz.questionOf", { current: safeIndex + 1, total })}
                    </span>
                    {isDrillRound && (
                        <Badge variant="primary">{t("quiz.retryMissed")}</Badge>
                    )}
                </div>

                <div className="flex items-center gap-2">
                    <Badge variant="success" className="font-mono tabular-nums">
                        {t("quiz.correctCountLabel", { count: correctCount })}
                    </Badge>
                    <Badge
                        variant={missedCount > 0 ? "warning" : "neutral"}
                        className="font-mono tabular-nums"
                    >
                        {t("quiz.missedCountLabel", { count: missedCount })}
                    </Badge>
                </div>
            </div>

            {/* Question Prompt */}
            <div className="min-w-0 overflow-x-auto break-words prose prose-sm sm:prose-base max-w-none font-medium text-ink leading-relaxed prose-headings:text-ink prose-strong:text-ink prose-code:text-ink">
                <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}
                    components={{ img: () => null }}
                >
                    {currentQuestion.questionMarkdown}
                </ReactMarkdown>
            </div>

            {/* 2x2 Option Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {currentQuestion.options.map((optionText, optIdx) => {
                    const isSelected = chosenOption === optIdx;
                    const isRightOption =
                        optIdx === currentQuestion.correctOptionIndex;

                    let optionStyle =
                        "border-border bg-canvas text-ink hover:border-primary/50 hover:bg-surface-hover cursor-pointer";
                    if (hasAnswered) {
                        if (isRightOption) {
                            optionStyle =
                                "border-success/50 bg-success-soft text-success cursor-default";
                        } else if (isSelected) {
                            optionStyle =
                                "border-danger/50 bg-danger-soft text-danger-ink cursor-default";
                        } else {
                            optionStyle =
                                "border-border bg-canvas/50 text-ink-muted opacity-70 cursor-default";
                        }
                    }

                    return (
                        <button
                            key={optIdx}
                            type="button"
                            aria-pressed={isSelected}
                            disabled={hasAnswered}
                            onClick={() =>
                                handleSelectOption(currentQuestion.id, optIdx)
                            }
                            className={`flex min-h-[44px] w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${optionStyle}`}
                        >
                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-current/25 bg-surface font-mono text-xs font-semibold tabular-nums">
                                {optIdx + 1}
                            </span>

                            <span className="min-w-0 flex-1 overflow-x-auto break-words leading-relaxed">
                                <ReactMarkdown
                                    remarkPlugins={[remarkGfm, remarkMath]}
                                    rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}
                                    components={{
                                        p: ({ children }) => (
                                            <span>{children}</span>
                                        ),
                                        img: () => null,
                                        a: ({ children }) => (
                                            <span>{children}</span>
                                        ),
                                    }}
                                >
                                    {optionText}
                                </ReactMarkdown>
                            </span>

                            {hasAnswered && isRightOption && (
                                <CheckCircle2
                                    className="mt-0.5 h-4 w-4 shrink-0 text-success"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                />
                            )}
                            {hasAnswered && isSelected && !isRightOption && (
                                <XCircle
                                    className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                />
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Instant Feedback Dock */}
            {hasAnswered ? (
                <div className="rounded-xl border border-border bg-canvas p-4 sm:p-5 space-y-4">
                    <div className="flex items-center gap-2">
                        {isCorrect ? (
                            <>
                                <CheckCircle2
                                    className="h-4 w-4 shrink-0 text-success"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                />
                                <span className="text-sm font-semibold text-success">
                                    {t("quiz.correctExclamation")}
                                </span>
                            </>
                        ) : (
                            <>
                                <XCircle
                                    className="h-4 w-4 shrink-0 text-danger"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                />
                                <span className="text-sm font-semibold text-danger-ink">
                                    {t("quiz.notQuiteHint")}
                                </span>
                            </>
                        )}
                    </div>

                    <div className="min-w-0 overflow-x-auto break-words prose prose-sm max-w-none text-ink-secondary leading-relaxed prose-strong:text-ink prose-code:text-ink">
                        <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}
                            components={{ img: () => null }}
                        >
                            {currentQuestion.explanationMarkdown}
                        </ReactMarkdown>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div>
                            {currentQuestion.citation && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onPreviewCitation(
                                            currentQuestion.citation!,
                                        )
                                    }
                                    className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-primary hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    <ImageIcon
                                        className="h-3.5 w-3.5 text-primary"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                    <span>{t("quiz.viewSource")}</span>
                                </button>
                            )}
                        </div>

                        <Button
                            type="button"
                            variant="primary"
                            size="md"
                            disabled={isSubmitting}
                            loading={isSubmitting}
                            onClick={handleAdvance}
                            className="min-h-[44px] sm:min-h-[38px]"
                        >
                            <span>{advanceLabel}</span>
                            {!isSubmitting && (
                                <ArrowRight
                                    className="h-4 w-4"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                            )}
                        </Button>
                    </div>
                </div>
            ) : (
                <p className="text-xs text-ink-muted">
                    {t("quiz.selectOptionPrefix")}{" "}
                    <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                        1
                    </kbd>
                    –
                    <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                        {Math.min(4, currentQuestion.options.length)}
                    </kbd>{" "}
                    {t("quiz.selectOptionSuffix")}
                </p>
            )}
        </div>
    );
}
