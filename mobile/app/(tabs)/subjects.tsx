import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Archive,
  ChevronRight,
  FolderOpen,
  Inbox,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react-native';
import { SubjectFormModal } from '../../src/components/SubjectFormModal';
import {
  ActionSheet,
  Badge,
  Card,
  ConfirmSheet,
  EmptyState,
  Input,
} from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useI18n } from '../../src/context/I18nContext';
import type { TranslateFn } from '../../src/lib/i18n';
import { formatRelativeTimeLocalized } from '../../src/lib/i18n-format';
import { listMedia } from '../../src/lib/media-api';
import { archiveSubject, listSubjects } from '../../src/lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';
import type { Subject } from '../../src/types/api';

interface SubjectCardProps {
  subject: Subject;
  itemCount: number;
  t: TranslateFn;
  bcp47: string;
  onOpen: (id: string) => void;
  onOpenActions: (subject: Subject) => void;
}

const SubjectCard = React.memo(function SubjectCard({
  subject,
  itemCount,
  t,
  bcp47,
  onOpen,
  onOpenActions,
}: SubjectCardProps) {
  const semester = subject.semester?.trim() ?? '';
  const hasSemester = semester.length > 0;

  return (
    <Card noPadding style={styles.subjectCard}>
      <View style={styles.subjectContainer}>
        <Pressable
          accessibilityRole="button"
          android_ripple={{ color: 'rgba(0, 80, 203, 0.06)' }}
          onPress={() => onOpen(subject.id)}
          style={({ pressed }) => [styles.subjectBody, pressed && styles.cardPressed]}
        >
          {hasSemester ? (
            <Text numberOfLines={1} style={styles.subjectSemester}>
              {semester}
            </Text>
          ) : null}

          <Text
            numberOfLines={2}
            style={[
              styles.subjectName,
              hasSemester ? styles.subjectNameWithEyebrow : styles.subjectNameTop,
            ]}
          >
            {subject.name}
          </Text>

          {subject.description ? (
            <Text numberOfLines={2} style={styles.subjectDesc}>
              {subject.description}
            </Text>
          ) : null}

          <View style={styles.subjectFooter}>
            <Text style={styles.footerCount}>
              {t('subjects.itemCount', { count: itemCount })}
            </Text>
            <Text style={styles.footerTime}>
              {formatRelativeTimeLocalized(subject.updatedAt, t, bcp47)}
            </Text>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('subjects.moreActionsFor', { name: subject.name })}
          onPress={() => onOpenActions(subject)}
          style={({ pressed }) => [styles.moreBtn, pressed && styles.cardPressed]}
        >
          <MoreHorizontal size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>
      </View>
    </Card>
  );
});

