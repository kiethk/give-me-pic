import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  FolderOpen,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  X,
} from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { apiClient, QuotaExceededError } from '../lib/api-client';
import { getAuthImageHeaders } from '../lib/auth-headers';
import {
  STUDIO_OUTPUT_LANGUAGES,
  type StudioOutputLanguageCode,
} from '../lib/i18n';
import { formatRelativeTimeLocalized } from '../lib/i18n-format';
import { listMedia } from '../lib/media-api';
import { isDocumentMedia } from '../lib/media-filters';
import {
  generateFlashcardDeck,
  generateQuiz,
  generateStudyGuide,
} from '../lib/studio-api';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import {
  MAX_SOURCE_MEDIA,
  type FlashcardDeckDetail,
  type MediaItem,
  type QuizDetail,
  type StudioArtifactType,
  type StudyGuideDetail,
  type Subject,
} from '../types/api';
import { AuthenticatedImage, BottomSheet, Button, Input } from './ui';

export interface GenerateStudioModalProps {
  visible: boolean;
  subjects: Subject[];
  defaultSubjectId?: string | null;
  defaultType?: StudioArtifactType;
  onClose: () => void;
  onGenerated: (
    type: StudioArtifactType,
    artifact: StudyGuideDetail | FlashcardDeckDetail | QuizDetail,
  ) => void;
  onQuotaExceeded: (message: string) => void;
}

const CARD_COUNT_OPTIONS = [8, 12, 16, 20] as const;
const QUESTION_COUNT_OPTIONS = [5, 10, 15, 20] as const;

function sanitizeSubjectId(
  activeSubjects: readonly Subject[],
  defaultSubjectId?: string | null,
): string {
  if (defaultSubjectId && activeSubjects.some((s) => s.id === defaultSubjectId)) {
    return defaultSubjectId;
  }
  return activeSubjects[0]?.id ?? '';
}

