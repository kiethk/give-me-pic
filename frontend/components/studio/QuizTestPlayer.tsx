"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import type { QuizQuestionItem } from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export interface QuizTestPlayerProps {
    questions: QuizQuestionItem[];
    isSubmitting: boolean;
    onProgressChange: (info: {
        current: number;
        total: number;
        percent: number;
    }) => void;
    onSubmit: (selectedAnswers: Record<string, number>) => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D"];
const KATEX_OPTIONS = { trust: false, maxSize: 10, maxExpand: 1000 } as const;

export function QuizTestPlayer({
    questions,
    isSubmitting,
    onProgressChange,
    onSubmit,
}: QuizTestPlayerProps) {
    const { t } = useI18n();
    const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>(
        {},
    );
    const [incompleteWarningCount, setIncompleteWarningCount] = useState(0);

    const lastProgressRef = useRef<{
        current: number;
        total: number;
        percent: number;
    } | null>(null);
    const onProgressChangeRef = useRef(onProgressChange);

    useEffect(() => {
        onProgressChangeRef.current = onProgressChange;
    }, [onProgressChange]);

    const answeredCount = useMemo(
        () =>
            questions.filter((q) => selectedAnswers[q.id] !== undefined).length,
        [questions, selectedAnswers],
    );

    const total = questions.length;

    const progressInfo = useMemo(() => {
        if (total === 0) {
            return { current: 0, total: 0, percent: 0 };
        }
        return {
            current: answeredCount,
            total,
            percent: Math.min(100, Math.round((answeredCount / total) * 100)),
        };
    }, [answeredCount, total]);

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

    function handleSelectOption(questionId: string, optionIndex: number) {
        if (isSubmitting) return;
        setIncompleteWarningCount(0);
        setSelectedAnswers((prev) => ({
            ...prev,
            [questionId]: optionIndex,
        }));
    }

    function scrollToQuestion(index: number) {
        const el = document.getElementById(`quiz-q-${index}`);
        if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    }

    function handleSubmitClick() {
        if (isSubmitting) return;
        const firstUnansweredIndex = questions.findIndex(
            (q) => selectedAnswers[q.id] === undefined,
        );
        if (firstUnansweredIndex !== -1) {
            const remaining = total - answeredCount;
            setIncompleteWarningCount(remaining);
            scrollToQuestion(firstUnansweredIndex);
            return;
        }
        setIncompleteWarningCount(0);
        onSubmit(selectedAnswers);
    }

    if (questions.length === 0) {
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

    return (
        <div className="mx-auto w-full max-w-5xl space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[200px_1fr] lg:gap-6 lg:items-start">
            {/* Mobile Horizontal Question Navigator */}
            <nav
                aria-label={t("quiz.questionNavigatorAria")}
                className="lg:hidden rounded-xl border border-border bg-surface p-2.5"
            >
                <div className="flex items-center gap-1.5 overflow-x-auto">
                    {questions.map((question, qIdx) => {
                        const isAnswered =
                            selectedAnswers[question.id] !== undefined;
                        return (
                            <button
                                key={question.id}
                                type="button"
                                onClick={() => scrollToQuestion(qIdx)}
                                aria-label={t("quiz.jumpToQuestionAria", { index: qIdx + 1 })}
                                className={`inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border px-2 font-mono text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    isAnswered
                                        ? "border-primary bg-primary-soft text-primary"
                                        : "border-border bg-canvas text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                                }`}
                            >
                                {qIdx + 1}
                            </button>
                        );
                    })}
                </div>
            </nav>

            {/* Desktop Sticky Left Question Navigator */}
            <aside
                aria-label={t("quiz.questionNavigatorAria")}
                className="hidden lg:block lg:sticky lg:top-20 self-start rounded-xl border border-border bg-surface p-4 space-y-3"
            >
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        {t("quiz.questionsLabel")}
                    </span>
                    <span className="font-mono text-xs font-medium tabular-nums text-ink-secondary">
                        {answeredCount}/{total}
                    </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                    {questions.map((question, qIdx) => {
                        const isAnswered =
                            selectedAnswers[question.id] !== undefined;
                        return (
                            <button
                                key={question.id}
                                type="button"
                                onClick={() => scrollToQuestion(qIdx)}
                                aria-label={t("quiz.jumpToQuestionAria", { index: qIdx + 1 })}
                                className={`inline-flex h-8 w-full items-center justify-center rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    isAnswered
                                        ? "border-primary bg-primary-soft text-primary"
                                        : "border-border bg-canvas text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                                }`}
                            >
                                {qIdx + 1}
                            </button>
                        );
                    })}
                </div>
            </aside>

            {/* Right Exam Paper Column */}
            <div className="min-w-0 space-y-4">
                {questions.map((question, qIdx) => {
                    const chosen = selectedAnswers[question.id];
                    const isAnswered = chosen !== undefined;

                    return (
                        <Card
                            key={question.id}
                            id={`quiz-q-${qIdx}`}
                            className="scroll-mt-20 p-5 sm:p-6 space-y-4"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <span className="inline-flex h-6 items-center rounded-md bg-surface-subtle px-2 font-mono text-xs font-semibold tabular-nums text-ink-secondary">
                                    Q{qIdx + 1}
                                </span>
                                {isAnswered && (
                                    <span className="text-xs font-medium text-primary">
                                        {t("quiz.answeredBadge")}
                                    </span>
                                )}
                            </div>

                            <div className="min-w-0 overflow-x-auto break-words prose prose-sm sm:prose-base max-w-none text-ink leading-relaxed prose-strong:text-ink prose-code:text-ink">
                                <ReactMarkdown
                                    remarkPlugins={[remarkGfm, remarkMath]}
                                    rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}
                                    components={{ img: () => null }}
                                >
                                    {question.questionMarkdown}
                                </ReactMarkdown>
                            </div>

                            {/* Non-spoiling 2x2 Option Grid */}
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                {question.options.map((optionText, optIdx) => {
                                    const letter =
                                        OPTION_LETTERS[optIdx] ??
                                        String(optIdx + 1);
                                    const isSelected = chosen === optIdx;

                                    return (
                                        <button
                                            key={optIdx}
                                            type="button"
                                            aria-pressed={isSelected}
                                            disabled={isSubmitting}
                                            onClick={() =>
                                                handleSelectOption(
                                                    question.id,
                                                    optIdx,
                                                )
                                            }
                                            className={`flex min-h-[44px] w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-60 cursor-pointer ${
                                                isSelected
                                                    ? "border-primary bg-primary-soft text-primary"
                                                    : "border-border bg-canvas text-ink hover:border-border-strong hover:bg-surface-hover"
                                            }`}
                                        >
                                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-current/25 bg-surface font-mono text-xs font-semibold">
                                                {letter}
                                            </span>
                                            <span className="min-w-0 flex-1 overflow-x-auto break-words leading-relaxed">
                                                <ReactMarkdown
                                                    remarkPlugins={[
                                                        remarkGfm,
                                                        remarkMath,
                                                    ]}
                                                    rehypePlugins={[
                                                        [
                                                            rehypeKatex,
                                                            KATEX_OPTIONS,
                                                        ],
                                                    ]}
                                                    components={{
                                                        p: ({ children }) => (
                                                            <span>
                                                                {children}
                                                            </span>
                                                        ),
                                                        img: () => null,
                                                        a: ({ children }) => (
                                                            <span>
                                                                {children}
                                                            </span>
                                                        ),
                                                    }}
                                                >
                                                    {optionText}
                                                </ReactMarkdown>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </Card>
                    );
                })}

                {/* Bottom Submit Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
                    <div>
                        <p className="font-mono text-xs font-medium tabular-nums text-ink-secondary">
                            {t("quiz.answeredCount", { answered: answeredCount, total })}
                        </p>
                        {incompleteWarningCount > 0 && (
                            <p
                                role="status"
                                className="mt-0.5 text-xs font-medium text-warning"
                            >
                                {t("quiz.remainingCount", { count: incompleteWarningCount })}
                            </p>
                        )}
                    </div>

                    <Button
                        type="button"
                        variant="primary"
                        size="md"
                        loading={isSubmitting}
                        disabled={isSubmitting}
                        onClick={handleSubmitClick}
                        className="min-h-[44px] sm:min-h-[38px]"
                    >
                        {t("quiz.submitTest")}
                    </Button>
                </div>
            </div>
        </div>
    );
}
