import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { FlashcardSessionPlayer } from '../../src/components/FlashcardSessionPlayer';
import { EmptyState } from '../../src/components/ui';
import { useI18n } from '../../src/context/I18nContext';
import { normalizeUuidParam } from '../../src/lib/billing-helpers';
import { getDueFlashcards } from '../../src/lib/studio-api';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';
import type { FlashcardItem } from '../../src/types/api';

export default function TodayReviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const params = useLocalSearchParams<{ subjectId?: string | string[] }>();
  const safeSubjectId = useMemo(
    () => normalizeUuidParam(params.subjectId),
    [params.subjectId],
  );

  const isMountedRef = useRef(true);
  const [dueCards, setDueCards] = useState<FlashcardItem[]>([]);
  const [sessionSeed, setSessionSeed] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadDueCards = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const cards = await getDueFlashcards(safeSubjectId);
      if (!isMountedRef.current) return;
      setDueCards(cards);
      setSessionSeed((seed) => seed + 1);
      setProgress({
        current: cards.length > 0 ? 1 : 0,
        total: cards.length,
      });
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(
        err instanceof Error ? err.message : tRef.current('flashcards.loadDueFailed'),
      );
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [safeSubjectId]);

  useEffect(() => {
    void loadDueCards();
  }, [loadDueCards]);

  const handleProgressChange = useCallback((current: number, total: number) => {
    setProgress((prev) =>
      prev.current === current && prev.total === total ? prev : { current, total },
    );
  }, []);

  const progressFraction =
    !loading && !error && progress.total > 0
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
              {t('flashcards.reviewTitle')}
            </Text>
          </View>

          {!loading && !error && progress.total > 0 ? (
            <Text style={styles.headerProgress}>
              {progress.current} / {progress.total}
            </Text>
          ) : (
            <View style={styles.headerSpacer} />
          )}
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
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.md },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.stateText}>{t('flashcards.loadingDue')}</Text>
          </View>
        ) : error ? (
          <EmptyState
            icon={<AlertCircle size={24} color={colors.danger} strokeWidth={1.75} />}
            title={t('flashcards.loadQueueFailedTitle')}
            description={error}
            actionLabel={t('flashcards.tryAgain')}
            onAction={() => void loadDueCards()}
          />
        ) : dueCards.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={24} color={colors.success} strokeWidth={1.75} />}
            title={t('flashcards.allCaughtUpTitle')}
            description={t('flashcards.allCaughtUpBody')}
            actionLabel={t('flashcards.backToStudio')}
            onAction={() => router.back()}
          />
        ) : (
          <FlashcardSessionPlayer
            key={`review-${safeSubjectId ?? 'all'}-${sessionSeed}`}
            cards={dueCards}
            mode="due"
            onProgressChange={handleProgressChange}
            onBackToStudio={() => router.back()}
          />
        )}
      </ScrollView>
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
    paddingHorizontal: spacing.sm,
  },
  headerSpacer: {
    width: 44,
    height: 44,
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
});
