import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  FolderOpen,
  HelpCircle,
  Image as ImageIcon,
  Layers,
} from 'lucide-react-native';
import { QuotaExceededError } from '../lib/api-client';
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
import { BottomSheet, Button, Input } from './ui';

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

const TYPE_OPTIONS: Array<{
  value: StudioArtifactType;
  label: string;
  ctaLabel: string;
  Icon: typeof BookOpen;
}> = [
  {
    value: 'guide',
    label: 'Study Guide',
    ctaLabel: 'Generate Study Guide',
    Icon: BookOpen,
  },
  {
    value: 'deck',
    label: 'Flashcards',
    ctaLabel: 'Generate Flashcards',
    Icon: Layers,
  },
  {
    value: 'quiz',
    label: 'Quiz',
    ctaLabel: 'Generate Quiz',
    Icon: HelpCircle,
  },
];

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
  const activeSubjects = useMemo(
    () => subjects.filter((subject) => !subject.archived),
    [subjects],
  );

  const [artifactType, setArtifactType] = useState<StudioArtifactType>(defaultType);
  const [subjectId, setSubjectId] = useState('');
  const [subjectListOpen, setSubjectListOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [cardCount, setCardCount] = useState<number>(12);
  const [questionCount, setQuestionCount] = useState<number>(10);

  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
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
      setTitle('');
      setCardCount(12);
      setQuestionCount(10);
      setSelectedMediaIds([]);
      setMediaError(null);
      setSubmitError(null);
      setSubmitting(false);
    } else if (!visible) {
      mediaRequestIdRef.current += 1;
      setMediaItems([]);
      setSelectedMediaIds([]);
      setIsLoadingMedia(false);
      setSubjectListOpen(false);
      setSubmitting(false);
    }
  }, [activeSubjects, defaultSubjectId, defaultType, visible]);

  useEffect(() => {
    if (!visible) return;
    if (!subjectId) {
      mediaRequestIdRef.current += 1;
      setMediaItems([]);
      setSelectedMediaIds([]);
      setIsLoadingMedia(false);
      setMediaError(null);
      return;
    }

    const requestId = mediaRequestIdRef.current + 1;
    mediaRequestIdRef.current = requestId;
    setIsLoadingMedia(true);
    setMediaError(null);
    setSelectedMediaIds([]);
    setMediaItems([]);

    void (async () => {
      try {
        const items = await listMedia(subjectId);
        if (mediaRequestIdRef.current !== requestId) return;
        setMediaItems(items ?? []);
      } catch (err) {
        if (mediaRequestIdRef.current !== requestId) return;
        setMediaError(
          err instanceof Error ? err.message : 'Unable to load source notes.',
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
        kindLabel = (item.sourceType ?? 'doc').toUpperCase();
      } else {
        photoIndex += 1;
        const caption = item.caption?.trim();
        label = caption && caption.length > 0 ? caption : `Lecture photo ${photoIndex}`;
        kindLabel = 'Photo';
      }
      return { item, isDoc, label, kindLabel };
    });
  }, [completedMedia]);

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
    TYPE_OPTIONS.find((opt) => opt.value === artifactType) ?? TYPE_OPTIONS[0];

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
        });
      } else if (artifactType === 'deck') {
        result = await generateFlashcardDeck({
          subjectId,
          mediaIds,
          title: trimmedTitle,
          cardCount,
        });
      } else {
        result = await generateQuiz({
          subjectId,
          mediaIds,
          title: trimmedTitle,
          questionCount,
        });
      }
      onGenerated(artifactType, result);
      onClose();
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        const message = err.message || 'You have reached your monthly Study Studio limit.';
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
        err instanceof Error ? err.message : 'Unable to start generation. Try again.',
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

  return (
    <BottomSheet
      visible={visible}
      onClose={submitting ? () => {} : onClose}
      scrollable
      title="Generate in Study Studio"
    >
      <View style={styles.form}>
        {submitError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{submitError}</Text>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Type</Text>
          <View style={styles.typeGrid}>
            {TYPE_OPTIONS.map(({ value, label, Icon }) => {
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
          <Text style={styles.sectionLabel}>Subject</Text>
          {activeSubjects.length === 0 ? (
            <View style={styles.inlineEmpty}>
              <Text style={styles.inlineEmptyText}>
                No active subjects yet. Create one in the Subjects tab first.
              </Text>
            </View>
          ) : (
            <View style={styles.selectorWrap}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Select subject"
                accessibilityState={{ expanded: subjectListOpen }}
                onPress={() => setSubjectListOpen((prev) => !prev)}
                style={({ pressed }) => [
                  styles.selectorButton,
                  subjectListOpen && styles.selectorButtonOpen,
                  pressed && styles.pressedSubtle,
                ]}
              >
                <FolderOpen size={17} color={colors.primary} strokeWidth={1.75} />
                <Text numberOfLines={1} style={styles.selectorValue}>
                  {selectedSubject ? selectedSubject.name : 'Choose a subject'}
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
          label="Title (optional)"
          maxLength={120}
          placeholder="Auto-generated from your notes"
          value={title}
          onChangeText={setTitle}
          editable={!submitting}
        />

        {countOptions ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>
              {artifactType === 'deck' ? 'Card count' : 'Question count'}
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
          <View style={styles.mediaHeaderRow}>
            <Text style={styles.sectionLabel}>Source notes</Text>
            <Text style={styles.monoCounter}>
              {selectedMediaIds.length} / {MAX_SOURCE_MEDIA} selected
            </Text>
          </View>

          {!subjectId ? (
            <View style={styles.inlineEmpty}>
              <Text style={styles.inlineEmptyText}>
                Choose a subject to load processed notes.
              </Text>
            </View>
          ) : isLoadingMedia ? (
            <View style={styles.mediaLoading}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.inlineEmptyText}>Loading processed notes...</Text>
            </View>
          ) : mediaError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{mediaError}</Text>
            </View>
          ) : sourceRows.length === 0 ? (
            <View style={styles.inlineEmpty}>
              <Text style={styles.inlineEmptyText}>
                No completed notes in this subject yet. Upload photos or documents and wait for OCR to finish.
              </Text>
            </View>
          ) : (
            <View style={styles.mediaListWrap}>
              <View style={styles.mediaHintRow}>
                <Text style={styles.mediaHintText}>
                  Leave unselected to use up to {MAX_SOURCE_MEDIA} processed notes.
                </Text>
                {selectedMediaIds.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
                    onPress={() => setSelectedMediaIds([])}
                  >
                    <Text style={styles.clearLink}>Clear</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.inlineList}>
                {sourceRows.map(({ item, isDoc, label, kindLabel }, index) => {
                  const isSelected = selectedSet.has(item.id);
                  const reachedCap =
                    !isSelected && selectedMediaIds.length >= MAX_SOURCE_MEDIA;
                  const isLast = index === sourceRows.length - 1;

                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{
                        checked: isSelected,
                        disabled: reachedCap,
                      }}
                      disabled={reachedCap}
                      onPress={() => toggleMediaSelection(item.id)}
                      style={({ pressed }) => [
                        styles.mediaRow,
                        !isLast && styles.rowDivider,
                        isSelected && styles.inlineRowActive,
                        reachedCap && styles.rowDisabled,
                        pressed && !reachedCap && !isSelected && styles.pressedSubtle,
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
                      <View style={styles.mediaIconWrap}>
                        {isDoc ? (
                          <FileText size={16} color={colors.inkSecondary} strokeWidth={1.75} />
                        ) : (
                          <ImageIcon size={16} color={colors.inkSecondary} strokeWidth={1.75} />
                        )}
                      </View>
                      <Text numberOfLines={1} style={styles.mediaLabel}>
                        {label}
                      </Text>
                      <Text style={styles.mediaKind}>{kindLabel}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </View>

        <View style={styles.actions}>
          <Button
            label="Cancel"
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
    paddingVertical: 11,
    minHeight: 46,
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
  mediaIconWrap: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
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
