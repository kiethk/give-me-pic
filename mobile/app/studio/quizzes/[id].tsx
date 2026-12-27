import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type AppStateStatus,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircle, ArrowLeft, Trash2 } from 'lucide-react-native';
import { CitationPreviewModal } from '../../../src/components/CitationPreviewModal';
import {
  QuizLearnPlayer,
  type QuizProgressInfo,
} from '../../../src/components/QuizLearnPlayer';
import { QuizResultsSummary } from '../../../src/components/QuizResultsSummary';
import { QuizTestPlayer } from '../../../src/components/QuizTestPlayer';
import {
  Badge,
  Card,
  ConfirmSheet,
  EmptyState,
} from '../../../src/components/ui';
import { useI18n } from '../../../src/context/I18nContext';
import { normalizeUuidParam } from '../../../src/lib/billing-helpers';
import {
  deleteQuiz,
  getQuiz,
  submitQuizAttempt,
} from '../../../src/lib/studio-api';
import { colors, fontFamilies, radii, spacing } from '../../../src/theme/tokens';
import type {
  ChatCitation,
  QuizAttemptItem,
  QuizDetail,
  QuizQuestionItem,
} from '../../../src/types/api';

type QuizMode = 'learn' | 'test';
type QuizPhase = 'playing' | 'results';

const POLL_INTERVAL_MS = 2000;

