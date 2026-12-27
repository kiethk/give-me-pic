import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  ExternalLink,
  FileText,
  FolderInput,
  Image as ImageIcon,
  MoreHorizontal,
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useBilling } from '../context/BillingContext';
import { useI18n } from '../context/I18nContext';
import { apiClient } from '../lib/api-client';
import { getAuthImageHeaders } from '../lib/auth-headers';
import { formatRelativeTimeLocalized } from '../lib/i18n-format';
import {
  cleanupOldCachedDocs,
  downloadAuthenticatedFile,
  getMimeAndUtiForSourceType,
  openAuthenticatedFileOnWeb,
  shareCachedFile,
} from '../lib/fs-auth';
import { listMediaBlocks } from '../lib/media-api';
import {
  getMediaStatusBadge,
  isDocumentMedia,
  type MediaStatusBadge,
} from '../lib/media-filters';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { MediaBlock, MediaItem } from '../types/api';
import {
  ActionSheet,
  type ActionSheetOption,
  AuthenticatedImage,
  Badge,
  Button,
  Card,
} from './ui';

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
  moveLabel?: string;
  onClose: () => void;
  onRetry?: (media: MediaItem) => void;
  onMove?: (media: MediaItem) => void;
  onDelete?: (media: MediaItem) => void;
}

type DocTab = 'content' | 'figures';