export default function SubjectsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { t, bcp47 } = useI18n();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectCounts, setSubjectCounts] = useState<Record<string, number>>({});
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [actionSubject, setActionSubject] = useState<Subject | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Subject | null>(null);
  const [archiving, setArchiving] = useState(false);

  const tRef = useRef(t);
  tRef.current = t;

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!user) {
        setLoading(false);
        return;
      }
      if (isRefresh) {
        setRefreshing(true);
      }
      setError(null);
      try {
        const [subjectList, allMedia] = await Promise.all([
          listSubjects(),
          listMedia(),
        ]);
        const counts: Record<string, number> = {};
        let unassigned = 0;
        for (const media of allMedia) {
          if (media.subjectId) {
            counts[media.subjectId] = (counts[media.subjectId] ?? 0) + 1;
          } else {
            unassigned += 1;
          }
        }
        setSubjects(subjectList);
        setSubjectCounts(counts);
        setUnassignedCount(unassigned);
      } catch (err) {
        setError(err instanceof Error ? err.message : tRef.current('subjects.loadFailed'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user],
  );

  useFocusEffect(
    useCallback(() => {
      void loadData(false);
    }, [loadData]),
  );

  const filteredSubjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return subjects;
    return subjects.filter((subject) => {
      const nameMatch = subject.name.toLowerCase().includes(query);
      const semesterMatch = (subject.semester ?? '').toLowerCase().includes(query);
      return nameMatch || semesterMatch;
    });
  }, [searchQuery, subjects]);

  const handleOpenCreate = () => {
    setEditingSubject(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (subject: Subject) => {
    setEditingSubject(subject);
    setFormOpen(true);
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await archiveSubject(archiveTarget.id);
      setSubjects((prev) => prev.filter((item) => item.id !== archiveTarget.id));
      setArchiveTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('subjects.archiveFailed'));
      setArchiveTarget(null);
    } finally {
      setArchiving(false);
    }
  };

  const handleOpenSubject = useCallback(
    (id: string) => {
      router.push(`/subjects/${id}`);
    },
    [router],
  );

  const handleOpenSubjectActions = useCallback((subject: Subject) => {
    setActionSubject(subject);
  }, []);

  const handleSubjectSaved = (saved: Subject) => {
    setSubjects((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      if (exists) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [saved, ...prev];
    });
  };

  const isSearching = searchQuery.trim().length > 0;

  const listHeaderElement = (
    <View style={styles.listHeader}>
      <Input
        placeholder={t('subjects.searchPlaceholder')}
        value={searchQuery}
        onChangeText={setSearchQuery}
        leftAccessory={<Search size={17} color={colors.inkMuted} strokeWidth={1.75} />}
        rightAccessory={
          searchQuery ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('subjects.clearSearch')}
              hitSlop={10}
              onPress={() => setSearchQuery('')}
            >
              <X size={16} color={colors.inkMuted} strokeWidth={1.75} />
            </Pressable>
          ) : undefined
        }
      />

      <Pressable
        accessibilityRole="button"
        android_ripple={{ color: 'rgba(0, 80, 203, 0.06)' }}
        onPress={() => router.push('/unsorted')}
        style={({ pressed }) => [
          unassignedCount === 0 ? styles.unsortedCompact : styles.unsortedCard,
          pressed && styles.cardPressed,
        ]}
      >
        <View style={unassignedCount === 0 ? styles.unsortedIconCompact : styles.unsortedIconTile}>
          <Inbox size={unassignedCount === 0 ? 17 : 20} color={colors.primary} strokeWidth={1.75} />
        </View>
        <View style={styles.unsortedCopy}>
          <Text style={unassignedCount === 0 ? styles.unsortedTitleCompact : styles.unsortedTitle}>
            {t('subjects.unsortedTitle')}
          </Text>
          {unassignedCount > 0 ? (
            <Text style={styles.unsortedSub}>
              {t('subjects.unsortedWaiting', { count: unassignedCount })}
            </Text>
          ) : null}
        </View>
        {unassignedCount > 0 ? (
          <Badge label={String(unassignedCount)} variant="primary" />
        ) : (
          <Text style={styles.unsortedClearLabel}>{t('subjects.allSorted')}</Text>
        )}
        <ChevronRight size={17} color={colors.inkMuted} strokeWidth={1.75} />
      </Pressable>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {isSearching
            ? t('subjects.matchingSubjects', { count: filteredSubjects.length })
            : subjects.length > 0
              ? t('subjects.yourSubjectsCount', { count: subjects.length })
              : t('subjects.yourSubjects')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('subjects.createNewSubject')}
          hitSlop={8}
          onPress={handleOpenCreate}
          style={({ pressed }) => [styles.newPill, pressed && styles.newPillPressed]}
        >
          <Plus size={15} color={colors.primary} strokeWidth={2} />
          <Text style={styles.newPillText}>{t('subjects.newPill')}</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderSubjectCard = useCallback(
    ({ item }: { item: Subject }) => (
      <SubjectCard
        subject={item}
        itemCount={subjectCounts[item.id] ?? 0}
        t={t}
        bcp47={bcp47}
        onOpen={handleOpenSubject}
        onOpenActions={handleOpenSubjectActions}
      />
    ),
    [bcp47, handleOpenSubject, handleOpenSubjectActions, subjectCounts, t],
  );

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
        data={filteredSubjects}
        keyExtractor={(item) => item.id}
        renderItem={renderSubjectCard}
        ListHeaderComponent={listHeaderElement}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <EmptyState
            icon={<FolderOpen size={22} color={colors.primary} strokeWidth={1.75} />}
            title={searchQuery ? t('subjects.noMatchingTitle') : t('subjects.emptyTitle')}
            description={
              searchQuery
                ? t('subjects.noMatchingBody')
                : t('subjects.emptyBodyFull')
            }
            actionLabel={searchQuery ? t('subjects.clearSearch') : t('subjects.createSubject')}
            onAction={searchQuery ? () => setSearchQuery('') : handleOpenCreate}
          />
        }
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            tintColor={colors.primary}
          />
        }
      />

      <SubjectFormModal
        visible={formOpen}
        subject={editingSubject}
        onClose={() => setFormOpen(false)}
        onSaved={handleSubjectSaved}
      />

      <ActionSheet
        visible={Boolean(actionSubject)}
        title={actionSubject?.name ?? t('subjects.subjectFallback')}
        onClose={() => setActionSubject(null)}
        options={
          actionSubject
            ? [
                {
                  label: t('subjects.editDetails'),
                  icon: <Pencil size={18} color={colors.primary} strokeWidth={1.75} />,
                  onPress: () => handleOpenEdit(actionSubject),
                },
                {
                  label: t('subjects.archiveSubject'),
                  icon: <Archive size={18} color={colors.danger} strokeWidth={1.75} />,
                  destructive: true,
                  onPress: () => setArchiveTarget(actionSubject),
                },
              ]
            : []
        }
      />

      <ConfirmSheet
        visible={Boolean(archiveTarget)}
        title={t('subjects.archiveConfirmTitle')}
        message={
          archiveTarget
            ? t('subjects.archiveConfirmBody', { name: archiveTarget.name })
            : ''
        }
        confirmLabel={t('subjects.archive')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={archiving}
        onConfirm={handleConfirmArchive}
        onClose={() => setArchiveTarget(null)}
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
  unsortedCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 48,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unsortedIconCompact: {
    width: 30,
    height: 30,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unsortedTitleCompact: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  unsortedClearLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.inkMuted,
  },
  unsortedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 68,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unsortedIconTile: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unsortedCopy: {
    flex: 1,
    gap: 2,
  },
  unsortedTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  unsortedSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.lg,
    padding: 12,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.dangerInk,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    letterSpacing: 0.2,
    textTransform: 'uppercase',
    color: colors.inkMuted,
  },
  newPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    minHeight: 34,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
  newPillPressed: {
    backgroundColor: '#d9e5ff',
  },
  newPillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.primary,
  },
  subjectCard: {
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  subjectContainer: {
    position: 'relative',
  },
  subjectBody: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  cardPressed: {
    backgroundColor: colors.surfaceHover,
  },
  subjectSemester: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkMuted,
    paddingRight: 36,
  },
  subjectName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15.5,
    lineHeight: 22,
    color: colors.ink,
  },
  subjectNameWithEyebrow: {
    marginTop: 5,
    paddingRight: 28,
  },
  subjectNameTop: {
    paddingRight: 36,
  },
  moreBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 44,
    height: 44,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subjectDesc: {
    marginTop: 4,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSecondary,
  },
  subjectFooter: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerCount: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  footerTime: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  separator: {
    height: 10,
  },
});
