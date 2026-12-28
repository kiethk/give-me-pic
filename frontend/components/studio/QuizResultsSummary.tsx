"use client";

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
    AlertCircle,
    ArrowLeftRight,
    CheckCircle2,
    ImageIcon,
    RotateCcw,
    Target,
    XCircle,
} from "lucide-react";
import type {
    ChatCitation,
    QuizAttemptItem,
    QuizQuestionItem,
} from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export interface QuizResultsSummaryProps {
    questions: QuizQuestionItem[];
    selectedAnswers: Record<string, number>;
    attempt: QuizAttemptItem | null;
    isDrillRound?: boolean;
    submitError?: string;
    isSubmitting?: boolean;
    onRetrySubmit?: () => void;
    onRetryMissed?: (missedQuestions: QuizQuestionItem[]) => void;
    onRetakeFull: () => void;
    activeMode: "learn" | "test";
    onSwitchMode: (mode: "learn" | "test") => void;
    previousAttempts: QuizAttemptItem[];
    onPreviewCitation: (citation: ChatCitation) => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D"];
const KATEX_OPTIONS = { trust: false, maxSize: 10, maxExpand: 1000 } as const;
const RING_SIZE = 96;
const RING_STROKE = 8;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatAttemptTimestamp(iso: string, bcp47: string): string {
    try {
        const date = new Date(iso);
        if (Number.isNaN(date.getTime())) return iso;
        return new Intl.DateTimeFormat(bcp47, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        }).format(date);
    } catch {
        return iso;
    }
}

