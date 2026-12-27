import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import {
  AlertCircle,
  FolderInput,
  RotateCw,
  Trash2,
} from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { apiClient } from '../lib/api-client';
import { getAuthImageHeaders } from '../lib/auth-headers';
import { getMediaStatusBadge } from '../lib/media-filters';
import { colors, radii } from '../theme/tokens';
import type { MediaItem } from '../types/api';
import { ActionSheet, type ActionSheetOption, AuthenticatedImage } from './ui';

export interface PhotoGridProps {
  items: MediaItem[];
  apiBaseUrl: string | null;
  accessToken: string | null;
  moveLabel?: string;
  onPress: (item: MediaItem) => void;
  onMove?: (item: MediaItem) => void;
  onRetry?: (item: MediaItem) => void;
  onDelete?: (item: MediaItem) => void;
}

export function PhotoGrid({
  items,
  apiBaseUrl,
  accessToken,
  moveLabel,
  onPress,
  onMove,
  onRetry,
  onDelete,
}: PhotoGridProps) {
  const { t } = useI18n();
  const [actionItem, setActionItem] = useState<MediaItem | null>(null);
  const resolvedMoveLabel = moveLabel ?? t('media.moveToSubject');

  if (items.length === 0) {
    return null;
  }

  const buildSheetOptions = (item: MediaItem): ActionSheetOption[] => {
    const badge = getMediaStatusBadge(item.ocrStatus, item.embeddingStatus);
    const options: ActionSheetOption[] = [];

    if (badge?.label === 'Failed' && onRetry) {
      options.push({
        label: t('media.retryProcessing'),
        icon: <RotateCw size={18} color={colors.primary} strokeWidth={1.75} />,
        onPress: () => onRetry(item),
      });
    }
    if (onMove) {
      options.push({
        label: resolvedMoveLabel,
        icon: <FolderInput size={18} color={colors.primary} strokeWidth={1.75} />,
        onPress: () => onMove(item),
      });
    }
    if (onDelete) {
      options.push({
        label: t('media.deletePhoto'),
        icon: <Trash2 size={18} color={colors.danger} strokeWidth={1.75} />,
        destructive: true,
        onPress: () => onDelete(item),
      });
    }
    return options;
  };

  const hasActions = Boolean(onMove || onDelete || onRetry);

  return (
    <>
      <View style={styles.grid}>
        {items.map((item) => {
          const badge = getMediaStatusBadge(item.ocrStatus, item.embeddingStatus);
          const resolvedUri = item.url ? apiClient.resolveUrl(item.url) : null;
          const headers = resolvedUri
            ? getAuthImageHeaders(resolvedUri, apiBaseUrl, accessToken)
            : undefined;
          const isFailed = badge?.label === 'Failed';
          const isBusy =
            badge?.label === 'Pending' || badge?.label === 'Processing';

          return (
            <View key={item.id} style={styles.cellWrap}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('media.openPhoto')}
                onPress={() => onPress(item)}
                onLongPress={hasActions ? () => setActionItem(item) : undefined}
                style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
              >
                {resolvedUri ? (
                  <AuthenticatedImage
                    uri={resolvedUri}
                    headers={headers}
                    style={styles.thumb}
                    resizeMode="cover"
                    fallbackIconSize={22}
                  />
                ) : (
                  <View style={styles.placeholder} />
                )}

                {isFailed ? (
                  <View style={styles.failedBadge}>
                    <AlertCircle size={14} color={colors.surface} strokeWidth={2.25} />
                  </View>
                ) : isBusy ? (
                  <View style={styles.busyBadge}>
                    <ActivityIndicator size="small" color={colors.surface} />
                  </View>
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </View>

      {actionItem ? (
        <ActionSheet
          visible
          title={t('media.photoOptions')}
          options={buildSheetOptions(actionItem)}
          onClose={() => setActionItem(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -2,
  },
  cellWrap: {
    width: '33.3333%',
    padding: 2,
  },
  tile: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSubtle,
  },
  tilePressed: {
    opacity: 0.82,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    flex: 1,
    backgroundColor: colors.surfaceSubtle,
  },
  failedBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: radii.full,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  busyBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: radii.full,
    backgroundColor: 'rgba(17, 28, 45, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
