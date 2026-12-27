import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  XCircle,
} from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { ChatCitation, QuizQuestionItem } from '../types/api';
import { MathMarkdownView } from './MathMarkdownView';
import { Badge, Button, Card, EmptyState } from './ui';

export interface QuizProgressInfo {
  current: number;
  total: number;
  percent: number;
  answeredCount?: number;
}

export interface QuizLearnPlayerProps {
  questions: QuizQuestionItem[];
  isDrillRound?: boolean;
  isSubmitting?: boolean;
  onProgressChange?: (info: QuizProgressInfo) => void;
  onComplete: (selectedAnswers: Record<string, number>) => void;
  onPreviewCitation: (citation: ChatCitation) => void;
}

function triggerFeedback(isCorrect: boolean): void {
  if (Platform.OS === 'web') return;
  const type = isCorrect
    ? Haptics.NotificationFeedbackType.Success
    : Haptics.NotificationFeedbackType.Error;
  void Haptics.notificationAsync(type).catch(() => {});
}

export function QuizLearnPlayer({
  questions,
  isDrillRound = false,
  isSubmitting = false,
  onProgressChange,
  onComplete,
  onPreviewCitation,
}: QuizLearnPlayerProps) {
  const { t } = useI18n();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});

  const completingRef = useRef(false);
  const answeredIdsRef = useRef<Set<string>>(new Set());
  const lastProgressRef = useRef<QuizProgressInfo | null>(null);
  const onProgressChangeRef = useRef(onProgressChange);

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
  const safeIndex = total > 0 ? Math.max(0, Math.min(currentIndex, total - 1)) : 0;
  const currentQuestion = total > 0 ? questions[safeIndex] : null;

  const progressInfo = useMemo<QuizProgressInfo>(() => {
    if (total === 0) {
      return { current: 0, total: 0, percent: 0, answeredCount: 0 };
    }
    return {
      current: Math.min(safeIndex + 1, total),
      total,
      percent: Math.min(100, Math.round((answeredCount / total) * 100)),
      answeredCount,
    };
  }, [answeredCount, safeIndex, total]);

  useEffect(() => {
    const prev = lastProgressRef.current;
    if (
      prev &&
      prev.current === progressInfo.current &&
      prev.total === progressInfo.total &&
      prev.percent === progressInfo.percent &&
      prev.answeredCount === progressInfo.answeredCount
    ) {
      return;
    }
    lastProgressRef.current = progressInfo;
    onProgressChangeRef.current?.(progressInfo);
  }, [progressInfo]);

  const chosenOption = currentQuestion ? selectedAnswers[currentQuestion.id] : undefined;
  const hasAnswered = chosenOption !== undefined;
  const isCorrect =
    hasAnswered &&
    currentQuestion !== null &&
    chosenOption === currentQuestion.correctOptionIndex;
  const isLastQuestion = total > 0 && safeIndex >= total - 1;

  const handleSelectOption = useCallback(
    (question: QuizQuestionItem, optionIndex: number) => {
      if (answeredIdsRef.current.has(question.id)) {
        return;
      }
      answeredIdsRef.current.add(question.id);
      setSelectedAnswers((prev) => {
        if (prev[question.id] !== undefined) return prev;
        return { ...prev, [question.id]: optionIndex };
      });
      triggerFeedback(optionIndex === question.correctOptionIndex);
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

  if (questions.length === 0 || !currentQuestion) {
    return (
      <EmptyState
        icon={<AlertCircle size={24} color={colors.primary} strokeWidth={1.75} />}
        title={t('quiz.noQuestionsTitle')}
        description={t('quiz.emptyQuiz')}
      />
    );
  }

  const advanceLabel = !isLastQuestion
    ? t('quiz.continue')
    : isDrillRound
      ? t('quiz.finishDrill')
      : t('quiz.finishAndSave');

  return (
    <Card style={styles.card}>
      {/* Top Row: Counter + Live Score Pills */}
      <View style={styles.topRow}>
        <View style={styles.counterGroup}>
          <Text style={styles.counterText}>
            {t('quiz.questionOf', { current: safeIndex + 1, total })}
          </Text>
          {isDrillRound ? <Badge label={t('quiz.retryMissed')} variant="primary" /> : null}
        </View>

        <View style={styles.statsGroup}>
          <Badge label={t('quiz.correctCount', { count: correctCount })} variant="success" />
          <Badge
            label={t('quiz.missedCountLabel', { count: missedCount })}
            variant={missedCount > 0 ? 'warning' : 'neutral'}
          />
        </View>
      </View>

      {/* Question Prompt */}
      <View style={styles.promptWrap}>
        <MathMarkdownView
          key={`${currentQuestion.id}-prompt`}
          content={currentQuestion.questionMarkdown}
        />
      </View>

      {/* Option Buttons */}
      <View style={styles.optionsList}>
        {currentQuestion.options.map((optionText, optIdx) => {
          const isSelected = chosenOption === optIdx;
          const isRightOption = optIdx === currentQuestion.correctOptionIndex;

          const containerStyle = hasAnswered
            ? isRightOption
              ? styles.optionCorrect
              : isSelected
                ? styles.optionWrong
                : styles.optionMuted
            : styles.optionDefault;

          const keycapStyle = hasAnswered
            ? isRightOption
              ? styles.keycapCorrect
              : isSelected
                ? styles.keycapWrong
                : styles.keycapMuted
            : styles.keycapDefault;

          const keycapTextStyle = hasAnswered
            ? isRightOption
              ? styles.keycapTextCorrect
              : isSelected
                ? styles.keycapTextWrong
                : styles.keycapTextMuted
            : styles.keycapTextDefault;

          return (
            <Pressable
              key={`${currentQuestion.id}-opt-${optIdx}`}
              accessibilityRole="button"
              accessibilityLabel={t('quiz.optionAria', { number: optIdx + 1 })}
              accessibilityState={{ selected: isSelected, disabled: hasAnswered }}
              disabled={hasAnswered}
              onPress={() => handleSelectOption(currentQuestion, optIdx)}
              style={({ pressed }) => [
                styles.optionBtn,
                containerStyle,
                !hasAnswered && pressed && styles.optionPressed,
              ]}
            >
              <View style={[styles.keycap, keycapStyle]}>
                <Text style={[styles.keycapText, keycapTextStyle]}>
                  {optIdx + 1}
                </Text>
              </View>

              <View pointerEvents="none" style={styles.optionContent}>
                <MathMarkdownView
                  key={`${currentQuestion.id}-opt-md-${optIdx}`}
                  content={optionText}
                  compact
                />
              </View>

              {hasAnswered && isRightOption ? (
                <View style={styles.optionStatusIcon}>
                  <CheckCircle2 size={18} color={colors.success} strokeWidth={2} />
                </View>
              ) : hasAnswered && isSelected ? (
                <View style={styles.optionStatusIcon}>
                  <XCircle size={18} color={colors.danger} strokeWidth={2} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {/* Instant Feedback Dock */}
      {hasAnswered ? (
        <View style={styles.feedbackDock}>
          <View style={styles.feedbackHeader}>
            {isCorrect ? (
              <>
                <CheckCircle2 size={18} color={colors.success} strokeWidth={2} />
                <Text style={styles.feedbackTitleSuccess}>{t('quiz.correctExclamation')}</Text>
              </>
            ) : (
              <>
                <XCircle size={18} color={colors.danger} strokeWidth={2} />
                <Text style={styles.feedbackTitleError}>
                  {t('quiz.notQuiteExplanation')}
                </Text>
              </>
            )}
          </View>

          <View style={styles.explanationWrap}>
            <MathMarkdownView
              key={`${currentQuestion.id}-exp`}
              content={currentQuestion.explanationMarkdown}
              compact
            />
          </View>

          <View style={styles.feedbackActions}>
            {currentQuestion.citation ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('flashcards.viewSourceAria')}
                onPress={() => onPreviewCitation(currentQuestion.citation!)}
                style={({ pressed }) => [
                  styles.sourceBtn,
                  pressed && styles.sourceBtnPressed,
                ]}
              >
                <BookOpen size={15} color={colors.primary} strokeWidth={1.75} />
                <Text style={styles.sourceBtnText}>{t('flashcards.viewSource')}</Text>
              </Pressable>
            ) : null}

            <Button
              label={advanceLabel}
              variant="primary"
              size="md"
              loading={isSubmitting}
              disabled={isSubmitting}
              fullWidth={!currentQuestion.citation}
              onPress={handleAdvance}
              style={currentQuestion.citation ? styles.advanceBtnFlex : undefined}
              icon={
                !isSubmitting ? (
                  <ArrowRight size={16} color={colors.surface} strokeWidth={1.75} />
                ) : undefined
              }
            />
          </View>
        </View>
      ) : (
        <Text style={styles.helperHint}>
          {t('quiz.tapAnswerHint')}
        </Text>
      )}
    </Card>
  );
}

export default QuizLearnPlayer;

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  counterGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  counterText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  statsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  promptWrap: {
    minWidth: 0,
    width: '100%',
    paddingVertical: 2,
  },
  optionsList: {
    gap: 10,
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    width: '100%',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: 10,
  },
  optionDefault: {
    backgroundColor: colors.canvas,
    borderColor: colors.border,
  },
  optionPressed: {
    backgroundColor: colors.surfaceHover,
    borderColor: colors.primary,
  },
  optionCorrect: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  optionWrong: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
  },
  optionMuted: {
    backgroundColor: colors.canvas,
    borderColor: colors.border,
    opacity: 0.65,
  },
  keycap: {
    width: 26,
    height: 26,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    backgroundColor: colors.surface,
    flexShrink: 0,
  },
  keycapDefault: {
    borderColor: colors.borderStrong,
  },
  keycapCorrect: {
    borderColor: colors.success,
  },
  keycapWrong: {
    borderColor: colors.danger,
  },
  keycapMuted: {
    borderColor: colors.border,
  },
  keycapText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  keycapTextDefault: {
    color: colors.ink,
  },
  keycapTextCorrect: {
    color: colors.success,
  },
  keycapTextWrong: {
    color: colors.dangerInk,
  },
  keycapTextMuted: {
    color: colors.inkMuted,
  },
  optionContent: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
    minHeight: 24,
  },
  optionStatusIcon: {
    marginTop: 2,
    flexShrink: 0,
  },
  feedbackDock: {
    backgroundColor: colors.canvas,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 12,
  },
  feedbackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  feedbackTitleSuccess: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.success,
  },
  feedbackTitleError: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.dangerInk,
  },
  explanationWrap: {
    minWidth: 0,
    width: '100%',
  },
  feedbackActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: 2,
  },
  sourceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    gap: 6,
  },
  sourceBtnPressed: {
    backgroundColor: colors.surfaceHover,
    borderColor: colors.primary,
  },
  sourceBtnText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.ink,
  },
  advanceBtnFlex: {
    flex: 1,
    minWidth: 160,
  },
  helperHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkMuted,
  },
});