export function QuizResultsSummary({
    questions,
    selectedAnswers,
    attempt,
    isDrillRound = false,
    submitError,
    isSubmitting = false,
    onRetrySubmit,
    onRetryMissed,
    onRetakeFull,
    activeMode,
    onSwitchMode,
    previousAttempts,
    onPreviewCitation,
}: QuizResultsSummaryProps) {
    const { t, bcp47 } = useI18n();
    const [reviewFilter, setReviewFilter] = useState<"all" | "missed">("all");

    const localCorrect = useMemo(
        () =>
            questions.filter((q) => selectedAnswers[q.id] === q.correctOptionIndex)
                .length,
        [questions, selectedAnswers],
    );

    const missedQuestions = useMemo(
        () =>
            questions.filter((q) => selectedAnswers[q.id] !== q.correctOptionIndex),
        [questions, selectedAnswers],
    );

    const totalQuestions = questions.length;
    const displayScore =
        attempt && !isDrillRound ? attempt.score : localCorrect;
    const percent =
        totalQuestions > 0
            ? Math.round((displayScore / totalQuestions) * 100)
            : 0;
    const missedDisplayCount = Math.max(0, totalQuestions - displayScore);

    const headline =
        percent >= 80
            ? t("quiz.headlineGreat")
            : percent >= 50
              ? t("quiz.headlineSolid")
              : t("quiz.headlineKeepPracticing");

    const ringColorClass =
        percent >= 80
            ? "text-success"
            : percent >= 50
              ? "text-primary"
              : "text-warning";

    const strokeDashoffset = RING_CIRCUMFERENCE * (1 - percent / 100);

    const reviewItems = useMemo(() => {
        const indexed = questions.map((question, idx) => ({
            question,
            number: idx + 1,
        }));
        if (reviewFilter === "missed") {
            return indexed.filter(
                ({ question }) =>
                    selectedAnswers[question.id] !== question.correctOptionIndex,
            );
        }
        return indexed;
    }, [questions, reviewFilter, selectedAnswers]);

    const otherMode: "learn" | "test" = activeMode === "learn" ? "test" : "learn";
    const switchLabel =
        activeMode === "learn" ? t("quiz.switchToTest") : t("quiz.switchToLearn");

    return (
        <div className="mx-auto w-full max-w-3xl space-y-6">
            {/* Flat Pure Sheet Hero Card */}
            <section className="rounded-2xl border border-border bg-surface p-6 sm:p-8 space-y-5">
                {submitError && !isDrillRound && (
                    <div
                        role="alert"
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger-ink"
                    >
                        <div className="flex min-w-0 items-start gap-2.5">
                            <AlertCircle
                                className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                            <span className="break-words">{submitError}</span>
                        </div>
                        {onRetrySubmit && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                loading={isSubmitting}
                                disabled={isSubmitting}
                                onClick={onRetrySubmit}
                                className="min-h-[44px] sm:min-h-[32px] shrink-0"
                            >
                                {t("quiz.retrySavingScore")}
                            </Button>
                        )}
                    </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-6">
                    {/* 96x96 SVG Progress Ring */}
                    <div className="relative inline-flex h-24 w-24 shrink-0 items-center justify-center self-start sm:self-center">
                        <svg
                            width={RING_SIZE}
                            height={RING_SIZE}
                            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                            aria-hidden="true"
                            className="block"
                        >
                            <circle
                                cx={RING_SIZE / 2}
                                cy={RING_SIZE / 2}
                                r={RING_RADIUS}
                                fill="none"
                                stroke="var(--color-surface-subtle)"
                                strokeWidth={RING_STROKE}
                            />
                            <circle
                                cx={RING_SIZE / 2}
                                cy={RING_SIZE / 2}
                                r={RING_RADIUS}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={RING_STROKE}
                                strokeLinecap="round"
                                strokeDasharray={RING_CIRCUMFERENCE}
                                strokeDashoffset={strokeDashoffset}
                                transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
                                className={`transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none ${ringColorClass}`}
                            />
                        </svg>
                        <span className="absolute font-mono text-xl font-bold tabular-nums text-ink">
                            {percent}%
                        </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                            {isDrillRound ? (
                                <Badge variant="primary">{t("quiz.missedDrillBadge")}</Badge>
                            ) : attempt ? (
                                <Badge variant="success">{t("quiz.scoreSavedBadge")}</Badge>
                            ) : (
                                <Badge variant="neutral">{t("quiz.localScoreBadge")}</Badge>
                            )}
                        </div>

                        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                            {headline}
                        </h2>

                        <p className="text-sm text-ink-secondary">
                            {isDrillRound
                                ? t("quiz.scoredSummaryDrill", {
                                      score: displayScore,
                                      total: totalQuestions,
                                  })
                                : t("quiz.scoredSummary", {
                                      score: displayScore,
                                      total: totalQuestions,
                                  })}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <Badge variant="success" className="font-mono tabular-nums">
                                {t("quiz.correctCountLabel", { count: displayScore })}
                            </Badge>
                            <Badge
                                variant={missedDisplayCount > 0 ? "warning" : "neutral"}
                                className="font-mono tabular-nums"
                            >
                                {t("quiz.missedCountLabel", { count: missedDisplayCount })}
                            </Badge>
                        </div>
                    </div>
                </div>

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
                    {missedQuestions.length > 0 && onRetryMissed && (
                        <Button
                            type="button"
                            variant="primary"
                            size="md"
                            onClick={() => onRetryMissed(missedQuestions)}
                            className="min-h-[44px] sm:min-h-[36px]"
                        >
                            <Target className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                                {t("quiz.retryMissed")} (
                                <span className="font-mono tabular-nums">
                                    {missedQuestions.length}
                                </span>
                                )
                            </span>
                        </Button>
                    )}

                    <Button
                        type="button"
                        variant={
                            missedQuestions.length > 0 && onRetryMissed
                                ? "outline"
                                : "primary"
                        }
                        size="md"
                        onClick={onRetakeFull}
                        className="min-h-[44px] sm:min-h-[36px]"
                    >
                        <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("quiz.retakeFullQuiz")}</span>
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        onClick={() => onSwitchMode(otherMode)}
                        className="min-h-[44px] sm:min-h-[36px]"
                    >
                        <ArrowLeftRight
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span>{switchLabel}</span>
                    </Button>
                </div>
            </section>

            {/* Answer Review Section */}
            <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-base sm:text-lg font-bold tracking-tight text-ink">
                        {t("quiz.answerReview")}
                    </h3>

                    <div
                        role="group"
                        aria-label={t("quiz.filterReviewAria")}
                        className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5"
                    >
                        <button
                            type="button"
                            aria-pressed={reviewFilter === "all"}
                            onClick={() => setReviewFilter("all")}
                            className={`inline-flex min-h-[36px] sm:min-h-[32px] items-center rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                reviewFilter === "all"
                                    ? "bg-primary-soft text-primary"
                                    : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                            }`}
                        >
                            {t("quiz.filterAllCount", { count: totalQuestions })}
                        </button>
                        <button
                            type="button"
                            aria-pressed={reviewFilter === "missed"}
                            onClick={() => setReviewFilter("missed")}
                            className={`inline-flex min-h-[36px] sm:min-h-[32px] items-center rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                reviewFilter === "missed"
                                    ? "bg-primary-soft text-primary"
                                    : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                            }`}
                        >
                            {t("quiz.filterMissedCount", { count: missedQuestions.length })}
                        </button>
                    </div>
                </div>

                {reviewItems.length === 0 ? (
                    <Card className="p-6 text-center text-sm text-ink-muted">
                        {t("quiz.allCorrectRound")}
                    </Card>
                ) : (
                    <div className="space-y-4">
                        {reviewItems.map(({ question, number }) => {
                            const chosenIdx = selectedAnswers[question.id];
                            const hasChoice =
                                typeof chosenIdx === "number" &&
                                chosenIdx >= 0 &&
                                chosenIdx < question.options.length;
                            const isCorrect =
                                hasChoice && chosenIdx === question.correctOptionIndex;
                            const chosenLetter = hasChoice
                                ? (OPTION_LETTERS[chosenIdx] ?? String(chosenIdx + 1))
                                : "—";
                            const correctLetter =
                                OPTION_LETTERS[question.correctOptionIndex] ??
                                String(question.correctOptionIndex + 1);
                            const correctText =
                                question.options[question.correctOptionIndex] ?? "";

                            return (
                                <Card key={question.id} className="p-5 sm:p-6 space-y-4">
                                    <div className="flex items-center justify-between gap-3">
                                        <span className="inline-flex h-6 items-center rounded-md bg-surface-subtle px-2 font-mono text-xs font-semibold tabular-nums text-ink-secondary">
                                            Q{number}
                                        </span>
                                        <Badge variant={isCorrect ? "success" : "danger"}>
                                            {isCorrect ? (
                                                <>
                                                    <CheckCircle2
                                                        className="h-3 w-3"
                                                        strokeWidth={2}
                                                        aria-hidden="true"
                                                    />
                                                    {t("quiz.correct")}
                                                </>
                                            ) : (
                                                <>
                                                    <XCircle
                                                        className="h-3 w-3"
                                                        strokeWidth={2}
                                                        aria-hidden="true"
                                                    />
                                                    {t("quiz.missedBadge")}
                                                </>
                                            )}
                                        </Badge>
                                    </div>

                                    <div className="min-w-0 overflow-x-auto break-words prose prose-sm max-w-none text-ink leading-relaxed prose-strong:text-ink prose-code:text-ink">
                                        <ReactMarkdown
                                            remarkPlugins={[remarkGfm, remarkMath]}
                                            rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}
                                            components={{ img: () => null }}
                                        >
                                            {question.questionMarkdown}
                                        </ReactMarkdown>
                                    </div>

                                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                        <div
                                            className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                                                isCorrect
                                                    ? "border-success/40 bg-success-soft text-success"
                                                    : "border-danger/40 bg-danger-soft text-danger-ink"
                                            }`}
                                        >
                                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide opacity-85">
                                                {t("quiz.yourAnswer")}
                                            </p>
                                            {hasChoice ? (
                                                <div className="flex items-start gap-2">
                                                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-current/25 bg-surface font-mono text-[11px] font-semibold">
                                                        {chosenLetter}
                                                    </span>
                                                    <span className="min-w-0 flex-1 overflow-x-auto break-words leading-relaxed">
                                                        <ReactMarkdown
                                                            remarkPlugins={[remarkGfm, remarkMath]}
                                                            rehypePlugins={[
                                                                [rehypeKatex, KATEX_OPTIONS],
                                                            ]}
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
                                                            {question.options[chosenIdx]}
                                                        </ReactMarkdown>
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="text-xs font-medium">
                                                    {t("quiz.noAnswerSelected")}
                                                </span>
                                            )}
                                        </div>

                                        {!isCorrect && (
                                            <div className="rounded-xl border border-success/40 bg-success-soft px-3.5 py-2.5 text-sm text-success">
                                                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide opacity-85">
                                                    {t("quiz.correctAnswer")}
                                                </p>
                                                <div className="flex items-start gap-2">
                                                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-current/25 bg-surface font-mono text-[11px] font-semibold">
                                                        {correctLetter}
                                                    </span>
                                                    <span className="min-w-0 flex-1 overflow-x-auto break-words leading-relaxed">
                                                        <ReactMarkdown
                                                            remarkPlugins={[remarkGfm, remarkMath]}
                                                            rehypePlugins={[
                                                                [rehypeKatex, KATEX_OPTIONS],
                                                            ]}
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
                                                            {correctText}
                                                        </ReactMarkdown>
                                                    </span>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Explanation & Citation */}
                                    <div className="rounded-xl border border-border bg-canvas p-4 space-y-3">
                                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                                            {t("quiz.explanation")}
                                        </p>
                                        <div className="min-w-0 overflow-x-auto break-words prose prose-sm max-w-none text-ink-secondary leading-relaxed prose-strong:text-ink prose-code:text-ink">
                                            <ReactMarkdown
                                                remarkPlugins={[remarkGfm, remarkMath]}
                                                rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}
                                                components={{ img: () => null }}
                                            >
                                                {question.explanationMarkdown}
                                            </ReactMarkdown>
                                        </div>

                                        {question.citation && (
                                            <div>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onPreviewCitation(question.citation!)
                                                    }
                                                    className="inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-primary hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                >
                                                    <ImageIcon
                                                        className="h-3.5 w-3.5 text-primary"
                                                        strokeWidth={1.75}
                                                        aria-hidden="true"
                                                    />
                                                    <span>{t("quiz.viewSource")}</span>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* Previous Attempts Tabular List */}
            {previousAttempts.length > 0 && (
                <Card className="p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-ink">{t("quiz.previousAttempts")}</h3>
                    <div className="overflow-hidden rounded-xl border border-border bg-canvas/60">
                        <table className="w-full border-collapse text-left text-xs">
                            <thead>
                                <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                                    <th className="px-4 py-2.5">{t("quiz.colAttempted")}</th>
                                    <th className="px-4 py-2.5 text-right">{t("quiz.colScore")}</th>
                                    <th className="px-4 py-2.5 text-right">{t("quiz.colAccuracy")}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {previousAttempts.map((item) => {
                                    const itemPct = Math.round(
                                        (item.score / Math.max(1, item.totalQuestions)) * 100,
                                    );
                                    return (
                                        <tr key={item.id}>
                                            <td className="px-4 py-2.5 font-mono tabular-nums text-ink-muted">
                                                {formatAttemptTimestamp(item.completedAt, bcp47)}
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-ink">
                                                {item.score} / {item.totalQuestions}
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-ink-secondary">
                                                {itemPct}%
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}
        </div>
    );
}
