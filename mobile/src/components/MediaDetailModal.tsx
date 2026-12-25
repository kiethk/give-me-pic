import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../lib/api-client';
import { getAuthImageHeaders } from '../lib/auth-headers';
import {
  cleanupOldCachedDocs,
  downloadAuthenticatedFile,
  getMimeAndUtiForSourceType,
  openAuthenticatedFileOnWeb,
  shareCachedFile,
} from '../lib/fs-auth';
import { listMediaBlocks } from '../lib/media-api';
import { getMediaStatusBadge, isDocumentMedia } from '../lib/media-filters';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { MediaBlock, MediaItem } from '../types/api';
import { AuthenticatedImage, Badge, Button, Card } from './ui';

function formatReadableBlockText(markdown: string): string {
  return markdown
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .trim();
}

export interface MediaDetailModalProps {
  visible: boolean;
  media: MediaItem | null;
  onClose: () => void;
  onRetry?: (media: MediaItem) => void;
}

type DocTab = 'content' | 'figures';

export function MediaDetailModal({
  visible,
  media,
  onClose,
  onRetry,
}: MediaDetailModalProps) {
  const insets = useSafeAreaInsets();
  const { apiBaseUrl, accessToken } = useAuth();
  const [blocks, setBlocks] = useState<MediaBlock[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);
  const [blocksError, setBlocksError] = useState<string | null>(null);
  const [docTab, setDocTab] = useState<DocTab>('content');
  const [zoomed, setZoomed] = useState(false);
  const [photoStatus, setPhotoStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [copiedBlockId, setCopiedBlockId] = useState<string | null>(null);
  const [openingDoc, setOpeningDoc] = useState(false);
  const [openDocError, setOpenDocError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !media) return;
    setDocTab('content');
    setZoomed(false);
    setPhotoStatus('loading');
    setCopiedBlockId(null);
    setOpenDocError(null);

    let active = true;
    setLoadingBlocks(true);
    setBlocksError(null);

    listMediaBlocks(media.id)
      .then((res) => {
        if (active) setBlocks(res);
      })
      .catch((err) => {
        if (active) {
          setBlocksError(err instanceof Error ? err.message : 'Unable to load extracted blocks.');
        }
      })
      .finally(() => {
        if (active) setLoadingBlocks(false);
      });

    return () => {
      active = false;
    };
  }, [visible, media?.id, media?.ocrStatus]);

  const figureBlocks = useMemo(
    () =>
      blocks.filter(
        (block) => Boolean(block.croppedImageUrl) || block.blockType === 'figure',
      ),
    [blocks],
  );

  const pageGroups = useMemo(() => {
    const grouped = new Map<number, MediaBlock[]>();
    for (const block of blocks) {
      const page = block.pageNumber ?? 1;
      const existing = grouped.get(page);
      if (existing) {
        existing.push(block);
      } else {
        grouped.set(page, [block]);
      }
    }
    return Array.from(grouped.entries()).map(([pageNumber, pageBlocks]) => ({
      pageNumber,
      blocks: pageBlocks,
    }));
  }, [blocks]);

  if (!media) {
    return null;
  }

  const isDoc = isDocumentMedia(media);
  const badge = getMediaStatusBadge(media.ocrStatus, media.embeddingStatus);
  const imageUri = !isDoc && media.url ? apiClient.resolveUrl(media.url) : null;
  const imageHeaders = imageUri
    ? getAuthImageHeaders(imageUri, apiBaseUrl, accessToken)
    : undefined;

  const handleOpenFullDocument = async () => {
    setOpeningDoc(true);
    setOpenDocError(null);
    try {
      const { ext, mimeType, uti } = getMimeAndUtiForSourceType(
        media.sourceType,
        media.fileName,
      );
      const downloadPath = media.fileUrl
        ? `${media.fileUrl}?download=true`
        : `/api/media/${media.id}/file?download=true`;

      if (Platform.OS === 'web') {
        await openAuthenticatedFileOnWeb(downloadPath, media.fileName, mimeType);
        return;
      }

      const localUri = await downloadAuthenticatedFile(
        downloadPath,
        media.id,
        ext,
        mimeType,
      );
      await shareCachedFile(localUri, mimeType, uti);
      void cleanupOldCachedDocs();
    } catch (err) {
      setOpenDocError(
        err instanceof Error ? err.message : 'Unable to open document.',
      );
    } finally {
      setOpeningDoc(false);
    }
  };

  const handleCopyText = async (key: string, text: string) => {
    if (!text) return;
    await Clipboard.setStringAsync(text);
    setCopiedBlockId(key);
    setTimeout(() => {
      setCopiedBlockId((current) => (current === key ? null : current));
    }, 1600);
  };

  const renderPageGroupCard = (group: { pageNumber: number; blocks: MediaBlock[] }) => {
    const pageKey = `page-${group.pageNumber}`;
    const pageLabel =
      media.sourceType === 'pptx'
        ? `Slide ${group.pageNumber}`
        : `Page ${group.pageNumber}`;
    const combinedText = group.blocks
      .map((b) => b.contentMarkdown?.trim())
      .filter(Boolean)
      .join('\n\n');

    return (
      <Card key={pageKey} style={styles.blockCard}>
        <View style={styles.blockHeader}>
          <Badge label={pageLabel} variant="neutral" />
          {combinedText ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Copy ${pageLabel} text`}
              hitSlop={8}
              onPress={() => void handleCopyText(pageKey, combinedText)}
              style={styles.copyBtn}
            >
              {copiedBlockId === pageKey ? (
                <Check size={14} color={colors.success} strokeWidth={2} />
              ) : (
                <Copy size={14} color={colors.inkMuted} strokeWidth={1.75} />
              )}
              <Text style={styles.copyBtnText}>
                {copiedBlockId === pageKey ? 'Copied' : 'Copy page'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.pageBlocksStack}>
          {group.blocks.map((block) => {
            const cropUri = block.croppedImageUrl
              ? apiClient.resolveUrl(block.croppedImageUrl)
              : null;
            const cropHeaders = cropUri
              ? getAuthImageHeaders(cropUri, apiBaseUrl, accessToken)
              : undefined;
            return (
              <View key={block.id} style={styles.pageBlockItem}>
                {cropUri ? (
                  <AuthenticatedImage
                    uri={cropUri}
                    headers={cropHeaders}
                    style={styles.cropImage}
                    resizeMode="contain"
                  />
                ) : null}
                {block.contentMarkdown ? (
                  <Text
                    selectable
                    style={[
                      styles.blockMarkdown,
                      block.blockType === 'equation' && styles.equationBlock,
                    ]}
                  >
                    {formatReadableBlockText(block.contentMarkdown)}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      </Card>
    );
  };

  const renderBlockCard = (block: MediaBlock) => {
    const cropUri = block.croppedImageUrl
      ? apiClient.resolveUrl(block.croppedImageUrl)
      : null;
    const cropHeaders = cropUri
      ? getAuthImageHeaders(cropUri, apiBaseUrl, accessToken)
      : undefined;
    const pageLabel =
      media.sourceType === 'pptx'
        ? `Slide ${block.pageNumber}`
        : `Page ${block.pageNumber}`;

    const handleCopyBlock = () => {
      if (!block.contentMarkdown) return;
      void handleCopyText(block.id, block.contentMarkdown);
    };

    return (
      <Card key={block.id} style={styles.blockCard}>
        <View style={styles.blockHeader}>
          <View style={styles.blockBadges}>
            <Badge label={pageLabel} variant="neutral" />
            <Badge
              label={block.blockType.toUpperCase()}
              variant={block.blockType === 'equation' ? 'primary' : 'neutral'}
            />
          </View>
          {block.contentMarkdown ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Copy extracted text"
              hitSlop={8}
              onPress={() => void handleCopyBlock()}
              style={styles.copyBtn}
            >
              {copiedBlockId === block.id ? (
                <Check size={14} color={colors.success} strokeWidth={2} />
              ) : (
                <Copy size={14} color={colors.inkMuted} strokeWidth={1.75} />
              )}
              <Text style={styles.copyBtnText}>
                {copiedBlockId === block.id ? 'Copied' : 'Copy'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {cropUri ? (
          <AuthenticatedImage
            uri={cropUri}
            headers={cropHeaders}
            style={styles.cropImage}
            resizeMode="contain"
          />
        ) : null}
        {block.contentMarkdown ? (
          <Text selectable style={styles.blockMarkdown}>
            {formatReadableBlockText(block.contentMarkdown)}
          </Text>
        ) : null}
      </Card>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top, spacing.sm),
            paddingBottom: Math.max(insets.bottom, spacing.md),
          },
        ]}
      >
        <View style={styles.header}>
          <View style={styles.headerMeta}>
            <Text numberOfLines={1} style={styles.headerTitle}>
              {media.fileName}
            </Text>
            <View style={styles.headerSubRow}>
              <Text style={styles.headerType}>
                {(media.sourceType ?? 'image').toUpperCase()}
              </Text>
              {badge ? <Badge label={badge.label} variant={badge.variant} dot /> : null}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close detail"
            onPress={onClose}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <X size={20} color={colors.ink} strokeWidth={1.75} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {badge?.label === 'Failed' ? (
            <View style={styles.dangerBanner}>
              <AlertTriangle size={18} color={colors.dangerInk} strokeWidth={1.75} />
              <View style={styles.bannerCopy}>
                <Text style={styles.dangerTitle}>Processing failed</Text>
                <Text style={styles.dangerBody}>
                  {media.ocrError || media.embeddingError || 'OCR or indexing did not complete.'}
                </Text>
              </View>
              {onRetry ? (
                <Button
                  label="Retry"
                  size="sm"
                  variant="secondary"
                  onPress={() => onRetry(media)}
                  icon={<RotateCw size={14} color={colors.ink} strokeWidth={1.75} />}
                />
              ) : null}
            </View>
          ) : null}

          {media.truncated ? (
            <View style={styles.warningBanner}>
              <AlertTriangle size={18} color={colors.warning} strokeWidth={1.75} />
              <View style={styles.bannerCopy}>
                <Text style={styles.warningTitle}>Document truncated on Free plan</Text>
                <Text style={styles.warningBody}>
                  Processed {media.processedPageCount ?? 0} of {media.totalPageCount ?? 0} pages. Upgrade to Pro for full-document indexing.
                </Text>
              </View>
            </View>
          ) : null}

          {media.ocrWarning ? (
            <View style={styles.warningBanner}>
              <AlertTriangle size={18} color={colors.warning} strokeWidth={1.75} />
              <View style={styles.bannerCopy}>
                <Text style={styles.warningTitle}>OCR notice</Text>
                <Text style={styles.warningBody}>{media.ocrWarning}</Text>
              </View>
            </View>
          ) : null}

          {!isDoc && imageUri ? (
            <Card noPadding style={styles.photoViewerCard}>
              <ScrollView
                horizontal={zoomed}
                maximumZoomScale={3}
                minimumZoomScale={1}
                showsHorizontalScrollIndicator={zoomed}
                style={zoomed ? styles.zoomScrollExpanded : undefined}
                contentContainerStyle={
                  zoomed ? styles.zoomContainerExpanded : styles.zoomContainer
                }
              >
                <AuthenticatedImage
                  uri={imageUri}
                  headers={imageHeaders}
                  style={zoomed ? styles.photoZoomed : styles.photoFit}
                  resizeMode="contain"
                  fallbackIconSize={28}
                  onLoadStatusChange={setPhotoStatus}
                />
              </ScrollView>
              {photoStatus === 'loaded' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setZoomed((prev) => !prev)}
                  style={styles.zoomToggleBtn}
                >
                  {zoomed ? (
                    <ZoomOut size={16} color={colors.ink} strokeWidth={1.75} />
                  ) : (
                    <ZoomIn size={16} color={colors.ink} strokeWidth={1.75} />
                  )}
                  <Text style={styles.zoomToggleText}>
                    {zoomed ? 'Fit screen' : 'Zoom in'}
                  </Text>
                </Pressable>
              ) : null}
            </Card>
          ) : null}

          {isDoc ? (
            <View style={styles.docActions}>
              <Button
                label="Open Full Document"
                loading={openingDoc}
                fullWidth
                onPress={handleOpenFullDocument}
                icon={<ExternalLink size={16} color={colors.surface} strokeWidth={1.75} />}
              />
              {openDocError ? <Text style={styles.openDocError}>{openDocError}</Text> : null}

              <View style={styles.segmentedTabs}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDocTab('content')}
                  style={[
                    styles.segmentBtn,
                    docTab === 'content' && styles.segmentBtnActive,
                  ]}
                >
                  <FileText
                    size={15}
                    color={docTab === 'content' ? colors.primary : colors.inkSecondary}
                    strokeWidth={1.75}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      docTab === 'content' && styles.segmentTextActive,
                    ]}
                  >
                    Content ({pageGroups.length})
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDocTab('figures')}
                  style={[
                    styles.segmentBtn,
                    docTab === 'figures' && styles.segmentBtnActive,
                  ]}
                >
                  <ImageIcon
                    size={15}
                    color={docTab === 'figures' ? colors.primary : colors.inkSecondary}
                    strokeWidth={1.75}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      docTab === 'figures' && styles.segmentTextActive,
                    ]}
                  >
                    Figures ({figureBlocks.length})
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Text style={styles.sectionTitle}>
              Extracted content ({blocks.length})
            </Text>
          )}

          {loadingBlocks ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>Loading extracted blocks...</Text>
            </View>
          ) : blocksError ? (
            <Card>
              <Text style={styles.dangerBody}>{blocksError}</Text>
            </Card>
          ) : (isDoc && docTab === 'figures' ? figureBlocks : blocks).length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>
                {isDoc && docTab === 'figures'
                  ? 'No extracted figure crops found in this document.'
                  : badge
                    ? 'Content blocks will appear once OCR completes.'
                    : 'No extracted blocks available for this item.'}
              </Text>
            </Card>
          ) : (
            <View style={styles.blocksList}>
              {isDoc && docTab === 'content'
                ? pageGroups.map(renderPageGroupCard)
                : (isDoc && docTab === 'figures' ? figureBlocks : blocks).map(
                    renderBlockCard,
                  )}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  headerMeta: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    color: colors.ink,
  },
  headerSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerType: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    color: colors.inkMuted,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnPressed: {
    backgroundColor: colors.surfaceHover,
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
  dangerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.lg,
    padding: 12,
  },
  bannerCopy: {
    flex: 1,
    gap: 2,
  },
  warningTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.warning,
  },
  warningBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkSecondary,
  },
  dangerTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.dangerInk,
  },
  dangerBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.dangerInk,
  },
  photoViewerCard: {
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  zoomScrollExpanded: {
    backgroundColor: '#0f172a',
  },
  zoomContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomContainerExpanded: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoFit: {
    width: '100%',
    height: 300,
    backgroundColor: colors.surfaceSubtle,
  },
  photoZoomed: {
    width: 640,
    height: 460,
    backgroundColor: '#0f172a',
  },
  zoomToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  zoomToggleText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.ink,
  },
  docActions: {
    gap: spacing.sm,
  },
  openDocError: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.danger,
  },
  segmentedTabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: radii.sm,
  },
  segmentBtnActive: {
    backgroundColor: colors.primarySoft,
  },
  segmentText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  segmentTextActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  sectionTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.md,
  },
  loadingText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkMuted,
  },
  emptyText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkMuted,
  },
  blocksList: {
    gap: spacing.sm,
  },
  blockCard: {
    padding: 14,
    gap: spacing.sm,
  },
  pageBlocksStack: {
    gap: 10,
  },
  pageBlockItem: {
    gap: 6,
  },
  equationBlock: {
    fontFamily: fontFamilies.mono,
    fontSize: 13,
    backgroundColor: colors.canvas,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  blockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  blockBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.md,
    backgroundColor: colors.canvas,
  },
  copyBtnText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.inkSecondary,
  },
  cropImage: {
    width: '100%',
    height: 180,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  blockMarkdown: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink,
  },
});
