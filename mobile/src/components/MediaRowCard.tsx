import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { FileText, FolderInput, RotateCw, Trash2 } from 'lucide-react-native';
import { apiClient } from '../lib/api-client';
import { getAuthImageHeaders } from '../lib/auth-headers';
import { formatBytes, formatRelativeTime } from '../lib/format-time';
import { getMediaStatusBadge, isDocumentMedia } from '../lib/media-filters';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { MediaItem } from '../types/api';
import { Badge, Button, Card } from './ui';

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
  moveLabel = 'Move',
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

  return (
    <Card noPadding style={styles.card}>
      <Pressable
        accessibilityRole="button"
        onPress={() => onPress(item)}
        style={({ pressed }) => [styles.topRow, pressed && styles.pressed]}
      >
        {isDoc || !resolvedImageUri ? (
          <View style={styles.docThumb}>
            <FileText size={22} color={colors.primary} strokeWidth={1.75} />
            <Text style={styles.docExt}>
              {(item.sourceType ?? 'doc').toUpperCase()}
            </Text>
          </View>
        ) : (
          <Image
            source={{
              uri: resolvedImageUri,
              ...(imageHeaders ? { headers: imageHeaders } : {}),
            }}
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
            <Text style={styles.monoMeta}>
              {formatBytes(item.sizeBytes)} · {formatRelativeTime(item.createdAt)}
            </Text>
            {isDoc && item.totalPageCount ? (
              <Text style={styles.monoMeta}>
                {item.processedPageCount ?? item.totalPageCount}/{item.totalPageCount}p
              </Text>
            ) : null}
          </View>

          {badge?.label === 'Failed' && (item.ocrError || item.embeddingError) ? (
            <Text numberOfLines={2} style={styles.errorText}>
              {item.ocrError || item.embeddingError}
            </Text>
          ) : null}
        </View>
      </Pressable>

      {(onMove || onDelete || (badge?.label === 'Failed' && onRetry)) ? (
        <View style={styles.actionsBar}>
          {badge?.label === 'Failed' && onRetry ? (
            <Button
              label="Retry"
              size="sm"
              variant="secondary"
              loading={retrying}
              onPress={() => onRetry(item)}
              icon={<RotateCw size={14} color={colors.ink} strokeWidth={1.75} />}
            />
          ) : null}
          {onMove ? (
            <Button
              label={moveLabel}
              size="sm"
              variant="outline"
              onPress={() => onMove(item)}
              icon={<FolderInput size={14} color={colors.ink} strokeWidth={1.75} />}
            />
          ) : null}
          {onDelete ? (
            <Button
              label="Delete"
              size="sm"
              variant="ghost"
              onPress={() => onDelete(item)}
              icon={<Trash2 size={14} color={colors.danger} strokeWidth={1.75} />}
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
  },
  topRow: {
    flexDirection: 'row',
    padding: 14,
    gap: 12,
    alignItems: 'center',
  },
  pressed: {
    backgroundColor: colors.surfaceHover,
  },
  thumb: {
    width: 68,
    height: 68,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  docThumb: {
    width: 68,
    height: 68,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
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
    gap: 4,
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
  monoMeta: {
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
  actionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.canvas,
  },
});
