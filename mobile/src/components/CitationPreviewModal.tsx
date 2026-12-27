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
import {
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Presentation,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import type { TranslateFn } from '../lib/i18n';
import { apiClient } from '../lib/api-client';
import { getAuthImageHeaders } from '../lib/auth-headers';
import {
  computeBboxOverlayRect,
  computeContainedImageFrame,
  inferCitationSourceType,
  isValidBbox,
  matchCitedBlock,
} from '../lib/citation-helpers';
import {
  cleanupOldCachedDocs,
  downloadAuthenticatedFile,
  getMimeAndUtiForSourceType,
  openAuthenticatedFileOnWeb,
  shareCachedFile,
} from '../lib/fs-auth';
import { listMediaBlocks } from '../lib/media-api';
import { isSafeCropImageUrl } from '../lib/markdown-math';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { ChatCitation, MediaBlock, MediaSourceType } from '../types/api';
import { MathMarkdownView } from './MathMarkdownView';
import { AuthenticatedImage, Badge, Button, Card } from './ui';

const PHOTO_VIEWPORT_HEIGHT = 320;
const PHOTO_CANVAS_DARK = '#0f172a';
const BBOX_FILL = 'rgba(0, 80, 203, 0.16)';

export interface CitationPreviewModalProps {
  visible: boolean;
  citation: ChatCitation | null;
  onClose: () => void;
}

function getTypeBadgeLabel(sourceType: MediaSourceType, t: TranslateFn): string {
  switch (sourceType) {
    case 'pdf':
      return 'PDF';
    case 'docx':
      return 'DOCX';
    case 'pptx':
      return 'PPTX';
    default:
      return t('chat.photoBadge');
  }
}

function renderSourceIcon(sourceType: MediaSourceType) {
  if (sourceType === 'image') {
    return <ImageIcon size={18} color={colors.primary} strokeWidth={1.75} />;
  }
  if (sourceType === 'pptx') {
    return <Presentation size={18} color={colors.primary} strokeWidth={1.75} />;
  }
  return <FileText size={18} color={colors.primary} strokeWidth={1.75} />;
}

export function CitationPreviewModal({
  visible,
  citation,
  onClose,
}: CitationPreviewModalProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { apiBaseUrl, accessToken } = useAuth();
  const { t } = useI18n();

  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [zoomed, setZoomed] = useState(false);
  const [photoStatus, setPhotoStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  const [blocks, setBlocks] = useState<MediaBlock[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);
  const [openingDoc, setOpeningDoc] = useState(false);
  const [openDocError, setOpenDocError] = useState<string | null>(null);
  const openDocRequestIdRef = useRef(0);

  const sourceType: MediaSourceType = citation
    ? inferCitationSourceType(citation)
    : 'image';
  const isPhoto = sourceType === 'image';
  const rawPhotoPath = citation
    ? citation.imageUrl || `/api/media/${encodeURIComponent(citation.mediaId)}/image`
    : null;
  const resolvedPhotoUri =
    isPhoto && rawPhotoPath ? apiClient.resolveUrl(rawPhotoPath) : null;

  useEffect(() => {
    setNaturalSize(null);
    setPhotoStatus('loading');
  }, [resolvedPhotoUri]);

  useEffect(() => {
    if (visible) {
      setZoomed(false);
    }
  }, [visible, resolvedPhotoUri]);

  useEffect(() => {
    openDocRequestIdRef.current += 1;
    setOpeningDoc(false);
    setOpenDocError(null);

    if (!visible || !citation) {
      return;
    }

    if (isPhoto) {
      setBlocks([]);
      setLoadingBlocks(false);
      return;
    }

    let active = true;
    setBlocks([]);
    setLoadingBlocks(true);

    listMediaBlocks(citation.mediaId)
      .then((res) => {
        if (active) {
          setBlocks(res);
        }
      })
      .catch(() => {
        if (active) {
          setBlocks([]);
        }
      })
      .finally(() => {
        if (active) {
          setLoadingBlocks(false);
        }
      });

    return () => {
      active = false;
    };
  }, [visible, citation?.mediaId, isPhoto]);

  const matchedBlock = useMemo(() => {
    if (!citation || isPhoto) {
      return null;
    }
    return matchCitedBlock(blocks, citation);
  }, [blocks, citation, isPhoto]);

  if (!citation) {
    return null;
  }

  const title = isPhoto
    ? t('chat.sourcePhoto')
    : citation.fileName?.trim() || t('chat.sourceDocument');
  const typeBadgeLabel = getTypeBadgeLabel(sourceType, t);
  const pageBadgeLabel =
    citation.pageNumber != null
      ? sourceType === 'pptx'
        ? t('media.slideLabel', { number: citation.pageNumber })
        : t('media.pageLabel', { number: citation.pageNumber })
      : null;

  const photoHeaders = resolvedPhotoUri
    ? getAuthImageHeaders(resolvedPhotoUri, apiBaseUrl, accessToken)
    : undefined;

  const resolvedCropUri =
    !isPhoto && isSafeCropImageUrl(citation.croppedImageUrl)
      ? apiClient.resolveUrl(citation.croppedImageUrl)
      : null;
  const cropHeaders = resolvedCropUri
    ? getAuthImageHeaders(resolvedCropUri, apiBaseUrl, accessToken)
    : undefined;

  const lightboxWidth = Math.max(280, windowWidth);
  const lightboxHeight = Math.max(320, windowHeight - insets.top - insets.bottom - 120);

  const baseFrame = computeContainedImageFrame(
    { width: lightboxWidth, height: lightboxHeight },
    naturalSize ?? { width: lightboxWidth, height: lightboxHeight },
  );

  const zoomScale = zoomed ? 2 : 1;
  const displayFrame = {
    width: baseFrame.width * zoomScale,
    height: baseFrame.height * zoomScale,
  };

  const validBbox = isValidBbox(citation.bbox) ? citation.bbox : null;
  const bboxOverlayRect =
    validBbox && naturalSize && displayFrame.width > 0 && displayFrame.height > 0
      ? computeBboxOverlayRect(validBbox, displayFrame)
      : null;

  // Full-screen dark photo lightbox matching the Subject gallery viewer, with Cobalt BBox overlay.
  if (isPhoto) {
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
              accessibilityLabel={
                zoomed ? t('media.fitPhotoAria') : t('media.zoomInAria')
              }
              onPress={() => {
                if (photoStatus === 'loaded') {
                  setZoomed((prev) => !prev);
                }
              }}
              style={styles.lightboxPressArea}
            >
              {resolvedPhotoUri ? (
                <View
                  style={[
                    styles.imageFrameWrapper,
                    {
                      width: displayFrame.width,
                      height: displayFrame.height,
                    },
                  ]}
                >
                  <AuthenticatedImage
                    uri={resolvedPhotoUri}
                    headers={photoHeaders}
                    style={{
                      width: displayFrame.width,
                      height: displayFrame.height,
                      backgroundColor: '#000000',
                    }}
                    resizeMode="contain"
                    fallbackIconSize={32}
                    onLoadStatusChange={setPhotoStatus}
                    onImageDimensions={setNaturalSize}
                  />
                  {bboxOverlayRect && photoStatus !== 'error' ? (
                    <View
                      pointerEvents="none"
                      style={[
                        styles.bboxOverlay,
                        {
                          left: bboxOverlayRect.left,
                          top: bboxOverlayRect.top,
                          width: bboxOverlayRect.width,
                          height: bboxOverlayRect.height,
                        },
                      ]}
                    />
                  ) : null}
                </View>
              ) : null}
            </Pressable>
          </ScrollView>

          <View
            pointerEvents="box-none"
            style={[styles.lightboxTopBar, { paddingTop: Math.max(insets.top, 12) + 4 }]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.closePreviewAria')}
              hitSlop={10}
              onPress={onClose}
              style={({ pressed }) => [
                styles.lightboxCircleBtn,
                pressed && styles.lightboxCircleBtnPressed,
              ]}
            >
              <X size={20} color="#ffffff" strokeWidth={2} />
            </Pressable>

            <Text style={styles.lightboxTitlePill}>
              {pageBadgeLabel
                ? t('chat.sourcePhotoPage', { page: pageBadgeLabel })
                : t('chat.sourcePhoto')}
            </Text>

            <View style={styles.lightboxSpacer} />
          </View>

          <View
            pointerEvents="box-none"
            style={[
              styles.lightboxBottomBar,
              { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            ]}
          >
            {photoStatus === 'loaded' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={zoomed ? t('media.fitScreen') : t('media.zoomIn')}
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
        </View>
      </Modal>
    );
  }

  const docName = citation.fileName?.trim() || t('chat.thisDocument');
  const fallbackExcerpt = pageBadgeLabel
    ? t('chat.referencedExcerptWithPage', { name: docName, page: pageBadgeLabel })
    : t('chat.referencedExcerpt', { name: docName });

  const handleOpenFullDocument = async () => {
    const requestId = openDocRequestIdRef.current + 1;
    openDocRequestIdRef.current = requestId;
    setOpeningDoc(true);
    setOpenDocError(null);
    try {
      const { ext, mimeType, uti } = getMimeAndUtiForSourceType(
        sourceType,
        citation.fileName,
      );
      const encodedId = encodeURIComponent(citation.mediaId);

      if (Platform.OS === 'web') {
        const preferDownload = sourceType !== 'pdf';
        await openAuthenticatedFileOnWeb(
          `/api/media/${encodedId}/file?download=${preferDownload ? 'true' : 'false'}`,
          citation.fileName || 'document',
          mimeType,
          preferDownload,
        );
        return;
      }

      const localUri = await downloadAuthenticatedFile(
        `/api/media/${encodedId}/file?download=true`,
        citation.mediaId,
        ext,
        mimeType,
      );
      if (openDocRequestIdRef.current !== requestId) return;
      await shareCachedFile(localUri, mimeType, uti);
      void cleanupOldCachedDocs();
    } catch (err) {
      if (openDocRequestIdRef.current !== requestId) return;
      setOpenDocError(
        err instanceof Error ? err.message : t('media.openDocFailed'),
      );
    } finally {
      if (openDocRequestIdRef.current === requestId) {
        setOpeningDoc(false);
      }
    }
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
          <View style={styles.headerIconBox}>{renderSourceIcon(sourceType)}</View>
          <View style={styles.headerMeta}>
            <Text numberOfLines={1} style={styles.headerTitle}>
              {title}
            </Text>
            <View style={styles.headerBadges}>
              <Badge label={typeBadgeLabel} variant="primary" />
              {pageBadgeLabel ? <Badge label={pageBadgeLabel} variant="neutral" /> : null}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('chat.closePreviewAria')}
            onPress={onClose}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <X size={20} color={colors.ink} strokeWidth={1.75} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.docStack}>
            {resolvedCropUri ? (
              <Card style={styles.sectionCard}>
                <Text style={styles.sectionLabel}>{t('chat.citedFigurePreview')}</Text>
                <AuthenticatedImage
                  uri={resolvedCropUri}
                  headers={cropHeaders}
                  style={styles.cropImage}
                  resizeMode="contain"
                  fallbackIconSize={24}
                />
              </Card>
            ) : null}

            <Card style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>{t('chat.referencedExcerptTitle')}</Text>
              {loadingBlocks ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.loadingText}>{t('chat.loadingExcerpt')}</Text>
                </View>
              ) : matchedBlock && matchedBlock.contentMarkdown.trim() ? (
                <MathMarkdownView content={matchedBlock.contentMarkdown} compact />
              ) : (
                <Text style={styles.fallbackText}>{fallbackExcerpt}</Text>
              )}
            </Card>

            <View style={styles.docActionGroup}>
              <Button
                label={t('media.openFullDocument')}
                variant="primary"
                fullWidth
                loading={openingDoc}
                onPress={handleOpenFullDocument}
                icon={<ExternalLink size={16} color={colors.surface} strokeWidth={1.75} />}
              />
              {openDocError ? (
                <Text style={styles.errorText}>{openDocError}</Text>
              ) : null}
            </View>
          </View>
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
  lightboxTitlePill: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.9)',
    backgroundColor: 'rgba(17, 28, 45, 0.6)',
    paddingHorizontal: 14,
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
    paddingHorizontal: spacing.md,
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
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  headerIconBox: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMeta: {
    flex: 1,
    gap: 4,
  },
  headerTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    color: colors.ink,
  },
  headerBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
  photoCard: {
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  photoViewport: {
    width: '100%',
    minHeight: PHOTO_VIEWPORT_HEIGHT,
    backgroundColor: PHOTO_CANVAS_DARK,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoScroll: {
    width: '100%',
    backgroundColor: PHOTO_CANVAS_DARK,
  },
  photoScrollContent: {
    minWidth: '100%',
    minHeight: PHOTO_VIEWPORT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageFrameWrapper: {
    position: 'relative',
  },
  bboxOverlay: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: BBOX_FILL,
    borderRadius: radii.sm,
  },
  measuringPlaceholder: {
    height: PHOTO_VIEWPORT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  zoomToggleBtnPressed: {
    backgroundColor: colors.surfaceHover,
  },
  zoomToggleText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.ink,
  },
  docStack: {
    gap: spacing.md,
  },
  sectionCard: {
    gap: spacing.sm,
  },
  sectionLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  cropImage: {
    width: '100%',
    height: 200,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.xs,
  },
  loadingText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkMuted,
  },
  fallbackText: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSecondary,
  },
  docActionGroup: {
    gap: spacing.xs,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.danger,
  },
});
