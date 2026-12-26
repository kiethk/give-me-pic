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
  Plus,
  RotateCw,
  Trash2,
  UploadCloud,
  WifiOff,
  X,
} from 'lucide-react-native';
import { CaptureSheet } from '../src/components/CaptureSheet';
import { MediaDetailModal } from '../src/components/MediaDetailModal';
import { MediaRowCard } from '../src/components/MediaRowCard';
import { PhotoGrid } from '../src/components/PhotoGrid';
import { SubjectPickerSheet } from '../src/components/SubjectPickerSheet';
import {
  Badge,
  type BadgeVariant,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
} from '../src/components/ui';
import { useAuth } from '../src/context/AuthContext';
import { useUploadQueue } from '../src/context/UploadQueueContext';
import { formatBytes } from '../src/lib/format-time';
import { deleteMedia, retryMedia, updateMediaSubject } from '../src/lib/media-api';
import { isDocumentMedia, isMediaProcessing } from '../src/lib/media-filters';
import { listSubjects } from '../src/lib/subjects-api';
import type { QueueItem, QueueItemStatus } from '../src/lib/upload-queue';
import { colors, fontFamilies, radii, spacing } from '../src/theme/tokens';
import type { MediaItem, Subject } from '../src/types/api';

const QUEUE_STATUS_BADGES: Record<
  QueueItemStatus,
  { label: string; variant: BadgeVariant }
> = {
  staged: { label: 'Ready', variant: 'neutral' },
  queued: { label: 'Waiting', variant: 'warning' },
  uploading: { label: 'Uploading', variant: 'primary' },
  done: { label: 'Done', variant: 'success' },
  failed: { label: 'Failed', variant: 'danger' },
  quota_exceeded: { label: 'Quota Limit', variant: 'danger' },
};

