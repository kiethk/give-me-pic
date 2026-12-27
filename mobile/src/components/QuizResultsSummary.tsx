import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  RotateCcw,
  Target,
  XCircle,
} from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type {
  ChatCitation,
  QuizAttemptItem,
  QuizQuestionItem,
} from '../types/api';
import { MathMarkdownView } from './MathMarkdownView';
import { Badge, Button, Card } from './ui';

export interface QuizResultsSummaryProps {
  questions: QuizQuestionItem[];
  selectedAnswers: Record<string, number>;
  latestAttempt: QuizAttemptItem | null;
  attempts: QuizAttemptItem[];
  isDrillRound?: boolean;
  submitError?: string | null;
  isSubmitting?: boolean;
  onRetrySubmit?: () => void;
  onRetryMissed?: (missedQuestions: QuizQuestionItem[]) => void;
  onRetakeFull: () => void;
  onPreviewCitation: (citation: ChatCitation) => void;
  onBack: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

function formatAttemptTimestamp(iso: string, bcp47: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  try {
    return new Intl.DateTimeFormat(bcp47, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${date.toLocaleDateString()} ${hours}:${minutes}`;
  }
}

export function QuizResultsSummary({
  questions,
  selectedAnswers,
  latestAttempt,
  attempts,
  isDrillRound = false,
  submitError = null,
  isSubmitting = false,
  onRetrySubmit,
  onRetryMissed,
  onRetakeFull,
  onPreviewCitation,
  onBack,
}: QuizResultsSummaryProps) {
  const { t, bcp47 } = useI18n();
  const [reviewFilter, setReviewFilter] = useState<'all' | 'missed'>('all');

  const localCorrect = useMemo(
    () => questions.filter((q) => selectedAnswers[q.id] === q.correctOptionIndex).length,
    [questions, selectedAnswers],
  );

  const missedQuestions = useMemo(
    () => questions.filter((q) => selectedAnswers[q.id] !== q.correctOptionIndex),
    [questions, selectedAnswers],
  );

  const totalQuestions = questions.length;
  const displayScore =
    latestAttempt && !isDrillRound ? latestAttempt.score : localCorrect;
  const percent =
    totalQuestions > 0 ? Math.round((displayScore / totalQuestions) * 100) : 0;
  const missedDisplayCount = Math.max(0, totalQuestions - displayScore);

  const headline =
    percent >= 80
      ? t('quiz.headlineGreat')
      : percent >= 50
        ? t('quiz.headlineSolid')
        : t('quiz.headlineKeepGoing');

  const scoreAccentColor =
    percent >= 80
      ? colors.success
      : percent >= 50
        ? colors.primary
        : colors.warning;

  const reviewItems = useMemo(() => {
    const indexed = questions.map((question, idx) => ({
      question,
      number: idx + 1,
    }));
    if (reviewFilter === 'missed') {
      return indexed.filter(
        ({ question }) =>
          selectedAnswers[question.id] !== question.correctOptionIndex,
      );
    }
    return indexed;
  }, [questions, reviewFilter, selectedAnswers]);

  return (
    <View style={styles.container}>
      {/* Score Banner Card */}
      <Card style={styles.heroCard}>
        {submitError && !isDrillRound ? (
          <View style={styles.errorBanner}>
            <View style={styles.errorBannerRow}>
              <AlertCircle size={16} color={colors.danger} strokeWidth={1.75} />
              <Text style={styles.errorBannerText}>{submitError}</Text>
            </View>
            {onRetrySubmit ? (
              <Button
                label={t('quiz.retrySave')}
                variant="outline"
                size="sm"
                loading={isSubmitting}
                disabled={isSubmitting}
                onPress={onRetrySubmit}
              />
            ) : null}
          </View>
        ) : null}

        <View style={styles.heroTop}>
          <View
            style={[
              styles.percentCircle,
              { borderColor: scoreAccentColor },
            ]}
          >
            <Text style={[styles.percentText, { color: scoreAccentColor }]}>
              {`${percent}%`}
            </Text>
          </View>

          <View style={styles.heroCopy}>
            {isDrillRound ? (
              <Badge label={t('quiz.drillBadgeLong')} variant="primary" />
            ) : latestAttempt ? (
              <Badge label={t('quiz.scoreSaved')} variant="success" />
            ) : isSubmitting ? (
              <Badge label={t('quiz.savingScore')} variant="neutral" />
            ) : (
              <Badge label={t('quiz.localScore')} variant="neutral" />
            )}

            <Text style={styles.heroHeadline}>{headline}</Text>

            <Text style={styles.heroSubtitle}>
              {t('quiz.youScoredPrefix')}
              <Text style={styles.heroScoreMono}>
                {`${displayScore} / ${totalQuestions}`}
              </Text>
              {isDrillRound ? t('quiz.drillScoreSuffix') : t('quiz.fullScoreSuffix')}
            </Text>

            <View style={styles.pillRow}>
              <Badge label={t('quiz.correctCount', { count: displayScore })} variant="success" />
              <Badge
                label={t('quiz.missedCountLabel', { count: missedDisplayCount })}
                variant={missedDisplayCount > 0 ? 'warning' : 'neutral'}
              />
            </View>
          </View>
        </View>

        <View style={styles.heroActions}>
          {missedQuestions.length > 0 && onRetryMissed ? (
            <Button
              label={t('quiz.retryMissedCount', { count: missedQuestions.length })}
              variant="primary"
              fullWidth
              onPress={() => onRetryMissed(missedQuestions)}
              icon={<Target size={16} color={colors.surface} strokeWidth={1.75} />}
            />
          ) : null}

          <Button
            label={t('quiz.retakeFullQuiz')}
            variant={missedQuestions.length > 0 && onRetryMissed ? 'outline' : 'primary'}
            fullWidth
            onPress={onRetakeFull}
            icon={
              <RotateCcw
                size={16}
                color={
                  missedQuestions.length > 0 && onRetryMissed
                    ? colors.ink
                    : colors.surface
                }
                strokeWidth={1.75}
              />
            }
          />

          <Button
            label={t('flashcards.backToStudio')}
            variant="ghost"
            fullWidth
            onPress={onBack}
          />
        </View>
      </Card>

      {/* Answer Review Section */}
      <View style={styles.section}>
        <View style={styles.reviewHeader}>
          <Text style={styles.sectionTitle}>{t('quiz.answerReviewTitle')}</Text>
          <View style={styles.filterRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: reviewFilter === 'all' }}
              onPress={() => setReviewFilter('all')}
              style={({ pressed }) => [
                styles.filterChip,
                reviewFilter === 'all' && styles.filterChipActive,
                pressed && styles.filterChipPressed,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  reviewFilter === 'all' && styles.filterChipTextActive,
                ]}
              >
                {t('quiz.allCount', { count: totalQuestions })}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: reviewFilter === 'missed' }}
              onPress={() => setReviewFilter('missed')}
              style={({ pressed }) => [
                styles.filterChip,
                reviewFilter === 'missed' && styles.filterChipActive,
                pressed && styles.filterChipPressed,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  reviewFilter === 'missed' && styles.filterChipTextActive,
                ]}
              >
                {t('quiz.missedOnlyCount', { count: missedQuestions.length })}
              </Text>
            </Pressable>
          </View>
        </View>

        {reviewItems.length === 0 ? (
          <Card style={styles.emptyReviewCard}>
            <Text style={styles.emptyReviewText}>
              {t('quiz.allCorrectReview')}
            </Text>
          </Card>
        ) : (
          <View style={styles.reviewList}>
            {reviewItems.map(({ question, number }) => {
              const chosenIdx = selectedAnswers[question.id];
              const hasChoice =
                typeof chosenIdx === 'number' &&
                chosenIdx >= 0 &&
                chosenIdx < question.options.length;
              const isCorrect =
                hasChoice && chosenIdx === question.correctOptionIndex;
              const chosenLetter = hasChoice
                ? (OPTION_LETTERS[chosenIdx] ?? String(chosenIdx + 1))
                : '—';
              const correctLetter =
                OPTION_LETTERS[question.correctOptionIndex] ??
                String(question.correctOptionIndex + 1);
              const correctText = question.options[question.correctOptionIndex] ?? '';

              return (
                <Card key={question.id} style={styles.reviewCard}>
                  <View style={styles.reviewCardHeader}>
                    <View style={styles.qBadge}>
                      <Text style={styles.qBadgeText}>{`Q${number}`}</Text>
                    </View>
                    <Badge
                      label={isCorrect ? t('quiz.correct') : t('quiz.missedBadge')}
                      variant={isCorrect ? 'success' : 'danger'}
                    />
                  </View>

                  <View style={styles.promptWrap}>
                    <MathMarkdownView content={question.questionMarkdown} compact />
                  </View>

                  <View style={styles.answersStack}>
                    <View
                      style={[
                        styles.answerBox,
                        isCorrect ? styles.answerBoxCorrect : styles.answerBoxWrong,
                      ]}
                    >
                      <Text
                        style={[
                          styles.answerLabel,
                          isCorrect ? styles.answerLabelCorrect : styles.answerLabelWrong,
                        ]}
                      >
                        {t('quiz.yourAnswerLabel')}
                      </Text>
                      {hasChoice ? (
                        <View style={styles.answerBodyRow}>
                          <View
                            style={[
                              styles.letterPill,
                              isCorrect ? styles.letterPillCorrect : styles.letterPillWrong,
                            ]}
                          >
                            <Text
                              style={[
                                styles.letterPillText,
                                isCorrect
                                  ? styles.answerLabelCorrect
                                  : styles.answerLabelWrong,
                              ]}
                            >
                              {chosenLetter}
                            </Text>
                          </View>
                          <View style={styles.answerMathWrap}>
                            <MathMarkdownView
                              content={question.options[chosenIdx]}
                              compact
                            />
                          </View>
                          {isCorrect ? (
                            <CheckCircle2
                              size={16}
                              color={colors.success}
                              strokeWidth={2}
                            />
                          ) : (
                            <XCircle
                              size={16}
                              color={colors.danger}
                              strokeWidth={2}
                            />
                          )}
                        </View>
                      ) : (
                        <Text style={styles.noAnswerText}>{t('quiz.noAnswerSelected')}</Text>
                      )}
                    </View>

                    {!isCorrect ? (
                      <View style={[styles.answerBox, styles.answerBoxCorrect]}>
                        <Text style={[styles.answerLabel, styles.answerLabelCorrect]}>
                          {t('quiz.correctAnswerLabel')}
                        </Text>
                        <View style={styles.answerBodyRow}>
                          <View style={[styles.letterPill, styles.letterPillCorrect]}>
                            <Text style={[styles.letterPillText, styles.answerLabelCorrect]}>
                              {correctLetter}
                            </Text>
                          </View>
                          <View style={styles.answerMathWrap}>
                            <MathMarkdownView content={correctText} compact />
                          </View>
                        </View>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.explanationBox}>
                    <Text style={styles.explanationLabel}>{t('quiz.explanationUpperLabel')}</Text>
                    <View style={styles.promptWrap}>
                      <MathMarkdownView
                        content={question.explanationMarkdown}
                        compact
                      />
                    </View>

                    {question.citation ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('quiz.viewSourceForQuestionAria', { number })}
                        onPress={() => onPreviewCitation(question.citation!)}
                        style={({ pressed }) => [
                          styles.sourceBtn,
                          pressed && styles.sourceBtnPressed,
                        ]}
                      >
                        <BookOpen size={15} color={colors.primary} strokeWidth={1.75} />
                        <Text style={styles.sourceBtnText}>{t('flashcards.viewSource')}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </View>

      {/* Recent Attempts Table */}
      {!isDrillRound && attempts.length > 0 ? (
        <Card style={styles.attemptsCard}>
          <Text style={styles.attemptsTitle}>{t('quiz.recentAttemptsTitle')}</Text>
          <View style={styles.attemptsTable}>
            <View style={styles.attemptsHeaderRow}>
              <Text style={[styles.attemptsColHeader, styles.colDate]}>
                {t('quiz.colAttempted')}
              </Text>
              <Text style={[styles.attemptsColHeader, styles.colScore]}>
                {t('quiz.colScore')}
              </Text>
              <Text style={[styles.attemptsColHeader, styles.colPct]}>
                {t('quiz.colAccuracy')}
              </Text>
            </View>
            {attempts.map((item, idx) => {
              const itemPct = Math.round(
                (item.score / Math.max(1, item.totalQuestions)) * 100,
              );
              return (
                <View
                  key={item.id}
                  style={[
                    styles.attemptRow,
                    idx === attempts.length - 1 && styles.attemptRowLast,
                  ]}
                >
                  <Text style={[styles.attemptDate, styles.colDate]}>
                    {formatAttemptTimestamp(item.completedAt, bcp47)}
                  </Text>
                  <Text style={[styles.attemptScore, styles.colScore]}>
                    {`${item.score} / ${item.totalQuestions}`}
                  </Text>
                  <Text style={[styles.attemptPct, styles.colPct]}>
                    {`${itemPct}%`}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}
    </View>
  );
}

export default QuizResultsSummary;

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  heroCard: {
    padding: spacing.md,
    gap: spacing.md,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.danger,
    padding: 12,
    gap: 10,
  },
  errorBannerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dangerInk,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  percentCircle: {
    width: 84,
    height: 84,
    borderRadius: radii.full,
    borderWidth: 6,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  percentText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 20,
    fontVariant: ['tabular-nums'],
  },
  heroCopy: {
    flex: 1,
    gap: 6,
  },
  heroHeadline: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.ink,
  },
  heroSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSecondary,
  },
  heroScoreMono: {
    fontFamily: fontFamilies.monoBold,
    fontVariant: ['tabular-nums'],
    color: colors.ink,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 2,
  },
  heroActions: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  section: {
    gap: spacing.sm,
  },
  reviewHeader: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    color: colors.ink,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  filterChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  filterChipPressed: {
    backgroundColor: colors.surfaceHover,
  },
  filterChipText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  filterChipTextActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  emptyReviewCard: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  emptyReviewText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkSecondary,
    textAlign: 'center',
  },
  reviewList: {
    gap: spacing.sm,
  },
  reviewCard: {
    padding: spacing.md,
    gap: 12,
  },
  reviewCardHeader: {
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
  promptWrap: {
    minWidth: 0,
    width: '100%',
  },
  answersStack: {
    gap: 8,
  },
  answerBox: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  answerBoxCorrect: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  answerBoxWrong: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
  },
  answerLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 0.4,
  },
  answerLabelCorrect: {
    color: colors.success,
  },
  answerLabelWrong: {
    color: colors.dangerInk,
  },
  answerBodyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  letterPill: {
    width: 22,
    height: 22,
    borderRadius: radii.sm,
    borderWidth: 1,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  letterPillCorrect: {
    borderColor: colors.success,
  },
  letterPillWrong: {
    borderColor: colors.danger,
  },
  letterPillText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 11,
  },
  answerMathWrap: {
    flex: 1,
    minWidth: 0,
  },
  noAnswerText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.dangerInk,
  },
  explanationBox: {
    backgroundColor: colors.canvas,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 8,
  },
  explanationLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 0.4,
    color: colors.inkMuted,
  },
  sourceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 12,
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
  attemptsCard: {
    padding: spacing.md,
    gap: 10,
  },
  attemptsTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  attemptsTable: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    backgroundColor: colors.canvas,
  },
  attemptsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surfaceSubtle,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  attemptsColHeader: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 0.4,
    color: colors.inkMuted,
  },
  attemptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  attemptRowLast: {
    borderBottomWidth: 0,
  },
  colDate: {
    flex: 1.6,
  },
  colScore: {
    flex: 1,
    textAlign: 'right',
  },
  colPct: {
    flex: 0.9,
    textAlign: 'right',
  },
  attemptDate: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  attemptScore: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.ink,
  },
  attemptPct: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
});
