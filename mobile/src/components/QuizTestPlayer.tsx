import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { AlertCircle } from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { QuizQuestionItem } from '../types/api';
import { MathMarkdownView } from './MathMarkdownView';
import type { QuizProgressInfo } from './QuizLearnPlayer';
import { Button, Card, EmptyState } from './ui';

export interface QuizTestPlayerProps {
  questions: QuizQuestionItem[];
  isSubmitting?: boolean;
  onProgressChange?: (info: QuizProgressInfo) => void;
  onSubmit: (selectedAnswers: Record<string, number>) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function QuizTestPlayer({
  questions,
  isSubmitting = false,
  onProgressChange,
  onSubmit,
}: QuizTestPlayerProps) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const cardOffsetsRef = useRef<Record<number, number>>({});
  const lastProgressRef = useRef<QuizProgressInfo | null>(null);
  const onProgressChangeRef = useRef(onProgressChange);

  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [incompleteWarning, setIncompleteWarning] = useState<string | null>(null);

  useEffect(() => {
    onProgressChangeRef.current = onProgressChange;
  }, [onProgressChange]);

  useEffect(() => {
    cardOffsetsRef.current = {};
  }, [questions]);

  const total = questions.length;

  const answeredCount = useMemo(
    () => questions.filter((q) => selectedAnswers[q.id] !== undefined).length,
    [questions, selectedAnswers],
  );

  const progressInfo = useMemo<QuizProgressInfo>(() => {
    if (total === 0) {
      return { current: 0, total: 0, percent: 0, answeredCount: 0 };
    }
    return {
      current: answeredCount,
      total,
      percent: Math.min(100, Math.round((answeredCount / total) * 100)),
      answeredCount,
    };
  }, [answeredCount, total]);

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

  const scrollToQuestion = useCallback((index: number) => {
    const y = cardOffsetsRef.current[index];
    if (typeof y === 'number' && Number.isFinite(y)) {
      scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
    }
  }, []);