export function MediaDetailModal({
  visible,
  media,
  moveLabel,
  onClose,
  onRetry,
  onMove,
  onDelete,
}: MediaDetailModalProps) {
  const { t, bcp47 } = useI18n();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { apiBaseUrl, accessToken } = useAuth();
  const { openUpgradeModal } = useBilling();
  const resolvedMoveLabel = moveLabel ?? t('media.moveToSubject');
  const tRef = useRef(t);
  tRef.current = t;
  const upgradeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [blocks, setBlocks] = useState<MediaBlock[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);
  const [blocksError, setBlocksError] = useState<string | null>(null);
  const [docTab, setDocTab] = useState<DocTab>('content');
  const [zoomed, setZoomed] = useState(false);
  const [photoStatus, setPhotoStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [copiedBlockId, setCopiedBlockId] = useState<string | null>(null);
  const [openingDoc, setOpeningDoc] = useState(false);
  const [openDocError, setOpenDocError] = useState<string | null>(null);
  const [photoActionsOpen, setPhotoActionsOpen] = useState(false);

  const isDoc = media ? isDocumentMedia(media) : false;

  useEffect(() => {
    return () => {
      if (upgradeTimerRef.current) {
        clearTimeout(upgradeTimerRef.current);
        upgradeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!visible || !media) return;
    setDocTab('content');
    setZoomed(false);
    setPhotoStatus('loading');
    setCopiedBlockId(null);
    setOpenDocError(null);
    setPhotoActionsOpen(false);

    if (!isDoc) {
      setBlocks([]);
      setLoadingBlocks(false);
      setBlocksError(null);
      return;
    }

    let active = true;
    setLoadingBlocks(true);
    setBlocksError(null);

    listMediaBlocks(media.id)
      .then((res) => {
        if (active) setBlocks(res);
      })
      .catch((err) => {
        if (active) {
          setBlocksError(
            err instanceof Error ? err.message : tRef.current('media.loadBlocksFailed'),
          );
        }
      })
      .finally(() => {
        if (active) setLoadingBlocks(false);
      });

    return () => {
      active = false;
    };
  }, [visible, media?.id, media?.ocrStatus, isDoc]);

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

  const badge = getMediaStatusBadge(media.ocrStatus, media.embeddingStatus);
  const getBadgeLabel = (label: MediaStatusBadge['label']): string => {
    switch (label) {
      case 'Failed':
        return t('media.statusFailed');
      case 'Processing':
        return t('media.statusProcessing');
      case 'Pending':
        return t('media.statusPending');
    }
  };
  const imageUri = !isDoc && media.url ? apiClient.resolveUrl(media.url) : null;
  const imageHeaders = imageUri
    ? getAuthImageHeaders(imageUri, apiBaseUrl, accessToken)
    : undefined;

  // Full-screen phone gallery lightbox for photos (zero extracted OCR text clutter).
  if (!isDoc) {
    const photoActionOptions: ActionSheetOption[] = [];
    if (badge?.label === 'Failed' && onRetry) {
      photoActionOptions.push({
        label: t('media.retryProcessing'),
        icon: <RotateCw size={18} color={colors.primary} strokeWidth={1.75} />,
        onPress: () => onRetry(media),
      });
    }
    if (onMove) {
      photoActionOptions.push({
        label: resolvedMoveLabel,
        icon: <FolderInput size={18} color={colors.primary} strokeWidth={1.75} />,
        onPress: () => {
          onClose();
          onMove(media);
        },
      });
    }
    if (onDelete) {
      photoActionOptions.push({
        label: t('media.deletePhoto'),
        icon: <Trash2 size={18} color={colors.danger} strokeWidth={1.75} />,
        destructive: true,
        onPress: () => {
          onClose();
          onDelete(media);
        },
      });
    }

    const fitWidth = Math.max(280, windowWidth);
    const fitHeight = Math.max(320, windowHeight - insets.top - insets.bottom - 120);

    return (
      <Modal
        visible={visible}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onClose}
      >
        <View style={styles.lightboxRoot}>
          <ScrollView
            horizontal
            scrollEnabled={zoomed}
            maximumZoomScale={4}
            minimumZoomScale={1}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.lightboxScrollContent}
          >
            <Pressable
              accessibilityLabel={zoomed ? t('media.fitPhotoAria') : t('media.zoomInAria')}
              onPress={() => {
                if (photoStatus === 'loaded') {
                  setZoomed((prev) => !prev);
                }
              }}
              style={styles.lightboxPressArea}
            >
              {imageUri ? (
                <AuthenticatedImage
                  uri={imageUri}
                  headers={imageHeaders}
                  style={
                    zoomed
                      ? { width: fitWidth * 2, height: fitHeight * 1.5, backgroundColor: '#000000' }
                      : { width: fitWidth, height: fitHeight, backgroundColor: '#000000' }
                  }
                  resizeMode="contain"
                  fallbackIconSize={32}
                  onLoadStatusChange={setPhotoStatus}
                />
              ) : null}
            </Pressable>
          </ScrollView>

          <View
            pointerEvents="box-none"
            style={[styles.lightboxTopBar, { paddingTop: Math.max(insets.top, 12) + 4 }]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('media.closePhoto')}
              hitSlop={10}
              onPress={onClose}
              style={({ pressed }) => [
                styles.lightboxCircleBtn,
                pressed && styles.lightboxCircleBtnPressed,
              ]}
            >
              <X size={20} color="#ffffff" strokeWidth={2} />
            </Pressable>

            <Text style={styles.lightboxDate}>
              {formatRelativeTimeLocalized(media.createdAt, t, bcp47)}
            </Text>

            {photoActionOptions.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('media.photoOptions')}
                hitSlop={10}
                onPress={() => setPhotoActionsOpen(true)}
                style={({ pressed }) => [
                  styles.lightboxCircleBtn,
                  pressed && styles.lightboxCircleBtnPressed,
                ]}
              >
                <MoreHorizontal size={20} color="#ffffff" strokeWidth={2} />
              </Pressable>
            ) : (
              <View style={styles.lightboxSpacer} />
            )}
          </View>

          <View
            pointerEvents="box-none"
            style={[
              styles.lightboxBottomBar,
              { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            ]}
          >
            {badge?.label === 'Failed' ? (
              <View style={styles.lightboxErrorBanner}>
                <AlertTriangle size={16} color="#fecaca" strokeWidth={2} />
                <Text numberOfLines={2} style={styles.lightboxErrorText}>
                  {media.ocrError || media.embeddingError || t('media.processingFailedShort')}
                </Text>
                {onRetry ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onRetry(media)}
                    style={styles.lightboxRetryBtn}
                  >
                    <RotateCw size={14} color="#ffffff" strokeWidth={2} />
                    <Text style={styles.lightboxRetryText}>{t('common.retry')}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : badge ? (
              <View style={styles.lightboxStatusPill}>
                <ActivityIndicator size="small" color="#ffffff" />
                <Text style={styles.lightboxStatusText}>{`${getBadgeLabel(badge.label)}...`}</Text>
              </View>
            ) : null}

            {photoStatus === 'loaded' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setZoomed((prev) => !prev)}
                style={({ pressed }) => [
                  styles.lightboxZoomPill,
                  pressed && styles.lightboxCircleBtnPressed,
                ]}
              >
                {zoomed ? (
                  <ZoomOut size={16} color="#ffffff" strokeWidth={1.75} />
                ) : (
                  <ZoomIn size={16} color="#ffffff" strokeWidth={1.75} />
                )}
                <Text style={styles.lightboxZoomText}>
                  {zoomed ? t('media.fitScreen') : t('media.zoomIn')}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <ActionSheet
            visible={photoActionsOpen}
            title={t('media.photoOptions')}
            options={photoActionOptions}
            onClose={() => setPhotoActionsOpen(false)}
          />
        </View>
      </Modal>
    );
  }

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
        const preferDownload = media.sourceType !== 'pdf';
        await openAuthenticatedFileOnWeb(
          downloadPath,
          media.fileName,
          mimeType,
          preferDownload,
        );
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
        err instanceof Error ? err.message : t('media.openDocFailed'),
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
        ? t('media.slideLabel', { number: group.pageNumber })
        : t('media.pageLabel', { number: group.pageNumber });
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
              accessibilityLabel={t('media.copyPageAria', { page: pageLabel })}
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
                {copiedBlockId === pageKey ? t('common.copied') : t('media.copyPage')}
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
        ? t('media.slideLabel', { number: block.pageNumber })
        : t('media.pageLabel', { number: block.pageNumber });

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
              accessibilityLabel={t('media.copyExtractedAria')}
              hitSlop={8}
              onPress={() => void handleCopyText(block.id, block.contentMarkdown)}
              style={styles.copyBtn}
            >
              {copiedBlockId === block.id ? (
                <Check size={14} color={colors.success} strokeWidth={2} />
              ) : (
                <Copy size={14} color={colors.inkMuted} strokeWidth={1.75} />
              )}
              <Text style={styles.copyBtnText}>
                {copiedBlockId === block.id ? t('common.copied') : t('media.copy')}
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
                {(media.sourceType ?? 'doc').toUpperCase()}
              </Text>
              {badge ? (
                <Badge label={getBadgeLabel(badge.label)} variant={badge.variant} dot />
              ) : null}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('media.closeDetail')}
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
                <Text style={styles.dangerTitle}>{t('media.processingFailed')}</Text>
                <Text style={styles.dangerBody}>
                  {media.ocrError || media.embeddingError || t('media.ocrDidNotComplete')}
                </Text>
              </View>
              {onRetry ? (
                <Button
                  label={t('common.retry')}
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
                <Text style={styles.warningTitle}>{t('media.truncatedTitle')}</Text>
                <Text style={styles.warningBody}>
                  {t('media.truncatedBody', {
                    processed: media.processedPageCount ?? 0,
                    total: media.totalPageCount ?? 0,
                  })}
                </Text>
                <Button
                  label={t('media.upgradeToPro')}
                  size="sm"
                  variant="primary"
                  icon={<Crown size={14} color={colors.surface} strokeWidth={1.75} />}
                  onPress={() => {
                    const notice = t('media.truncatedNotice', {
                      processed: media.processedPageCount ?? 0,
                      total: media.totalPageCount ?? 0,
                    });
                    onClose();
                    if (upgradeTimerRef.current) {
                      clearTimeout(upgradeTimerRef.current);
                      upgradeTimerRef.current = null;
                    }
                    const delay = Platform.OS === 'ios' ? 220 : 0;
                    upgradeTimerRef.current = setTimeout(() => {
                      upgradeTimerRef.current = null;
                      openUpgradeModal(notice);
                    }, delay);
                  }}
                  style={styles.upgradeBtn}
                />
              </View>
            </View>
          ) : null}

          {media.ocrWarning ? (
            <View style={styles.warningBanner}>
              <AlertTriangle size={18} color={colors.warning} strokeWidth={1.75} />
              <View style={styles.bannerCopy}>
                <Text style={styles.warningTitle}>{t('media.ocrNotice')}</Text>
                <Text style={styles.warningBody}>{media.ocrWarning}</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.docActions}>
            <Button
              label={t('media.openFullDocument')}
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
                  {t('media.contentTabCount', { count: pageGroups.length })}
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
                  {t('media.figuresTabCount', { count: figureBlocks.length })}
                </Text>
              </Pressable>
            </View>
          </View>

          {loadingBlocks ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>{t('media.loadingBlocks')}</Text>
            </View>
          ) : blocksError ? (
            <Card>
              <Text style={styles.dangerBody}>{blocksError}</Text>
            </Card>
          ) : (docTab === 'figures' ? figureBlocks : blocks).length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>
                {docTab === 'figures'
                  ? t('media.noFigures')
                  : badge
                    ? t('media.blocksPending')
                    : t('media.noBlocks')}
              </Text>
            </Card>
          ) : (
            <View style={styles.blocksList}>
              {docTab === 'content'
                ? pageGroups.map(renderPageGroupCard)
                : figureBlocks.map(renderBlockCard)}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  lightboxRoot: {
    flex: 1,
    backgroundColor: '#000000',
  },
  lightboxScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxPressArea: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: 12,
  },
  lightboxCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: 'rgba(17, 28, 45, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxCircleBtnPressed: {
    backgroundColor: 'rgba(17, 28, 45, 0.92)',
  },
  lightboxSpacer: {
    width: 40,
    height: 40,
  },
  lightboxDate: {
    fontFamily: fontFamilies.mono,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    color: 'rgba(255, 255, 255, 0.88)',
    backgroundColor: 'rgba(17, 28, 45, 0.55)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  lightboxBottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.md,
  },
  lightboxErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    backgroundColor: 'rgba(153, 27, 27, 0.92)',
    borderRadius: radii.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  lightboxErrorText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: '#ffffff',
  },
  lightboxRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  lightboxRetryText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    color: '#ffffff',
  },
  lightboxStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(17, 28, 45, 0.78)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  lightboxStatusText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: '#ffffff',
  },
  lightboxZoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(17, 28, 45, 0.75)',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  lightboxZoomText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: '#ffffff',
  },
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
  upgradeBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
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