export default function UploadQueueScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { apiBaseUrl, accessToken } = useAuth();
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

  const stagedItems = items.filter((item) => item.status === 'staged');

  const recentSlice = useMemo(() => recentUploads.slice(0, 24), [recentUploads]);
  const recentPhotos = useMemo(
    () => recentSlice.filter((item) => !isDocumentMedia(item)),
    [recentSlice],
  );
  const recentDocs = useMemo(
    () => recentSlice.filter((item) => isDocumentMedia(item)),
    [recentSlice],
  );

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
        err instanceof Error ? err.message : 'Unable to reassign subject.',
      );
    }
  };

  const handleRetryMedia = async (media: MediaItem) => {
    setRetryingMediaId(media.id);
    try {
      await retryMedia(media.id);
      await refreshRecentUploads();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to retry OCR.');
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
        err instanceof Error ? err.message : 'Unable to delete file.',
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const renderQueueCard = (item: QueueItem) => {
    const statusBadge = QUEUE_STATUS_BADGES[item.status];
    const subjectName =
      subjects.find((s) => s.id === item.subjectId)?.name ?? 'Auto-sort by AI';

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
              <Text style={styles.queueSub}>Photo capture</Text>
              <Text style={styles.queueSize}>{formatBytes(item.sizeBytes)}</Text>
            </View>
            {item.error ? (
              <Text numberOfLines={2} style={styles.queueError}>
                {item.error}
              </Text>
            ) : null}
          </View>
          {item.status !== 'uploading' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Dismiss ${item.fileName}`}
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
                label="Upload now"
                size="sm"
                onPress={() => void uploadStagedItems()}
                icon={<UploadCloud size={14} color={colors.surface} strokeWidth={1.75} />}
              />
            ) : (
              <Button
                label="Retry"
                size="sm"
                variant="secondary"
                onPress={() => void retryItem(item.id)}
                icon={<RotateCw size={14} color={colors.primary} strokeWidth={1.75} />}
              />
            )}
            <Button
              label="Remove"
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
          accessibilityLabel="Back"
          hitSlop={8}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
        </Pressable>
        <View style={styles.topBarCopy}>
          <Text style={styles.topBarTitle}>Uploads</Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isOnline ? colors.success : colors.warning },
              ]}
            />
            <Text style={styles.topBarSub}>
              {isOnline ? 'Auto-sync on' : 'Offline, saving on device'}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add notes"
          hitSlop={6}
          onPress={() => setCaptureOpen(true)}
          style={({ pressed }) => [styles.addPill, pressed && styles.addPillPressed]}
        >
          <Plus size={15} color={colors.surface} strokeWidth={2} />
          <Text style={styles.addPillText}>Add</Text>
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
            <Text style={styles.warningText}>
              You are offline. Photos stay safely on your device and sync automatically when reconnected.
            </Text>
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

        {items.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>In Queue ({items.length})</Text>
              <View style={styles.sectionActions}>
                {stagedItems.length > 0 ? (
                  <Button
                    label={`Upload (${stagedItems.length})`}
                    size="sm"
                    onPress={() => void uploadStagedItems()}
                  />
                ) : null}
                <Button
                  label="Clear all"
                  size="sm"
                  variant="ghost"
                  onPress={() => setClearQueueOpen(true)}
                />
              </View>
            </View>
            <View style={styles.listGap}>{items.map(renderQueueCard)}</View>
          </View>
        ) : null}

        {recentUploads.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Recent Uploads ({recentUploads.length})
            </Text>
            {recentPhotos.length > 0 ? (
              <PhotoGrid
                items={recentPhotos}
                apiBaseUrl={apiBaseUrl}
                accessToken={accessToken}
                moveLabel="Move to subject"
                onPress={setDetailTarget}
                onMove={setReassignTarget}
                onRetry={handleRetryMedia}
                onDelete={setDeleteTarget}
              />
            ) : null}
            {recentDocs.length > 0 ? (
              <View style={styles.listGap}>
                {recentDocs.map((media) => (
                  <MediaRowCard
                    key={media.id}
                    item={media}
                    apiBaseUrl={apiBaseUrl}
                    accessToken={accessToken}
                    moveLabel="Move to subject"
                    retrying={retryingMediaId === media.id}
                    onPress={setDetailTarget}
                    onMove={setReassignTarget}
                    onRetry={handleRetryMedia}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<UploadCloud size={22} color={colors.primary} strokeWidth={1.75} />}
            title="No uploads yet"
            description="Snap whiteboards or pick lecture slides to start building your study library."
            actionLabel="Add Notes"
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
        title="Move to subject"
        subtitle={
          reassignTarget && isDocumentMedia(reassignTarget)
            ? reassignTarget.fileName
            : undefined
        }
        subjects={subjects}
        selectedSubjectId={reassignTarget?.subjectId ?? null}
        allowNullOption
        nullOptionLabel="Unsorted Inbox"
        nullOptionSubtitle="Leave unassigned"
        onSelect={handleReassignMedia}
        onClose={() => setReassignTarget(null)}
      />

      <MediaDetailModal
        visible={Boolean(detailTarget)}
        media={detailTarget}
        moveLabel="Move to subject"
        onClose={() => setDetailTarget(null)}
        onRetry={handleRetryMedia}
        onMove={setReassignTarget}
        onDelete={setDeleteTarget}
      />

      <ConfirmSheet
        visible={clearQueueOpen}
        title="Clear upload queue"
        message="Remove all items waiting in your local queue?"
        confirmLabel="Clear all"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleConfirmClearAll}
        onClose={() => setClearQueueOpen(false)}
      />

      <ConfirmSheet
        visible={Boolean(deleteTarget)}
        title={deleteTarget && !isDocumentMedia(deleteTarget) ? 'Delete photo' : 'Delete file'}
        message={
          deleteTarget
            ? isDocumentMedia(deleteTarget)
              ? `Delete "${deleteTarget.fileName}" permanently?`
              : 'Delete this photo permanently?'
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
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
});