  const handleSelectOption = useCallback(
    (questionId: string, optionIndex: number) => {
      if (isSubmitting) return;
      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => {});
      }
      setIncompleteWarning(null);
      setSelectedAnswers((prev) => ({
        ...prev,
        [questionId]: optionIndex,
      }));
    },
    [isSubmitting],
  );

  const handleSubmitPress = useCallback(() => {
    if (isSubmitting) return;
    const firstUnansweredIndex = questions.findIndex(
      (q) => selectedAnswers[q.id] === undefined,
    );
    if (firstUnansweredIndex !== -1) {
      const remaining = total - answeredCount;
      setIncompleteWarning(t('quiz.remainingQuestions', { count: remaining }));
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning,
        ).catch(() => {});
      }
      scrollToQuestion(firstUnansweredIndex);
      return;
    }
    setIncompleteWarning(null);
    onSubmit(selectedAnswers);
  }, [answeredCount, isSubmitting, onSubmit, questions, scrollToQuestion, selectedAnswers, t, total]);

  if (questions.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <EmptyState
          icon={<AlertCircle size={24} color={colors.primary} strokeWidth={1.75} />}
          title={t('quiz.noQuestionsTitle')}
          description={t('quiz.emptyQuiz')}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Horizontal Question-Number Jump Strip */}
      <View style={styles.jumpStripWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.jumpStripContent}
        >
          {questions.map((question, qIdx) => {
            const isAnswered = selectedAnswers[question.id] !== undefined;
            return (
              <Pressable
                key={question.id}
                accessibilityRole="button"
                accessibilityLabel={
                  isAnswered
                    ? t('quiz.jumpToQuestionAnsweredAria', { number: qIdx + 1 })
                    : t('quiz.jumpToQuestionAria', { number: qIdx + 1 })
                }
                onPress={() => scrollToQuestion(qIdx)}
                style={({ pressed }) => [
                  styles.jumpPill,
                  isAnswered && styles.jumpPillAnswered,
                  pressed && styles.jumpPillPressed,
                ]}
              >
                <Text
                  style={[
                    styles.jumpPillText,
                    isAnswered && styles.jumpPillTextAnswered,
                  ]}
                >
                  {qIdx + 1}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Direct-child question cards inside vertical ScrollView for exact scrollTo offsets */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {questions.map((question, qIdx) => {
          const chosen = selectedAnswers[question.id];
          const isAnswered = chosen !== undefined;

          return (
            <View
              key={question.id}
              onLayout={(event) => {
                cardOffsetsRef.current[qIdx] = event.nativeEvent.layout.y;
              }}
              style={styles.cardSlot}
            >
              <Card style={styles.questionCard}>
                <View style={styles.cardHeader}>
                  <View style={styles.qBadge}>
                    <Text style={styles.qBadgeText}>{`Q${qIdx + 1}`}</Text>
                  </View>
                  {isAnswered ? (
                    <Text style={styles.answeredLabel}>{t('quiz.answeredLabel')}</Text>
                  ) : null}
                </View>

                <View style={styles.promptWrap}>
                  <MathMarkdownView content={question.questionMarkdown} />
                </View>

                <View style={styles.optionsList}>
                  {question.options.map((optionText, optIdx) => {
                    const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
                    const isSelected = chosen === optIdx;

                    return (
                      <Pressable
                        key={optIdx}
                        accessibilityRole="button"
                        accessibilityLabel={t('quiz.questionOptionAria', {
                          number: qIdx + 1,
                          letter,
                        })}
                        accessibilityState={{ selected: isSelected, disabled: isSubmitting }}
                        disabled={isSubmitting}
                        onPress={() => handleSelectOption(question.id, optIdx)}
                        style={({ pressed }) => [
                          styles.optionBtn,
                          isSelected ? styles.optionSelected : styles.optionDefault,
                          !isSelected && pressed && styles.optionPressed,
                          isSubmitting && styles.optionDisabled,
                        ]}
                      >
                        <View
                          style={[
                            styles.letterBadge,
                            isSelected ? styles.letterBadgeSelected : styles.letterBadgeDefault,
                          ]}
                        >
                          <Text
                            style={[
                              styles.letterText,
                              isSelected ? styles.letterTextSelected : styles.letterTextDefault,
                            ]}
                          >
                            {letter}
                          </Text>
                        </View>

                        <View pointerEvents="none" style={styles.optionContent}>
                          <MathMarkdownView content={optionText} compact />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>
            </View>
          );
        })}
      </ScrollView>

      {/* Bottom Submit Bar */}
      <View
        style={[
          styles.submitBar,
          { paddingBottom: Math.max(insets.bottom, spacing.sm) + 4 },
        ]}
      >
        <View style={styles.submitMeta}>
          <Text style={styles.answeredCountText}>
            {t('quiz.answeredCount', { answered: answeredCount, total })}
          </Text>
          {incompleteWarning ? (
            <Text style={styles.warningText}>{incompleteWarning}</Text>
          ) : null}
        </View>

        <Button
          label={t('quiz.submitTest')}
          variant="primary"
          size="md"
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={handleSubmitPress}
        />
      </View>
    </View>
  );
}

export default QuizTestPlayer;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  emptyWrap: {
    padding: spacing.md,
  },
  jumpStripWrap: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  jumpStripContent: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  jumpPill: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jumpPillAnswered: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  jumpPillPressed: {
    backgroundColor: colors.surfaceHover,
  },
  jumpPillText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  jumpPillTextAnswered: {
    color: colors.primary,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  cardSlot: {
    marginBottom: spacing.md,
  },
  questionCard: {
    gap: 14,
    padding: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  qBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceSubtle,
  },
  qBadgeText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  answeredLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.primary,
  },
  promptWrap: {
    minWidth: 0,
    width: '100%',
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
  optionSelected: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  optionPressed: {
    backgroundColor: colors.surfaceHover,
    borderColor: colors.borderStrong,
  },
  optionDisabled: {
    opacity: 0.6,
  },
  letterBadge: {
    width: 26,
    height: 26,
    borderRadius: radii.sm,
    borderWidth: 1,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  letterBadgeDefault: {
    borderColor: colors.borderStrong,
  },
  letterBadgeSelected: {
    borderColor: colors.primary,
  },
  letterText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
  },
  letterTextDefault: {
    color: colors.inkSecondary,
  },
  letterTextSelected: {
    color: colors.primary,
  },
  optionContent: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
    minHeight: 24,
  },
  submitBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  submitMeta: {
    flex: 1,
    gap: 2,
  },
  answeredCountText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  warningText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.warning,
  },
});
