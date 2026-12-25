import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  FileUp,
  Image as ImageIcon,
  Plus,
  RotateCw,
  Trash2,
  UploadCloud,
  WifiOff,
  X,
} from 'lucide-react-native';
import { MediaDetailModal } from '../src/components/MediaDetailModal';
import { MediaRowCard } from '../src/components/MediaRowCard';
import { SubjectFormModal } from '../src/components/SubjectFormModal';
import { SubjectPickerSheet } from '../src/components/SubjectPickerSheet';
import { Badge, type BadgeVariant, Button, Card, Input } from '../src/components/ui';
import { useAuth } from '../src/context/AuthContext';
import { useUploadQueue } from '../src/context/UploadQueueContext';
import { formatBytes } from '../src/lib/format-time';
import { deleteMedia, retryMedia, updateMediaSubject } from '../src/lib/media-api';
import { isMediaProcessing } from '../src/lib/media-filters';
import { pickDocumentAsset, pickGalleryPhotos } from '../src/lib/media-picker';
import { listSubjects } from '../src/lib/subjects-api';
import type { QueueItem, QueueItemStatus } from '../src/lib/upload-queue';
import { colors, fontFamilies, radii, spacing } from '../src/theme/tokens';
import type { MediaItem, Subject } from '../src/types/api';

const QUEUE_STATUS_BADGES: Record<
  QueueItemStatus,
  { label: string; variant: BadgeVariant }
