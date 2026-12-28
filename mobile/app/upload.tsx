import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  FileText,
  FolderInput,
  Plus,
  RotateCw,
  Trash2,
  UploadCloud,
  WifiOff,
  X,
} from 'lucide-react-native';
import { CaptureSheet } from '../src/components/CaptureSheet';
import { MediaDetailModal } from '../src/components/MediaDetailModal';
import { SubjectPickerSheet } from '../src/components/SubjectPickerSheet';
import {
  AuthenticatedImage,
  Badge,
  type BadgeVariant,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
} from '../src/components/ui';
import { useAuth } from '../src/context/AuthContext';
import { useI18n } from '../src/context/I18nContext';
import { useUploadQueue } from '../src/context/UploadQueueContext';
import { apiClient } from '../src/lib/api-client';
import { getAuthImageHeaders } from '../src/lib/auth-headers';
import { formatBytes } from '../src/lib/format-time';
import type { TranslateFn } from '../src/lib/i18n';
import { formatRelativeTimeLocalized } from '../src/lib/i18n-format';
import { deleteMedia, retryMedia, updateMediaSubject } from '../src/lib/media-api';
import {
  getMediaStatusBadge,
  isDocumentMedia,
  isMediaProcessing,
  type MediaStatusBadge,
} from '../src/lib/media-filters';
import { listSubjects } from '../src/lib/subjects-api';
import type { QueueItem, QueueItemStatus } from '../src/lib/upload-queue';
import { colors, fontFamilies, radii, spacing } from '../src/theme/tokens';
import type { MediaItem, Subject } from '../src/types/api';

function localizeQueueError(rawError: string, t: TranslateFn): string {
  if (rawError === 'Upload was interrupted. Tap Retry to resume.') {
    return t('upload.interruptedError');
  }
  if (rawError === 'Upload failed. Tap Retry.') {
    return t('upload.failedTapRetry');
  }
  const rateMatch = /^Rate limited — retrying after (\d+)s$/.exec(rawError);
  if (rateMatch) {
    return t('upload.rateLimitedItemError', { seconds: Number(rateMatch[1]) });
  }
  return rawError;
}

function getRecentBadgeLabel(
  label: MediaStatusBadge['label'],
  t: TranslateFn,
): string {
  switch (label) {
    case 'Failed':
      return t('media.statusFailed');
    case 'Processing':
      return t('media.statusProcessing');
    case 'Pending':
      return t('media.statusPending');
  }
}

interface RecentMediaRowProps {
  item: MediaItem;
  subject: Subject | undefined;
  apiBaseUrl: string | null;
  accessToken: string | null;
  retrying: boolean;
  onPress: (item: MediaItem) => void;
  onMove: (item: MediaItem) => void;
  onRetry: (item: MediaItem) => void;
}

