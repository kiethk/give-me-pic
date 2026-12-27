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
import { useRouter } from 'expo-router';
import { ArrowLeft, Inbox, Plus } from 'lucide-react-native';
import { MediaDetailModal } from '../src/components/MediaDetailModal';
import { MediaRowCard } from '../src/components/MediaRowCard';
import { PhotoGrid } from '../src/components/PhotoGrid';
import { SubjectPickerSheet } from '../src/components/SubjectPickerSheet';
import { Button, Card, ConfirmSheet, EmptyState, Input } from '../src/components/ui';
import { useAuth } from '../src/context/AuthContext';
import { useI18n } from '../src/context/I18nContext';
import {
  deleteMedia,
  listUnassignedMedia,
  retryMedia,
  updateMediaSubject,
} from '../src/lib/media-api';
import { isDocumentMedia, isMediaProcessing } from '../src/lib/media-filters';
import { createSubject, listSubjects } from '../src/lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../src/theme/tokens';
import type { MediaItem, Subject } from '../src/types/api';

export default function UnsortedInboxScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { apiBaseUrl, accessToken } = useAuth();
  const { t } = useI18n();

  const [items, setItems] = useState<MediaItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [quickName, setQuickName] = useState('');
  const [creatingSubject, setCreatingSubject] = useState(false);

  const [reassignTarget, setReassignTarget] = useState<MediaItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<MediaItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const tRef = useRef(t);
  tRef.current = t;

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const [unassigned, subjectList] = await Promise.all([
        listUnassignedMedia(),
        listSubjects(),
      ]);
      setItems(unassigned);
      setSubjects(subjectList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : tRef.current('subjects.unsortedLoadFailed'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const hasProcessing = items.some(isMediaProcessing);
  useEffect(() => {
    if (!hasProcessing) return;
    const timer = setInterval(() => {
      void listUnassignedMedia()
        .then((fresh) => {
          setItems(fresh);
          setDetailTarget((current) =>
            current ? fresh.find((item) => item.id === current.id) ?? current : null,
          );
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [hasProcessing]);

  const handleQuickCreateSubject = async () => {
    const trimmed = quickName.trim();
    if (!trimmed) return;
    setCreatingSubject(true);
    setError(null);
    try {
      const created = await createSubject({ name: trimmed });
      setSubjects((prev) => [created, ...prev]);
      setQuickName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('subjects.createFailed'));
    } finally {
      setCreatingSubject(false);
    }
  };

  const handleAssignSubject = async (subjectId: string | null) => {
    if (!reassignTarget || !subjectId) return;
    const targetId = reassignTarget.id;
    try {
      await updateMediaSubject(targetId, subjectId);
      setItems((prev) => prev.filter((item) => item.id !== targetId));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('subjects.assignFailed'));
    }
  };

  const handleRetry = async (media: MediaItem) => {
    setRetryingId(media.id);
    try {
      await retryMedia(media.id);
      setItems((prev) =>
        prev.map((item) =>
          item.id === media.id
            ? { ...item, ocrStatus: 'pending', ocrError: null, embeddingError: null }
            : item,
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
      setItems((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('media.deleteItemFailed'));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const photoItems = useMemo(
    () => items.filter((item) => !isDocumentMedia(item)),
    [items],
  );
  const docItems = useMemo(
    () => items.filter((item) => isDocumentMedia(item)),
    [items],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
        </Pressable>
        <View style={styles.topBarCopy}>
          <Text style={styles.topBarTitle}>{t('subjects.unsortedTitle')}</Text>
          <Text style={styles.topBarSub}>
            {t('subjects.unsortedCount', { count: items.length })}
          </Text>
        </View>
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
          {items.length > 0 || error ? (
            <View style={styles.headerSection}>
              {items.length > 0 ? (
                <Card style={styles.quickCreateCard}>
                  <Text style={styles.quickLabel}>{t('subjects.quickCreateSubject')}</Text>
                  <View style={styles.quickRow}>
                    <Input
                      placeholder={t('subjects.namePlaceholder')}
                      value={quickName}
                      onChangeText={setQuickName}
                      containerStyle={styles.quickInput}
                      returnKeyType="done"
                      onSubmitEditing={handleQuickCreateSubject}
                    />
                    <Button
                      label={t('common.create')}
                      loading={creatingSubject}
                      disabled={!quickName.trim()}
                      onPress={handleQuickCreateSubject}
                      icon={<Plus size={15} color={colors.surface} strokeWidth={1.75} />}
                    />
                  </View>
                </Card>
              ) : null}

              {error ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {items.length === 0 ? (
            <EmptyState
              icon={<Inbox size={22} color={colors.primary} strokeWidth={1.75} />}
              title={t('media.emptyUnsortedTitle')}
              description={t('subjects.unsortedEmptyBody')}
              actionLabel={t('subjects.backToSubjects')}
              onAction={() => router.back()}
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
                    moveLabel={t('subjects.assignToSubject')}
                    onPress={setDetailTarget}
                    onMove={setReassignTarget}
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
                        moveLabel={t('subjects.assign')}
                        retrying={retryingId === item.id}
                        onPress={setDetailTarget}
                        onMove={setReassignTarget}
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

      <SubjectPickerSheet
        visible={Boolean(reassignTarget)}
        title={t('subjects.assignToSubject')}
        subtitle={
          reassignTarget && isDocumentMedia(reassignTarget)
            ? reassignTarget.fileName
            : undefined
        }
        subjects={subjects}
        selectedSubjectId={null}
        allowNullOption={false}
        onSelect={handleAssignSubject}
        onClose={() => setReassignTarget(null)}
      />

      <MediaDetailModal
        visible={Boolean(detailTarget)}
        media={detailTarget}
        moveLabel={t('subjects.assignToSubject')}
        onClose={() => setDetailTarget(null)}
        onRetry={handleRetry}
        onMove={setReassignTarget}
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
  backBtn: {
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
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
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
  headerSection: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  quickCreateCard: {
    padding: 14,
    gap: spacing.sm,
  },
  quickLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  quickInput: {
    flex: 1,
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
  separator: {
    height: 12,
  },
});