export function GenerateStudioModal({
  visible,
  subjects,
  defaultSubjectId,
  defaultType = 'guide',
  onClose,
  onGenerated,
  onQuotaExceeded,
}: GenerateStudioModalProps) {
  const { apiBaseUrl, accessToken } = useAuth();
  const { t, bcp47 } = useI18n();
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const tRef = useRef(t);
  tRef.current = t;

  const typeOptions = useMemo<
    Array<{
      value: StudioArtifactType;
      label: string;
      ctaLabel: string;
      Icon: typeof BookOpen;
    }>
  >(
    () => [
      {
        value: 'guide',
        label: t('studio.typeGuide'),
        ctaLabel: t('studio.generateGuideCta'),
        Icon: BookOpen,
      },
      {
        value: 'deck',
        label: t('studio.typeDeck'),
        ctaLabel: t('studio.generateDeckCta'),
        Icon: Layers,
      },
      {
        value: 'quiz',
        label: t('studio.typeQuiz'),
        ctaLabel: t('studio.generateQuizCta'),
        Icon: HelpCircle,
      },
    ],
    [t],
  );

  const activeSubjects = useMemo(
    () => subjects.filter((subject) => !subject.archived),
    [subjects],
  );

  const [artifactType, setArtifactType] = useState<StudioArtifactType>(defaultType);
  const [subjectId, setSubjectId] = useState('');
  const [subjectListOpen, setSubjectListOpen] = useState(false);
  const [outputLanguage, setOutputLanguage] = useState<StudioOutputLanguageCode>('auto');
  const [outputLanguageListOpen, setOutputLanguageListOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [cardCount, setCardCount] = useState<number>(12);
  const [questionCount, setQuestionCount] = useState<number>(10);

  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [previewTarget, setPreviewTarget] = useState<{ item: MediaItem; label: string } | null>(null);
  const [isLoadingMedia, setIsLoadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mediaRequestIdRef = useRef(0);
  const quotaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasVisibleRef = useRef(false);

  useEffect(() => {
    return () => {
      mediaRequestIdRef.current += 1;
      if (quotaTimerRef.current !== null) {
        clearTimeout(quotaTimerRef.current);
        quotaTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const justOpened = visible && !wasVisibleRef.current;
    wasVisibleRef.current = visible;

    if (justOpened) {
      setArtifactType(defaultType);
      setSubjectId(sanitizeSubjectId(activeSubjects, defaultSubjectId));
      setSubjectListOpen(false);
      setOutputLanguage('auto');
      setOutputLanguageListOpen(false);
      setTitle('');
      setCardCount(12);
      setQuestionCount(10);
      setSelectedMediaIds([]);
      setPreviewTarget(null);
      setMediaError(null);
      setSubmitError(null);
      setSubmitting(false);
    } else if (!visible) {
      mediaRequestIdRef.current += 1;
      setMediaItems([]);
      setSelectedMediaIds([]);
      setPreviewTarget(null);
      setIsLoadingMedia(false);
      setSubjectListOpen(false);
      setOutputLanguage('auto');
      setOutputLanguageListOpen(false);
      setSubmitting(false);
    }
  }, [activeSubjects, defaultSubjectId, defaultType, visible]);

  useEffect(() => {
    if (!visible) return;
    if (!subjectId) {
      mediaRequestIdRef.current += 1;
      setMediaItems([]);
      setSelectedMediaIds([]);
      setPreviewTarget(null);
      setIsLoadingMedia(false);
      setMediaError(null);
      return;
    }

    const requestId = mediaRequestIdRef.current + 1;
    mediaRequestIdRef.current = requestId;
    setIsLoadingMedia(true);
    setMediaError(null);
    setSelectedMediaIds([]);
    setPreviewTarget(null);
    setMediaItems([]);

    void (async () => {
      try {
        const items = await listMedia(subjectId);
        if (mediaRequestIdRef.current !== requestId) return;
        setMediaItems(items ?? []);
      } catch (err) {
        if (mediaRequestIdRef.current !== requestId) return;
        setMediaError(
          err instanceof Error ? err.message : tRef.current('studio.loadNotesFailed'),
        );
      } finally {
        if (mediaRequestIdRef.current === requestId) {
          setIsLoadingMedia(false);
        }
      }
    })();
  }, [subjectId, visible]);

  const completedMedia = useMemo(
    () =>
      mediaItems.filter(
        (item) => item.ocrStatus.toLowerCase() === 'completed',
      ),
    [mediaItems],
  );

  const sourceRows = useMemo(() => {
    let photoIndex = 0;
    return completedMedia.map((item) => {
      const isDoc = isDocumentMedia(item);
      let label: string;
      let kindLabel: string;
      if (isDoc) {
        label = item.fileName;
        kindLabel = (item.sourceType ?? t('studio.kindDocFallback')).toUpperCase();
      } else {
        photoIndex += 1;
        const caption = item.caption?.trim();
        label =
          caption && caption.length > 0
            ? caption
            : t('studio.lecturePhotoLabel', { number: photoIndex });
        kindLabel = t('studio.kindPhoto');
      }
      return { item, isDoc, label, kindLabel };
    });
  }, [completedMedia, t]);

  const selectedSubject = useMemo(
    () => activeSubjects.find((s) => s.id === subjectId) ?? null,
    [activeSubjects, subjectId],
  );

  const selectedSet = useMemo(
    () => new Set(selectedMediaIds),
    [selectedMediaIds],
  );

  const toggleMediaSelection = (id: string) => {
    setSelectedMediaIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((itemId) => itemId !== id);
      }
      if (prev.length >= MAX_SOURCE_MEDIA) {
        return prev;
      }
      return [...prev, id];
    });
  };

  const canSubmit =
    Boolean(subjectId) &&
    !isLoadingMedia &&
    completedMedia.length > 0 &&
    !submitting;

  const activeTypeOption =
    typeOptions.find((opt) => opt.value === artifactType) ?? typeOptions[0];

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setSubmitting(true);
    setSubmitError(null);
    const trimmedTitle = title.trim() || undefined;
    const mediaIds = selectedMediaIds.length > 0 ? selectedMediaIds : undefined;

    try {
      let result: StudyGuideDetail | FlashcardDeckDetail | QuizDetail;
      if (artifactType === 'guide') {
        result = await generateStudyGuide({
          subjectId,
          mediaIds,
          title: trimmedTitle,
          outputLanguage,
        });
      } else if (artifactType === 'deck') {
        result = await generateFlashcardDeck({
          subjectId,
          mediaIds,
          title: trimmedTitle,
          cardCount,
          outputLanguage,
        });
      } else {
        result = await generateQuiz({
          subjectId,
          mediaIds,
          title: trimmedTitle,
          questionCount,
          outputLanguage,
        });
      }
      onGenerated(artifactType, result);
      onClose();
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        const message = err.message || t('studio.quotaLimitReached');
        setSubmitting(false);
        onClose();
        if (quotaTimerRef.current !== null) {
          clearTimeout(quotaTimerRef.current);
          quotaTimerRef.current = null;
        }
        const delay = Platform.OS === 'ios' ? 200 : 0;
        quotaTimerRef.current = setTimeout(() => {
          quotaTimerRef.current = null;
          onQuotaExceeded(message);
        }, delay);
        return;
      }
      setSubmitError(
        err instanceof Error ? err.message : t('studio.generationStartFailed'),
      );
      setSubmitting(false);
    }
  };

  const countOptions =
    artifactType === 'deck'
      ? CARD_COUNT_OPTIONS
      : artifactType === 'quiz'
        ? QUESTION_COUNT_OPTIONS
        : null;
  const activeCountValue = artifactType === 'deck' ? cardCount : questionCount;

  const resolveImageUri = (url: string | null | undefined): string | null => {
    if (!url) return null;
    if (/^https?:\/\//i.test(url)) return url;
    if (!apiBaseUrl) return null;
    try {
      return apiClient.resolveUrl(url);
    } catch {
      return null;
    }
  };

  const handleSheetClose = () => {
    if (previewTarget) {
      setPreviewTarget(null);
      return;
    }
    if (!submitting) {
      onClose();
    }
  };

  const previewUri = previewTarget ? resolveImageUri(previewTarget.item.url) : null;
  const previewHeaders = previewUri
    ? getAuthImageHeaders(previewUri, apiBaseUrl, accessToken)
    : undefined;
  const previewFitWidth = Math.max(200, winWidth - 24);
  const previewFitHeight = Math.max(220, winHeight - insets.top - insets.bottom - 140);

  const previewOverlay = previewTarget ? (
    <View
      style={[
        styles.previewOverlay,
        {
          paddingTop: insets.top + 8,
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      <View style={styles.previewHeader}>
        <View style={styles.previewHeaderCopy}>
          <Text numberOfLines={1} style={styles.previewTitle}>
            {previewTarget.label}
          </Text>
          <Text numberOfLines={1} style={styles.previewMeta}>
            {formatRelativeTimeLocalized(previewTarget.item.createdAt, t, bcp47)}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('media.closePhoto')}
          hitSlop={8}
          onPress={() => setPreviewTarget(null)}
          style={({ pressed }) => [
            styles.previewCloseBtn,
            pressed && styles.previewCloseBtnPressed,
          ]}
        >
          <X size={20} color="#ffffff" strokeWidth={1.75} />
        </Pressable>
      </View>

      <View style={styles.previewCanvas}>
        {previewUri ? (
          <AuthenticatedImage
            uri={previewUri}
            headers={previewHeaders}
            style={{ width: previewFitWidth, height: previewFitHeight }}
            resizeMode="contain"
          />
        ) : (
          <ImageIcon size={40} color="rgba(255,255,255,0.5)" strokeWidth={1.5} />
        )}
      </View>
    </View>
  ) : undefined;

  return (
    <BottomSheet
      visible={visible}
      onClose={handleSheetClose}
      scrollable
      title={t('studio.modalSheetTitle')}
      overlay={previewOverlay}
    >
      <View style={styles.form}>
        {submitError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{submitError}</Text>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('studio.chooseType')}</Text>
          <View style={styles.typeGrid}>
            {typeOptions.map(({ value, label, Icon }) => {
              const selected = artifactType === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setArtifactType(value)}
                  style={({ pressed }) => [
                    styles.typeTile,
                    selected && styles.typeTileActive,
                    pressed && !selected && styles.pressedSubtle,
                  ]}
                >
                  <Icon
                    size={18}
                    color={selected ? colors.primary : colors.inkSecondary}
                    strokeWidth={1.75}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.typeTileLabel,
                      selected && styles.typeTileLabelActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('studio.subjectLabel')}</Text>
          {activeSubjects.length === 0 ? (
            <View style={styles.inlineEmpty}>
              <Text style={styles.inlineEmptyText}>
                {t('studio.noActiveSubjects')}
              </Text>
            </View>
          ) : (
            <View style={styles.selectorWrap}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('studio.selectSubjectAria')}
                accessibilityState={{ expanded: subjectListOpen }}
                onPress={() => {
                  setSubjectListOpen((prev) => {
                    const next = !prev;
                    if (next) setOutputLanguageListOpen(false);
                    return next;
                  });
                }}
                style={({ pressed }) => [
                  styles.selectorButton,
                  subjectListOpen && styles.selectorButtonOpen,
                  pressed && styles.pressedSubtle,
                ]}
              >
                <FolderOpen size={17} color={colors.primary} strokeWidth={1.75} />
                <Text numberOfLines={1} style={styles.selectorValue}>
                  {selectedSubject ? selectedSubject.name : t('studio.chooseSubjectPlaceholder')}
                </Text>
                <ChevronDown
                  size={17}
                  color={colors.inkMuted}
                  strokeWidth={1.75}
                />
              </Pressable>

              {subjectListOpen ? (
                <View style={styles.inlineList}>
                  {activeSubjects.map((subject, index) => {
                    const isSelected = subject.id === subjectId;
                    const isLast = index === activeSubjects.length - 1;
                    return (
                      <Pressable
                        key={subject.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => {
                          setSubjectId(subject.id);
                          setSubjectListOpen(false);
                        }}
                        style={({ pressed }) => [
                          styles.inlineRow,
                          !isLast && styles.rowDivider,
                          isSelected && styles.inlineRowActive,
                          pressed && !isSelected && styles.pressedSubtle,
                        ]}
                      >
                        <View style={styles.inlineRowCopy}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.inlineRowTitle,
                              isSelected && styles.inlineRowTitleActive,
                            ]}
                          >
                            {subject.name}
                          </Text>
                          {subject.semester ? (
                            <Text numberOfLines={1} style={styles.inlineRowMeta}>
                              {subject.semester}
                            </Text>
                          ) : null}
                        </View>
                        {isSelected ? (
                          <Check size={17} color={colors.primary} strokeWidth={1.75} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          )}
        </View>

        <Input
          label={t('studio.titleLabel')}
          maxLength={120}
          placeholder={t('studio.titlePlaceholder')}
          value={title}
          onChangeText={setTitle}
          editable={!submitting}
        />

        {countOptions ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>
              {artifactType === 'deck' ? t('studio.cardCountField') : t('studio.questionCountField')}
            </Text>
            <View style={styles.chipRow}>
              {countOptions.map((count) => {
                const selected = activeCountValue === count;
                return (
                  <Pressable
                    key={count}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() =>
                      artifactType === 'deck'
                        ? setCardCount(count)
                        : setQuestionCount(count)
                    }
                    style={({ pressed }) => [
                      styles.countChip,
                      selected && styles.countChipActive,
                      pressed && !selected && styles.pressedSubtle,
                    ]}
                  >
                    <Text
                      style={[
                        styles.countChipText,
                        selected && styles.countChipTextActive,
                      ]}
                    >
                      {count}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('studioOutputLanguage.label')}</Text>
          <View style={styles.selectorWrap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('studio.selectOutputLanguageAria')}
              accessibilityState={{ expanded: outputLanguageListOpen }}
              onPress={() => {
                setOutputLanguageListOpen((prev) => {
                  const next = !prev;
                  if (next) setSubjectListOpen(false);
                  return next;
                });
              }}
              style={({ pressed }) => [
                styles.selectorButton,
                outputLanguageListOpen && styles.selectorButtonOpen,
                pressed && styles.pressedSubtle,
              ]}
            >
              <Globe size={17} color={colors.primary} strokeWidth={1.75} />
              <Text numberOfLines={1} style={styles.selectorValue}>
                {t(`studioOutputLanguage.${outputLanguage}`)}
              </Text>
              <ChevronDown
                size={17}
                color={colors.inkMuted}
                strokeWidth={1.75}
              />
            </Pressable>

            {outputLanguageListOpen ? (
              <View style={styles.inlineList}>
                {STUDIO_OUTPUT_LANGUAGES.map((opt, index) => {
                  const isSelected = opt.code === outputLanguage;
                  const isLast = index === STUDIO_OUTPUT_LANGUAGES.length - 1;
                  const label = t(`studioOutputLanguage.${opt.code}`);
                  const showEnglishMeta =
                    opt.code !== 'auto' && opt.englishLabel !== opt.nativeLabel;
                  return (
                    <Pressable
                      key={opt.code}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => {
                        setOutputLanguage(opt.code);
                        setOutputLanguageListOpen(false);
                      }}
                      style={({ pressed }) => [
                        styles.inlineRow,
                        !isLast && styles.rowDivider,
                        isSelected && styles.inlineRowActive,
                        pressed && !isSelected && styles.pressedSubtle,
                      ]}
                    >
                      <View style={styles.inlineRowCopy}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.inlineRowTitle,
                            isSelected && styles.inlineRowTitleActive,
                          ]}
                        >
                          {label}
                        </Text>
                        {showEnglishMeta ? (
                          <Text numberOfLines={1} style={styles.inlineRowMeta}>
                            {opt.englishLabel}
                          </Text>
                        ) : null}
                      </View>
                      {isSelected ? (
                        <Check size={17} color={colors.primary} strokeWidth={1.75} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.mediaHeaderRow}>
            <Text style={styles.sectionLabel}>{t('studio.sourcesLabel')}</Text>
            <Text style={styles.monoCounter}>
              {t('studio.selectedCounter', {
                selected: selectedMediaIds.length,
                max: MAX_SOURCE_MEDIA,
              })}
            </Text>
          </View>

          {!subjectId ? (
            <View style={styles.inlineEmpty}>
              <Text style={styles.inlineEmptyText}>
                {t('studio.chooseSubjectForNotes')}
              </Text>
            </View>
          ) : isLoadingMedia ? (
            <View style={styles.mediaLoading}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.inlineEmptyText}>{t('studio.loadingProcessedNotes')}</Text>
            </View>
          ) : mediaError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{mediaError}</Text>
            </View>
          ) : sourceRows.length === 0 ? (
            <View style={styles.inlineEmpty}>
              <Text style={styles.inlineEmptyText}>
                {t('studio.noCompletedNotes')}
              </Text>
            </View>
          ) : (
            <View style={styles.mediaListWrap}>
              <View style={styles.mediaHintRow}>
                <Text style={styles.mediaHintText}>
                  {t('studio.leaveUnselectedHint', { max: MAX_SOURCE_MEDIA })}
                </Text>
                {selectedMediaIds.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
                    onPress={() => setSelectedMediaIds([])}
                  >
                    <Text style={styles.clearLink}>{t('common.clear')}</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.inlineList}>
                {sourceRows.map(({ item, isDoc, label, kindLabel }, index) => {
                  const isSelected = selectedSet.has(item.id);
                  const reachedCap =
                    !isSelected && selectedMediaIds.length >= MAX_SOURCE_MEDIA;
                  const isLast = index === sourceRows.length - 1;

                  const thumbUri = !isDoc ? resolveImageUri(item.url) : null;
                  const thumbHeaders = thumbUri
                    ? getAuthImageHeaders(thumbUri, apiBaseUrl, accessToken)
                    : undefined;

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.mediaRow,
                        !isLast && styles.rowDivider,
                        isSelected && styles.inlineRowActive,
                      ]}
                    >
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityLabel={label}
                        accessibilityState={{
                          checked: isSelected,
                          disabled: reachedCap,
                        }}
                        disabled={reachedCap}
                        hitSlop={6}
                        onPress={() => toggleMediaSelection(item.id)}
                        style={[
                          styles.checkboxTouch,
                          reachedCap && styles.rowDisabled,
                        ]}
                      >
                        <View
                          style={[
                            styles.checkbox,
                            isSelected && styles.checkboxActive,
                          ]}
                        >
                          {isSelected ? (
                            <Check size={13} color={colors.surface} strokeWidth={2.5} />
                          ) : null}
                        </View>
                      </Pressable>

                      {!isDoc && thumbUri ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t('studio.previewSourcePhotoAria', { label })}
                          onPress={() => {
                            Keyboard.dismiss();
                            setPreviewTarget({ item, label });
                          }}
                          style={({ pressed }) => [
                            styles.thumbBtn,
                            pressed && styles.thumbBtnPressed,
                          ]}
                        >
                          <AuthenticatedImage
                            uri={thumbUri}
                            headers={thumbHeaders}
                            style={styles.mediaThumb}
                            resizeMode="cover"
                          />
                        </Pressable>
                      ) : (
                        <View style={[styles.mediaDocBadge, reachedCap && styles.rowDisabled]}>
                          {isDoc ? (
                            <FileText size={16} color={colors.primary} strokeWidth={1.75} />
                          ) : (
                            <ImageIcon size={16} color={colors.inkSecondary} strokeWidth={1.75} />
                          )}
                        </View>
                      )}

                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{
                          checked: isSelected,
                          disabled: reachedCap,
                        }}
                        disabled={reachedCap}
                        onPress={() => toggleMediaSelection(item.id)}
                        style={({ pressed }) => [
                          styles.mediaInfoPressable,
                          reachedCap && styles.rowDisabled,
                          pressed && !reachedCap && !isSelected && styles.pressedSubtle,
                        ]}
                      >
                        <Text numberOfLines={1} style={styles.mediaLabel}>
                          {label}
                        </Text>
                        <Text style={styles.mediaKind}>{kindLabel}</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
          )}
        </View>

        <View style={styles.actions}>
          <Button
            label={t('common.cancel')}
            variant="outline"
            onPress={onClose}
            disabled={submitting}
            style={styles.cancelBtn}
          />
          <Button
            label={activeTypeOption.ctaLabel}
            loading={submitting}
            disabled={!canSubmit}
            onPress={() => void handleSubmit()}
            style={styles.submitBtn}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 12,
    paddingBottom: spacing.xs,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dangerInk,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: -0.05,
    color: colors.ink,
  },
  typeGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  typeTile: {
    flex: 1,
    minHeight: 62,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 10,
    gap: 6,
  },
  typeTileActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  typeTileLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSecondary,
    textAlign: 'center',
  },
  typeTileLabelActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  selectorWrap: {
    gap: 6,
  },
  selectorButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  selectorButtonOpen: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  selectorValue: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    color: colors.ink,
  },
  inlineList: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
  },
  inlineRowActive: {
    backgroundColor: colors.primarySoft,
  },
  inlineRowCopy: {
    flex: 1,
    gap: 2,
  },
  inlineRowTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    color: colors.ink,
  },
  inlineRowTitleActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  inlineRowMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  pressedSubtle: {
    backgroundColor: colors.surfaceHover,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  countChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  countChipText: {
    fontFamily: fontFamilies.mono,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  countChipTextActive: {
    fontFamily: fontFamilies.monoBold,
    color: colors.primary,
  },
  mediaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  monoCounter: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  mediaListWrap: {
    gap: 8,
  },
  mediaHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mediaHintText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkMuted,
  },
  clearLink: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    color: colors.primary,
  },
  mediaLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: 18,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  inlineEmpty: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  inlineEmptyText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkMuted,
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 60,
  },
  checkboxTouch: {
    width: 28,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  thumbBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSubtle,
  },
  thumbBtnPressed: {
    opacity: 0.75,
  },
  mediaThumb: {
    width: 44,
    height: 44,
  },
  mediaDocBadge: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaInfoPressable: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderRadius: radii.sm,
  },
  mediaLabel: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.ink,
  },
  mediaKind: {
    flexShrink: 0,
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  previewOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(10, 15, 26, 0.96)',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  previewHeaderCopy: {
    flex: 1,
    gap: 2,
  },
  previewTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: '#ffffff',
  },
  previewMeta: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    color: 'rgba(255, 255, 255, 0.72)',
  },
  previewCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  previewCloseBtnPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  previewCanvas: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  cancelBtn: {
    flex: 0.85,
    paddingHorizontal: 10,
  },
  submitBtn: {
    flex: 2,
    paddingHorizontal: 10,
  },
});
