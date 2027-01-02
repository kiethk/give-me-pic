"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    AlertCircle,
    ArrowLeft,
    Loader2,
    MoreHorizontal,
    Pencil,
    Trash2,
} from "lucide-react";
import {
    ChatCitation,
    deleteQuiz,
    getQuiz,
    QuizAttemptItem,
    QuizDetail,
    QuizQuestionItem,
    submitQuizAttempt,
    updateQuiz,
} from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import { BottomSheet } from "@/components/BottomSheet";
import { CitationPreviewModal } from "@/components/CitationPreviewModal";
import { QuizLearnPlayer } from "@/components/studio/QuizLearnPlayer";
import { QuizResultsSummary } from "@/components/studio/QuizResultsSummary";
import { QuizTestPlayer } from "@/components/studio/QuizTestPlayer";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

type QuizMode = "learn" | "test";

export default function QuizPracticePage() {
    const { t } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    const params = useParams<{ id: string }>();
    const router = useRouter();
    const quizId = params?.id ?? "";

    const [quiz, setQuiz] = useState<QuizDetail | null>(null);
    const [loadedQuizId, setLoadedQuizId] = useState<string | null>(null);
    const [error, setError] = useState("");

    const [mode, setMode] = useState<QuizMode>("learn");
    const [sessionSeed, setSessionSeed] = useState(0);
    const [isDrillRound, setIsDrillRound] = useState(false);
    const [drillQuestions, setDrillQuestions] = useState<QuizQuestionItem[]>([]);
    const [isResultsView, setIsResultsView] = useState(false);

    const [submittedAnswers, setSubmittedAnswers] = useState<
        Record<string, number>
    >({});
    const [latestAttempt, setLatestAttempt] = useState<QuizAttemptItem | null>(
        null,
    );
    const [submitError, setSubmitError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [liveProgress, setLiveProgress] = useState({
        current: 0,
        total: 0,
        percent: 0,
    });
    const [isDeleting, setIsDeleting] = useState(false);
    const [moreSheetOpen, setMoreSheetOpen] = useState(false);
    const [renameSheetOpen, setRenameSheetOpen] = useState(false);
    const [renameDraft, setRenameDraft] = useState("");
    const [renameError, setRenameError] = useState("");
    const [isRenaming, setIsRenaming] = useState(false);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [previewCitation, setPreviewCitation] = useState<ChatCitation | null>(
        null,
    );

    const pageRootRef = useRef<HTMLDivElement | null>(null);
    const isLoading = Boolean(quizId) && loadedQuizId !== quizId;

    useEffect(() => {
        if (!quizId) return;
        let cancelled = false;
        getQuiz(quizId)
            .then((data) => {
                if (cancelled) return;
                setQuiz(data);
                setError("");
                setMode("learn");
                setIsDrillRound(false);
                setDrillQuestions([]);
                setIsResultsView(false);
                setSubmittedAnswers({});
                setLatestAttempt(null);
                setSubmitError("");
                setSessionSeed((s) => s + 1);
            })
            .catch((err) => {
                if (!cancelled) {
                    setQuiz(null);
                    setError(
                        err instanceof Error
                            ? err.message
                            : tRef.current("quiz.loadFailed"),
                    );
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadedQuizId(quizId);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [quizId]);

    const pollingQuizId = quiz?.status === "generating" ? quiz.id : null;
    useEffect(() => {
        if (!pollingQuizId) return;
        let cancelled = false;
        const timer = setInterval(() => {
            getQuiz(pollingQuizId)
                .then((data) => {
                    if (cancelled) return;
                    setQuiz(data);
                    if (data.status === "ready") {
                        setSessionSeed((s) => s + 1);
                    }
                    if (data.status !== "generating") {
                        window.dispatchEvent(new Event("billing-updated"));
                    }
                })
                .catch(() => {});
        }, 2000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [pollingQuizId]);

    const activeQuestions = useMemo(() => {
        if (!quiz) return [];
        return isDrillRound ? drillQuestions : quiz.questions;
    }, [quiz, isDrillRound, drillQuestions]);

    const displayProgress = useMemo(() => {
        if (!quiz || quiz.status !== "ready") {
            return { current: 0, total: 0, percent: 0 };
        }
        if (isResultsView) {
            const total = activeQuestions.length;
            return { current: total, total, percent: total > 0 ? 100 : 0 };
        }
        return liveProgress;
    }, [quiz, isResultsView, activeQuestions.length, liveProgress]);

    const submitFullQuizAnswers = useCallback(
        async (answersMap: Record<string, number>) => {
            if (!quiz || isSubmitting) return;
            setIsSubmitting(true);
            setSubmitError("");
            try {
                const payload = quiz.questions.map((q) => ({
                    questionId: q.id,
                    selectedOptionIndex: answersMap[q.id],
                }));
                const attempt = await submitQuizAttempt(quiz.id, payload);
                setLatestAttempt(attempt);
                setQuiz((prev) =>
                    prev
                        ? {
                              ...prev,
                              attempts: [
                                  attempt,
                                  ...prev.attempts.filter(
                                      (a) => a.id !== attempt.id,
                                  ),
                              ],
                          }
                        : prev,
                );
            } catch (err) {
                setLatestAttempt(null);
                setSubmitError(
                    err instanceof Error
                        ? err.message
                        : tRef.current("quiz.submitFailed"),
                );
            } finally {
                setIsSubmitting(false);
                setIsResultsView(true);
            }
        },
        [quiz, isSubmitting],
    );

    const handleCompleteRound = useCallback(
        (answersMap: Record<string, number>) => {
            setSubmittedAnswers(answersMap);
            if (isDrillRound) {
                setLatestAttempt(null);
                setSubmitError("");
                setIsResultsView(true);
                return;
            }
            void submitFullQuizAnswers(answersMap);
        },
        [isDrillRound, submitFullQuizAnswers],
    );

    const handleRetrySubmit = useCallback(() => {
        if (isDrillRound) return;
        void submitFullQuizAnswers(submittedAnswers);
    }, [isDrillRound, submittedAnswers, submitFullQuizAnswers]);

    const handleRetryMissed = useCallback(
        (missed: QuizQuestionItem[]) => {
            if (missed.length === 0) return;
            setDrillQuestions(missed);
            setIsDrillRound(true);
            setMode("learn");
            setSubmittedAnswers({});
            setLatestAttempt(null);
            setSubmitError("");
            setIsResultsView(false);
            setSessionSeed((s) => s + 1);
        },
        [],
    );

    const startFreshFullRound = useCallback((targetMode: QuizMode) => {
        setIsDrillRound(false);
        setDrillQuestions([]);
        setMode(targetMode);
        setSubmittedAnswers({});
        setLatestAttempt(null);
        setSubmitError("");
        setIsResultsView(false);
        setSessionSeed((s) => s + 1);
    }, []);

    const handleRetakeFull = useCallback(() => {
        startFreshFullRound(mode);
    }, [mode, startFreshFullRound]);

    const handleSwitchMode = useCallback(
        (nextMode: QuizMode) => {
            if (nextMode === mode && !isResultsView && !isDrillRound) {
                return;
            }
            const hasAttemptProgress =
                !isResultsView &&
                (liveProgress.percent > 0 ||
                    (mode === "learn" && liveProgress.current > 1) ||
                    (mode === "test" && liveProgress.current > 0));
            if (hasAttemptProgress) {
                if (!confirm(tRef.current("quiz.switchModeConfirm"))) {
                    return;
                }
            }
            startFreshFullRound(nextMode);
        },
        [mode, isResultsView, isDrillRound, liveProgress, startFreshFullRound],
    );

    async function executeDelete() {
        if (!quiz || quiz.status === "generating" || isDeleting || isSubmitting) return;
        setIsDeleting(true);
        setError("");
        try {
            await deleteQuiz(quiz.id);
            setDeleteConfirmOpen(false);
            router.push("/dashboard/studio");
        } catch (err) {
            setDeleteConfirmOpen(false);
            setError(
                err instanceof Error ? err.message : t("quiz.deleteFailed"),
            );
            setIsDeleting(false);
        }
    }

    function handleDelete() {
        if (!quiz || quiz.status === "generating" || isDeleting || isSubmitting) return;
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
        if (!quiz || isRenaming) return;
        const trimmed = renameDraft.trim();
        if (!trimmed) return;
        if (trimmed === quiz.title) {
            closeRenameSheet();
            return;
        }
        setIsRenaming(true);
        setRenameError("");
        try {
            const updated = await updateQuiz(quiz.id, { title: trimmed });
            setQuiz(updated);
            setRenameSheetOpen(false);
            setRenameDraft("");
            setRenameError("");
        } catch (err) {
            setRenameError(err instanceof Error ? err.message : t("studio.renameFailed"));
        } finally {
            setIsRenaming(false);
        }
    }

    const handleCloseCitation = useCallback(() => {
        setPreviewCitation(null);
        const active = document.activeElement;
        if (
            active instanceof HTMLElement &&
            pageRootRef.current?.contains(active) &&
            Boolean(active.closest("button, a"))
        ) {
            active.blur();
        }
    }, []);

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
                        <span>{t("quiz.loadingQuiz")}</span>
                    </div>
                </div>
            </div>
        );
    }

    if (!quiz) {
        return (
            <div className="min-h-full bg-canvas">
                <header className="sticky top-0 z-20 border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
                    <div className="flex min-h-[56px] items-center gap-3 px-3 py-1.5 sm:px-5">
                        <Link
                            href="/dashboard/studio"
                            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            <ArrowLeft
                                className="h-4 w-4"
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                            <span>{t("studio.title")}</span>
                        </Link>
                    </div>
                </header>

                <div className="mx-auto max-w-2xl px-4 py-8 space-y-4">
                    <h1 className="text-xl font-bold tracking-tight text-ink">
                        {t("quiz.unavailableTitle")}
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
                        <span>{error || t("quiz.notFound")}</span>
                    </div>
                </div>
            </div>
        );
    }

    const isReady = quiz.status === "ready";

    return (
        <div ref={pageRootRef} className="min-h-full bg-canvas">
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
                        {quiz.title}
                    </span>

                    {isReady && (
                        <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-ink-muted">
                            {displayProgress.current}/{displayProgress.total}
                        </span>
                    )}

                    <button
                        type="button"
                        disabled={quiz.status === "generating" || isDeleting || isSubmitting}
                        aria-label={t("studio.moreActionsAria")}
                        onClick={() => setMoreSheetOpen(true)}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-secondary transition-colors active:bg-surface-hover disabled:opacity-40 cursor-pointer"
                    >
                        <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                </div>

                {/* Slim Mobile Mode Strip (Learn | Test) */}
                {isReady && (
                    <div className="flex md:hidden items-center justify-between gap-2 border-t border-border bg-canvas/70 px-3 py-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                            {isDrillRound && (
                                <Badge variant="primary">{t("quiz.retryMissed")}</Badge>
                            )}
                        </div>
                        <div
                            role="group"
                            aria-label={t("quiz.modeAria")}
                            className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5"
                        >
                            <button
                                type="button"
                                aria-pressed={mode === "learn"}
                                disabled={isSubmitting}
                                onClick={() => handleSwitchMode("learn")}
                                className={`inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                                    mode === "learn"
                                        ? "bg-primary text-white"
                                        : "text-ink-secondary"
                                }`}
                            >
                                {t("quiz.learnMode")}
                            </button>
                            <button
                                type="button"
                                aria-pressed={mode === "test"}
                                disabled={isSubmitting}
                                onClick={() => handleSwitchMode("test")}
                                className={`inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                                    mode === "test"
                                        ? "bg-primary text-white"
                                        : "text-ink-secondary"
                                }`}
                            >
                                {t("quiz.testMode")}
                            </button>
                        </div>
                    </div>
                )}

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
                            disabled={
                                quiz.status === "generating" ||
                                isDeleting ||
                                isSubmitting
                            }
                            loading={isDeleting}
                            onClick={handleDelete}
                            className="px-2.5 text-ink-muted hover:text-danger"
                        >
                            <Trash2
                                className="h-3.5 w-3.5"
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                            <span>{t("studio.deleteArtifact")}</span>
                        </Button>
                    </div>

                    {/* Single Quiz Title H1 */}
                    <div className="order-2 min-w-0 flex-1 flex items-center gap-2">
                        <span className="text-border-strong" aria-hidden="true">
                            /
                        </span>
                        <h1 className="min-w-0 flex-1 truncate text-sm lg:text-base font-bold tracking-tight text-ink">
                            {quiz.title}
                        </h1>
                    </div>

                    {/* Center: Drill badge, progress counter & Learn | Test toggle */}
                    {isReady && (
                        <div className="order-3 flex items-center justify-center gap-2.5 shrink-0">
                            <div className="flex items-center gap-2">
                                {isDrillRound && (
                                    <Badge variant="primary">{t("quiz.retryMissed")}</Badge>
                                )}
                                <span className="font-mono text-xs font-medium tabular-nums text-ink-muted">
                                    {displayProgress.current} /{" "}
                                    {displayProgress.total}
                                </span>
                            </div>

                            <div
                                role="group"
                                aria-label={t("quiz.modeAria")}
                                className="inline-flex items-center rounded-lg border border-border bg-canvas p-0.5"
                            >
                                <button
                                    type="button"
                                    aria-pressed={mode === "learn"}
                                    disabled={isSubmitting}
                                    onClick={() => handleSwitchMode("learn")}
                                    className={`inline-flex min-h-[32px] items-center rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-50 cursor-pointer ${
                                        mode === "learn"
                                            ? "bg-primary text-white"
                                            : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                    }`}
                                >
                                    {t("quiz.learnMode")}
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={mode === "test"}
                                    disabled={isSubmitting}
                                    onClick={() => handleSwitchMode("test")}
                                    className={`inline-flex min-h-[32px] items-center rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-50 cursor-pointer ${
                                        mode === "test"
                                            ? "bg-primary text-white"
                                            : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                    }`}
                                >
                                    {t("quiz.testMode")}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Flush 3px Cobalt Ink Progress Hairline */}
                {isReady && (
                    <div
                        role="progressbar"
                        aria-label={t("quiz.progressAria")}
                        aria-valuenow={displayProgress.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-[3px] w-full bg-surface-subtle"
                    >
                        <div
                            className="h-full bg-primary transition-all duration-300 motion-reduce:transition-none"
                            style={{ width: `${displayProgress.percent}%` }}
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

            <div className="px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 md:py-10">
                {quiz.status === "generating" ? (
                    <div className="mx-auto max-w-xl py-6">
                        <Card className="p-8 text-center space-y-3">
                            <Loader2
                                className="mx-auto h-7 w-7 animate-spin text-primary"
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                            <h2 className="text-lg font-semibold text-ink">
                                {quiz.title}
                            </h2>
                            <p className="text-sm text-ink-muted">
                                {t("quiz.generatingQuestions")}
                            </p>
                        </Card>
                    </div>
                ) : quiz.status === "failed" ? (
                    <div className="mx-auto max-w-xl py-6">
                        <Card className="p-6 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-lg font-semibold text-ink">
                                    {quiz.title}
                                </h2>
                                <Badge variant="danger">{t("studio.statusFailed")}</Badge>
                            </div>
                            <p className="text-sm text-danger-ink">
                                {quiz.errorMessage || t("quiz.generationFailed")}
                            </p>
                        </Card>
                    </div>
                ) : isResultsView ? (
                    <QuizResultsSummary
                        questions={activeQuestions}
                        selectedAnswers={submittedAnswers}
                        attempt={latestAttempt}
                        isDrillRound={isDrillRound}
                        submitError={submitError}
                        isSubmitting={isSubmitting}
                        onRetrySubmit={handleRetrySubmit}
                        onRetryMissed={handleRetryMissed}
                        onRetakeFull={handleRetakeFull}
                        activeMode={mode}
                        onSwitchMode={handleSwitchMode}
                        previousAttempts={quiz.attempts}
                        onPreviewCitation={setPreviewCitation}
                    />
                ) : mode === "learn" ? (
                    <QuizLearnPlayer
                        key={`learn-${sessionSeed}-${isDrillRound ? "drill" : "full"}`}
                        questions={activeQuestions}
                        isDrillRound={isDrillRound}
                        isSubmitting={isSubmitting}
                        isModalOpen={previewCitation !== null}
                        onProgressChange={setLiveProgress}
                        onComplete={handleCompleteRound}
                        onPreviewCitation={setPreviewCitation}
                    />
                ) : (
                    <QuizTestPlayer
                        key={`test-${sessionSeed}`}
                        questions={quiz.questions}
                        isSubmitting={isSubmitting}
                        onProgressChange={setLiveProgress}
                        onSubmit={handleCompleteRound}
                    />
                )}
            </div>

            <CitationPreviewModal
                citation={previewCitation}
                onClose={handleCloseCitation}
            />

            {/* Quiz More Actions Sheet (Rename / Delete) */}
            <BottomSheet
                open={moreSheetOpen}
                onClose={() => setMoreSheetOpen(false)}
                title={quiz.title}
            >
                <div className="px-4 pb-6 pt-1 space-y-1">
                    <button
                        type="button"
                        onClick={() => {
                            setMoreSheetOpen(false);
                            setRenameDraft(quiz.title);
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
                        disabled={quiz.status === "generating" || isDeleting || isSubmitting}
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

            {/* Rename Quiz Sheet */}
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

            {/* Confirm Delete Quiz Sheet */}
            <BottomSheet
                open={deleteConfirmOpen}
                onClose={() => {
                    if (!isDeleting) setDeleteConfirmOpen(false);
                }}
                title={t("studio.deleteConfirmTitle")}
            >
                <div className="px-4 pb-6 pt-1 space-y-4">
                    <p className="text-sm text-ink-secondary">
                        {t("studio.deleteItemConfirm", { title: quiz.title })}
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
