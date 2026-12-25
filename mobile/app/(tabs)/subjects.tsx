import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react-native';
import { SubjectFormModal } from '../../src/components/SubjectFormModal';
import { Badge, Button, Card, EmptyState, Input } from '../../src/components/ui';
import { formatRelativeTime } from '../../src/lib/format-time';
import { listUnassignedMedia } from '../../src/lib/media-api';
import { archiveSubject, listSubjects } from '../../src/lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';
import type { Subject } from '../../src/types/api';

export default function SubjectsScreen() {
  const router = useRouter();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    }
    setError(null);
    try {
      const [subjectList, unassigned] = await Promise.all([
        listSubjects(),
        listUnassignedMedia(),
      ]);
      setSubjects(subjectList);
      setUnassignedCount(unassigned.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subjects.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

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

  const handleArchive = (subject: Subject) => {
    Alert.alert(
      'Archive subject',
      `Archive "${subject.name}"? Its uploaded notes remain accessible from search and Unsorted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Archive',
          style: 'destructive',
          onPress: async () => {
            try {
              await archiveSubject(subject.id);
              setSubjects((prev) => prev.filter((item) => item.id !== subject.id));
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to archive subject.');
            }
          },
        },
      ],
    );
  };

  const handleSubjectSaved = (saved: Subject) => {
    setSubjects((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      if (exists) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [saved, ...prev];
    });
  };

  const renderHeader = () => (
    <View style={styles.listHeader}>
      <View style={styles.topControls}>
        <Input
          placeholder="Search by subject or semester"
          value={searchQuery}
          onChangeText={setSearchQuery}
          containerStyle={styles.searchInput}
          rightAccessory={
            searchQuery ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setSearchQuery('')}
              >
                <X size={16} color={colors.inkMuted} strokeWidth={1.75} />
              </Pressable>
            ) : (
              <Search size={16} color={colors.inkMuted} strokeWidth={1.75} />
            )
          }
        />
        <Button
          label="New subject"
          onPress={handleOpenCreate}
          icon={<Plus size={16} color={colors.surface} strokeWidth={1.75} />}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/unsorted')}
        style={({ pressed }) => [styles.unsortedCard, pressed && styles.cardPressed]}
      >
        <View style={styles.unsortedIconTile}>
          <Inbox size={20} color={colors.primary} strokeWidth={1.75} />
        </View>
        <View style={styles.unsortedCopy}>
          <Text style={styles.unsortedTitle}>Unsorted Inbox</Text>
          <Text style={styles.unsortedSub}>
            {unassignedCount === 0
              ? 'All captured notes are assigned'
              : `${unassignedCount} ${unassignedCount === 1 ? 'item' : 'items'} waiting for a subject`}
          </Text>
        </View>
        {unassignedCount > 0 ? (
          <Badge label={String(unassignedCount)} variant="primary" />
        ) : null}
        <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
      </Pressable>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );

  const renderSubjectCard = ({ item }: { item: Subject }) => (
    <Card noPadding style={styles.subjectCard}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/subjects/${item.id}`)}
        style={({ pressed }) => [styles.subjectBody, pressed && styles.cardPressed]}
      >
        <View style={styles.subjectTopRow}>
          <Text numberOfLines={1} style={styles.subjectName}>
            {item.name}
          </Text>
          <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </View>

        {item.description ? (
          <Text numberOfLines={2} style={styles.subjectDesc}>
            {item.description}
          </Text>
        ) : null}

        <View style={styles.subjectFooter}>
          <View style={styles.footerLeft}>
            {item.semester ? (
              <Badge label={item.semester} variant="neutral" />
            ) : (
              <Text style={styles.monoTime}>Subject</Text>
            )}
            <Text style={styles.monoTime}>{formatRelativeTime(item.updatedAt)}</Text>
          </View>

          <View style={styles.cardActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${item.name}`}
              onPress={() => handleOpenEdit(item)}
              style={({ pressed }) => [styles.iconActionBtn, pressed && styles.cardPressed]}
            >
              <Pencil size={15} color={colors.inkSecondary} strokeWidth={1.75} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Archive ${item.name}`}
              onPress={() => handleArchive(item)}
              style={({ pressed }) => [styles.iconActionBtn, pressed && styles.cardPressed]}
            >
              <Archive size={15} color={colors.inkSecondary} strokeWidth={1.75} />
            </Pressable>
          </View>
        </View>
      </Pressable>
    </Card>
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
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={
          <EmptyState
            icon={<FolderOpen size={22} color={colors.primary} strokeWidth={1.75} />}
            title={searchQuery ? 'No matching subjects' : 'No subjects yet'}
            description={
              searchQuery
                ? 'Try a different course name or semester keyword.'
                : 'Create your first subject to organize lecture captures, slides, and AI study sets.'
            }
            actionLabel={searchQuery ? 'Clear search' : 'Create subject'}
            onAction={
              searchQuery ? () => setSearchQuery('') : handleOpenCreate
            }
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
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  topControls: {
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
  },
  unsortedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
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
    borderRadius: radii.md,
    padding: 12,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.dangerInk,
  },
  subjectCard: {
    overflow: 'hidden',
  },
  subjectBody: {
    padding: spacing.card,
    gap: 8,
  },
  cardPressed: {
    backgroundColor: colors.surfaceHover,
  },
  subjectTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  subjectName: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    color: colors.ink,
  },
  subjectDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSecondary,
  },
  subjectFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  monoTime: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconActionBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  separator: {
    height: 12,
  },
});
