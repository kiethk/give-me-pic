import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type AppStateStatus,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  HelpCircle,
  Inbox,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react-native';
import { GenerateStudioModal } from '../../src/components/GenerateStudioModal';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
} from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useBilling } from '../../src/context/BillingContext';
import { useI18n } from '../../src/context/I18nContext';
import { formatRelativeTimeLocalized } from '../../src/lib/i18n-format';
import {
  deleteFlashcardDeck,
  deleteQuiz,
  deleteStudyGuide,
  getStudioOverview,
} from '../../src/lib/studio-api';
import { listSubjects } from '../../src/lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';
import type {
  FlashcardDeckDetail,
  FlashcardDeckSummary,
  QuizDetail,
  QuizSummary,
  StudioArtifactType,
  StudioOverview,
  StudyGuideDetail,
  StudyGuideSummary,
  Subject,
} from '../../src/types/api';

type SubjectFilter = 'all' | 'unassigned' | string;

type ArtifactListItem =
  | { kind: 'guide'; item: StudyGuideSummary }
  | { kind: 'deck'; item: FlashcardDeckSummary }
  | { kind: 'quiz'; item: QuizSummary };

type DeleteTarget = {
  type: StudioArtifactType;
  id: string;
  title: string;
};

const EMPTY_OVERVIEW: StudioOverview = {
  dueFlashcardsCount: 0,
  guides: [],
  decks: [],
  quizzes: [],
};

const POLL_INTERVAL_MS = 2000;

interface StudioArtifactCardProps {
  entry: ArtifactListItem;
  subjectLabel: string;
  onOpen: (kind: StudioArtifactType, id: string) => void;
  onDelete: (target: DeleteTarget) => void;
}

const StudioArtifactCard = React.memo(function StudioArtifactCard({
  entry,
  subjectLabel,
  onOpen,
  onDelete,
}: StudioArtifactCardProps) {
  const { t, bcp47 } = useI18n();
  const { item } = entry;
  const isGenerating = item.status === 'generating';
  const isFailed = item.status === 'failed';
  const isReady = item.status === 'ready';
  const isReadyGuide = entry.kind === 'guide' && isReady;

  const updatedLabel = formatRelativeTimeLocalized(item.updatedAt, t, bcp47);

  const quizScoreVariant =
    entry.kind === 'quiz' &&
    entry.item.lastScore !== null &&
    entry.item.lastTotal !== null
      ? entry.item.lastTotal > 0 &&
        entry.item.lastScore / entry.item.lastTotal >= 0.8
        ? 'success'
        : entry.item.lastTotal > 0 &&
            entry.item.lastScore / entry.item.lastTotal >= 0.5
          ? 'warning'
          : 'danger'
      : 'neutral';

  return (
    <Card noPadding style={styles.artifactCard}>
      <View style={styles.artifactContainer}>
        <Pressable
          accessibilityRole="button"
          disabled={!isReady}
          android_ripple={
            isReady ? { color: 'rgba(0, 80, 203, 0.06)' } : undefined
          }
          onPress={() => {
            if (isReady) onOpen(entry.kind, item.id);
          }}
          style={({ pressed }) => [
            styles.artifactBody,
            pressed && isReady && styles.cardPressed,
          ]}
        >
          <View style={styles.artifactTopRow}>
            <Text numberOfLines={1} style={styles.artifactSubject}>
              {subjectLabel}
            </Text>
          </View>

          <Text numberOfLines={2} style={styles.artifactTitle}>
            {item.title}
          </Text>

          {isFailed ? (
            <Text numberOfLines={2} style={styles.failedMessage}>
              {item.errorMessage || t('studio.generationFailedRetry')}
            </Text>
          ) : null}

          <View style={styles.artifactFooter}>
            {isGenerating ? (
              <>
                <View style={styles.footerLeft}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Badge label={t('studio.statusGenerating')} variant="primary" />
                </View>
                <Text style={styles.footerDate}>{updatedLabel}</Text>
              </>
            ) : isFailed ? (
              <>
                <View style={styles.footerLeft}>
                  <Badge label={t('studio.statusFailed')} variant="danger" />
                </View>
                <Text style={styles.footerDate}>{updatedLabel}</Text>
              </>
            ) : isReadyGuide ? (
              <>
                <Text style={styles.footerDate}>{updatedLabel}</Text>
                <ChevronRight size={15} color={colors.inkMuted} strokeWidth={1.75} />
              </>
            ) : entry.kind === 'deck' ? (
              <>
                <View style={styles.footerLeft}>
                  <Text style={styles.footerCount}>
                    {t('flashcards.cardCount', { count: entry.item.cardCount })}
                  </Text>
                  {entry.item.dueCount > 0 ? (
                    <Badge label={t('studio.dueBadge', { count: entry.item.dueCount })} variant="primary" />
                  ) : null}
                </View>
                <Text style={styles.footerDate}>{updatedLabel}</Text>
              </>
            ) : entry.kind === 'quiz' ? (
              <>
                <View style={styles.footerLeft}>
                  <Text style={styles.footerCount}>
                    {t('quiz.questionCount', { count: entry.item.questionCount })}
                  </Text>
                  {entry.item.lastScore !== null &&
                  entry.item.lastTotal !== null ? (
                    <Badge
                      label={`${entry.item.lastScore}/${entry.item.lastTotal}`}
                      variant={quizScoreVariant}
                    />
                  ) : null}
                </View>
                <Text style={styles.footerDate}>{updatedLabel}</Text>
              </>
            ) : null}
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('studio.deleteItemAria', { title: item.title })}
          disabled={isGenerating}
          onPress={() => onDelete({ type: entry.kind, id: item.id, title: item.title })}
          style={({ pressed }) => [
            styles.deleteBtn,
            isGenerating && styles.deleteBtnDisabled,
            pressed && !isGenerating && styles.deleteBtnPressed,
          ]}
        >
          <Trash2
            size={16}
            color={isGenerating ? colors.placeholder : colors.inkMuted}
            strokeWidth={1.75}
          />
        </Pressable>
      </View>
    </Card>
  );
});

