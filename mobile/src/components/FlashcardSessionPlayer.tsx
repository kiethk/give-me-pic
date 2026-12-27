import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  RotateCcw,
  Shuffle,
} from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { formatSm2IntervalLocalized } from '../lib/i18n-format';
import { reviewFlashcard } from '../lib/studio-api';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { ChatCitation, FlashcardItem, FlashcardRating } from '../types/api';
import { CitationPreviewModal } from './CitationPreviewModal';
import { MathMarkdownView } from './MathMarkdownView';
import { Badge, Button, Card, EmptyState } from './ui';

export interface FlashcardSessionPlayerProps {
  cards: FlashcardItem[];
  mode: 'due' | 'practice';
  initialCardId?: string | null;
  emptyTitle?: string;
  emptyDescription?: string;
  onCardReviewed?: (updatedCard: FlashcardItem, rating: FlashcardRating) => void;
  onProgressChange?: (current: number, total: number) => void;
  onSwitchToPractice?: () => void;
  onBackToStudio?: () => void;
}

type PracticeStatus = 'learning' | 'known';

function shuffleItems<T>(items: ReadonlyArray<T>): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function findInitialIndex(cards: ReadonlyArray<FlashcardItem>, cardId?: string | null): number {
  if (!cardId || cards.length === 0) {
    return 0;
  }
  const idx = cards.findIndex((card) => card.id === cardId);
  return idx >= 0 ? idx : 0;
}