export default function QuizDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const quizId = useMemo(() => normalizeUuidParam(params.id), [params.id]);

  const isMountedRef = useRef(true);
  const loadRequestIdRef = useRef(0);
  const submitRequestIdRef = useRef(0);
  const sessionInitializedRef = useRef(false);

  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [appState, setAppState] = useState<AppStateStatus>(
    () => (AppState.currentState as AppStateStatus | null | undefined) ?? 'active',
  );

  const [mode, setMode] = useState<QuizMode>('learn');
  const [phase, setPhase] = useState<QuizPhase>('playing');
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestionItem[]>([]);
  const [isDrillRound, setIsDrillRound] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [latestAttempt, setLatestAttempt] = useState<QuizAttemptItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionSeed, setSessionSeed] = useState(0);
  const [progress, setProgress] = useState<QuizProgressInfo>({
    current: 0,
    total: 0,
    percent: 0,
    answeredCount: 0,
  });

  const [pendingMode, setPendingMode] = useState<QuizMode | null>(null);
  const [citationPreview, setCitationPreview] = useState<ChatCitation | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    const sub = AppState.addEventListener('change', (nextState) => {
      setAppState(nextState);
    });
    return () => {
      isMountedRef.current = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    loadRequestIdRef.current += 1;
    submitRequestIdRef.current += 1;
    sessionInitializedRef.current = false;
    setQuiz(null);
    setLoadError(null);
    setMode('learn');
    setPhase('playing');
    setActiveQuestions([]);
    setIsDrillRound(false);
    setSelectedAnswers({});
    setLatestAttempt(null);
    setIsSubmitting(false);
    setSubmitError(null);
    setPendingMode(null);
    setProgress({ current: 0, total: 0, percent: 0, answeredCount: 0 });
  }, [quizId]);

  const applyFetchedQuiz = useCallback((fetched: QuizDetail) => {
    setQuiz(fetched);
    if (fetched.status === 'ready' && !sessionInitializedRef.current) {
      sessionInitializedRef.current = true;
      setActiveQuestions(fetched.questions);
      setIsDrillRound(false);
      setPhase('playing');
      setSelectedAnswers({});
      setLatestAttempt(null);
      setSubmitError(null);
      setProgress({
        current: fetched.questions.length > 0 ? 1 : 0,
        total: fetched.questions.length,
        percent: 0,
        answeredCount: 0,
      });
      setSessionSeed((seed) => seed + 1);
    }
  }, []);

  const loadQuiz = useCallback(async () => {
    const requestId = loadRequestIdRef.current + 1;
    loadRequestIdRef.current = requestId;

    if (!quizId) {
      setLoading(false);
      setLoadError(tRef.current('quiz.invalidQuizLink'));
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const data = await getQuiz(quizId);
      if (!isMountedRef.current || requestId !== loadRequestIdRef.current) return;
      applyFetchedQuiz(data);
    } catch (err) {
      if (!isMountedRef.current || requestId !== loadRequestIdRef.current) return;
      setLoadError(
        err instanceof Error ? err.message : tRef.current('quiz.loadFailed'),
      );
    } finally {
      if (isMountedRef.current && requestId === loadRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [applyFetchedQuiz, quizId]);

  useEffect(() => {
    void loadQuiz();
  }, [loadQuiz]);

  // Reactive AppState-aware 2000ms polling while quiz is generating
  useEffect(() => {
    if (!quizId || quiz?.status !== 'generating' || appState !== 'active') {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    const poll = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const updated = await getQuiz(quizId);
        if (!cancelled && isMountedRef.current) {
          applyFetchedQuiz(updated);
        }
      } catch {
        // Keep polling silently on transient errors while generating
      } finally {
        inFlight = false;
      }
    };

    const intervalId = setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [appState, applyFetchedQuiz, quiz?.status, quizId]);

  const handleProgressChange = useCallback((info: QuizProgressInfo) => {
    setProgress((prev) =>
      prev.current === info.current &&
      prev.total === info.total &&
      prev.percent === info.percent &&
      prev.answeredCount === info.answeredCount
        ? prev
        : info,
    );
  }, []);

  const persistAttempt = useCallback(
    async (answers: Record<string, number>, questionsToSubmit: QuizQuestionItem[]) => {
      if (!quizId) return;

      const payload = questionsToSubmit
        .filter((q) => answers[q.id] !== undefined)
        .map((q) => ({
          questionId: q.id,
          selectedOptionIndex: answers[q.id],
        }));

      if (payload.length === 0) return;

      const reqId = submitRequestIdRef.current + 1;
      submitRequestIdRef.current = reqId;
      setIsSubmitting(true);
      setSubmitError(null);

      try {
        const attempt = await submitQuizAttempt(quizId, payload);
        if (!isMountedRef.current || reqId !== submitRequestIdRef.current) return;
        setLatestAttempt(attempt);
        setQuiz((prev) => {
          if (!prev) return prev;
          const rest = prev.attempts.filter((item) => item.id !== attempt.id);
          return {
            ...prev,
            attempts: [attempt, ...rest],
          };
        });
      } catch (err) {
        if (!isMountedRef.current || reqId !== submitRequestIdRef.current) return;
        setSubmitError(
          err instanceof Error
            ? err.message
            : t('quiz.scoreSaveFailed'),
        );
      } finally {
        if (isMountedRef.current && reqId === submitRequestIdRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [quizId, t],
  );

  const handleCompleteRound = useCallback(
    (answers: Record<string, number>) => {
      setSelectedAnswers(answers);
      setLatestAttempt(null);
      setSubmitError(null);
      setPhase('results');
      setProgress((prev) => ({
        current: prev.total,
        total: prev.total,
        percent: 100,
        answeredCount: prev.total,
      }));

      // Drill rounds skip server submission so partial scores never corrupt full-quiz attempts
      if (isDrillRound) {
        setIsSubmitting(false);
        return;
      }

      void persistAttempt(answers, activeQuestions);
    },
    [activeQuestions, isDrillRound, persistAttempt],
  );

  const handleRetrySubmit = useCallback(() => {
    if (isDrillRound || isSubmitting) return;
    void persistAttempt(selectedAnswers, activeQuestions);
  }, [activeQuestions, isDrillRound, isSubmitting, persistAttempt, selectedAnswers]);

  const applyModeReset = useCallback(
    (nextMode: QuizMode) => {
      if (!quiz) return;
      submitRequestIdRef.current += 1;
      setMode(nextMode);
      setPhase('playing');
      setActiveQuestions(quiz.questions);
      setIsDrillRound(false);
      setSelectedAnswers({});
      setLatestAttempt(null);
      setIsSubmitting(false);
      setSubmitError(null);
      setProgress({
        current: nextMode === 'learn' && quiz.questions.length > 0 ? 1 : 0,
        total: quiz.questions.length,
        percent: 0,
        answeredCount: 0,
      });
      setSessionSeed((seed) => seed + 1);
    },
    [quiz],
  );

  const handleModePress = useCallback(
    (nextMode: QuizMode) => {
      if (nextMode === mode) return;
      const hasAnswered =
        (progress.answeredCount ?? 0) > 0 || progress.percent > 0;
      if (phase === 'playing' && hasAnswered) {
        setPendingMode(nextMode);
        return;
      }
      applyModeReset(nextMode);
    },
    [applyModeReset, mode, phase, progress.answeredCount, progress.percent],
  );

  const handleRetryMissed = useCallback((missedQuestions: QuizQuestionItem[]) => {
    if (missedQuestions.length === 0) return;
    submitRequestIdRef.current += 1;
    setMode('learn');
    setPhase('playing');
    setActiveQuestions(missedQuestions);
    setIsDrillRound(true);
    setSelectedAnswers({});
    setLatestAttempt(null);
    setIsSubmitting(false);
    setSubmitError(null);
    setProgress({
      current: 1,
      total: missedQuestions.length,
      percent: 0,
      answeredCount: 0,
    });
    setSessionSeed((seed) => seed + 1);
  }, []);

  const handleRetakeFull = useCallback(() => {
    applyModeReset(mode);
  }, [applyModeReset, mode]);

  const handleConfirmDelete = useCallback(async () => {
    if (!quiz || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteQuiz(quiz.id);
      setDeleteOpen(false);
      router.back();
    } catch (err) {
      if (isMountedRef.current) {
        setDeleteError(
          err instanceof Error ? err.message : t('quiz.deleteQuizFailed'),
        );
      }
    } finally {
      if (isMountedRef.current) {
        setDeleting(false);
      }
    }
  }, [deleting, quiz, router, t]);

  const isReady = quiz?.status === 'ready';
  const showTestPlayer = isReady && phase === 'playing' && mode === 'test';
  const progressFraction =
    isReady && activeQuestions.length > 0
      ? Math.min(1, Math.max(0, progress.percent / 100))
      : 0;

  return (
    <View style={styles.screen}>
      {/* Focus Canvas Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, spacing.xs) }]}>
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
          >
            <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text numberOfLines={1} style={styles.headerTitle}>
              {quiz?.title || t('quiz.title')}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('quiz.deleteQuizAria')}
            disabled={!quiz || quiz.status === 'generating'}
            onPress={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
            style={({ pressed }) => [
              styles.iconBtn,
              pressed && styles.iconBtnPressed,
              (!quiz || quiz.status === 'generating') && styles.iconBtnDisabled,
            ]}
          >
            <Trash2 size={18} color={colors.inkMuted} strokeWidth={1.75} />
          </Pressable>
        </View>

        {isReady && quiz.questions.length > 0 ? (
          <View style={styles.modeRow}>
            <View style={styles.segmentedControl}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: mode === 'learn' }}
                onPress={() => handleModePress('learn')}
                style={({ pressed }) => [
                  styles.segmentBtn,
                  mode === 'learn' && styles.segmentBtnActive,
                  pressed && mode !== 'learn' && styles.segmentBtnPressed,
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    mode === 'learn' && styles.segmentTextActive,
                  ]}
                >
                  {t('quiz.learnMode')}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: mode === 'test' }}
                onPress={() => handleModePress('test')}
                style={({ pressed }) => [
                  styles.segmentBtn,
                  mode === 'test' && styles.segmentBtnActive,
                  pressed && mode !== 'test' && styles.segmentBtnPressed,
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    mode === 'test' && styles.segmentTextActive,
                  ]}
                >
                  {t('quiz.testMode')}
                </Text>
              </Pressable>
            </View>

            <View style={styles.headerMetaRight}>
              {isDrillRound && phase === 'playing' ? (
                <Badge label={t('quiz.drillBadge')} variant="primary" />
              ) : null}
              {progress.total > 0 ? (
                <Text style={styles.progressText}>
                  {`${progress.current} / ${progress.total}`}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${Math.round(progressFraction * 100)}%` },
            ]}
          />
        </View>
      </View>

      {/* Body */}
      {showTestPlayer ? (
        <View style={styles.testContainer}>
          <QuizTestPlayer
            key={`${quiz.id}-test-${sessionSeed}`}
            questions={activeQuestions}
            isSubmitting={isSubmitting}
            onProgressChange={handleProgressChange}
            onSubmit={handleCompleteRound}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.md },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.stateText}>{t('quiz.loadingQuiz')}</Text>
            </View>
          ) : loadError || !quiz ? (
            <EmptyState
              icon={<AlertCircle size={24} color={colors.danger} strokeWidth={1.75} />}
              title={t('quiz.openQuizFailedTitle')}
              description={loadError ?? t('quiz.openQuizFailedBody')}
              actionLabel={quizId ? t('flashcards.tryAgain') : t('flashcards.backToStudio')}
              onAction={quizId ? () => void loadQuiz() : () => router.back()}
            />
          ) : quiz.status === 'generating' ? (
            <Card style={styles.statusCard}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.statusTitle}>{t('quiz.generatingTitle')}</Text>
              <Text style={styles.statusDescription}>
                {t('quiz.generatingBody')}
              </Text>
            </Card>
          ) : quiz.status === 'failed' ? (
            <EmptyState
              icon={<AlertCircle size={24} color={colors.danger} strokeWidth={1.75} />}
              title={t('quiz.generationFailedTitle')}
              description={quiz.errorMessage || t('quiz.generationFailedBody')}
              actionLabel={t('flashcards.backToStudio')}
              onAction={() => router.back()}
            />
          ) : phase === 'results' ? (
            <QuizResultsSummary
              questions={activeQuestions}
              selectedAnswers={selectedAnswers}
              latestAttempt={latestAttempt}
              attempts={quiz.attempts}
              isDrillRound={isDrillRound}
              submitError={submitError}
              isSubmitting={isSubmitting}
              onRetrySubmit={handleRetrySubmit}
              onRetryMissed={handleRetryMissed}
              onRetakeFull={handleRetakeFull}
              onPreviewCitation={(citation) => setCitationPreview(citation)}
              onBack={() => router.back()}
            />
          ) : (
            <QuizLearnPlayer
              key={`${quiz.id}-learn-${isDrillRound ? 'drill' : 'full'}-${sessionSeed}`}
              questions={activeQuestions}
              isDrillRound={isDrillRound}
              isSubmitting={isSubmitting}
              onProgressChange={handleProgressChange}
              onComplete={handleCompleteRound}
              onPreviewCitation={(citation) => setCitationPreview(citation)}
            />
          )}
        </ScrollView>
      )}

      {/* Mode Switch Guard */}
      <ConfirmSheet
        visible={pendingMode !== null}
        title={t('quiz.switchModeTitle')}
        message={t('quiz.switchModeBody')}
        confirmLabel={t('quiz.switchModeConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const target = pendingMode;
          setPendingMode(null);
          if (target) {
            applyModeReset(target);
          }
        }}
        onClose={() => setPendingMode(null)}
      />

      {/* Delete Confirmation */}
      <ConfirmSheet
        visible={deleteOpen}
        title={t('quiz.deleteQuizTitle')}
        message={deleteError ? deleteError : t('quiz.deleteQuizBody')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => {
          if (!deleting) {
            setDeleteOpen(false);
            setDeleteError(null);
          }
        }}
      />

      {/* Source Citation Preview */}
      <CitationPreviewModal
        visible={citationPreview !== null}
        citation={citationPreview}
        onClose={() => setCitationPreview(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  header: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    minHeight: 52,
    gap: 4,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnPressed: {
    backgroundColor: colors.surfaceHover,
  },
  iconBtnDisabled: {
    opacity: 0.4,
  },
  headerCenter: {
    flex: 1,
    paddingHorizontal: 4,
  },
  headerTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    color: colors.ink,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: 10,
    gap: spacing.sm,
  },
  segmentedControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    minWidth: 72,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentBtnPressed: {
    backgroundColor: colors.surfaceHover,
  },
  segmentText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  segmentTextActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  headerMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  progressText: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  progressTrack: {
    height: 3,
    width: '100%',
    backgroundColor: colors.primarySoft,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  testContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.md,
  },
  centerState: {
    paddingVertical: spacing.xl * 2,
    alignItems: 'center',
    gap: spacing.sm,
  },
  stateText: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    color: colors.inkSecondary,
  },
  statusCard: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
  },
  statusTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    color: colors.ink,
  },
  statusDescription: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSecondary,
    textAlign: 'center',
    maxWidth: 300,
  },
});
