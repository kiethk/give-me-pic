import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, FolderOpen, Pencil, UploadCloud } from 'lucide-react-native';
import { MediaDetailModal } from '../../src/components/MediaDetailModal';
import { MediaRowCard } from '../../src/components/MediaRowCard';
import { SubjectFormModal } from '../../src/components/SubjectFormModal';
import { SubjectPickerSheet } from '../../src/components/SubjectPickerSheet';
import { Badge, EmptyState } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import {
  deleteMedia,
  listMedia,
  retryMedia,
  updateMediaSubject,
} from '../../src/lib/media-api';
import {
  filterMediaItems,
  isMediaProcessing,
  type MediaFilterKey,
} from '../../src/lib/media-filters';
import { getSubject, listSubjects } from '../../src/lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';
import type { MediaItem, Subject } from '../../src/types/api';

const FILTER_CHIPS: Array<{ key: MediaFilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'photos', label: 'Photos' },
  { key: 'docs', label: 'Docs' },
  { key: 'processing', label: 'Processing' },
  { key: 'failed', label: 'Failed' },
  { key: 'pending', label: 'Pending' },
];

export default function SubjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const subjectId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { apiBaseUrl, accessToken } = useAuth();

  const [subject, setSubject] = useState<Subject | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [filter, setFilter] = useState<MediaFilterKey>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState<MediaItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<MediaItem | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!subjectId) return;
      if (isRefresh) setRefreshing(true);
      try {
        const [subj, mediaList, allSubjects] = await Promise.all([
          getSubject(subjectId),
          listMedia(subjectId),
          listSubjects(),
        ]);
        setSubject(subj);
        setMedia(mediaList);
        setSubjects(allSubjects);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load subject.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [subjectId],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const hasProcessing = media.some(isMediaProcessing);
  useEffect(() => {
    if (!hasProcessing || !subjectId) return;
    const timer = setInterval(() => {
      void listMedia(subjectId)
        .then((fresh) => {
          setMedia(fresh);
          setDetailTarget((current) =>
            current ? fresh.find((item) => item.id === current.id) ?? current : null,
          );
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [hasProcessing, subjectId]);

  const filteredMedia = useMemo(
    () => filterMediaItems(media, filter),
    [filter, media],
  );

  const handleMove = async (targetSubjectId: string | null) => {
    if (!moveTarget) return;
    const mediaId = moveTarget.id;
    try {
      await updateMediaSubject(mediaId, targetSubjectId);
      if (targetSubjectId !== subjectId) {
        setMedia((prev) => prev.filter((item) => item.id !== mediaId));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to move item.');
    }
  };

  const handleRetry = async (item: MediaItem) => {
    setRetryingId(item.id);
    try {
      await retryMedia(item.id);
      setMedia((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? { ...entry, ocrStatus: 'pending', ocrError: null, embeddingError: null }
            : entry,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to retry processing.');
    } finally {
      setRetryingId(null);
    }
  };

  const handleDelete = (item: MediaItem) => {
    Alert.alert(
      'Delete file',
      `Delete "${item.fileName}" permanently?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteMedia(item.id);
              setMedia((prev) => prev.filter((entry) => entry.id !== item.id));
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to delete item.');
            }
          },
        },
      ],
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
        </Pressable>

        <View style={styles.topBarCopy}>
          <Text numberOfLines={1} style={styles.topBarTitle}>
            {subject?.name ?? 'Subject'}
          </Text>
          <View style={styles.topBarMeta}>
            {subject?.semester ? (
              <Badge label={subject.semester} variant="neutral" />
            ) : null}
            <Text style={styles.monoCount}>
              {media.length} {media.length === 1 ? 'item' : 'items'}
            </Text>
          </View>
        </View>

        {subject ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit subject"
            onPress={() => setEditOpen(true)}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          >
            <Pencil size={18} color={colors.inkSecondary} strokeWidth={1.75} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filterStrip}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_CHIPS.map((chip) => {
            const active = filter === chip.key;
            return (
              <Pressable
                key={chip.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setFilter(chip.key)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredMedia}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={
            error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <MediaRowCard
              item={item}
              apiBaseUrl={apiBaseUrl}
              accessToken={accessToken}
              moveLabel="Move"
              retrying={retryingId === item.id}
              onPress={setDetailTarget}
              onMove={setMoveTarget}
              onRetry={handleRetry}
              onDelete={handleDelete}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon={
                filter === 'all' ? (
                  <UploadCloud size={22} color={colors.primary} strokeWidth={1.75} />
                ) : (
                  <FolderOpen size={22} color={colors.primary} strokeWidth={1.75} />
                )
              }
              title={filter === 'all' ? 'No captures in this subject' : `No ${filter} items`}
              description={
                filter === 'all'
                  ? 'Capture whiteboard photos or upload PDF, DOCX, and PPTX files into this subject.'
                  : 'Switch filter chips above to view other materials.'
              }
              actionLabel={filter === 'all' ? 'Upload materials' : 'Show all'}
              onAction={
                filter === 'all'
                  ? () => router.push('/upload')
                  : () => setFilter('all')
              }
            />
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) },
          ]}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
              tintColor={colors.primary}
            />
          }
        />
      )}

      <SubjectFormModal
        visible={editOpen}
        subject={subject}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => setSubject(updated)}
      />

      <SubjectPickerSheet
        visible={Boolean(moveTarget)}
        title="Move to subject"
        subtitle={moveTarget?.fileName}
        subjects={subjects}
        selectedSubjectId={moveTarget?.subjectId ?? null}
        allowNullOption
        nullOptionLabel="Unsorted Inbox"
        nullOptionSubtitle="Move out of this subject"
        onSelect={handleMove}
        onClose={() => setMoveTarget(null)}
      />

      <MediaDetailModal
        visible={Boolean(detailTarget)}
        media={detailTarget}
        onClose={() => setDetailTarget(null)}
        onRetry={handleRetry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  pressed: {
    backgroundColor: colors.surfaceHover,
  },
  topBarCopy: {
    flex: 1,
    gap: 4,
  },
  topBarTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    color: colors.ink,
  },
  topBarMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  monoCount: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  filterStrip: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  filterRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  chipTextActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    padding: spacing.md,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    padding: 12,
    marginBottom: spacing.md,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.dangerInk,
  },
  separator: {
    height: 12,
  },
});
