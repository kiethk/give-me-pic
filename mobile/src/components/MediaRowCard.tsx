import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FileText, FolderInput, MoreHorizontal, RotateCw, Trash2 } from 'lucide-react-native';
import { apiClient } from '../lib/api-client';
import { getAuthImageHeaders } from '../lib/auth-headers';
import { formatBytes, formatRelativeTime } from '../lib/format-time';
import { getMediaStatusBadge, isDocumentMedia } from '../lib/media-filters';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { MediaItem } from '../types/api';
import {
  ActionSheet,
  type ActionSheetOption,
  AuthenticatedImage,
  Badge,
  Button,
  Card,
} from './ui';

export interface MediaRowCardProps {
  item: MediaItem;
  apiBaseUrl: string | null;
  accessToken: string | null;
  moveLabel?: string;
  onPress: (item: MediaItem) => void;
  onMove?: (item: MediaItem) => void;
  onRetry?: (item: MediaItem) => void;
  onDelete?: (item: MediaItem) => void;
  retrying?: boolean;
}

export function MediaRowCard({
  item,
  apiBaseUrl,
  accessToken,
  moveLabel = 'Move to subject',
  onPress,
  onMove,
  onRetry,
  onDelete,
  retrying = false,
}: MediaRowCardProps) {
  const isDoc = isDocumentMedia(item);
  const badge = getMediaStatusBadge(item.ocrStatus, item.embeddingStatus);
  const resolvedImageUri = !isDoc && item.url ? apiClient.resolveUrl(item.url) : null;
  const imageHeaders = resolvedImageUri
    ? getAuthImageHeaders(resolvedImageUri, apiBaseUrl, accessToken)
    : undefined;

  const [actionsOpen, setActionsOpen] = useState(false);

  const hasOverflowActions = Boolean(onMove || onDelete);

  const sheetOptions: ActionSheetOption[] = [];
  if (onMove) {
    sheetOptions.push({
      label: moveLabel,
      subtitle: 'Change which subject this file belongs to',
      icon: <FolderInput size={18} color={colors.primary} strokeWidth={1.75} />,
      onPress: () => onMove(item),
    });
  }
  if (onDelete) {
    sheetOptions.push({
      label: 'Delete file',
      subtitle: 'Remove permanently from your library',
      icon: <Trash2 size={18} color={colors.danger} strokeWidth={1.75} />,
      destructive: true,
      onPress: () => onDelete(item),
    });
  }

  return (
    <Card noPadding style={styles.card}>
      <View style={styles.rowContainer}>
        <Pressable
          accessibilityRole="button"
          android_ripple={{ color: 'rgba(0, 80, 203, 0.06)' }}
          onPress={() => onPress(item)}
          style={({ pressed }) => [styles.mainPressable, pressed && styles.pressed]}
        >
          {isDoc || !resolvedImageUri ? (
            <View style={styles.docThumb}>
              <FileText size={20} color={colors.primary} strokeWidth={1.75} />
              <Text style={styles.docExt}>
                {(item.sourceType ?? 'doc').toUpperCase()}
              </Text>
            </View>
          ) : (
            <AuthenticatedImage
              uri={resolvedImageUri}
              headers={imageHeaders}
              style={styles.thumb}
              resizeMode="cover"
            />
          )}

          <View style={styles.meta}>
            <View style={styles.titleRow}>
              <Text numberOfLines={1} style={styles.fileName}>
                {item.fileName}
              </Text>
              {badge ? <Badge label={badge.label} variant={badge.variant} dot /> : null}
            </View>

            {item.caption ? (
              <Text numberOfLines={1} style={styles.caption}>
                {item.caption}
              </Text>
            ) : null}

            <View style={styles.subMetaRow}>
              <Text style={styles.monoMeta}>{formatBytes(item.sizeBytes)}</Text>
              <View style={styles.subMetaRight}>
                {isDoc && item.totalPageCount ? (
                  <Text style={styles.monoMeta}>
                    {item.processedPageCount ?? item.totalPageCount}/{item.totalPageCount}p
                  </Text>
                ) : null}
                <Text style={styles.monoDate}>{formatRelativeTime(item.createdAt)}</Text>
              </View>
            </View>

            {badge?.label === 'Failed' && (item.ocrError || item.embeddingError) ? (
              <Text numberOfLines={2} style={styles.errorText}>
                {item.ocrError || item.embeddingError}
              </Text>
            ) : null}
          </View>
        </Pressable>

        {hasOverflowActions ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Actions for ${item.fileName}`}
            hitSlop={10}
            onPress={() => setActionsOpen(true)}
            style={({ pressed }) => [styles.moreBtn, pressed && styles.pressed]}
          >
            <MoreHorizontal size={18} color={colors.inkMuted} strokeWidth={1.75} />
          </Pressable>
        ) : null}
      </View>

      {badge?.label === 'Failed' && onRetry ? (
        <View style={styles.retryStrip}>
          <Button
            label="Retry processing"
            size="sm"
            variant="secondary"
            loading={retrying}
            onPress={() => onRetry(item)}
            icon={<RotateCw size={14} color={colors.primary} strokeWidth={1.75} />}
          />
        </View>
      ) : null}

      {hasOverflowActions ? (
        <ActionSheet
          visible={actionsOpen}
          title={item.fileName}
          options={sheetOptions}
          onClose={() => setActionsOpen(false)}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  rowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  mainPressable: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 6,
    gap: 12,
    alignItems: 'center',
  },
  pressed: {
    backgroundColor: colors.surfaceHover,
  },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  docThumb: {
    width: 60,
    height: 60,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  docExt: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 10,
    color: colors.primary,
  },
  meta: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  fileName: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  caption: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  subMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  subMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  monoMeta: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  monoDate: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  errorText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.danger,
  },
  retryStrip: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 2,
    alignItems: 'flex-start',
  },
  moreBtn: {
    width: 40,
    height: 40,
    marginRight: 6,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