function triggerImpactLight(): void {
  if (Platform.OS === 'web') return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function triggerNotification(type: 'success' | 'warning'): void {
  if (Platform.OS === 'web') return;
  const feedback =
    type === 'success'
      ? Haptics.NotificationFeedbackType.Success
      : Haptics.NotificationFeedbackType.Warning;
  void Haptics.notificationAsync(feedback).catch(() => {});
}

export function FlashcardSessionPlayer({
  cards,
  mode,
  initialCardId = null,
  emptyTitle,
  emptyDescription,
  onCardReviewed,
  onProgressChange,
  onSwitchToPractice,
  onBackToStudio,
}: FlashcardSessionPlayerProps) {
  const { t } = useI18n();
  const { height: windowHeight } = useWindowDimensions();
  const cardHeight = Math.min(390, Math.max(288, Math.round(windowHeight * 0.44)));

  const isMountedRef = useRef(true);
  const submittingRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Due (SM-2) mode state
  const [dueTotal] = useState(() => cards.length);
  const [dueQueue, setDueQueue] = useState<FlashcardItem[]>(() => cards);
  const [dueCompletedCount, setDueCompletedCount] = useState(0);
  const [sessionAgainCount, setSessionAgainCount] = useState(0);
  const [requeuedIds, setRequeuedIds] = useState<Record<string, true>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Practice mode state
  const [practiceSourceCards, setPracticeSourceCards] = useState<FlashcardItem[]>(() => cards);
  const [practiceDeck, setPracticeDeck] = useState<FlashcardItem[]>(() => cards);
  const [practiceIndex, setPracticeIndex] = useState(() =>
    findInitialIndex(cards, initialCardId),
  );
  const [statuses, setStatuses] = useState<Record<string, PracticeStatus>>({});
  const [isShuffled, setIsShuffled] = useState(false);
  const [practiceComplete, setPracticeComplete] = useState(false);

  // Shared UI & 3D flip animation state
  const [isFlipped, setIsFlipped] = useState(false);
  const flipProgress = useSharedValue(0);
  const [citationPreview, setCitationPreview] = useState<ChatCitation | null>(null);

  const resetToFront = useCallback(
    (animated = true) => {
      setIsFlipped(false);
      flipProgress.value = animated
        ? withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) })
        : 0;
    },
    [flipProgress],
  );

  const handleFlip = useCallback(() => {
    const nextFlipped = !isFlipped;
    triggerImpactLight();
    setIsFlipped(nextFlipped);
    flipProgress.value = withTiming(nextFlipped ? 1 : 0, {
      duration: 300,
      easing: Easing.out(Easing.cubic),
    });
  }, [flipProgress, isFlipped]);

  const frontAnimatedStyle = useAnimatedStyle(() => {
    const rotateY = interpolate(flipProgress.value, [0, 1], [0, 180]);
    const opacity = flipProgress.value < 0.5 ? 1 : 0;
    return {
      transform: [{ perspective: 1000 }, { rotateY: `${rotateY}deg` }],
      opacity,
      zIndex: flipProgress.value < 0.5 ? 2 : 0,
    };
  });

  const backAnimatedStyle = useAnimatedStyle(() => {
    const rotateY = interpolate(flipProgress.value, [0, 1], [180, 360]);
    const opacity = flipProgress.value >= 0.5 ? 1 : 0;
    return {
      transform: [{ perspective: 1000 }, { rotateY: `${rotateY}deg` }],
      opacity,
      zIndex: flipProgress.value >= 0.5 ? 2 : 0,
    };
  });

  const currentCard: FlashcardItem | null =
    mode === 'due'
      ? dueQueue[0] ?? null
      : practiceComplete
        ? null
        : practiceDeck[practiceIndex] ?? null;

  // Keep the previously flipped card's answer rendered while the card flips shut
  // so advancing to the next card never flashes the next card's answer.
  const [backFaceCard, setBackFaceCard] = useState<FlashcardItem | null>(currentCard);
  useEffect(() => {
    if (isFlipped && currentCard) {
      setBackFaceCard(currentCard);
    }
  }, [currentCard, isFlipped]);
  const renderedBackCard = isFlipped && currentCard ? currentCard : (backFaceCard ?? currentCard);

  const progressCurrent = useMemo(() => {
    if (mode === 'due') {
      if (dueTotal === 0) return 0;
      if (dueQueue.length === 0) return dueTotal;
      return Math.min(dueTotal, dueCompletedCount + 1);
    }
    if (practiceDeck.length === 0) return 0;
    if (practiceComplete) return practiceDeck.length;
    return Math.min(practiceDeck.length, practiceIndex + 1);
  }, [dueCompletedCount, dueQueue.length, dueTotal, mode, practiceComplete, practiceDeck.length, practiceIndex]);

  const progressTotal = mode === 'due' ? dueTotal : practiceDeck.length;

  useEffect(() => {
    onProgressChange?.(progressCurrent, progressTotal);
  }, [onProgressChange, progressCurrent, progressTotal]);

  const practiceCounts = useMemo(() => {
    let learning = 0;
    let known = 0;
    for (const card of practiceDeck) {
      const status = statuses[card.id];
      if (status === 'learning') learning += 1;
      else if (status === 'known') known += 1;
    }
    return { learning, known };
  }, [practiceDeck, statuses]);

  const missedPracticeCards = useMemo(
    () => practiceDeck.filter((card) => statuses[card.id] === 'learning'),
    [practiceDeck, statuses],
  );

  // Due mode review submission
  const handleDueRate = useCallback(
    async (rating: 'again' | 'good') => {
      const card = dueQueue[0];
      if (!card || submittingRef.current) {
        return;
      }

      submittingRef.current = true;
      setIsSubmitting(true);
      setReviewError(null);

      try {
        const updated = await reviewFlashcard(card.id, rating);
        if (!isMountedRef.current) {
          return;
        }

        onCardReviewed?.(updated, rating);

        if (rating === 'again') {
          triggerNotification('warning');
          setRequeuedIds((prev) => ({ ...prev, [card.id]: true }));
          setSessionAgainCount((count) => count + 1);
          setDueQueue((prev) => (prev.length === 0 ? prev : [...prev.slice(1), updated]));
        } else {
          triggerNotification('success');
          setRequeuedIds((prev) => {
            if (!prev[card.id]) return prev;
            const next = { ...prev };
            delete next[card.id];
            return next;
          });
          setDueCompletedCount((count) => count + 1);
          setDueQueue((prev) => prev.slice(1));
        }

        resetToFront(true);
      } catch (err) {
        if (!isMountedRef.current) {
          return;
        }
        setReviewError(
          err instanceof Error ? err.message : t('flashcards.reviewSaveFailed'),
        );
      } finally {
        submittingRef.current = false;
        if (isMountedRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [dueQueue, onCardReviewed, resetToFront, t],
  );

  // Practice mode grading (never calls /review)
  const handlePracticeRate = useCallback(
    (status: PracticeStatus) => {
      const card = practiceDeck[practiceIndex];
      if (!card) return;

      triggerNotification(status === 'known' ? 'success' : 'warning');
      setStatuses((prev) => ({ ...prev, [card.id]: status }));

      if (practiceIndex >= practiceDeck.length - 1) {
        setPracticeComplete(true);
        resetToFront(false);
      } else {
        setPracticeIndex((idx) => idx + 1);
        resetToFront(true);
      }
    },
    [practiceDeck, practiceIndex, resetToFront],
  );

  const handlePrev = useCallback(() => {
    if (practiceIndex <= 0) return;
    triggerImpactLight();
    setPracticeIndex((idx) => idx - 1);
    resetToFront(true);
  }, [practiceIndex, resetToFront]);

  const handleNext = useCallback(() => {
    if (practiceDeck.length === 0) return;
    triggerImpactLight();
    if (practiceIndex >= practiceDeck.length - 1) {
      setPracticeComplete(true);
      resetToFront(false);
    } else {
      setPracticeIndex((idx) => idx + 1);
      resetToFront(true);
    }
  }, [practiceDeck.length, practiceIndex, resetToFront]);

  const handleToggleShuffle = useCallback(() => {
    const nextShuffled = !isShuffled;
    triggerImpactLight();
    setIsShuffled(nextShuffled);
    setPracticeDeck(
      nextShuffled ? shuffleItems(practiceSourceCards) : practiceSourceCards,
    );
    setPracticeIndex(0);
    setPracticeComplete(false);
    resetToFront(true);
  }, [isShuffled, practiceSourceCards, resetToFront]);

  const handleRestartPractice = useCallback(() => {
    triggerImpactLight();
    setPracticeSourceCards(cards);
    setPracticeDeck(isShuffled ? shuffleItems(cards) : cards);
    setPracticeIndex(0);
    setStatuses({});
    setPracticeComplete(false);
    resetToFront(false);
  }, [cards, isShuffled, resetToFront]);

  const handleStudyMissed = useCallback(() => {
    if (missedPracticeCards.length === 0) return;
    triggerImpactLight();
    setPracticeSourceCards(missedPracticeCards);
    setPracticeDeck(missedPracticeCards);
    setPracticeIndex(0);
    setStatuses({});
    setIsShuffled(false);
    setPracticeComplete(false);
    resetToFront(false);
  }, [missedPracticeCards, resetToFront]);

  // Empty initial cards state
  if (cards.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <EmptyState
          icon={<CheckCircle2 size={24} color={colors.primary} strokeWidth={1.75} />}
          title={emptyTitle ?? (mode === 'due' ? t('flashcards.allCaughtUpTitle') : t('flashcards.emptyDeck'))}
          description={
            emptyDescription ??
            (mode === 'due'
              ? t('flashcards.noDueCards')
              : t('flashcards.emptyDeck'))
          }
        />
        <View style={styles.summaryActions}>
          {mode === 'due' && onSwitchToPractice ? (
            <Button
              label={t('flashcards.practiceAllCards')}
              variant="primary"
              fullWidth
              onPress={onSwitchToPractice}
            />
          ) : null}
          {onBackToStudio ? (
            <Button
              label={t('flashcards.backToStudio')}
              variant={mode === 'due' && onSwitchToPractice ? 'outline' : 'primary'}
              fullWidth
              onPress={onBackToStudio}
            />
          ) : null}
        </View>
      </View>
    );
  }

  // Due session complete state
  if (mode === 'due' && dueQueue.length === 0) {
    return (
      <Card style={styles.summaryCard}>
        <View style={styles.summaryIconTile}>
          <CheckCircle2 size={26} color={colors.success} strokeWidth={1.75} />
        </View>
        <Text style={styles.summaryTitle}>{t('flashcards.reviewCompleteTitle')}</Text>
        <Text style={styles.summarySubtitle}>
          {t('flashcards.reviewCompleteBody')}
        </Text>

        <View style={styles.summaryStatsRow}>
          <View style={styles.summaryStatBox}>
            <Text style={styles.summaryStatValue}>{dueCompletedCount}</Text>
            <Text style={styles.summaryStatLabel}>{t('flashcards.clearedLabel')}</Text>
          </View>
          <View style={styles.summaryStatBox}>
            <Text style={styles.summaryStatValue}>{sessionAgainCount}</Text>
            <Text style={styles.summaryStatLabel}>{t('flashcards.requeuedLabel')}</Text>
          </View>
        </View>

        <View style={styles.summaryActions}>
          {onSwitchToPractice ? (
            <Button
              label={t('flashcards.practiceAllCards')}
              variant="primary"
              fullWidth
              onPress={onSwitchToPractice}
            />
          ) : null}
          {onBackToStudio ? (
            <Button
              label={t('flashcards.backToStudio')}
              variant={onSwitchToPractice ? 'outline' : 'primary'}
              fullWidth
              onPress={onBackToStudio}
            />
          ) : null}
        </View>
      </Card>
    );
  }

  // Practice session complete state
  if (mode === 'practice' && practiceComplete) {
    return (
      <Card style={styles.summaryCard}>
        <View style={styles.summaryIconTile}>
          <CheckCircle2 size={26} color={colors.success} strokeWidth={1.75} />
        </View>
        <Text style={styles.summaryTitle}>{t('flashcards.practiceCompleteTitle')}</Text>
        <Text style={styles.summarySubtitle}>
          {missedPracticeCards.length > 0
            ? t('flashcards.practiceCompleteMissed', { count: missedPracticeCards.length })
            : t('flashcards.practiceCompleteNice')}
        </Text>

        <View style={styles.summaryStatsRow}>
          <View style={styles.summaryStatBox}>
            <Text style={[styles.summaryStatValue, { color: colors.warning }]}>
              {practiceCounts.learning}
            </Text>
            <Text style={styles.summaryStatLabel}>{t('flashcards.stillLearning')}</Text>
          </View>
          <View style={styles.summaryStatBox}>
            <Text style={[styles.summaryStatValue, { color: colors.success }]}>
              {practiceCounts.known}
            </Text>
            <Text style={styles.summaryStatLabel}>{t('flashcards.know')}</Text>
          </View>
        </View>

        <View style={styles.summaryActions}>
          {missedPracticeCards.length > 0 ? (
            <Button
              label={t('flashcards.studyMissedCards', { count: missedPracticeCards.length })}
              variant="primary"
              fullWidth
              onPress={handleStudyMissed}
            />
          ) : null}
          <Button
            label={t('flashcards.runAgain')}
            variant={missedPracticeCards.length > 0 ? 'secondary' : 'primary'}
            fullWidth
            onPress={handleRestartPractice}
            icon={
              <RotateCcw
                size={16}
                color={missedPracticeCards.length > 0 ? colors.primary : colors.surface}
                strokeWidth={1.75}
              />
            }
          />
          {onBackToStudio ? (
            <Button
              label={t('flashcards.backToStudio')}
              variant="outline"
              fullWidth
              onPress={onBackToStudio}
            />
          ) : null}
        </View>
      </Card>
    );
  }

  if (!currentCard) {
    return null;
  }

  const isRequeued = mode === 'due' && Boolean(requeuedIds[currentCard.id]);
  const currentPracticeStatus = mode === 'practice' ? statuses[currentCard.id] : undefined;
  const goodIntervalLabel = formatSm2IntervalLocalized(currentCard, 'good', t);
  const knowReviewLabel = t('flashcards.knowReviewIn', { interval: goodIntervalLabel });

  return (
    <View style={styles.container}>
      {/* Utility row above the card */}
      <View style={styles.utilityRow}>
        <View style={styles.utilityBadges}>
          {mode === 'practice' ? (
            <>
              <Badge label={t('flashcards.stillLearningCount', { count: practiceCounts.learning })} variant="warning" />
              <Badge label={t('flashcards.knowCount', { count: practiceCounts.known })} variant="success" />
            </>
          ) : null}
          {isRequeued ? <Badge label={t('flashcards.reviewAgainBadge')} variant="warning" /> : null}
          {currentPracticeStatus === 'learning' ? (
            <Badge label={t('flashcards.markedStillLearning')} variant="warning" />
          ) : currentPracticeStatus === 'known' ? (
            <Badge label={t('flashcards.markedKnow')} variant="success" />
          ) : null}
        </View>

        {currentCard.citation ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.viewSourceAria')}
            onPress={() => setCitationPreview(currentCard.citation)}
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

      {/* 3D Flip Card Stage */}
      <View style={[styles.cardStage, { height: cardHeight }]}>
        {/* Front Face */}
        <Animated.View
          pointerEvents={isFlipped ? 'none' : 'auto'}
          accessibilityElementsHidden={isFlipped}
          importantForAccessibility={isFlipped ? 'no-hide-descendants' : 'auto'}
          aria-hidden={isFlipped}
          style={[styles.cardFace, frontAnimatedStyle]}
        >
          <View style={styles.faceHeader}>
            <Text style={styles.faceSideLabel}>{t('flashcards.questionSideLabel')}</Text>
            <Text style={styles.faceCounter}>
              {progressCurrent} / {progressTotal}
            </Text>
          </View>

          <ScrollView
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.faceScrollContent}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('flashcards.flipToAnswerAria')}
              onPress={handleFlip}
              style={styles.faceTapArea}
            >
              <View pointerEvents="none" style={styles.mathWrap}>
                <MathMarkdownView content={currentCard.frontMarkdown} />
              </View>
            </Pressable>
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.flipCard')}
            onPress={handleFlip}
            style={({ pressed }) => [
              styles.faceFooter,
              pressed && styles.faceFooterPressed,
            ]}
          >
            <Text style={styles.faceFooterText}>{t('flashcards.flipCard')}</Text>
          </Pressable>
        </Animated.View>

        {/* Back Face */}
        <Animated.View
          pointerEvents={isFlipped ? 'auto' : 'none'}
          accessibilityElementsHidden={!isFlipped}
          importantForAccessibility={!isFlipped ? 'no-hide-descendants' : 'auto'}
          aria-hidden={!isFlipped}
          style={[styles.cardFace, styles.cardFaceBack, backAnimatedStyle]}
        >
          <View style={styles.faceHeader}>
            <Text style={[styles.faceSideLabel, styles.faceSideLabelAnswer]}>
              {t('flashcards.answerSideLabel')}
            </Text>
            <Text style={styles.faceCounter}>
              {progressCurrent} / {progressTotal}
            </Text>
          </View>

          <ScrollView
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.faceScrollContent}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('flashcards.flipToQuestionAria')}
              onPress={handleFlip}
              style={styles.faceTapArea}
            >
              <View pointerEvents="none" style={styles.mathWrap}>
                <MathMarkdownView content={renderedBackCard ? renderedBackCard.backMarkdown : currentCard.backMarkdown} />
              </View>
            </Pressable>
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.flipCardBackAria')}
            onPress={handleFlip}
            style={({ pressed }) => [
              styles.faceFooter,
              pressed && styles.faceFooterPressed,
            ]}
          >
            <Text style={styles.faceFooterText}>{t('flashcards.showQuestion')}</Text>
          </Pressable>
        </Animated.View>
      </View>

      {/* Action Area */}
      {!isFlipped ? (
        <Button
          label={t('flashcards.showAnswer')}
          variant="primary"
          size="lg"
          fullWidth
          onPress={handleFlip}
        />
      ) : mode === 'due' ? (
        <View style={styles.dueActionBlock}>
          <View style={styles.ratingRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('flashcards.stillLearning')}
              accessibilityState={{ disabled: isSubmitting }}
              disabled={isSubmitting}
              onPress={() => void handleDueRate('again')}
              style={({ pressed }) => [
                styles.ratingBtn,
                styles.learningBtn,
                pressed && styles.learningBtnPressed,
                isSubmitting && styles.btnDisabled,
              ]}
            >
              <Text numberOfLines={1} style={styles.learningBtnText}>
                {t('flashcards.stillLearning')}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={knowReviewLabel}
              accessibilityState={{ disabled: isSubmitting }}
              disabled={isSubmitting}
              onPress={() => void handleDueRate('good')}
              style={({ pressed }) => [
                styles.ratingBtn,
                styles.knowBtn,
                pressed && styles.knowBtnPressed,
                isSubmitting && styles.btnDisabled,
              ]}
            >
              <Text numberOfLines={2} style={styles.knowBtnText}>
                {knowReviewLabel}
              </Text>
            </Pressable>
          </View>

          {reviewError ? <Text style={styles.errorText}>{reviewError}</Text> : null}
        </View>
      ) : (
        <View style={styles.ratingRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.stillLearning')}
            onPress={() => handlePracticeRate('learning')}
            style={({ pressed }) => [
              styles.ratingBtn,
              styles.learningBtn,
              pressed && styles.learningBtnPressed,
            ]}
          >
            <Text numberOfLines={1} style={styles.learningBtnText}>
              {t('flashcards.stillLearning')}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.know')}
            onPress={() => handlePracticeRate('known')}
            style={({ pressed }) => [
              styles.ratingBtn,
              styles.knowBtn,
              pressed && styles.knowBtnPressed,
            ]}
          >
            <Text numberOfLines={1} style={styles.knowBtnText}>
              {t('flashcards.know')}
            </Text>
          </Pressable>
        </View>
      )}

      {/* Practice Mode Bottom Controls */}
      {mode === 'practice' ? (
        <View style={styles.practiceToolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.previousCardAria')}
            accessibilityState={{ disabled: practiceIndex <= 0 }}
            disabled={practiceIndex <= 0}
            onPress={handlePrev}
            style={({ pressed }) => [
              styles.toolbarBtn,
              pressed && styles.toolbarBtnPressed,
              practiceIndex <= 0 && styles.btnDisabled,
            ]}
          >
            <ArrowLeft size={16} color={colors.ink} strokeWidth={1.75} />
            <Text style={styles.toolbarBtnText}>{t('flashcards.prevShort')}</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.toggleShuffleAria')}
            accessibilityState={{ selected: isShuffled }}
            onPress={handleToggleShuffle}
            style={({ pressed }) => [
              styles.toolbarBtn,
              isShuffled && styles.toolbarBtnActive,
              pressed && (isShuffled ? styles.toolbarBtnActivePressed : styles.toolbarBtnPressed),
            ]}
          >
            <Shuffle
              size={15}
              color={isShuffled ? colors.primary : colors.inkSecondary}
              strokeWidth={1.75}
            />
            <Text
              style={[
                styles.toolbarBtnText,
                isShuffled && styles.toolbarBtnTextActive,
              ]}
            >
              {t('flashcards.shuffle')}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.restartPracticeAria')}
            onPress={handleRestartPractice}
            style={({ pressed }) => [
              styles.toolbarBtn,
              pressed && styles.toolbarBtnPressed,
            ]}
          >
            <RotateCcw size={15} color={colors.inkSecondary} strokeWidth={1.75} />
            <Text style={styles.toolbarBtnText}>{t('flashcards.restart')}</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.nextCardAria')}
            onPress={handleNext}
            style={({ pressed }) => [
              styles.toolbarBtn,
              pressed && styles.toolbarBtnPressed,
            ]}
          >
            <Text style={styles.toolbarBtnText}>{t('flashcards.nextShort')}</Text>
            <ArrowRight size={16} color={colors.ink} strokeWidth={1.75} />
          </Pressable>
        </View>
      ) : null}

      <CitationPreviewModal
        visible={citationPreview !== null}
        citation={citationPreview}
        onClose={() => setCitationPreview(null)}
      />
    </View>
  );
}