function RecentMediaRow({
  item,
  subject,
  apiBaseUrl,
  accessToken,
  retrying,
  onPress,
  onMove,
  onRetry,
}: RecentMediaRowProps) {
  const { t, bcp47 } = useI18n();
  const isDoc = isDocumentMedia(item);
  const badge = getMediaStatusBadge(item.ocrStatus, item.embeddingStatus);
  const resolvedImageUri = !isDoc && item.url ? apiClient.resolveUrl(item.url) : null;
  const imageHeaders = resolvedImageUri
    ? getAuthImageHeaders(resolvedImageUri, apiBaseUrl, accessToken)
    : undefined;

  const isSorting =
    !subject &&
    (isMediaProcessing(item) ||
      item.classificationStatus?.toLowerCase() === 'pending');

  const destinationLabel = subject
    ? subject.name
    : isSorting
      ? t('upload.aiSortingPending')
      : t('subjects.unsortedTitle');

  const detailText = isDoc
    ? item.fileName
    : item.caption?.trim() || t('upload.photoCapture');

  const relativeTime = formatRelativeTimeLocalized(item.createdAt, t, bcp47);

  return (
    <Card noPadding style={styles.recentCard}>
      <View style={styles.recentRowContainer}>
        <Pressable
          accessibilityRole="button"
          android_ripple={{ color: 'rgba(0, 80, 203, 0.06)' }}
          onPress={() => onPress(item)}
          style={({ pressed }) => [styles.recentMainPressable, pressed && styles.pressed]}
        >
          {isDoc || !resolvedImageUri ? (
            <View style={styles.recentDocThumb}>
              <FileText size={18} color={colors.primary} strokeWidth={1.75} />
              <Text style={styles.recentDocExt}>
                {(item.sourceType ?? 'doc').toUpperCase()}
              </Text>
            </View>
          ) : (
            <AuthenticatedImage
              uri={resolvedImageUri}
              headers={imageHeaders}
              style={styles.recentThumb}
              resizeMode="cover"
            />
          )}

          <View style={styles.recentMeta}>
            <View style={styles.recentTopLine}>
              <View style={styles.recentDestinationRow}>
                {subject ? (
                  <View
                    style={[
                      styles.subjectDot,
                      { backgroundColor: subject.colorHex || colors.primary },
                    ]}
                  />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={[
                    styles.recentSubjectName,
                    !subject && styles.recentSubjectMuted,
                  ]}
                >
                  {destinationLabel}
                </Text>
              </View>
              {badge ? (
                <Badge
                  label={getRecentBadgeLabel(badge.label, t)}
                  variant={badge.variant}
                  dot
                />
              ) : null}
            </View>

            <View style={styles.recentBottomLine}>
              <Text numberOfLines={1} style={styles.recentDetail}>
                {detailText}
              </Text>
              {relativeTime ? (
                <Text style={styles.recentTime}>{relativeTime}</Text>
              ) : null}
            </View>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('upload.moveSubjectAria')}
          hitSlop={8}
          onPress={() => onMove(item)}
          style={({ pressed }) => [styles.moveBtn, pressed && styles.pressed]}
        >
          <FolderInput size={17} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>
      </View>

      {badge?.label === 'Failed' ? (
        <View style={styles.recentErrorStrip}>
          {item.ocrError || item.embeddingError ? (
            <Text numberOfLines={2} style={styles.queueError}>
              {item.ocrError || item.embeddingError}
            </Text>
          ) : null}
          <Button
            label={t('media.retryProcessing')}
            size="sm"
            variant="secondary"
            loading={retrying}
            onPress={() => onRetry(item)}
            icon={<RotateCw size={14} color={colors.primary} strokeWidth={1.75} />}
          />
        </View>
      ) : null}
    </Card>
  );
}

export default function UploadQueueScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { apiBaseUrl, accessToken } = useAuth();
  const { t } = useI18n();

  const queueStatusBadges = useMemo<
    Record<QueueItemStatus, { label: string; variant: BadgeVariant }>
  >(
    () => ({
      staged: { label: t('upload.statusStaged'), variant: 'neutral' },
      queued: { label: t('upload.statusQueued'), variant: 'warning' },
      uploading: { label: t('upload.statusUploading'), variant: 'primary' },
      done: { label: t('upload.statusDone'), variant: 'success' },
      failed: { label: t('upload.statusFailed'), variant: 'danger' },
      quota_exceeded: { label: t('upload.statusQuotaExceeded'), variant: 'danger' },
    }),
    [t],
  );
  const {
    items,
    recentUploads,
    isOnline,
    rateLimitNotice,
    uploadStagedItems,
    retryItem,
    dismissItem,
    clearAll,
    refreshRecentUploads,
  } = useUploadQueue();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState<MediaItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<MediaItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [clearQueueOpen, setClearQueueOpen] = useState(false);
  const [retryingMediaId, setRetryingMediaId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const loadSubjects = useCallback(async () => {
    try {
      const list = await listSubjects();
      setSubjects(list);
    } catch {
      // Keep cached list if offline.
    }
  }, []);

  useEffect(() => {
    void loadSubjects();
    void refreshRecentUploads();
  }, [loadSubjects, refreshRecentUploads]);

  const hasProcessingRecent = recentUploads.some(isMediaProcessing);
  useEffect(() => {
    if (!hasProcessingRecent) return;
    const timer = setInterval(() => {
      void refreshRecentUploads();
    }, 3000);
    return () => clearInterval(timer);
  }, [hasProcessingRecent, refreshRecentUploads]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadSubjects(), refreshRecentUploads()]);
    setRefreshing(false);
  };

  const subjectMap = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  );

  // Exclude completed queue records so finished uploads do not appear twice
  // (once as blank-thumbnail "Done" queue cards and again in Recent).
  const activeQueueItems = useMemo(
    () => items.filter((item) => item.status !== 'done'),
    [items],
  );
  const stagedItems = useMemo(
    () => activeQueueItems.filter((item) => item.status === 'staged'),
    [activeQueueItems],
  );
  const failedQueueCount = useMemo(
    () =>
      activeQueueItems.filter(
        (item) => item.status === 'failed' || item.status === 'quota_exceeded',
      ).length,
    [activeQueueItems],
  );
  const syncingQueueCount = useMemo(
    () =>
      activeQueueItems.filter(
        (item) => item.status === 'queued' || item.status === 'uploading',
      ).length,
    [activeQueueItems],
  );

  const { statusDotColor, statusSubtitle } = useMemo(() => {
    if (!isOnline) {
      return {
        statusDotColor: colors.warning,
        statusSubtitle:
          activeQueueItems.length > 0
            ? t('upload.statusSubOfflineWaiting', { count: activeQueueItems.length })
            : t('upload.offlineSaving'),
      };
    }
    if (failedQueueCount > 0) {
      return {
        statusDotColor: colors.danger,
        statusSubtitle: t('upload.statusSubFailed', { count: failedQueueCount }),
      };
    }
    if (syncingQueueCount > 0) {
      return {
        statusDotColor: colors.primary,
        statusSubtitle: t('upload.statusSubSyncing', { count: syncingQueueCount }),
      };
    }
    return {
      statusDotColor: colors.success,
      statusSubtitle: t('upload.statusSubAllSynced'),
    };
  }, [activeQueueItems.length, failedQueueCount, isOnline, syncingQueueCount, t]);

  const recentSlice = useMemo(() => recentUploads.slice(0, 24), [recentUploads]);

  const handleConfirmClearAll = async () => {
    await clearAll();
    setClearQueueOpen(false);
  };

  const handleReassignMedia = async (subjectId: string | null) => {
    if (!reassignTarget) return;
    try {
      await updateMediaSubject(reassignTarget.id, subjectId);
      await refreshRecentUploads();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : t('upload.reassignFailed'),
      );
    }
  };

  const handleRetryMedia = async (media: MediaItem) => {
    setRetryingMediaId(media.id);
    try {
      await retryMedia(media.id);
      await refreshRecentUploads();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : t('upload.retryOcrFailed'));
    } finally {
      setRetryingMediaId(null);
    }
  };

  const handleConfirmDeleteMedia = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMedia(deleteTarget.id);
      await refreshRecentUploads();
      setDeleteTarget(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : t('media.deleteItemFailed'),
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const renderQueueCard = (item: QueueItem) => {
    const statusBadge = queueStatusBadges[item.status];
    const subjectName =
      (item.subjectId ? subjectMap.get(item.subjectId)?.name : undefined) ??
      t('subjects.autoSortByAi');

    return (
      <Card key={item.id} noPadding style={styles.queueCard}>
        <View style={styles.queueRow}>
          <Image source={{ uri: item.localUri }} style={styles.queueThumb} />
          <View style={styles.queueMeta}>
            <View style={styles.queueTopLine}>
              <Text numberOfLines={1} style={styles.queueFileName}>
                {subjectName}
              </Text>
              <Badge label={statusBadge.label} variant={statusBadge.variant} dot />
            </View>
            <View style={styles.queueSubRow}>
              <Text style={styles.queueSub}>{t('upload.photoCapture')}</Text>
              <Text style={styles.queueSize}>{formatBytes(item.sizeBytes)}</Text>
            </View>
            {item.error ? (
              <Text numberOfLines={2} style={styles.queueError}>
                {localizeQueueError(item.error, t)}
              </Text>
            ) : null}
          </View>
          {item.status !== 'uploading' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('upload.dismissItemAria', { name: item.fileName })}
              hitSlop={8}
              onPress={() => void dismissItem(item.id)}
              style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
            >
              <X size={16} color={colors.inkMuted} strokeWidth={1.75} />
            </Pressable>
          ) : null}
        </View>

        {item.status === 'failed' ||
        item.status === 'quota_exceeded' ||
        item.status === 'staged' ? (
          <View style={styles.queueActions}>
            {item.status === 'staged' ? (
              <Button
                label={t('upload.uploadNow')}
                size="sm"
                onPress={() => void uploadStagedItems()}
                icon={<UploadCloud size={14} color={colors.surface} strokeWidth={1.75} />}
              />
            ) : (
              <Button
                label={t('common.retry')}
                size="sm"
                variant="secondary"
                onPress={() => void retryItem(item.id)}
                icon={<RotateCw size={14} color={colors.primary} strokeWidth={1.75} />}
              />
            )}
            <Button
              label={t('common.remove')}
              size="sm"
              variant="ghost"
              onPress={() => void dismissItem(item.id)}
              icon={<Trash2 size={14} color={colors.danger} strokeWidth={1.75} />}
            />
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          hitSlop={8}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
        </Pressable>
        <View style={styles.topBarCopy}>
          <Text style={styles.topBarTitle}>{t('upload.uploadsTitle')}</Text>
          <View style={styles.statusRow}>
            <View
              style={[styles.statusDot, { backgroundColor: statusDotColor }]}
            />
            <Text numberOfLines={1} style={styles.topBarSub}>
              {statusSubtitle}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('upload.addNotes')}
          hitSlop={6}
          onPress={() => setCaptureOpen(true)}
          style={({ pressed }) => [styles.addPill, pressed && styles.addPillPressed]}
        >
          <Plus size={15} color={colors.surface} strokeWidth={2} />
          <Text style={styles.addPillText}>{t('upload.addNotesShort')}</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
          />
        }
      >
        {!isOnline ? (
          <View style={styles.warningBanner}>
            <WifiOff size={18} color={colors.warning} strokeWidth={1.75} />
            <Text style={styles.warningText}>{t('upload.offlineDetail')}</Text>
          </View>
        ) : null}

        {rateLimitNotice ? (
          <View style={styles.warningBanner}>
            <Text style={styles.warningText}>{rateLimitNotice}</Text>
          </View>
        ) : null}

        {errorBanner ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorBanner}</Text>
          </View>
        ) : null}

        {activeQueueItems.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                {t('upload.pendingQueueCount', { count: activeQueueItems.length })}
              </Text>
              <View style={styles.sectionActions}>
                {stagedItems.length > 0 ? (
                  <Button
                    label={t('upload.uploadCount', { count: stagedItems.length })}
                    size="sm"
                    onPress={() => void uploadStagedItems()}
                  />
                ) : null}
                <Button
                  label={t('upload.clearQueueShort')}
                  size="sm"
                  variant="ghost"
                  onPress={() => setClearQueueOpen(true)}
                />
              </View>
            </View>
            <View style={styles.listGap}>{activeQueueItems.map(renderQueueCard)}</View>
          </View>
        ) : null}

        {recentSlice.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {t('upload.recentSectionCount', { count: recentUploads.length })}
            </Text>
            <View style={styles.listGap}>
              {recentSlice.map((media) => (
                <RecentMediaRow
                  key={media.id}
                  item={media}
                  subject={media.subjectId ? subjectMap.get(media.subjectId) : undefined}
                  apiBaseUrl={apiBaseUrl}
                  accessToken={accessToken}
                  retrying={retryingMediaId === media.id}
                  onPress={setDetailTarget}
                  onMove={setReassignTarget}
                  onRetry={handleRetryMedia}
                />
              ))}
            </View>
          </View>
        ) : activeQueueItems.length === 0 ? (
          <EmptyState
            icon={<UploadCloud size={22} color={colors.primary} strokeWidth={1.75} />}
            title={t('upload.noUploadsTitle')}
            description={t('upload.noUploadsBody')}
            actionLabel={t('upload.addNotes')}
            onAction={() => setCaptureOpen(true)}
          />
        ) : null}
      </ScrollView>

      <CaptureSheet
        visible={captureOpen}
        onClose={() => setCaptureOpen(false)}
        hideQueueLink
      />

      <SubjectPickerSheet
        visible={Boolean(reassignTarget)}
        title={t('media.moveToSubject')}
        subtitle={
          reassignTarget && isDocumentMedia(reassignTarget)
            ? reassignTarget.fileName
            : undefined
        }
        subjects={subjects}
        selectedSubjectId={reassignTarget?.subjectId ?? null}
        allowNullOption
        nullOptionLabel={t('subjects.unsortedTitle')}
        nullOptionSubtitle={t('subjects.unsortedLeaveUnassigned')}
        onSelect={handleReassignMedia}
        onClose={() => setReassignTarget(null)}
      />

      <MediaDetailModal
        visible={Boolean(detailTarget)}
        media={detailTarget}
        moveLabel={t('media.moveToSubject')}
        onClose={() => setDetailTarget(null)}
        onRetry={handleRetryMedia}
        onMove={setReassignTarget}
        onDelete={setDeleteTarget}
      />

      <ConfirmSheet
        visible={clearQueueOpen}
        title={t('upload.clearQueueTitle')}
        message={t('upload.clearQueueBody')}
        confirmLabel={t('upload.clearAll')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={handleConfirmClearAll}
        onClose={() => setClearQueueOpen(false)}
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
        onConfirm={handleConfirmDeleteMedia}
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  pressed: {
    backgroundColor: colors.surfaceHover,
  },
  topBarCopy: {
    flex: 1,
    gap: 2,
  },
  topBarTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    color: colors.ink,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: radii.full,
  },
  topBarSub: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.inkMuted,
  },
  addPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    minHeight: 36,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  addPillPressed: {
    backgroundColor: colors.primaryHover,
  },
  addPillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.surface,
  },
  scrollContent: {
    padding: spacing.md,
    gap: 18,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: radii.lg,
    padding: 12,
  },
  warningText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.warning,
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
  section: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: colors.inkMuted,
    marginLeft: 2,
  },
  sectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  listGap: {
    gap: 10,
  },
  queueCard: {
    overflow: 'hidden',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  queueThumb: {
    width: 56,
    height: 56,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  queueMeta: {
    flex: 1,
    gap: 4,
  },
  queueTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  queueFileName: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  queueSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  queueSub: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkSecondary,
  },
  queueSize: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  queueError: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.danger,
  },
  dismissBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.canvas,
  },
  recentCard: {
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  recentRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recentMainPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 6,
  },
  recentThumb: {
    width: 52,
    height: 52,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  recentDocThumb: {
    width: 52,
    height: 52,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  recentDocExt: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 9,
    color: colors.primary,
  },
  recentMeta: {
    flex: 1,
    gap: 4,
  },
  recentTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  recentDestinationRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subjectDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  recentSubjectName: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  recentSubjectMuted: {
    color: colors.inkSecondary,
    fontFamily: fontFamilies.medium,
  },
  recentBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  recentDetail: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  recentTime: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  moveBtn: {
    width: 40,
    height: 40,
    marginRight: 6,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentErrorStrip: {
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 4,
    alignItems: 'flex-start',
  },
});