> = {
  staged: { label: 'Staged', variant: 'neutral' },
  queued: { label: 'Queued', variant: 'warning' },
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
    destinationSubjectId,
    setDestinationSubjectId,
    caption,
    setCaption,
    instantUpload,
    setInstantUpload,
    rateLimitNotice,
    enqueuePhoto,
    uploadStagedItems,
    retryItem,
    dismissItem,
    clearAll,
    uploadDocumentOnline,
    refreshRecentUploads,
  } = useUploadQueue();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [pickingBusy, setPickingBusy] = useState<'photos' | 'doc' | null>(null);
  const [destPickerOpen, setDestPickerOpen] = useState(false);
  const [newSubjectOpen, setNewSubjectOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState<MediaItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<MediaItem | null>(null);
  const [retryingMediaId, setRetryingMediaId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const loadSubjects = useCallback(async () => {
    try {
      const list = await listSubjects();
      setSubjects(list);
    } catch {
      // Keep cached subject list if offline.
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

  const selectedSubject = subjects.find((s) => s.id === destinationSubjectId) ?? null;
  const stagedItems = items.filter((item) => item.status === 'staged');

  const handleChoosePhotos = async () => {
    setPickingBusy('photos');
    setErrorBanner(null);
    try {
      const picked = await pickGalleryPhotos();
      if (picked.canceled) return;
      for (const photo of picked.photos) {
        await enqueuePhoto({
          sourceUri: photo.uri,
          fileName: photo.fileName,
          mimeType: photo.mimeType,
          sizeBytes: photo.sizeBytes,
          subjectId: destinationSubjectId,
          caption: caption.trim() || null,
          staged: !instantUpload,
        });
      }
      if (picked.oversizedCount > 0) {
        setErrorBanner(
          `${picked.oversizedCount} photo(s) exceeded the 20 MB limit and were skipped.`,
        );
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to pick photos.');
    } finally {
      setPickingBusy(null);
    }
  };

  const handleUploadDocument = async () => {
    setPickingBusy('doc');
    setErrorBanner(null);
    try {
      const picked = await pickDocumentAsset();
      if (picked.canceled || !picked.document) return;
      await uploadDocumentOnline({
        uri: picked.document.uri,
        fileName: picked.document.fileName,
        mimeType: picked.document.mimeType,
        sourceType: picked.document.sourceType,
        sizeBytes: picked.document.sizeBytes,
        subjectId: destinationSubjectId,
        caption: caption.trim() || null,
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to upload document.',
      );
    } finally {
      setPickingBusy(null);
    }
  };

  const handleClearAll = () => {
    Alert.alert(
      'Clear upload queue',
      'Remove all items from your local upload queue? Unfinished local copies will be deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear all',
          style: 'destructive',
          onPress: () => {
            void clearAll();
          },
        },
      ],
    );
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

  const handleDeleteMedia = (media: MediaItem) => {
    Alert.alert('Delete upload', `Delete "${media.fileName}" permanently?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteMedia(media.id);
            await refreshRecentUploads();
          } catch (err) {
            setErrorBanner(
              err instanceof Error ? err.message : 'Unable to delete file.',
            );
          }
        },
      },
    ]);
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
                {item.fileName}
              </Text>
              <Badge label={statusBadge.label} variant={statusBadge.variant} dot />
            </View>
            <Text numberOfLines={1} style={styles.queueSub}>
              {subjectName} · {formatBytes(item.sizeBytes)}
            </Text>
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
              onPress={() => void dismissItem(item.id)}
              style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
            >
              <X size={16} color={colors.inkMuted} strokeWidth={1.75} />
            </Pressable>
          ) : null}
        </View>

        {item.status === 'staged' ||
        item.status === 'failed' ||
        item.status === 'quota_exceeded' ? (
          <View style={styles.queueActions}>
            {item.status === 'staged' ? (
              <Button
                label="Upload Now"
                size="sm"
                onPress={() => void uploadStagedItems([item.id])}
                icon={<UploadCloud size={14} color={colors.surface} strokeWidth={1.75} />}
              />
            ) : (
              <Button
                label="Retry"
                size="sm"
                variant="secondary"
                onPress={() => void retryItem(item.id)}
                icon={<RotateCw size={14} color={colors.ink} strokeWidth={1.75} />}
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
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
        </Pressable>
        <View style={styles.topBarCopy}>
          <Text style={styles.topBarTitle}>Capture & Upload</Text>
          <Text style={styles.topBarSub}>
            {isOnline ? 'Online · Auto-sync active' : 'Offline · Saving to device'}
          </Text>
        </View>
        <Button
          label="Camera"
          size="sm"
          onPress={() => router.push('/camera')}
          icon={<Camera size={15} color={colors.surface} strokeWidth={1.75} />}
        />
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
              You are offline. Photos stay safely stored on your device and upload automatically when reconnected. Document uploads require internet.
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

        <Card style={styles.controlsCard}>
          <View style={styles.destHeader}>
            <Text style={styles.fieldLabel}>Destination subject</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setNewSubjectOpen(true)}
              style={styles.inlineNewSubject}
            >
              <Plus size={14} color={colors.primary} strokeWidth={1.75} />
              <Text style={styles.inlineNewSubjectText}>New subject</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => setDestPickerOpen(true)}
            style={({ pressed }) => [styles.selectorBtn, pressed && styles.pressed]}
          >
            <Text style={styles.selectorText}>
              {selectedSubject ? selectedSubject.name : 'Auto-sort by AI (default)'}
            </Text>
            <ChevronDown size={18} color={colors.inkMuted} strokeWidth={1.75} />
          </Pressable>

          <Input
            label="Caption (optional)"
            placeholder="e.g. Week 4 Eigenvalues derivation"
            value={caption}
            onChangeText={setCaption}
            maxLength={500}
          />

          <View style={styles.toggleRow}>
            <View style={styles.toggleCopy}>
              <Text style={styles.toggleTitle}>Instant upload</Text>
              <Text style={styles.toggleSub}>
                {instantUpload
                  ? 'Photos upload immediately in background'
                  : 'Staging mode: review captures before uploading'}
              </Text>
            </View>
            <Switch
              value={instantUpload}
              onValueChange={setInstantUpload}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor={colors.surface}
            />
          </View>

          <View style={styles.captureBtnsRow}>
            <Button
              label="Take Photo"
              variant="secondary"
              onPress={() => router.push('/camera')}
              icon={<Camera size={15} color={colors.ink} strokeWidth={1.75} />}
              style={styles.halfBtn}
            />
            <Button
              label={pickingBusy === 'photos' ? 'Adding...' : 'Choose Photos'}
              variant="secondary"
              loading={pickingBusy === 'photos'}
              disabled={pickingBusy !== null}
              onPress={handleChoosePhotos}
              icon={<ImageIcon size={15} color={colors.ink} strokeWidth={1.75} />}
              style={styles.halfBtn}
            />
          </View>

          <Button
            label={
              pickingBusy === 'doc'
                ? 'Uploading document...'
                : 'Upload PDF / DOCX / PPTX'
            }
            variant="outline"
            fullWidth
            loading={pickingBusy === 'doc'}
            disabled={pickingBusy !== null}
            onPress={handleUploadDocument}
            icon={<FileUp size={15} color={colors.ink} strokeWidth={1.75} />}
          />
        </Card>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Photo Queue ({items.length})</Text>
            <View style={styles.sectionActions}>
              {stagedItems.length > 0 ? (
                <Button
                  label={`Upload (${stagedItems.length})`}
                  size="sm"
                  onPress={() => void uploadStagedItems()}
                />
              ) : null}
              {items.length > 0 ? (
                <Button
                  label="Clear all"
                  size="sm"
                  variant="ghost"
                  onPress={handleClearAll}
                />
              ) : null}
            </View>
          </View>

          {items.length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>
                No local captures queued. Photos taken offline stay safely on your device until uploaded.
              </Text>
            </Card>
          ) : (
            <View style={styles.listGap}>{items.map(renderQueueCard)}</View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Recent uploads ({recentUploads.length})
          </Text>
          {recentUploads.length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>
                Uploaded photos and documents will appear here with live OCR status.
              </Text>
            </Card>
          ) : (
            <View style={styles.listGap}>
              {recentUploads.map((item) => (
                <MediaRowCard
                  key={item.id}
                  item={item}
                  apiBaseUrl={apiBaseUrl}
                  accessToken={accessToken}
                  moveLabel="Subject"
                  retrying={retryingMediaId === item.id}
                  onPress={setDetailTarget}
                  onMove={setReassignTarget}
                  onRetry={handleRetryMedia}
                  onDelete={handleDeleteMedia}
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <SubjectPickerSheet
        visible={destPickerOpen}
        title="Upload destination"
        subjects={subjects}
        selectedSubjectId={destinationSubjectId}
        allowNullOption
        nullOptionLabel="Auto-sort by AI"
        nullOptionSubtitle="Classify automatically into matching subject"
        onSelect={setDestinationSubjectId}
        onClose={() => setDestPickerOpen(false)}
      />

      <SubjectFormModal
        visible={newSubjectOpen}
        onClose={() => setNewSubjectOpen(false)}
        onSaved={(created) => {
          setSubjects((prev) => [created, ...prev]);
          setDestinationSubjectId(created.id);
        }}
      />

      <SubjectPickerSheet
        visible={Boolean(reassignTarget)}
        title="Reassign subject"
        subtitle={reassignTarget?.fileName}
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
        onClose={() => setDetailTarget(null)}
        onRetry={handleRetryMedia}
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
    gap: 2,
  },
  topBarTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    color: colors.ink,
  },
  topBarSub: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    color: colors.inkMuted,
  },
  scrollContent: {
    padding: spacing.md,
    gap: spacing.md,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.border,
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
    borderRadius: radii.md,
    padding: 12,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.dangerInk,
  },
  controlsCard: {
    gap: spacing.md,
  },
  destHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.ink,
  },
  inlineNewSubject: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  inlineNewSubjectText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.primary,
  },
  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.inputResting,
  },
  selectorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    color: colors.ink,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  toggleSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  captureBtnsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  halfBtn: {
    flex: 1,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  sectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  emptyText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkMuted,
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
    borderWidth: 1,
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
  queueSub: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    color: colors.inkMuted,
  },
  queueError: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.danger,
  },
  dismissBtn: {
    width: 28,
    height: 28,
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
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.canvas,
  },
});