export default FlashcardSessionPlayer;

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
    minHeight: 44,
  },
  utilityBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flexShrink: 1,
  },
  sourceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
  sourceBtnPressed: {
    backgroundColor: '#d9e5ff',
  },
  sourceBtnText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.primary,
  },
  cardStage: {
    width: '100%',
    position: 'relative',
  },
  cardFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    backfaceVisibility: 'hidden',
  },
  cardFaceBack: {
    borderColor: colors.borderStrong,
  },
  faceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.card,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  faceSideLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: colors.inkMuted,
  },
  faceSideLabelAnswer: {
    color: colors.primary,
  },
  faceCounter: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  faceScrollContent: {
    flexGrow: 1,
  },
  faceTapArea: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.card,
    paddingVertical: spacing.lg,
  },
  mathWrap: {
    width: '100%',
  },
  faceFooter: {
    minHeight: 46,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  faceFooterPressed: {
    backgroundColor: colors.surfaceHover,
  },
  faceFooterText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  dueActionBlock: {
    gap: spacing.xs,
  },
  ratingRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  ratingBtn: {
    flex: 1,
    minHeight: 52,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  learningBtn: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#fcd34d',
  },
  learningBtnPressed: {
    backgroundColor: '#fef3c7',
  },
  learningBtnText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.warning,
  },
  knowBtn: {
    backgroundColor: colors.primary,
    flex: 1.25,
  },
  knowBtnPressed: {
    backgroundColor: colors.primaryHover,
  },
  knowBtnText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.surface,
    textAlign: 'center',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.danger,
    textAlign: 'center',
  },
  practiceToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  toolbarBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toolbarBtnPressed: {
    backgroundColor: colors.surfaceHover,
  },
  toolbarBtnActive: {
    backgroundColor: colors.primarySoft,
    borderColor: '#bfdbfe',
  },
  toolbarBtnActivePressed: {
    backgroundColor: '#d9e5ff',
  },
  toolbarBtnText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.inkSecondary,
  },
  toolbarBtnTextActive: {
    color: colors.primary,
    fontFamily: fontFamilies.semibold,
  },
  emptyWrap: {
    gap: spacing.md,
  },
  summaryCard: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg,
  },
  summaryIconTile: {
    width: 52,
    height: 52,
    borderRadius: radii.full,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.ink,
    textAlign: 'center',
  },
  summarySubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSecondary,
    textAlign: 'center',
    maxWidth: 300,
  },
  summaryStatsRow: {
    flexDirection: 'row',
    width: '100%',
    gap: spacing.sm,
  },
  summaryStatBox: {
    flex: 1,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radii.md,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 2,
  },
  summaryStatValue: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
    color: colors.ink,
  },
  summaryStatLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.inkSecondary,
  },
  summaryActions: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
