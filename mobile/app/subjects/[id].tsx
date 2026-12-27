import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Camera, FolderOpen, Pencil, UploadCloud } from 'lucide-react-native';
import { CaptureSheet } from '../../src/components/CaptureSheet';
import { MediaDetailModal } from '../../src/components/MediaDetailModal';
import { MediaRowCard } from '../../src/components/MediaRowCard';
import { PhotoGrid } from '../../src/components/PhotoGrid';
import { SubjectFormModal } from '../../src/components/SubjectFormModal';
import { SubjectPickerSheet } from '../../src/components/SubjectPickerSheet';
import { Badge, ConfirmSheet, EmptyState } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useI18n } from '../../src/context/I18nContext';
import { useUploadQueue } from '../../src/context/UploadQueueContext';
import {
  deleteMedia,
  listMedia,
  retryMedia,
  updateMediaSubject,
} from '../../src/lib/media-api';
import {
  filterMediaItems,
  isDocumentMedia,
  isMediaProcessing,
  type MediaFilterKey,
} from '../../src/lib/media-filters';
import { getSubject, listSubjects } from '../../src/lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';
import type { MediaItem, Subject } from '../../src/types/api';

export default function SubjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const subjectId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { apiBaseUrl, accessToken } = useAuth();
  const { t } = useI18n();
  const { setDestinationSubjectId } = useUploadQueue();

  const filterChips = useMemo<Array<{ key: MediaFilterKey; label: string }>>(
    () => [
      { key: 'all', label: t('media.filterAll') },
      { key: 'photos', label: t('media.filterPhotos') },
      { key: 'docs', label: t('media.filterDocs') },
      { key: 'processing', label: t('media.filterProcessing') },
      { key: 'failed', label: t('media.filterFailed') },
      { key: 'pending', label: t('media.filterPending') },
    ],
    [t],
  );

  const [subject, setSubject] = useState<Subject | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [filter, setFilter] = useState<MediaFilterKey>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState<MediaItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<MediaItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const tRef = useRef(t);
  tRef.current = t;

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
        setError(err instanceof Error ? err.message : tRef.current('subjects.loadFailed'));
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

  const photoItems = useMemo(
    () => filteredMedia.filter((item) => !isDocumentMedia(item)),
    [filteredMedia],
  );

  const docItems = useMemo(
    () => filteredMedia.filter((item) => isDocumentMedia(item)),
    [filteredMedia],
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
      setError(err instanceof Error ? err.message : t('media.moveFailed'));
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
      setError(err instanceof Error ? err.message : t('media.retryFailed'));
    } finally {
      setRetryingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMedia(deleteTarget.id);
      setMedia((prev) => prev.filter((entry) => entry.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('media.deleteItemFailed'));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const emptyFilterTitle = (() => {
    switch (filter) {
      case 'all':
        return t('media.noCapturesInSubject');
      case 'photos':
        return t('media.noFilterPhotos');
      case 'docs':
        return t('media.noFilterDocs');
      case 'processing':
        return t('media.noFilterProcessing');
      case 'failed':
        return t('media.noFilterFailed');
      case 'pending':
        return t('media.noFilterPending');
    }
  })();

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
        </Pressable>

        <View style={styles.topBarCopy}>
          <Text numberOfLines={1} style={styles.topBarTitle}>
            {subject?.name ?? t('subjects.subjectFallback')}
          </Text>
          <View style={styles.topBarMeta}>
            {subject?.semester ? (
              <Badge label={subject.semester} variant="neutral" />
            ) : null}
            <Text style={styles.monoCount}>
              {t('subjects.itemCount', { count: media.length })}
            </Text>
          </View>
        </View>

        {subject ? (
          <View style={styles.topBarActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('subjects.captureInto', { name: subject.name })}
              hitSlop={6}
              onPress={() => {
                setDestinationSubjectId(subject.id);
                setCaptureOpen(true);
              }}
              style={({ pressed }) => [styles.captureIconBtn, pressed && styles.captureIconBtnPressed]}
            >
              <Camera size={17} color={colors.primary} strokeWidth={1.75} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('subjects.editSubject')}
              hitSlop={6}
              onPress={() => setEditOpen(true)}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <Pencil size={17} color={colors.inkSecondary} strokeWidth={1.75} />
            </Pressable>
          </View>
        ) : null}
      </View>

      <View style={styles.filterStrip}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {filterChips.filter((chip) => {
            if (chip.key === 'all' || chip.key === 'photos' || chip.key === 'docs') return true;
            return filterMediaItems(media, chip.key).length > 0 || filter === chip.key;
          }).map((chip) => {
            const active = filter === chip.key;
            const count = filterMediaItems(media, chip.key).length;
            return (
              <Pressable
                key={chip.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setFilter(chip.key)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {chip.key === 'all' ? t('media.filterAllCount', { count }) : chip.label}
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
        <ScrollView
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
              tintColor={colors.primary}
            />
          }
        >
          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {filteredMedia.length === 0 ? (
            <EmptyState
              icon={
                filter === 'all' ? (
                  <UploadCloud size={22} color={colors.primary} strokeWidth={1.75} />
                ) : (
                  <FolderOpen size={22} color={colors.primary} strokeWidth={1.75} />
                )
              }
              title={emptyFilterTitle}
              description={
                filter === 'all'
                  ? t('media.noCapturesInSubjectBody')
                  : t('media.switchFilterHint')
              }
              actionLabel={filter === 'all' ? t('media.uploadMaterials') : t('media.showAll')}
              onAction={
                filter === 'all'
                  ? () => router.push('/upload')
                  : () => setFilter('all')
              }
            />
          ) : (
            <View style={styles.gallerySections}>
              {photoItems.length > 0 ? (
                <View style={styles.sectionBlock}>
                  {docItems.length > 0 ? (
                    <Text style={styles.sectionLabel}>
                      {t('media.photosCount', { count: photoItems.length })}
                    </Text>
                  ) : null}
                  <PhotoGrid
                    items={photoItems}
                    apiBaseUrl={apiBaseUrl}
                    accessToken={accessToken}
                    moveLabel={t('media.moveToSubject')}
                    onPress={setDetailTarget}
                    onMove={setMoveTarget}
                    onRetry={handleRetry}
                    onDelete={setDeleteTarget}
                  />
                </View>
              ) : null}

              {docItems.length > 0 ? (
                <View style={styles.sectionBlock}>
                  {photoItems.length > 0 ? (
                    <Text style={styles.sectionLabel}>
                      {t('media.documentsCount', { count: docItems.length })}
                    </Text>
                  ) : null}
                  <View style={styles.docsList}>
                    {docItems.map((item) => (
                      <MediaRowCard
                        key={item.id}
                        item={item}
                        apiBaseUrl={apiBaseUrl}
                        accessToken={accessToken}
                        moveLabel={t('media.move')}
                        retrying={retryingId === item.id}
                        onPress={setDetailTarget}
                        onMove={setMoveTarget}
                        onRetry={handleRetry}
                        onDelete={setDeleteTarget}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>
      )}

      <CaptureSheet
        visible={captureOpen}
        onClose={() => setCaptureOpen(false)}
      />

      <SubjectFormModal
        visible={editOpen}
        subject={subject}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => setSubject(updated)}
      />

      <SubjectPickerSheet
        visible={Boolean(moveTarget)}
        title={t('media.moveToSubject')}
        subtitle={
          moveTarget && isDocumentMedia(moveTarget) ? moveTarget.fileName : undefined
        }
        subjects={subjects}
        selectedSubjectId={moveTarget?.subjectId ?? null}
        allowNullOption
        nullOptionLabel={t('subjects.unsortedTitle')}
        nullOptionSubtitle={t('subjects.unsortedMoveOut')}
        onSelect={handleMove}
        onClose={() => setMoveTarget(null)}
      />

      <MediaDetailModal
        visible={Boolean(detailTarget)}
        media={detailTarget}
        moveLabel={t('media.moveToSubject')}
        onClose={() => setDetailTarget(null)}
        onRetry={handleRetry}
        onMove={setMoveTarget}
        onDelete={setDeleteTarget}
      />

      <ConfirmSheet
        visible={Boolean(deleteTarget)}
        title={
          deleteTarget && !isDocumentMedia(deleteTarget)
            ? t('media.deletePhoto')
            : t('media.deleteFile')
        }
        message={
          deleteTarget
            ? isDocumentMedia(deleteTarget)
              ? t('media.deleteFileConfirm', { name: deleteTarget.fileName })
              : t('media.deletePhotoConfirm')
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
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  captureIconBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  captureIconBtnPressed: {
    backgroundColor: '#d9e5ff',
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
    minWidth: 0,
    gap: 4,
  },
  topBarTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    color: colors.ink,
  },
  topBarMeta: {
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  monoCount: {
    flexShrink: 0,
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
  gallerySections: {
    gap: 18,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: colors.inkMuted,
    marginLeft: 2,
  },
  docsList: {
    gap: 10,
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
