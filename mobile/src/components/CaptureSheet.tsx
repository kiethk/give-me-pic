import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileUp,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Sparkles,
} from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { useUploadQueue } from '../context/UploadQueueContext';
import { QuotaExceededError } from '../lib/api-client';
import { localizeClientMediaError } from '../lib/i18n-errors';
import { pickDocumentAsset, pickGalleryPhotos } from '../lib/media-picker';
import { createSubject, listSubjects } from '../lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { Subject } from '../types/api';
import { Badge, BottomSheet, Button, Input } from './ui';

export interface CaptureSheetProps {
  visible: boolean;
  onClose: () => void;
  hideQueueLink?: boolean;
}

type SheetStep = 'actions' | 'subjects' | 'new-subject';

export function CaptureSheet({
  visible,
  onClose,
  hideQueueLink = false,
}: CaptureSheetProps) {
  const router = useRouter();
  const { t } = useI18n();
  const {
    items,
    destinationSubjectId,
    setDestinationSubjectId,
    enqueuePhoto,
    uploadDocumentOnline,
  } = useUploadQueue();

  const [step, setStep] = useState<SheetStep>('actions');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [busyAction, setBusyAction] = useState<'gallery' | 'doc' | null>(null);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [creatingSubject, setCreatingSubject] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setStep('actions');
      setNewSubjectName('');
      setNotice(null);
      return;
    }
    let active = true;
    void listSubjects()
      .then((list) => {
        if (active) setSubjects(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visible]);

  const selectedSubject =
    subjects.find((s) => s.id === destinationSubjectId) ?? null;

  const pendingCount = items.filter(
    (item) =>
      item.status === 'queued' ||
      item.status === 'uploading' ||
      item.status === 'staged' ||
      item.status === 'failed',
  ).length;

  const tapFeedback = () => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  };

  const handleTakePhoto = () => {
    tapFeedback();
    onClose();
    router.push('/camera');
  };

  const handleChoosePhotos = async () => {
    tapFeedback();
    setNotice(null);
    setBusyAction('gallery');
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
          caption: null,
          staged: false,
        });
      }

      if (picked.photos.length > 0) {
        onClose();
        router.push('/upload');
        return;
      }

      if (picked.oversizedCount > 0) {
        setNotice(
          t('upload.oversizedPhotosSkipped', { count: picked.oversizedCount }),
        );
      }
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        onClose();
        return;
      }
      setNotice(localizeClientMediaError(err, t, 'upload.choosePhotosFailed'));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickDocument = async () => {
    tapFeedback();
    setNotice(null);
    setBusyAction('doc');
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
        caption: null,
      });

      onClose();
      router.push('/upload');
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        onClose();
        return;
      }
      setNotice(localizeClientMediaError(err, t, 'upload.uploadDocFailed'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateQuickSubject = async () => {
    const trimmed = newSubjectName.trim();
    if (!trimmed) return;
    setNotice(null);
    setCreatingSubject(true);
    try {
      const created = await createSubject({ name: trimmed });
      setSubjects((prev) => [created, ...prev]);
      setDestinationSubjectId(created.id);
      setNewSubjectName('');
      setStep('actions');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t('subjects.createFailed'));
    } finally {
      setCreatingSubject(false);
    }
  };

  const handleOpenUploads = () => {
    onClose();
    router.push('/upload');
  };

  const sheetTitle =
    step === 'subjects'
      ? t('subjects.saveTo')
      : step === 'new-subject'
        ? t('subjects.newSubject')
        : t('upload.addNotes');

  return (
    <BottomSheet visible={visible} onClose={onClose} title={sheetTitle}>
      {notice ? (
        <View style={styles.noticeBanner}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {step === 'actions' ? (
        <View style={styles.body}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('subjects.changeDestination')}
            onPress={() => setStep('subjects')}
            style={({ pressed }) => [styles.destBar, pressed && styles.pressedSoft]}
          >
            <View style={styles.destLeft}>
              {selectedSubject ? (
                <FolderOpen size={16} color={colors.primary} strokeWidth={1.75} />
              ) : (
                <Sparkles size={16} color={colors.primary} strokeWidth={1.75} />
              )}
              <Text style={styles.destLabel}>{t('subjects.saveTo')}</Text>
            </View>
            <View style={styles.destRight}>
              <Text numberOfLines={1} style={styles.destValue}>
                {selectedSubject ? selectedSubject.name : t('subjects.autoSortByAi')}
              </Text>
              <ChevronDown size={16} color={colors.inkMuted} strokeWidth={1.75} />
            </View>
          </Pressable>

          <View style={styles.tileRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('upload.takePhoto')}
              disabled={busyAction !== null}
              android_ripple={{ color: 'rgba(255, 255, 255, 0.2)' }}
              onPress={handleTakePhoto}
              style={({ pressed }) => [
                styles.tile,
                styles.tilePrimary,
                pressed && styles.tilePrimaryPressed,
                busyAction !== null && styles.disabled,
              ]}
            >
              <Camera size={24} color={colors.surface} strokeWidth={1.75} />
              <Text style={styles.tilePrimaryLabel}>{t('upload.camera')}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('upload.pickPhotos')}
              disabled={busyAction !== null}
              android_ripple={{ color: 'rgba(0, 80, 203, 0.1)' }}
              onPress={() => void handleChoosePhotos()}
              style={({ pressed }) => [
                styles.tile,
                styles.tileSecondary,
                pressed && styles.tileSecondaryPressed,
                busyAction !== null && styles.disabled,
              ]}
            >
              <ImageIcon size={24} color={colors.primary} strokeWidth={1.75} />
              <Text style={styles.tileSecondaryLabel}>
                {busyAction === 'gallery' ? t('upload.adding') : t('upload.photos')}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('upload.uploadFilesAria')}
              disabled={busyAction !== null}
              android_ripple={{ color: 'rgba(0, 80, 203, 0.1)' }}
              onPress={() => void handlePickDocument()}
              style={({ pressed }) => [
                styles.tile,
                styles.tileSecondary,
                pressed && styles.tileSecondaryPressed,
                busyAction !== null && styles.disabled,
              ]}
            >
              <FileUp size={24} color={colors.primary} strokeWidth={1.75} />
              <Text style={styles.tileSecondaryLabel}>
                {busyAction === 'doc' ? t('upload.sending') : t('upload.files')}
              </Text>
            </Pressable>
          </View>

          {!hideQueueLink ? (
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenUploads}
              style={({ pressed }) => [styles.queueLink, pressed && styles.pressedSoft]}
            >
              <View style={styles.queueLinkLeft}>
                <Clock size={16} color={colors.inkSecondary} strokeWidth={1.75} />
                <Text style={styles.queueLinkText}>{t('upload.recentAndUploads')}</Text>
              </View>
              <View style={styles.queueLinkRight}>
                {pendingCount > 0 ? (
                  <Badge label={String(pendingCount)} variant="primary" />
                ) : null}
                <ChevronRight size={17} color={colors.inkMuted} strokeWidth={1.75} />
              </View>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {step === 'subjects' ? (
        <View style={styles.pickerBody}>
          <View style={styles.pickerNavRow}>
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setStep('actions')}
              style={styles.backPill}
            >
              <ChevronLeft size={16} color={colors.ink} strokeWidth={1.75} />
              <Text style={styles.backPillText}>{t('common.back')}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setStep('new-subject')}
              style={styles.newSubPill}
            >
              <Plus size={14} color={colors.primary} strokeWidth={2} />
              <Text style={styles.newSubPillText}>{t('subjects.newSubject')}</Text>
            </Pressable>
          </View>

          <ScrollView style={styles.subjectList} showsVerticalScrollIndicator={false}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setDestinationSubjectId(null);
                setStep('actions');
              }}
              style={({ pressed }) => [styles.subjectRow, pressed && styles.pressedSoft]}
            >
              <View style={styles.subjectCopy}>
                <Text style={styles.subjectTitle}>{t('subjects.autoSortByAi')}</Text>
                <Text style={styles.subjectSub}>{t('subjects.autoSortHint')}</Text>
              </View>
              {destinationSubjectId === null ? (
                <Check size={18} color={colors.primary} strokeWidth={2} />
              ) : null}
            </Pressable>

            {subjects.map((subject) => {
              const selected = destinationSubjectId === subject.id;
              return (
                <Pressable
                  key={subject.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setDestinationSubjectId(subject.id);
                    setStep('actions');
                  }}
                  style={({ pressed }) => [styles.subjectRow, pressed && styles.pressedSoft]}
                >
                  <View style={styles.subjectCopy}>
                    <Text numberOfLines={1} style={styles.subjectTitle}>
                      {subject.name}
                    </Text>
                    {subject.semester ? (
                      <Text numberOfLines={1} style={styles.subjectSub}>
                        {subject.semester}
                      </Text>
                    ) : null}
                  </View>
                  {selected ? (
                    <Check size={18} color={colors.primary} strokeWidth={2} />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {step === 'new-subject' ? (
        <View style={styles.newSubjectBody}>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setStep('subjects')}
            style={styles.backPill}
          >
            <ChevronLeft size={16} color={colors.ink} strokeWidth={1.75} />
            <Text style={styles.backPillText}>{t('common.back')}</Text>
          </Pressable>

          <Input
            label={t('subjects.nameLabel')}
            placeholder={t('subjects.namePlaceholder')}
            value={newSubjectName}
            onChangeText={setNewSubjectName}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void handleCreateQuickSubject()}
          />

          <Button
            label={creatingSubject ? t('subjects.creating') : t('subjects.createAndSelect')}
            size="lg"
            fullWidth
            loading={creatingSubject}
            disabled={!newSubjectName.trim()}
            onPress={() => void handleCreateQuickSubject()}
          />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  noticeBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  noticeText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dangerInk,
  },
  body: {
    gap: 14,
  },
  destBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: 14,
    minHeight: 46,
    borderRadius: radii.control,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  destLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  destLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  destRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  destValue: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
    flexShrink: 1,
  },
  tileRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tile: {
    flex: 1,
    minHeight: 92,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 14,
    overflow: 'hidden',
  },
  tilePrimary: {
    backgroundColor: colors.primary,
  },
  tilePrimaryPressed: {
    backgroundColor: colors.primaryHover,
  },
  tilePrimaryLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.surface,
  },
  tileSecondary: {
    backgroundColor: colors.primarySoft,
  },
  tileSecondaryPressed: {
    backgroundColor: '#d9e5ff',
  },
  tileSecondaryLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  queueLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
    paddingBottom: 4,
    paddingHorizontal: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  queueLinkLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  queueLinkText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    color: colors.inkSecondary,
  },
  queueLinkRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pressedSoft: {
    backgroundColor: colors.surfaceHover,
  },
  disabled: {
    opacity: 0.5,
  },
  pickerBody: {
    gap: 10,
  },
  pickerNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  backPillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  newSubPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
  newSubPillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.primary,
  },
  subjectList: {
    maxHeight: 280,
  },
  subjectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    borderRadius: radii.md,
  },
  subjectCopy: {
    flex: 1,
    gap: 2,
  },
  subjectTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  subjectSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  newSubjectBody: {
    gap: 14,
  },
});