export default function StudioScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { openUpgradeModal, refreshBilling } = useBilling();
  const { t } = useI18n();

  const [overview, setOverview] = useState<StudioOverview>(EMPTY_OVERVIEW);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [activeTab, setActiveTab] = useState<StudioArtifactType>('guide');
  const [selectedFilter, setSelectedFilter] = useState<SubjectFilter>('all');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isScreenFocused, setIsScreenFocused] = useState(false);
  const [appState, setAppState] = useState<AppStateStatus>(
    () => (AppState.currentState as AppStateStatus | null | undefined) ?? 'active',
  );

  const [filterOpen, setFilterOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const overviewReqIdRef = useRef(0);
  const prevGeneratingCountRef = useRef(0);
  const pollingInFlightCountRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppState(nextState);
    });
    return () => {
      isMountedRef.current = false;
      subscription.remove();
    };
  }, []);

  const tRef = useRef(t);
  tRef.current = t;

  const loadAll = useCallback(
    async (isRefresh = false, isCancelled?: () => boolean) => {
      if (!user) {
        if (!isCancelled?.()) {
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }

      if (isRefresh) {
        setRefreshing(true);
      }
      setError(null);
      const reqId = overviewReqIdRef.current + 1;
      overviewReqIdRef.current = reqId;

      try {
        const [overviewData, subjectList] = await Promise.all([
          getStudioOverview(),
          listSubjects(),
        ]);
        if (isCancelled?.() || overviewReqIdRef.current !== reqId) return;
        setOverview(overviewData);
        setSubjects(subjectList ?? []);
      } catch (err) {
        if (isCancelled?.() || overviewReqIdRef.current !== reqId) return;
        setError(
          err instanceof Error ? err.message : tRef.current('studio.loadFailed'),
        );
      } finally {
        if (!isCancelled?.() && isMountedRef.current && overviewReqIdRef.current === reqId) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [user],
  );

  const refreshOverviewOnly = useCallback(async (force = false) => {
    if (!user || (!force && pollingInFlightCountRef.current > 0)) return;
    pollingInFlightCountRef.current += 1;
    const reqId = overviewReqIdRef.current + 1;
    overviewReqIdRef.current = reqId;
    try {
      const overviewData = await getStudioOverview();
      if (isMountedRef.current && overviewReqIdRef.current === reqId) {
        setOverview(overviewData);
      }
    } catch {
      // Keep current state on background poll failure; manual refresh surfaces errors.
    } finally {
      pollingInFlightCountRef.current = Math.max(0, pollingInFlightCountRef.current - 1);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setIsScreenFocused(true);
      void loadAll(false, () => cancelled);
      return () => {
        cancelled = true;
        setIsScreenFocused(false);
      };
    }, [loadAll]),
  );

  const generatingCount = useMemo(() => {
    let count = 0;
    for (const g of overview.guides) {
      if (g.status === 'generating') count += 1;
    }
    for (const d of overview.decks) {
      if (d.status === 'generating') count += 1;
    }
    for (const q of overview.quizzes) {
      if (q.status === 'generating') count += 1;
    }
    return count;
  }, [overview]);

  useEffect(() => {
    if (prevGeneratingCountRef.current > 0 && generatingCount < prevGeneratingCountRef.current) {
      void refreshBilling();
    }
    prevGeneratingCountRef.current = generatingCount;
  }, [generatingCount, refreshBilling]);

  useEffect(() => {
    if (!user || generatingCount === 0 || !isScreenFocused || appState !== 'active') {
      return;
    }
    const timer = setInterval(() => {
      void refreshOverviewOnly();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [appState, generatingCount, isScreenFocused, refreshOverviewOnly, user]);

  const activeSubjects = useMemo(
    () => subjects.filter((subject) => !subject.archived),
    [subjects],
  );

  const activeSubjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const subject of activeSubjects) {
      map.set(subject.id, subject);
    }
    return map;
  }, [activeSubjects]);

  const allSubjectNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const subject of subjects) {
      map.set(subject.id, subject.name);
    }
    return map;
  }, [subjects]);

  const countsBySubject = useMemo(() => {
    const map = new Map<string, number>();
    let unassigned = 0;
    const bump = (subjectId: string) => {
      if (!subjectId || !activeSubjectMap.has(subjectId)) {
        unassigned += 1;
      } else {
        map.set(subjectId, (map.get(subjectId) ?? 0) + 1);
      }
    };
    for (const g of overview.guides) bump(g.subjectId);
    for (const d of overview.decks) bump(d.subjectId);
    for (const q of overview.quizzes) bump(q.subjectId);
    return {
      total: overview.guides.length + overview.decks.length + overview.quizzes.length,
      unassigned,
      bySubject: map,
    };
  }, [activeSubjectMap, overview]);

  const effectiveFilter: SubjectFilter = useMemo(() => {
    if (
      selectedFilter === 'all' ||
      selectedFilter === 'unassigned' ||
      activeSubjectMap.has(selectedFilter)
    ) {
      return selectedFilter;
    }
    return 'all';
  }, [activeSubjectMap, selectedFilter]);

  const matchesFilter = useCallback(
    (subjectId: string): boolean => {
      if (effectiveFilter === 'all') return true;
      if (effectiveFilter === 'unassigned') {
        return !subjectId || !activeSubjectMap.has(subjectId);
      }
      return subjectId === effectiveFilter;
    },
    [activeSubjectMap, effectiveFilter],
  );

  const filteredGuides = useMemo(
    () => overview.guides.filter((item) => matchesFilter(item.subjectId)),
    [matchesFilter, overview.guides],
  );
  const filteredDecks = useMemo(
    () => overview.decks.filter((item) => matchesFilter(item.subjectId)),
    [matchesFilter, overview.decks],
  );
  const filteredQuizzes = useMemo(
    () => overview.quizzes.filter((item) => matchesFilter(item.subjectId)),
    [matchesFilter, overview.quizzes],
  );

  const dueCountForFilter = useMemo(() => {
    if (effectiveFilter === 'all') {
      return overview.dueFlashcardsCount;
    }
    return filteredDecks.reduce((sum, deck) => sum + (deck.dueCount ?? 0), 0);
  }, [effectiveFilter, filteredDecks, overview.dueFlashcardsCount]);

  const activeListData = useMemo<ArtifactListItem[]>(() => {
    if (activeTab === 'guide') {
      return filteredGuides.map((item) => ({ kind: 'guide', item }));
    }
    if (activeTab === 'deck') {
      return filteredDecks.map((item) => ({ kind: 'deck', item }));
    }
    return filteredQuizzes.map((item) => ({ kind: 'quiz', item }));
  }, [activeTab, filteredDecks, filteredGuides, filteredQuizzes]);

  const isActiveSubjectFilter =
    effectiveFilter !== 'all' &&
    effectiveFilter !== 'unassigned' &&
    activeSubjectMap.has(effectiveFilter);

  const selectedFilterLabel = useMemo(() => {
    if (effectiveFilter === 'all') return t('subjects.allSubjects');
    if (effectiveFilter === 'unassigned') return t('studio.unassigned');
    return activeSubjectMap.get(effectiveFilter)?.name ?? t('subjects.allSubjects');
  }, [activeSubjectMap, effectiveFilter, t]);

  const handleOpenReviewToday = () => {
    if (isActiveSubjectFilter) {
      router.push({
        pathname: '/studio/review',
        params: { subjectId: effectiveFilter },
      });
    } else {
      router.push('/studio/review');
    }
  };

  const handleGenerated = (
    type: StudioArtifactType,
    artifact: StudyGuideDetail | FlashcardDeckDetail | QuizDetail,
  ) => {
    setActiveTab(type);
    if (effectiveFilter !== 'all' && effectiveFilter !== artifact.subjectId) {
      setSelectedFilter(artifact.subjectId);
    }
    void refreshOverviewOnly(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      if (deleteTarget.type === 'guide') {
        await deleteStudyGuide(deleteTarget.id);
        overviewReqIdRef.current += 1;
        setOverview((prev) => ({
          ...prev,
          guides: prev.guides.filter((g) => g.id !== deleteTarget.id),
        }));
      } else if (deleteTarget.type === 'deck') {
        await deleteFlashcardDeck(deleteTarget.id);
        overviewReqIdRef.current += 1;
        setOverview((prev) => {
          const removed = prev.decks.find((d) => d.id === deleteTarget.id);
          return {
            ...prev,
            dueFlashcardsCount: Math.max(
              0,
              prev.dueFlashcardsCount - (removed?.dueCount ?? 0),
            ),
            decks: prev.decks.filter((d) => d.id !== deleteTarget.id),
          };
        });
      } else {
        await deleteQuiz(deleteTarget.id);
        overviewReqIdRef.current += 1;
        setOverview((prev) => ({
          ...prev,
          quizzes: prev.quizzes.filter((q) => q.id !== deleteTarget.id),
        }));
      }
      setDeleteTarget(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.deleteItemFailed'),
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const getSubjectLabel = useCallback(
    (subjectId: string): string => {
      return allSubjectNameMap.get(subjectId) ?? t('studio.unassigned');
    },
    [allSubjectNameMap, t],
  );

  const getDeleteTitle = (type: StudioArtifactType): string => {
    if (type === 'guide') return t('studio.deleteGuideTitle');
    if (type === 'deck') return t('studio.deleteDeckTitle');
    return t('studio.deleteQuizTitle');
  };

  const listHeaderElement = (
    <View style={styles.listHeader}>
      <View style={styles.topActionBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('studio.filterBySubjectAria', { label: selectedFilterLabel })}
          onPress={() => setFilterOpen(true)}
          style={({ pressed }) => [
            styles.filterButton,
            pressed && styles.cardPressed,
          ]}
        >
          {effectiveFilter === 'unassigned' ? (
            <Inbox size={16} color={colors.primary} strokeWidth={1.75} />
          ) : (
            <FolderOpen size={16} color={colors.primary} strokeWidth={1.75} />
          )}
          <Text numberOfLines={1} style={styles.filterButtonText}>
            {selectedFilterLabel}
          </Text>
          <ChevronDown size={16} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>

        <Button
          label={t('studio.generateButton')}
          size="sm"
          icon={<Plus size={16} color={colors.surface} strokeWidth={2} />}
          onPress={() => setGenerateOpen(true)}
          style={styles.generateBtn}
        />
      </View>

      {dueCountForFilter > 0 ? (
        <View style={styles.reviewBanner}>
          <View style={styles.reviewIconTile}>
            <Layers size={20} color={colors.surface} strokeWidth={1.75} />
          </View>
          <View style={styles.reviewCopy}>
            <Text style={styles.reviewTitle}>{t('studio.todayReviewTitle')}</Text>
            <Text style={styles.reviewCount}>
              {t('studio.reviewCardsToReview', { count: dueCountForFilter })}
            </Text>
          </View>
          <Button
            label={t('studio.reviewTodayCta')}
            size="sm"
            onPress={handleOpenReviewToday}
          />
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.segmentedBar}>
        {(
          [
            {
              key: 'guide' as const,
              label: t('studio.tabGuides'),
              count: filteredGuides.length,
            },
            {
              key: 'deck' as const,
              label: t('studio.tabDecks'),
              count: filteredDecks.length,
            },
            {
              key: 'quiz' as const,
              label: t('studio.tabQuizzes'),
              count: filteredQuizzes.length,
            },
          ]
        ).map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${tab.label} (${tab.count})`}
              onPress={() => setActiveTab(tab.key)}
              style={({ pressed }) => [
                styles.segmentTab,
                isSelected && styles.segmentTabActive,
                pressed && !isSelected && styles.segmentTabPressed,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.segmentTabText,
                  isSelected && styles.segmentTabTextActive,
                ]}
              >
                {tab.label}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.segmentTabCount,
                  isSelected && styles.segmentTabCountActive,
                ]}
              >
                {tab.count}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const handleOpenArtifact = useCallback(
    (kind: StudioArtifactType, id: string) => {
      if (kind === 'guide') {
        router.push(`/studio/guides/${id}`);
      } else if (kind === 'deck') {
        router.push(`/studio/decks/${id}`);
      } else {
        router.push(`/studio/quizzes/${id}`);
      }
    },
    [router],
  );

  const handleRequestDelete = useCallback((target: DeleteTarget) => {
    setDeleteTarget(target);
  }, []);

  const renderArtifactCard = useCallback(
    ({ item: entry }: { item: ArtifactListItem }) => (
      <StudioArtifactCard
        entry={entry}
        subjectLabel={getSubjectLabel(entry.item.subjectId)}
        onOpen={handleOpenArtifact}
        onDelete={handleRequestDelete}
      />
    ),
    [getSubjectLabel, handleOpenArtifact, handleRequestDelete],
  );

  const renderEmptyState = () => {
    if (activeTab === 'guide') {
      return (
        <EmptyState
          icon={<BookOpen size={22} color={colors.primary} strokeWidth={1.75} />}
          title={t('studio.emptyGuidesTitle')}
          description={t('studio.emptyGuidesBody')}
          actionLabel={t('studio.generateButton')}
          onAction={() => setGenerateOpen(true)}
        />
      );
    }
    if (activeTab === 'deck') {
      return (
        <EmptyState
          icon={<Layers size={22} color={colors.primary} strokeWidth={1.75} />}
          title={t('studio.emptyDecksTitle')}
          description={t('studio.emptyDecksBody')}
          actionLabel={t('studio.generateButton')}
          onAction={() => setGenerateOpen(true)}
        />
      );
    }
    return (
      <EmptyState
        icon={<HelpCircle size={22} color={colors.primary} strokeWidth={1.75} />}
        title={t('studio.emptyQuizzesTitle')}
        description={t('studio.emptyQuizzesBody')}
        actionLabel={t('studio.generateButton')}
        onAction={() => setGenerateOpen(true)}
      />
    );
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={activeListData}
        keyExtractor={(entry) => `${entry.kind}-${entry.item.id}`}
        renderItem={renderArtifactCard}
        ListHeaderComponent={listHeaderElement}
        ListEmptyComponent={renderEmptyState()}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadAll(true)}
            tintColor={colors.primary}
          />
        }
      />

      <BottomSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        title={t('studio.filterBySubject')}
        scrollable
      >
        <View style={styles.filterList}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: effectiveFilter === 'all' }}
            onPress={() => {
              setSelectedFilter('all');
              setFilterOpen(false);
            }}
            style={({ pressed }) => [
              styles.filterRow,
              effectiveFilter === 'all' && styles.filterRowActive,
              pressed && effectiveFilter !== 'all' && styles.cardPressed,
            ]}
          >
            <View style={styles.filterRowCopy}>
              <Text
                style={[
                  styles.filterRowTitle,
                  effectiveFilter === 'all' && styles.filterRowTitleActive,
                ]}
              >
                {t('subjects.allSubjects')}
              </Text>
            </View>
            <Text style={styles.filterRowCount}>{countsBySubject.total}</Text>
            <View style={styles.checkSlot}>
              {effectiveFilter === 'all' ? (
                <Check size={17} color={colors.primary} strokeWidth={1.75} />
              ) : null}
            </View>
          </Pressable>

          {activeSubjects.map((subject) => {
            const isSelected = effectiveFilter === subject.id;
            const count = countsBySubject.bySubject.get(subject.id) ?? 0;
            return (
              <Pressable
                key={subject.id}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => {
                  setSelectedFilter(subject.id);
                  setFilterOpen(false);
                }}
                style={({ pressed }) => [
                  styles.filterRow,
                  isSelected && styles.filterRowActive,
                  pressed && !isSelected && styles.cardPressed,
                ]}
              >
                <View style={styles.filterRowCopy}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.filterRowTitle,
                      isSelected && styles.filterRowTitleActive,
                    ]}
                  >
                    {subject.name}
                  </Text>
                  {subject.semester ? (
                    <Text numberOfLines={1} style={styles.filterRowMeta}>
                      {subject.semester}
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.filterRowCount}>{count}</Text>
                <View style={styles.checkSlot}>
                  {isSelected ? (
                    <Check size={17} color={colors.primary} strokeWidth={1.75} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: effectiveFilter === 'unassigned' }}
            onPress={() => {
              setSelectedFilter('unassigned');
              setFilterOpen(false);
            }}
            style={({ pressed }) => [
              styles.filterRow,
              effectiveFilter === 'unassigned' && styles.filterRowActive,
              pressed && effectiveFilter !== 'unassigned' && styles.cardPressed,
            ]}
          >
            <View style={styles.filterRowCopy}>
              <Text
                style={[
                  styles.filterRowTitle,
                  effectiveFilter === 'unassigned' && styles.filterRowTitleActive,
                ]}
              >
                {t('studio.unassigned')}
              </Text>
            </View>
            <Text style={styles.filterRowCount}>{countsBySubject.unassigned}</Text>
            <View style={styles.checkSlot}>
              {effectiveFilter === 'unassigned' ? (
                <Check size={17} color={colors.primary} strokeWidth={1.75} />
              ) : null}
            </View>
          </Pressable>
        </View>
      </BottomSheet>

      <GenerateStudioModal
        visible={generateOpen}
        subjects={subjects}
        defaultSubjectId={isActiveSubjectFilter ? effectiveFilter : null}
        defaultType={activeTab}
        onClose={() => setGenerateOpen(false)}
        onGenerated={handleGenerated}
        onQuotaExceeded={(message) => openUpgradeModal(message)}
      />

      <ConfirmSheet
        visible={Boolean(deleteTarget)}
        title={deleteTarget ? getDeleteTitle(deleteTarget.type) : t('studio.deleteItemTitle')}
        message={
          deleteTarget
            ? t('studio.deleteConfirmNamed', { title: deleteTarget.title })
            : ''
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  listHeader: {
    gap: 14,
    marginBottom: 14,
  },
  topActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  filterButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  filterButtonText: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    color: colors.ink,
  },
  generateBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
  },
  reviewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    backgroundColor: colors.surface,
  },
  reviewIconTile: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  reviewTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  reviewCount: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSecondary,
  },
  checkSlot: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.lg,
    padding: 12,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dangerInk,
  },
  segmentedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    gap: 3,
  },
  segmentTab: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  segmentTabActive: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentTabPressed: {
    backgroundColor: colors.surfaceHover,
  },
  segmentTabText: {
    fontFamily: fontFamilies.medium,
    fontSize: 11,
    color: colors.inkSecondary,
    flexShrink: 1,
  },
  segmentTabTextActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  segmentTabCount: {
    fontFamily: fontFamilies.mono,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
    backgroundColor: colors.surface,
    borderRadius: radii.full,
    paddingHorizontal: 5,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  segmentTabCountActive: {
    color: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  artifactCard: {
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  artifactContainer: {
    position: 'relative',
  },
  artifactBody: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  artifactTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 36,
    minHeight: 18,
  },
  artifactSubject: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkMuted,
  },
  artifactTitle: {
    marginTop: 5,
    fontFamily: fontFamilies.semibold,
    fontSize: 15.5,
    lineHeight: 22,
    color: colors.ink,
    paddingRight: 28,
  },
  artifactFooter: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
    minWidth: 0,
  },
  footerCount: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  footerDate: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
    flexShrink: 0,
  },
  failedMessage: {
    marginTop: 6,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.dangerInk,
  },
  deleteBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 44,
    height: 44,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnPressed: {
    backgroundColor: colors.dangerSoft,
  },
  deleteBtnDisabled: {
    opacity: 0.35,
  },
  cardPressed: {
    backgroundColor: colors.surfaceHover,
  },
  separator: {
    height: 10,
  },
  filterList: {
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  filterRowCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  filterRowTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    color: colors.ink,
  },
  filterRowTitleActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  filterRowMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  filterRowCount: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
});
