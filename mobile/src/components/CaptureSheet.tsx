import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Camera,
  ChevronRight,
  FileUp,
  Image as ImageIcon,
  UploadCloud,
} from 'lucide-react-native';
import { useUploadQueue } from '../context/UploadQueueContext';
import { QuotaExceededError } from '../lib/api-client';
import { pickDocumentAsset, pickGalleryPhotos } from '../lib/media-picker';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import { Badge, BottomSheet } from './ui';

export interface CaptureSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function CaptureSheet({ visible, onClose }: CaptureSheetProps) {
  const router = useRouter();
  const {
    items,
    destinationSubjectId,
    caption,
    instantUpload,
    enqueuePhoto,
    uploadDocumentOnline,
  } = useUploadQueue();
  const [busyAction, setBusyAction] = useState<'gallery' | 'doc' | null>(null);

  const pendingCount = items.filter(
    (item) =>
      item.status === 'queued' ||
      item.status === 'uploading' ||
      item.status === 'staged' ||
      item.status === 'failed',
  ).length;

  const handleTakePhoto = () => {
    onClose();
    router.push('/camera');
  };

  const handleChoosePhotos = async () => {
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
          caption: caption.trim() || null,
          staged: !instantUpload,
        });
      }

      if (picked.oversizedCount > 0) {
        Alert.alert(
          'Some photos skipped',
          `${picked.oversizedCount} photo(s) exceeded the 20 MB limit and were skipped.`,
        );
      }

      if (picked.photos.length > 0) {
        onClose();
        router.push('/upload');
      }
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        onClose();
        return;
      }
      Alert.alert(
        'Could not choose photos',
        err instanceof Error ? err.message : 'Unable to pick photos.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickDocument = async () => {
    setBusyAction('doc');
    try {
      const picked = await pickDocumentAsset();
      if (picked.canceled || !picked.document) return;

      // Close CaptureSheet before uploading so 402 QuotaExceededError never collides with an open modal on iOS.
      onClose();

      await uploadDocumentOnline({
        uri: picked.document.uri,
        fileName: picked.document.fileName,
        mimeType: picked.document.mimeType,
        sourceType: picked.document.sourceType,
        sizeBytes: picked.document.sizeBytes,
        subjectId: destinationSubjectId,
        caption: caption.trim() || null,
      });

      router.push('/upload');
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        onClose();
        return;
      }
      Alert.alert(
        'Document upload failed',
        err instanceof Error ? err.message : 'Unable to upload document.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenQueue = () => {
    onClose();
    router.push('/upload');
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Capture & Upload"
      subtitle="Photos queue safely offline; PDF, DOCX, and PPTX upload online"
    >
      <View style={styles.list}>
        <Pressable
          accessibilityRole="button"
          disabled={busyAction !== null}
          onPress={handleTakePhoto}
          style={({ pressed }) => [styles.actionRow, pressed && styles.rowPressed]}
        >
          <View style={styles.iconTile}>
            <Camera size={20} color={colors.primary} strokeWidth={1.75} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title}>Take Photo</Text>
            <Text style={styles.subtitle}>Burst whiteboard & lecture capture</Text>
          </View>
          <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busyAction !== null}
          onPress={handleChoosePhotos}
          style={({ pressed }) => [styles.actionRow, pressed && styles.rowPressed]}
        >
          <View style={styles.iconTile}>
            <ImageIcon size={20} color={colors.primary} strokeWidth={1.75} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title}>
              {busyAction === 'gallery' ? 'Adding photos...' : 'Choose Photos'}
            </Text>
            <Text style={styles.subtitle}>Select from library (up to 20 MB each)</Text>
          </View>
          <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busyAction !== null}
          onPress={handlePickDocument}
          style={({ pressed }) => [styles.actionRow, pressed && styles.rowPressed]}
        >
          <View style={styles.iconTile}>
            <FileUp size={20} color={colors.primary} strokeWidth={1.75} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title}>
              {busyAction === 'doc' ? 'Uploading document...' : 'Upload PDF / DOCX / PPTX'}
            </Text>
            <Text style={styles.subtitle}>Lecture slides & handouts (up to 25 MB)</Text>
          </View>
          <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busyAction !== null}
          onPress={handleOpenQueue}
          style={({ pressed }) => [styles.actionRow, styles.lastRow, pressed && styles.rowPressed]}
        >
          <View style={styles.iconTile}>
            <UploadCloud size={20} color={colors.primary} strokeWidth={1.75} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title}>Open Upload Queue</Text>
            <Text style={styles.subtitle}>Set destination subject, review & retry</Text>
          </View>
          {pendingCount > 0 ? (
            <Badge label={String(pendingCount)} variant="primary" />
          ) : null}
          <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  rowPressed: {
    backgroundColor: colors.surfaceHover,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
});
