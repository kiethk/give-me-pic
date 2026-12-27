import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type AppStateStatus,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Layers,
  Trash2,
} from 'lucide-react-native';
import { CitationPreviewModal } from '../../../src/components/CitationPreviewModal';
import { FlashcardSessionPlayer } from '../../../src/components/FlashcardSessionPlayer';
import { MathMarkdownView } from '../../../src/components/MathMarkdownView';
import {
  Badge,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
} from '../../../src/components/ui';
import { useI18n } from '../../../src/context/I18nContext';
import { normalizeUuidParam } from '../../../src/lib/billing-helpers';
import {
  computeEarliestReviewInLocalized,
  formatNextReviewLocalized,
} from '../../../src/lib/i18n-format';
import { isFlashcardDue } from '../../../src/lib/sm2-preview';
import { deleteFlashcardDeck, getFlashcardDeck } from '../../../src/lib/studio-api';
import { colors, fontFamilies, radii, spacing } from '../../../src/theme/tokens';
import type {
  ChatCitation,
  FlashcardDeckDetail,
  FlashcardItem,
} from '../../../src/types/api';

type StudyMode = 'due' | 'practice';
type CardFilter = 'all' | 'due';

const POLL_INTERVAL_MS = 2000;

function toCardSnippet(raw: string): string {
  return raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/[#*_`>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function FlashcardDeckDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const deckId = useMemo(() => normalizeUuidParam(params.id), [params.id]);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const isMountedRef = useRef(true);
  const modeInitializedRef = useRef(false);
  const loadRequestIdRef = useRef(0);

  const [deck, setDeck] = useState<FlashcardDeckDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [appState, setAppState] = useState<AppStateStatus>(
    () => (AppState.currentState as AppStateStatus | null | undefined) ?? 'active',
  );

  const [mode, setMode] = useState<StudyMode>('due');
  const [sessionCards, setSessionCards] = useState<FlashcardItem[]>([]);
  const [sessionSeed, setSessionSeed] = useState(0);
  const [jumpCardId, setJumpCardId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });

  const [cardFilter, setCardFilter] = useState<CardFilter>('all');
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
    modeInitializedRef.current = false;
    setDeck(null);
    setLoadError(null);
    setSessionCards([]);
    setJumpCardId(null);
    setCardFilter('all');
    setProgress({ current: 0, total: 0 });
  }, [deckId]);

  const applyFetchedDeck = useCallback((fetched: FlashcardDeckDetail) => {
    setDeck(fetched);
    if (fetched.status === 'ready' && !modeInitializedRef.current) {
      modeInitializedRef.current = true;
      const dueNow = fetched.cards.filter((card) => isFlashcardDue(card.nextReviewAt));
      const initialMode: StudyMode = dueNow.length > 0 ? 'due' : 'practice';
      setMode(initialMode);
      setSessionCards(initialMode === 'due' ? dueNow : fetched.cards);
      setJumpCardId(null);
      setSessionSeed((seed) => seed + 1);
    }
  }, []);

  const loadDeck = useCallback(async () => {
    const requestId = loadRequestIdRef.current + 1;
    loadRequestIdRef.current = requestId;

    if (!deckId) {
      setLoading(false);
      setLoadError(tRef.current('flashcards.invalidDeckLink'));
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const data = await getFlashcardDeck(deckId);
      if (!isMountedRef.current || requestId !== loadRequestIdRef.current) return;
      applyFetchedDeck(data);
    } catch (err) {
      if (!isMountedRef.current || requestId !== loadRequestIdRef.current) return;
      setLoadError(
        err instanceof Error ? err.message : tRef.current('flashcards.loadFailed'),
      );
    } finally {
      if (isMountedRef.current && requestId === loadRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [applyFetchedDeck, deckId]);

  useEffect(() => {
    void loadDeck();
  }, [loadDeck]);

  // Reactive AppState-aware 2000ms polling while deck is generating
  useEffect(() => {
    if (!deckId || deck?.status !== 'generating' || appState !== 'active') {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    const poll = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const updated = await getFlashcardDeck(deckId);
        if (!cancelled && isMountedRef.current) {
          applyFetchedDeck(updated);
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
  }, [appState, applyFetchedDeck, deck?.status, deckId]);

  const dueCards = useMemo(
    () => (deck ? deck.cards.filter((card) => isFlashcardDue(card.nextReviewAt)) : []),
    [deck],
  );

  const earliestNextLabel = useMemo(() => {
    if (!deck || dueCards.length > 0) return null;
    return computeEarliestReviewInLocalized(deck.cards, t);
  }, [deck, dueCards.length, t]);

  const filteredCards = useMemo(() => {
    if (!deck) return [];
    return cardFilter === 'due' ? dueCards : deck.cards;
  }, [cardFilter, deck, dueCards]);

  const handleToggleMode = useCallback(
    (useSmartSchedule: boolean) => {
      if (!deck) return;
      const nextMode: StudyMode = useSmartSchedule ? 'due' : 'practice';
      setMode(nextMode);
      setJumpCardId(null);
      setSessionCards(
        nextMode === 'due'
          ? deck.cards.filter((card) => isFlashcardDue(card.nextReviewAt))
          : deck.cards,
      );
      setSessionSeed((seed) => seed + 1);
    },
    [deck],
  );

  const handleSwitchToPractice = useCallback(() => {
    if (!deck) return;
    setMode('practice');
    setJumpCardId(null);
    setSessionCards(deck.cards);
    setSessionSeed((seed) => seed + 1);
  }, [deck]);

  const handleOpenCardInPractice = useCallback(
    (cardId: string) => {
      if (!deck) return;
      setMode('practice');
      setSessionCards(deck.cards);
      setJumpCardId(cardId);
      setSessionSeed((seed) => seed + 1);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    },
    [deck],
  );

  const handleCardReviewed = useCallback((updatedCard: FlashcardItem) => {
    setDeck((prev) => {
      if (!prev) return prev;
      const nextCards = prev.cards.map((card) =>
        card.id === updatedCard.id ? updatedCard : card,
      );
      const nextDueCount = nextCards.filter((card) =>
        isFlashcardDue(card.nextReviewAt),
      ).length;
      return {
        ...prev,
        cards: nextCards,
        dueCount: nextDueCount,
      };
    });
  }, []);

  const handleProgressChange = useCallback((current: number, total: number) => {
    setProgress((prev) =>
      prev.current === current && prev.total === total ? prev : { current, total },
    );
  }, []);

  const handleConfirmDelete = useCallback(async () => {
    if (!deck || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteFlashcardDeck(deck.id);
      setDeleteOpen(false);
      router.back();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : t('flashcards.deleteDeckFailed'),
      );
    } finally {
      if (isMountedRef.current) {
        setDeleting(false);
      }
    }
  }, [deck, deleting, router, t]);

  const progressFraction =
    deck?.status === 'ready' && progress.total > 0
      ? Math.min(1, Math.max(0, progress.current / progress.total))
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
              {deck?.title || t('flashcards.title')}
            </Text>
          </View>

          {deck?.status === 'ready' && progress.total > 0 ? (
            <Text style={styles.headerProgress}>
              {progress.current} / {progress.total}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flashcards.deleteDeckAria')}
            disabled={!deck || deck.status === 'generating'}
            onPress={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
            style={({ pressed }) => [
              styles.iconBtn,
              pressed && styles.iconBtnPressed,
              (!deck || deck.status === 'generating') && styles.iconBtnDisabled,
            ]}
          >
            <Trash2 size={18} color={colors.inkMuted} strokeWidth={1.75} />
          </Pressable>
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${Math.round(progressFraction * 100)}%` },
            ]}
          />
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.md },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.stateText}>{t('flashcards.loadingDeck')}</Text>
          </View>
        ) : loadError || !deck ? (
          <EmptyState
            icon={<AlertCircle size={24} color={colors.danger} strokeWidth={1.75} />}
            title={t('flashcards.openDeckFailedTitle')}
            description={loadError ?? t('flashcards.openDeckFailedBody')}
            actionLabel={deckId ? t('flashcards.tryAgain') : t('flashcards.backToStudio')}
            onAction={deckId ? () => void loadDeck() : () => router.back()}
          />
        ) : deck.status === 'generating' ? (
          <Card style={styles.statusCard}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.statusTitle}>{t('flashcards.generatingTitle')}</Text>
            <Text style={styles.statusDescription}>
              {t('flashcards.generatingBody')}
            </Text>
          </Card>
        ) : deck.status === 'failed' ? (
          <EmptyState
            icon={<AlertCircle size={24} color={colors.danger} strokeWidth={1.75} />}
            title={t('flashcards.generationFailedTitle')}
            description={deck.errorMessage || t('flashcards.generationFailedBody')}
            actionLabel={t('flashcards.backToStudio')}
            onAction={() => router.back()}
          />
        ) : (
          <View style={styles.readyStack}>
            {/* Unified Smart schedule toggle card */}
            <Card style={styles.modeCard}>
              <View style={styles.modeRow}>
                <View style={styles.modeCopy}>
                  <View style={styles.modeTitleRow}>
                    <Text style={styles.modeTitle}>{t('flashcards.smartSchedule')}</Text>
                    {dueCards.length === 0 ? (
                      <Badge label={t('flashcards.doneForToday')} variant="success" />
                    ) : (
                      <Badge label={t('flashcards.dueBadge', { count: dueCards.length })} variant="primary" />
                    )}
                  </View>
                  <Text style={styles.modeDescription}>
                    {dueCards.length === 0 && earliestNextLabel
                      ? mode === 'due'
                        ? t('flashcards.smartScheduleDoneWithNext', { next: earliestNextLabel })
                        : t('flashcards.freePracticeWithNext', { next: earliestNextLabel })
                      : mode === 'due'
                        ? t('flashcards.smartScheduleActive')
                        : t('flashcards.freePracticeActive')}
                  </Text>
                </View>

                <Switch
                  accessibilityLabel={t('flashcards.smartScheduleAria')}
                  value={mode === 'due'}
                  onValueChange={handleToggleMode}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor={colors.surface}
                  {...({ activeThumbColor: colors.surface } as Record<string, string>)}
                />
              </View>
            </Card>

            {/* 3D Flip Player */}
            <FlashcardSessionPlayer
              key={`${deck.id}-${mode}-${sessionSeed}`}
              cards={sessionCards}
              mode={mode}
              initialCardId={jumpCardId}
              emptyTitle={mode === 'due' ? t('flashcards.doneForToday') : t('flashcards.emptyDeck')}
              emptyDescription={
                mode === 'due'
                  ? earliestNextLabel
                    ? t('flashcards.emptyDueDescWithNext', { next: earliestNextLabel })
                    : t('flashcards.emptyDueDesc')
                  : t('flashcards.emptyDeck')
              }
              onCardReviewed={handleCardReviewed}
              onProgressChange={handleProgressChange}
              onSwitchToPractice={
                mode === 'due' && deck.cards.length > 0 ? handleSwitchToPractice : undefined
              }
              onBackToStudio={() => router.back()}
            />

            {/* Cards in this set */}
            <View style={styles.listSection}>
              <View style={styles.listHeader}>
                <View style={styles.listTitleRow}>
                  <Layers size={16} color={colors.inkSecondary} strokeWidth={1.75} />
                  <Text style={styles.listTitle}>{t('flashcards.cardsInSet')}</Text>
                </View>

                <View style={styles.filterRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: cardFilter === 'all' }}
                    onPress={() => setCardFilter('all')}
                    style={({ pressed }) => [
                      styles.filterChip,
                      cardFilter === 'all' && styles.filterChipActive,
                      pressed && styles.filterChipPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        cardFilter === 'all' && styles.filterChipTextActive,
                      ]}
                    >
                      {t('flashcards.allCount', { count: deck.cards.length })}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: cardFilter === 'due' }}
                    onPress={() => setCardFilter('due')}
                    style={({ pressed }) => [
                      styles.filterChip,
                      cardFilter === 'due' && styles.filterChipActive,
                      pressed && styles.filterChipPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        cardFilter === 'due' && styles.filterChipTextActive,
                      ]}
                    >
                      {t('flashcards.toReviewCount', { count: dueCards.length })}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {filteredCards.length === 0 ? (
                <Card style={styles.emptyFilterCard}>
                  <Text style={styles.emptyFilterText}>
                    {t('flashcards.noDueCardsInFilter')}
                  </Text>
                </Card>
              ) : (
                <View style={styles.cardList}>
                  {filteredCards.map((card) => {
                    const due = isFlashcardDue(card.nextReviewAt);
                    const reviewBadge = due
                      ? t('time.due')
                      : formatNextReviewLocalized(card.nextReviewAt, t);
                    const snippet = toCardSnippet(card.frontMarkdown) || t('flashcards.untitledCard');

                    return (
                      <View key={card.id} style={styles.cardRow}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t('flashcards.practiceCardAria', {
                            number: card.cardIndex + 1,
                            snippet,
                          })}
                          onPress={() => handleOpenCardInPractice(card.id)}
                          style={({ pressed }) => [
                            styles.cardRowMain,
                            pressed && styles.cardRowMainPressed,
                          ]}
                        >
                          <View style={styles.cardRowTop}>
                            <Text style={styles.cardIndexLabel}>
                              {`#${card.cardIndex + 1}`}
                            </Text>
                            <Badge
                              label={reviewBadge}
                              variant={due ? 'warning' : 'neutral'}
                            />
                          </View>
                          <View pointerEvents="none">
                            {snippet.includes('$') || snippet.includes('\\') ? (
                              <MathMarkdownView content={snippet} compact />
                            ) : (
                              <Text numberOfLines={2} style={styles.cardRowSnippet}>
                                {snippet}
                              </Text>
                            )}
                          </View>
                        </Pressable>

                        {card.citation ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('flashcards.viewSourceForCardAria', {
                              number: card.cardIndex + 1,
                            })}
                            onPress={() => setCitationPreview(card.citation)}
                            style={({ pressed }) => [
                              styles.cardRowSourceBtn,
                              pressed && styles.cardRowSourceBtnPressed,
                            ]}
                          >
                            <BookOpen size={17} color={colors.primary} strokeWidth={1.75} />
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      <ConfirmSheet
        visible={deleteOpen}
        title={t('flashcards.deleteDeckTitle')}
        message={deleteError ? deleteError : t('flashcards.deleteDeckBody')}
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
    minHeight: 54,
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
  headerProgress: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
    paddingHorizontal: 6,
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
  readyStack: {
    gap: spacing.md,
  },
  modeCard: {
    padding: spacing.md,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  modeCopy: {
    flex: 1,
    gap: 4,
  },
  modeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  modeTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  modeDescription: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkSecondary,
  },
  listSection: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  listHeader: {
    gap: spacing.sm,
  },
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  listTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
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
  emptyFilterCard: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  emptyFilterText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  cardList: {
    gap: spacing.sm,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cardRowMain: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
    minHeight: 60,
    justifyContent: 'center',
  },
  cardRowMainPressed: {
    backgroundColor: colors.surfaceHover,
  },
  cardRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardIndexLabel: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  cardRowSnippet: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  cardRowSourceBtn: {
    width: 48,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.border,
  },
  cardRowSourceBtnPressed: {
    backgroundColor: colors.primarySoft,
  },
});
