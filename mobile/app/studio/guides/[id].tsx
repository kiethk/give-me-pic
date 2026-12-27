import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  useRouter,
} from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  FileDown,
  FileText,
  Image as ImageIcon,
  List,
  MoreHorizontal,
  Presentation,
  Printer,
  Trash2,
} from 'lucide-react-native';
import type { WebViewProps } from 'react-native-webview';
import { CitationPreviewModal } from '../../../src/components/CitationPreviewModal';
import { useAuth } from '../../../src/context/AuthContext';
import { useI18n } from '../../../src/context/I18nContext';
import {
  ActionSheet,
  Badge,
  BottomSheet,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
  type ActionSheetOption,
} from '../../../src/components/ui';
import { inferCitationSourceType } from '../../../src/lib/citation-helpers';
import { formatRelativeTimeLocalized } from '../../../src/lib/i18n-format';
import type { TranslationKey } from '../../../src/lib/i18n';
import { loadGuideCropDataUris } from '../../../src/lib/guide-crops';
import { exportGuideAsMarkdown, exportGuideAsPdf } from '../../../src/lib/guide-export';
import {
  MAX_GUIDE_INLINE_CROPS,
  MAX_GUIDE_MARKDOWN_LENGTH,
  buildGuideWebViewHtml,
  extractGuideOutlineHeadings,
  extractSafeCropPaths,
  renderGuideHtmlWithCrops,
  sanitizeGuideMarkdown,
  validateGuideDraft,
  type GuideOutlineHeading,
} from '../../../src/lib/guide-markdown';
import { KATEX_OFFLINE_CSS } from '../../../src/lib/katex-offline-assets';
import { DAYLIGHT_PAPER_MARKDOWN_CSS } from '../../../src/lib/markdown-math';
import {
  deleteStudyGuide,
  getStudyGuide,
  updateStudyGuide,
} from '../../../src/lib/studio-api';
import { colors, fontFamilies, radii, spacing, typography } from '../../../src/theme/tokens';
import type { ChatCitation, StudyGuideDetail } from '../../../src/types/api';

interface NativeWebViewHandle {
  injectJavaScript: (script: string) => void;
}

const NativeWebView:
  | React.ComponentType<WebViewProps & React.RefAttributes<NativeWebViewHandle>>
  | null =
  Platform.OS === 'web'
    ? null
    : (
        require('react-native-webview') as {
          WebView: React.ComponentType<
            WebViewProps & React.RefAttributes<NativeWebViewHandle>
          >;
        }
      ).WebView;

const LOCAL_BASE_URL = 'https://local.givemepic.invalid/';
const WEB_GUIDE_STYLE_ID = 'gmp-guide-katex-offline-css';
const AUTOSAVE_DEBOUNCE_MS = 1200;
const CHAR_COUNTER_THRESHOLD = 180_000;
const POLL_INTERVAL_MS = 2000;

type ViewMode = 'read' | 'edit';
type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

const WEB_GUIDE_EXTRA_CSS = `
.gmp-guide-web-body.gmp-md-body {
  font-size: 15px;
  line-height: 1.66;
}
.gmp-guide-web-body.gmp-md-body h1 {
  font-size: 21px;
  margin: 22px 0 8px;
  scroll-margin-top: 16px;
}
.gmp-guide-web-body.gmp-md-body h2 {
  font-size: 18px;
  margin: 18px 0 7px;
  scroll-margin-top: 16px;
}
.gmp-guide-web-body.gmp-md-body h3 {
  font-size: 15.5px;
  margin: 14px 0 5px;
  scroll-margin-top: 16px;
}
.gmp-guide-web-body .gmp-crop-figure {
  margin: 14px 0;
  padding: 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  text-align: center;
}
.gmp-guide-web-body .gmp-crop-figure img {
  max-width: 100%;
  height: auto;
  border-radius: 8px;
  display: block;
  margin: 0 auto;
}
`.trim();

function ensureWebGuideStylesInjected(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return;
  }
  if (document.getElementById(WEB_GUIDE_STYLE_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = WEB_GUIDE_STYLE_ID;
  style.textContent = `${KATEX_OFFLINE_CSS}\n${DAYLIGHT_PAPER_MARKDOWN_CSS}\n${WEB_GUIDE_EXTRA_CSS}`;
  document.head.appendChild(style);
}

function createNonce(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    const code = seed.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `guide${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

function getCitationIcon(citation: ChatCitation) {
  const sourceType = inferCitationSourceType(citation);
  if (sourceType === 'image') {
    return <ImageIcon size={17} color={colors.primary} strokeWidth={1.75} />;
  }
  if (sourceType === 'pptx') {
    return <Presentation size={17} color={colors.primary} strokeWidth={1.75} />;
  }
  return <FileText size={17} color={colors.primary} strokeWidth={1.75} />;
}

const VALIDATION_ERROR_KEYS: Record<string, TranslationKey> = {
  'Title must not be blank.': 'guide.validationTitleBlank',
  'Title must not exceed 255 characters.': 'guide.validationTitleTooLong',
  'Title contains disallowed markup.': 'guide.validationTitleMarkup',
  'Study guide must not exceed 200,000 characters.': 'guide.validationBodyTooLong',
  'Study guide contains disallowed HTML or URI scheme.': 'guide.validationBodyMarkup',
  'Reference-style Markdown images are not allowed.': 'guide.validationRefImages',
  'Study guide images must reference valid internal cropped figure URLs.':
    'guide.validationImageUrl',
};

function getCitationTypeLabel(citation: ChatCitation, photoLabel: string): string {
  const sourceType = inferCitationSourceType(citation);
  switch (sourceType) {
    case 'pdf':
      return 'PDF';
    case 'docx':
      return 'DOCX';
    case 'pptx':
      return 'PPTX';
    default:
      return photoLabel;
  }
}

export default function StudyGuideScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guideId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, locale, bcp47 } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;

  const translateValidationError = useCallback(
    (rawError: string): string => {
      const key = VALIDATION_ERROR_KEYS[rawError];
      return key ? t(key) : rawError;
    },
    [t],
  );

  const [guide, setGuide] = useState<StudyGuideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mode, setMode] = useState<ViewMode>('read');
  const [titleDraft, setTitleDraft] = useState('');
  const [markdownDraft, setMarkdownDraft] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [cropDataUris, setCropDataUris] = useState<Record<string, string>>({});
  const [skippedCropsCount, setSkippedCropsCount] = useState(0);

  const [outlineOpen, setOutlineOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [exitSheetOpen, setExitSheetOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState<'md' | 'pdf' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedCitation, setSelectedCitation] = useState<ChatCitation | null>(null);

  const webViewRef = useRef<NativeWebViewHandle | null>(null);
  const markdownInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const mountedRef = useRef(true);
  const hydratedRef = useRef(false);
  const titleDraftRef = useRef('');
  const markdownDraftRef = useRef('');
  const savedSnapshotRef = useRef<{ title: string; contentMarkdown: string }>({
    title: '',
    contentMarkdown: '',
  });
  const isDirtyRef = useRef(false);
  const bypassGuardRef = useRef(false);
  const deletedRef = useRef(false);
  const inFlightRef = useRef(false);
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);
  const needsFlushRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRepeatRef = useRef<(() => void) | null>(null);
  const [isDeleted, setIsDeleted] = useState(false);

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearDebounce();
      if (modalTimerRef.current) {
        clearTimeout(modalTimerRef.current);
        modalTimerRef.current = null;
      }
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, [clearDebounce]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      ensureWebGuideStylesInjected();
    }
  }, []);

  const hydrateFromServerGuide = useCallback((loaded: StudyGuideDetail) => {
    hydratedRef.current = true;
    savedSnapshotRef.current = {
      title: loaded.title,
      contentMarkdown: loaded.contentMarkdown,
    };
    titleDraftRef.current = loaded.title;
    markdownDraftRef.current = loaded.contentMarkdown;
    setTitleDraft(loaded.title);
    setMarkdownDraft(loaded.contentMarkdown);
    isDirtyRef.current = false;
    setIsDirty(false);
    setSaveStatus('saved');
    setSaveErrorMsg(null);
    setValidationError(null);
  }, []);

  const fetchGuide = useCallback(async () => {
    if (!guideId) {
      setLoadError(tRef.current('guide.missingId'));
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    hydratedRef.current = false;
    try {
      const data = await getStudyGuide(guideId);
      if (!mountedRef.current || deletedRef.current) return;
      setGuide(data);
      if (data.status === 'ready') {
        hydrateFromServerGuide(data);
      }
    } catch (err) {
      if (!mountedRef.current || deletedRef.current) return;
      setLoadError(
        err instanceof Error ? err.message : tRef.current('guide.loadFailed'),
      );
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [guideId, hydrateFromServerGuide]);

  useEffect(() => {
    void fetchGuide();
  }, [fetchGuide]);

  // Poll every 2s while generating, pausing when app leaves foreground.
  useEffect(() => {
    if (!guideId || guide?.status !== 'generating' || deletedRef.current) {
      return;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let currentAppState = AppState.currentState;

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const pollOnce = async () => {
      if (!active || deletedRef.current || currentAppState !== 'active') return;
      try {
        const fresh = await getStudyGuide(guideId);
        if (!active || deletedRef.current) return;
        setGuide(fresh);
        if (fresh.status === 'ready') {
          if (!hydratedRef.current) {
            hydrateFromServerGuide(fresh);
          }
          return;
        }
        if (fresh.status === 'failed') {
          return;
        }
      } catch {
        // Keep polling quietly on transient network errors.
      }
      if (active && !deletedRef.current && currentAppState === 'active') {
        timer = setTimeout(() => void pollOnce(), POLL_INTERVAL_MS);
      }
    };

    if (currentAppState === 'active') {
      timer = setTimeout(() => void pollOnce(), POLL_INTERVAL_MS);
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      currentAppState = nextState;
      clearTimer();
      if (nextState === 'active' && active && !deletedRef.current) {
        void pollOnce();
      }
    });

    return () => {
      active = false;
      clearTimer();
      subscription.remove();
    };
  }, [guideId, guide?.status, hydrateFromServerGuide]);

  const flushSave = useCallback(async (): Promise<boolean> => {
    clearDebounce();
    if (!guideId || deletedRef.current) {
      return true;
    }

    if (inFlightRef.current && inFlightPromiseRef.current) {
      needsFlushRef.current = true;
      return inFlightPromiseRef.current;
    }

    const runner = (async (): Promise<boolean> => {
      inFlightRef.current = true;
      try {
        do {
          needsFlushRef.current = false;
          if (deletedRef.current || !mountedRef.current) {
            return true;
          }

          const currentTitle = titleDraftRef.current;
          const currentMd = markdownDraftRef.current;
          const dirtyNow =
            currentTitle.trim() !== savedSnapshotRef.current.title.trim() ||
            currentMd !== savedSnapshotRef.current.contentMarkdown;

          if (!dirtyNow) {
            isDirtyRef.current = false;
            setIsDirty(false);
            setValidationError(null);
            setSaveErrorMsg(null);
            setSaveStatus('saved');
            return true;
          }

          const validation = validateGuideDraft(currentTitle, currentMd);
          if (!validation.ok) {
            setValidationError(translateValidationError(validation.error));
            setSaveErrorMsg(null);
            setSaveStatus('error');
            return false;
          }

          setValidationError(null);
          setSaveErrorMsg(null);
          setSaveStatus('saving');

          try {
            const updated = await updateStudyGuide(guideId, {
              title: validation.title,
              contentMarkdown: validation.contentMarkdown,
            });
            if (deletedRef.current || !mountedRef.current) {
              return true;
            }
            savedSnapshotRef.current = {
              title: validation.title,
              contentMarkdown: validation.contentMarkdown,
            };
            setGuide((prev) => (prev ? { ...prev, ...updated } : updated));

            const stillDirty =
              titleDraftRef.current.trim() !== savedSnapshotRef.current.title.trim() ||
              markdownDraftRef.current !== savedSnapshotRef.current.contentMarkdown;

            if (stillDirty) {
              needsFlushRef.current = true;
              isDirtyRef.current = true;
              setIsDirty(true);
            } else {
              isDirtyRef.current = false;
              setIsDirty(false);
              setSaveStatus('saved');
            }
          } catch (err) {
            if (deletedRef.current || !mountedRef.current) {
              return true;
            }
            setSaveStatus('error');
            setSaveErrorMsg(
              err instanceof Error ? err.message : t('guide.saveErrorDefault'),
            );
            return false;
          }
        } while (needsFlushRef.current && !deletedRef.current && mountedRef.current);

        return true;
      } finally {
        inFlightRef.current = false;
        inFlightPromiseRef.current = null;
      }
    })();

    inFlightPromiseRef.current = runner;
    return runner;
  }, [clearDebounce, guideId, t, translateValidationError]);

  const scheduleAutosave = useCallback(
    (nextTitle: string, nextMd: string) => {
      const dirtyNow =
        nextTitle.trim() !== savedSnapshotRef.current.title.trim() ||
        nextMd !== savedSnapshotRef.current.contentMarkdown;

      isDirtyRef.current = dirtyNow;
      setIsDirty(dirtyNow);
      clearDebounce();

      if (!dirtyNow) {
        setValidationError(null);
        setSaveErrorMsg(null);
        setSaveStatus(inFlightRef.current ? 'saving' : 'saved');
        return;
      }

      const validation = validateGuideDraft(nextTitle, nextMd);
      if (!validation.ok) {
        setValidationError(translateValidationError(validation.error));
        setSaveErrorMsg(null);
        setSaveStatus('error');
        return;
      }

      setValidationError(null);
      setSaveErrorMsg(null);
      setSaveStatus(inFlightRef.current ? 'saving' : 'unsaved');

      debounceTimerRef.current = setTimeout(() => {
        void flushSave();
      }, AUTOSAVE_DEBOUNCE_MS);
    },
    [clearDebounce, flushSave, translateValidationError],
  );

  const handleTitleChange = useCallback(
    (text: string) => {
      titleDraftRef.current = text;
      setTitleDraft(text);
      scheduleAutosave(text, markdownDraftRef.current);
    },
    [scheduleAutosave],
  );

  const handleMarkdownChange = useCallback(
    (text: string) => {
      markdownDraftRef.current = text;
      setMarkdownDraft(text);
      scheduleAutosave(titleDraftRef.current, text);
    },
    [scheduleAutosave],
  );

  // Sync gestureEnabled with dirty state so iOS swipe-back triggers our exit guard cleanly.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isDirty });
  }, [navigation, isDirty]);

  // Intercept header back, Android hardware back, swipe-back, and web unload when unsaved.
  const disablePrevention = usePreventRemove(
    Boolean(user) && isDirty && !isDeleted,
    ({ repeat }) => {
      if (!user || bypassGuardRef.current || deletedRef.current) {
        repeat();
        return;
      }
      pendingRepeatRef.current = repeat;
      setExitSheetOpen(true);
    },
  );

  const navigateBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/studio');
    }
  }, [router]);

  const handleSaveAndLeave = useCallback(async () => {
    const ok = await flushSave();
    if (!ok) {
      pendingRepeatRef.current = null;
      setMode('edit');
      return;
    }
    const repeat = pendingRepeatRef.current;
    pendingRepeatRef.current = null;
    bypassGuardRef.current = true;
    isDirtyRef.current = false;
    setIsDirty(false);
    if (repeat) {
      repeat();
    } else {
      disablePrevention();
      navigateBack();
    }
  }, [disablePrevention, flushSave, navigateBack]);

  const handleDiscardAndLeave = useCallback(() => {
    clearDebounce();
    isDirtyRef.current = false;
    setIsDirty(false);
    bypassGuardRef.current = true;
    const repeat = pendingRepeatRef.current;
    pendingRepeatRef.current = null;
    if (repeat) {
      repeat();
    } else {
      disablePrevention();
      navigateBack();
    }
  }, [clearDebounce, disablePrevention, navigateBack]);

  const isReadMode = mode === 'read' && guide?.status === 'ready';

  const readSanitizedMd = useMemo(
    () => (isReadMode ? sanitizeGuideMarkdown(markdownDraft) : ''),
    [isReadMode, markdownDraft],
  );

  const headings = useMemo(
    () => (isReadMode && readSanitizedMd ? extractGuideOutlineHeadings(readSanitizedMd) : []),
    [isReadMode, readSanitizedMd],
  );

  const cropPathsKey = useMemo(() => {
    if (!isReadMode || !readSanitizedMd) {
      return '';
    }
    const allSafePaths = extractSafeCropPaths(readSanitizedMd, Number.MAX_SAFE_INTEGER);
    return allSafePaths.length > 0
      ? `${allSafePaths.slice(0, MAX_GUIDE_INLINE_CROPS).join('|')}#${allSafePaths.length}`
      : '';
  }, [isReadMode, readSanitizedMd]);

  useEffect(() => {
    if (!isReadMode) {
      return;
    }
    const controller = new AbortController();
    let active = true;

    loadGuideCropDataUris(readSanitizedMd, controller.signal)
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        setCropDataUris(res.dataUris);
        setSkippedCropsCount(res.skippedCount);
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setCropDataUris({});
      });

    return () => {
      active = false;
      controller.abort();
    };
    // Re-fetch only when entering Read mode or when the extracted crop path set / count changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReadMode, cropPathsKey]);

  const dedupedCitations = useMemo(() => {
    const raw = guide?.citations ?? [];
    const seen = new Set<string>();
    const out: ChatCitation[] = [];
    for (const c of raw) {
      const key = `${c.mediaId}-${c.blockId ?? 'nb'}-${c.pageNumber ?? 'np'}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(c);
      }
    }
    return out;
  }, [guide?.citations]);

  const sourceCount = guide?.sourceMediaIds.length || dedupedCitations.length;
  const metaLine = useMemo(() => {
    if (!guide) return '';
    const parts: string[] = [];
    if (sourceCount > 0) {
      parts.push(t('guide.sourceCount', { count: sourceCount }));
    }
    const updated = formatRelativeTimeLocalized(guide.updatedAt, t, bcp47);
    if (updated) {
      parts.push(t('guide.updatedMeta', { time: updated }));
    }
    return parts.join(', ');
  }, [bcp47, guide, sourceCount, t]);

  const nonce = useMemo(() => {
    const seed = `${guideId ?? 'guide'}:${Date.now().toString(36)}`;
    return createNonce(seed);
  }, [guideId]);

  const nativeWebViewHtml = useMemo(() => {
    if (Platform.OS === 'web' || !isReadMode || !guide) {
      return '';
    }
    return buildGuideWebViewHtml(
      titleDraft.trim() || guide.title,
      metaLine,
      readSanitizedMd,
      cropDataUris,
      nonce,
      locale,
    );
  }, [cropDataUris, guide, isReadMode, locale, metaLine, nonce, readSanitizedMd, titleDraft]);

  const nativeWebViewSource = useMemo(
    () => ({ html: nativeWebViewHtml, baseUrl: LOCAL_BASE_URL }),
    [nativeWebViewHtml],
  );

  const webBodyHtml = useMemo(() => {
    if (Platform.OS !== 'web' || !isReadMode) {
      return '';
    }
    return renderGuideHtmlWithCrops(readSanitizedMd, cropDataUris);
  }, [cropDataUris, isReadMode, readSanitizedMd]);

  const handleShouldStartLoad = useCallback(
    (req: { url: string }) =>
      req.url === 'about:blank' || req.url.startsWith(LOCAL_BASE_URL),
    [],
  );

  const handleSelectHeading = useCallback((heading: GuideOutlineHeading) => {
    setOutlineOpen(false);
    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }

    const delayMs = Platform.OS === 'ios' ? 180 : 0;
    const performScroll = () => {
      if (Platform.OS === 'web') {
        if (typeof document !== 'undefined') {
          document
            .getElementById(heading.id)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      webViewRef.current?.injectJavaScript(
        `window.__gmpScrollToHeading && window.__gmpScrollToHeading(${JSON.stringify(heading.id)}); true;`,
      );
    };

    if (delayMs > 0) {
      scrollTimerRef.current = setTimeout(performScroll, delayMs);
    } else {
      performScroll();
    }
  }, []);

  const handleSelectCitation = useCallback((citation: ChatCitation) => {
    setSourcesOpen(false);
    if (modalTimerRef.current) {
      clearTimeout(modalTimerRef.current);
      modalTimerRef.current = null;
    }
    if (Platform.OS === 'ios') {
      modalTimerRef.current = setTimeout(() => {
        if (mountedRef.current) {
          setSelectedCitation(citation);
        }
      }, 200);
    } else {
      setSelectedCitation(citation);
    }
  }, []);

  const handleExportMarkdown = useCallback(async () => {
    if (!guide || exporting) return;
    setActionError(null);
    setExporting('md');
    try {
      const freshSanitizedMd = sanitizeGuideMarkdown(markdownDraftRef.current);
      await exportGuideAsMarkdown(
        titleDraftRef.current.trim() || guide.title,
        freshSanitizedMd,
      );
    } catch (err) {
      if (mountedRef.current) {
        setActionError(
          err instanceof Error ? err.message : t('guide.exportMarkdownFailed'),
        );
      }
    } finally {
      if (mountedRef.current) {
        setExporting(null);
      }
    }
  }, [exporting, guide, t]);

  const handleExportPdf = useCallback(async () => {
    if (!guide || exporting) return;
    setActionError(null);
    setExporting('pdf');
    try {
      const freshSanitizedMd = sanitizeGuideMarkdown(markdownDraftRef.current);
      await exportGuideAsPdf(
        titleDraftRef.current.trim() || guide.title,
        freshSanitizedMd,
        cropDataUris,
        locale,
      );
    } catch (err) {
      if (mountedRef.current) {
        setActionError(
          err instanceof Error ? err.message : t('guide.exportPdfFailed'),
        );
      }
    } finally {
      if (mountedRef.current) {
        setExporting(null);
      }
    }
  }, [cropDataUris, exporting, guide, locale, t]);

  const handleConfirmDelete = useCallback(async () => {
    if (!guideId || deleting) return;
    clearDebounce();
    setDeleting(true);
    setActionError(null);
    deletedRef.current = true;
    bypassGuardRef.current = true;
    try {
      await deleteStudyGuide(guideId);
      if (!mountedRef.current) return;
      isDirtyRef.current = false;
      setIsDirty(false);
      setIsDeleted(true);
      disablePrevention();
      setDeleteConfirmOpen(false);
      navigateBack();
    } catch (err) {
      deletedRef.current = false;
      bypassGuardRef.current = false;
      if (!mountedRef.current) return;
      setDeleteConfirmOpen(false);
      setActionError(
        err instanceof Error ? err.message : t('guide.deleteGuideFailed'),
      );
    } finally {
      if (mountedRef.current) {
        setDeleting(false);
      }
    }
  }, [clearDebounce, deleting, disablePrevention, guideId, navigateBack, t]);

  const moreOptions = useMemo<ActionSheetOption[]>(() => {
    const items: ActionSheetOption[] = [];
    if (guide?.status === 'ready') {
      items.push(
        {
          label: t('guide.exportMarkdown'),
          icon: <FileDown size={18} color={colors.primary} strokeWidth={1.75} />,
          onPress: () => void handleExportMarkdown(),
        },
        {
          label: t('guide.exportPdf'),
          icon: <Printer size={18} color={colors.primary} strokeWidth={1.75} />,
          onPress: () => void handleExportPdf(),
        },
      );
    }
    if (guide && guide.status !== 'generating') {
      items.push({
        label: t('guide.deleteGuide'),
        destructive: true,
        icon: <Trash2 size={18} color={colors.danger} strokeWidth={1.75} />,
        onPress: () => setDeleteConfirmOpen(true),
      });
    }
    return items;
  }, [guide, handleExportMarkdown, handleExportPdf, t]);

  const exitOptions = useMemo<ActionSheetOption[]>(
    () => [
      {
        label: t('guide.saveAndLeave'),
        icon: <Check size={18} color={colors.primary} strokeWidth={1.75} />,
        onPress: () => void handleSaveAndLeave(),
      },
      {
        label: t('guide.discardChanges'),
        destructive: true,
        icon: <Trash2 size={18} color={colors.danger} strokeWidth={1.75} />,
        onPress: handleDiscardAndLeave,
      },
    ],
    [handleDiscardAndLeave, handleSaveAndLeave, t],
  );

  const isReady = guide?.status === 'ready';
  const showOutlineBtn = isReady && mode === 'read' && headings.length > 0;
  const showSourcesBtn = isReady;

  const renderSavePill = () => {
    if (saveStatus === 'saving') {
      return (
        <View style={[styles.statusPill, styles.statusPillSaving]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.statusPillText, styles.statusPillTextSaving]}>
            {t('guide.statusSaving')}
          </Text>
        </View>
      );
    }
    if (saveStatus === 'unsaved') {
      return (
        <View style={[styles.statusPill, styles.statusPillUnsaved]}>
          <Text style={[styles.statusPillText, styles.statusPillTextUnsaved]}>
            {t('guide.statusUnsaved')}
          </Text>
        </View>
      );
    }
    if (saveStatus === 'error') {
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('guide.retrySaveAria')}
          hitSlop={4}
          onPress={() => void flushSave()}
          style={[styles.statusPill, styles.statusPillError]}
        >
          <AlertCircle size={13} color={colors.danger} strokeWidth={1.75} />
          <Text style={[styles.statusPillText, styles.statusPillTextError]}>
            {t('guide.statusSaveFailedRetry')}
          </Text>
        </Pressable>
      );
    }
    return (
      <View style={[styles.statusPill, styles.statusPillSaved]}>
        <Check size={13} color={colors.success} strokeWidth={2} />
        <Text style={[styles.statusPillText, styles.statusPillTextSaved]}>
          {t('guide.statusSaved')}
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.root, { paddingBottom: insets.bottom }]}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, spacing.sm) }]}>
        <View style={styles.headerInner}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={navigateBack}
            style={({ pressed }) => [
              styles.headerIconBtn,
              pressed && styles.headerIconBtnPressed,
            ]}
          >
            <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
          </Pressable>

          {isReady ? (
            <View style={styles.segmentWrap} accessibilityRole="tablist">
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'read' }}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 0 }}
                onPress={() => {
                  if (mode === 'edit' && isDirtyRef.current) {
                    void flushSave().finally(() => {
                      if (mountedRef.current) {
                        setMode('read');
                      }
                    });
                    return;
                  }
                  setMode('read');
                }}
                style={[
                  styles.segmentBtn,
                  mode === 'read' && styles.segmentBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentLabel,
                    mode === 'read' && styles.segmentLabelActive,
                  ]}
                >
                  {t('guide.readMode')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'edit' }}
                hitSlop={{ top: 4, bottom: 4, left: 0, right: 2 }}
                onPress={() => setMode('edit')}
                style={[
                  styles.segmentBtn,
                  mode === 'edit' && styles.segmentBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentLabel,
                    mode === 'edit' && styles.segmentLabelActive,
                  ]}
                >
                  {t('guide.editMode')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text numberOfLines={1} style={styles.headerTitleFallback}>
              {guide?.title || t('guide.title')}
            </Text>
          )}

          <View style={styles.headerRight}>
            {showOutlineBtn ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('guide.openOutlineAria')}
                onPress={() => setOutlineOpen(true)}
                style={({ pressed }) => [
                  styles.headerIconBtn,
                  pressed && styles.headerIconBtnPressed,
                ]}
              >
                <List size={20} color={colors.ink} strokeWidth={1.75} />
              </Pressable>
            ) : null}

            {showSourcesBtn ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('guide.openSourcesAria')}
                onPress={() => setSourcesOpen(true)}
                style={({ pressed }) => [
                  styles.headerIconBtn,
                  pressed && styles.headerIconBtnPressed,
                ]}
              >
                <BookOpen size={19} color={colors.ink} strokeWidth={1.75} />
                {dedupedCitations.length > 0 ? (
                  <View style={styles.sourceCountBadge}>
                    <Text style={styles.sourceCountText}>
                      {dedupedCitations.length > 99 ? '99' : dedupedCitations.length}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            ) : null}

            {guide ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('guide.moreActionsAria')}
                onPress={() => setMoreOpen(true)}
                style={({ pressed }) => [
                  styles.headerIconBtn,
                  pressed && styles.headerIconBtnPressed,
                ]}
              >
                <MoreHorizontal size={20} color={colors.ink} strokeWidth={1.75} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      {exporting ? (
        <View style={styles.noticeBanner}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.noticeBannerText}>
            {exporting === 'pdf' ? t('guide.preparingPdf') : t('guide.preparingMarkdown')}
          </Text>
        </View>
      ) : null}

      {actionError ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('guide.dismissErrorAria')}
          onPress={() => setActionError(null)}
          style={styles.errorBanner}
        >
          <AlertCircle size={15} color={colors.danger} strokeWidth={1.75} />
          <Text style={styles.errorBannerText}>{actionError}</Text>
        </Pressable>
      ) : null}

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.centerSubtitle}>{t('guide.loadingGuide')}</Text>
        </View>
      ) : loadError || !guide ? (
        <View style={styles.centerState}>
          <EmptyState
            icon={<AlertCircle size={24} color={colors.danger} strokeWidth={1.75} />}
            title={t('guide.openFailedTitle')}
            description={loadError || t('guide.openFailedFallback')}
            actionLabel={t('common.retry')}
            onAction={() => void fetchGuide()}
          />
        </View>
      ) : guide.status === 'generating' ? (
        <View style={styles.centerState}>
          <Card style={styles.statusCard}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.statusCardTitle}>{t('guide.generatingTitle')}</Text>
            <Text style={styles.statusCardDesc}>
              {t('guide.generatingBody')}
            </Text>
          </Card>
        </View>
      ) : guide.status === 'failed' ? (
        <View style={styles.centerState}>
          <Card style={styles.statusCard}>
            <View style={styles.failedIconBox}>
              <AlertCircle size={24} color={colors.danger} strokeWidth={1.75} />
            </View>
            <Text style={styles.statusCardTitle}>{t('guide.generationFailedTitle')}</Text>
            <Text style={styles.statusCardDesc}>
              {guide.errorMessage || t('guide.generationFailedBody')}
            </Text>
            <Button
              label={t('guide.deleteGuide')}
              variant="danger"
              icon={<Trash2 size={16} color={colors.surface} strokeWidth={1.75} />}
              onPress={() => setDeleteConfirmOpen(true)}
            />
          </Card>
        </View>
      ) : mode === 'read' ? (
        <View style={styles.readContainer}>
          {skippedCropsCount > 0 ? (
            <View style={styles.noticeBanner}>
              <Text style={styles.noticeBannerText}>
                {t('guide.figuresSkipped', { count: skippedCropsCount })}
              </Text>
            </View>
          ) : null}

          {Platform.OS === 'web' ? (
            <ScrollView
              style={styles.flexOne}
              contentContainerStyle={styles.webReadScroll}
            >
              <View style={styles.webGuideHeader}>
                <Text style={styles.webGuideTitle}>
                  {titleDraft.trim() || guide.title}
                </Text>
                {metaLine ? (
                  <Text style={styles.webGuideMeta}>{metaLine}</Text>
                ) : null}
              </View>
              {React.createElement('div', {
                className: 'gmp-guide-web-body gmp-md-body',
                dangerouslySetInnerHTML: { __html: webBodyHtml },
              })}
            </ScrollView>
          ) : NativeWebView ? (
            <NativeWebView
              ref={webViewRef}
              originWhitelist={['*']}
              source={nativeWebViewSource}
              scrollEnabled
              nestedScrollEnabled={false}
              javaScriptEnabled
              allowFileAccess={false}
              allowUniversalAccessFromFileURLs={false}
              mixedContentMode="never"
              setSupportMultipleWindows={false}
              showsHorizontalScrollIndicator={false}
              onShouldStartLoadWithRequest={handleShouldStartLoad}
              style={styles.nativeWebView}
            />
          ) : null}
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flexOne}
        >
          <View style={styles.editorStatusBar}>
            {renderSavePill()}
            {saveErrorMsg && !validationError ? (
              <Text numberOfLines={1} style={styles.saveErrorDetail}>
                {saveErrorMsg}
              </Text>
            ) : null}
          </View>

          {validationError ? (
            <View style={styles.errorBanner}>
              <AlertCircle size={15} color={colors.danger} strokeWidth={1.75} />
              <Text style={styles.errorBannerText}>{validationError}</Text>
            </View>
          ) : null}

          <ScrollView
            style={styles.flexOne}
            contentContainerStyle={styles.editorScrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              value={titleDraft}
              onChangeText={handleTitleChange}
              placeholder={t('guide.titlePlaceholder')}
              placeholderTextColor={colors.placeholder}
              maxLength={255}
              multiline
              accessibilityLabel={t('guide.titleInputAria')}
              style={styles.titleInput}
            />
            <View style={styles.editorDivider} />
            <TextInput
              ref={markdownInputRef}
              value={markdownDraft}
              onChangeText={handleMarkdownChange}
              placeholder={t('guide.markdownPlaceholder')}
              placeholderTextColor={colors.placeholder}
              maxLength={MAX_GUIDE_MARKDOWN_LENGTH}
              multiline
              textAlignVertical="top"
              accessibilityLabel={t('guide.contentInputAria')}
              style={styles.markdownInput}
            />
          </ScrollView>

          {markdownDraft.length > CHAR_COUNTER_THRESHOLD ? (
            <View style={styles.charCounterBar}>
              <Text style={styles.charCounterText}>
                {markdownDraft.length.toLocaleString(bcp47)} / {MAX_GUIDE_MARKDOWN_LENGTH.toLocaleString(bcp47)}
              </Text>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      )}

      <BottomSheet
        visible={outlineOpen}
        onClose={() => setOutlineOpen(false)}
        title={t('guide.outline')}
        scrollable
      >
        <View style={styles.sheetList}>
          {headings.map((heading) => (
            <Pressable
              key={heading.id}
              accessibilityRole="button"
              onPress={() => handleSelectHeading(heading)}
              style={({ pressed }) => [
                styles.outlineRow,
                { paddingLeft: spacing.sm + (heading.level - 1) * 16 },
                pressed && styles.rowPressed,
              ]}
            >
              <Text
                numberOfLines={2}
                style={[
                  styles.outlineText,
                  heading.level === 1 && styles.outlineTextL1,
                  heading.level === 3 && styles.outlineTextL3,
                ]}
              >
                {heading.text}
              </Text>
            </Pressable>
          ))}
        </View>
      </BottomSheet>

      <BottomSheet
        visible={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        title={t('guide.sources')}
        scrollable
      >
        {dedupedCitations.length === 0 ? (
          <Text style={styles.emptySheetText}>
            {t('guide.noCitations')}
          </Text>
        ) : (
          <View style={styles.sheetList}>
            {dedupedCitations.map((citation, idx) => {
              const key = `${citation.mediaId}-${citation.blockId ?? 'nb'}-${citation.pageNumber ?? 'np'}`;
              const sourceType = inferCitationSourceType(citation);
              const photoCount = dedupedCitations
                .slice(0, idx + 1)
                .filter((c) => inferCitationSourceType(c) === 'image').length;
              const label =
                sourceType === 'image'
                  ? t('studio.lecturePhotoLabel', { number: photoCount })
                  : citation.fileName?.trim() || t('guide.sourceDocumentFallback');
              const pageLabel =
                citation.pageNumber != null
                  ? sourceType === 'pptx'
                    ? t('guide.slideNumber', { number: citation.pageNumber })
                    : t('guide.pageNumber', { number: citation.pageNumber })
                  : null;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  onPress={() => handleSelectCitation(citation)}
                  style={({ pressed }) => [
                    styles.citationRow,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.citationIconBox}>
                    {getCitationIcon(citation)}
                  </View>
                  <View style={styles.citationMeta}>
                    <Text numberOfLines={1} style={styles.citationTitle}>
                      {label}
                    </Text>
                    <View style={styles.citationBadges}>
                      <Badge label={getCitationTypeLabel(citation, t('guide.photoBadge'))} variant="primary" />
                      {pageLabel ? <Badge label={pageLabel} variant="neutral" /> : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </BottomSheet>

      <ActionSheet
        visible={moreOpen}
        title={t('guide.title')}
        options={moreOptions}
        onClose={() => setMoreOpen(false)}
      />

      <ActionSheet
        visible={exitSheetOpen}
        title={t('guide.unsavedChangesTitle')}
        options={exitOptions}
        onClose={() => setExitSheetOpen(false)}
      />

      <ConfirmSheet
        visible={deleteConfirmOpen}
        title={t('guide.deleteConfirmTitle')}
        message={t('guide.deleteConfirmBody')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteConfirmOpen(false)}
      />

      <CitationPreviewModal
        visible={selectedCitation !== null}
        citation={selectedCitation}
        onClose={() => setSelectedCitation(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  flexOne: {
    flex: 1,
  },
  header: {
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerInner: {
    minHeight: 54,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  headerIconBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerIconBtnPressed: {
    backgroundColor: colors.surfaceHover,
  },
  headerTitleFallback: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    color: colors.ink,
    marginHorizontal: spacing.xs,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segmentWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
    minHeight: 44,
  },
  segmentBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkMuted,
  },
  segmentLabelActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  sourceCountBadge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceCountText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.surface,
    fontVariant: ['tabular-nums'],
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.primarySoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  noticeBannerText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    color: colors.inkSecondary,
    flex: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.dangerSoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.danger,
  },
  errorBannerText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    color: colors.dangerInk,
    flex: 1,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  centerSubtitle: {
    ...typography.bodySm,
    color: colors.inkMuted,
  },
  statusCard: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xl,
  },
  failedIconBox: {
    width: 48,
    height: 48,
    borderRadius: radii.full,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusCardTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 17,
    color: colors.ink,
    textAlign: 'center',
  },
  statusCardDesc: {
    ...typography.bodySm,
    color: colors.inkSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  readContainer: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  nativeWebView: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  webReadScroll: {
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 48,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  webGuideHeader: {
    paddingBottom: 14,
    marginBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 6,
  },
  webGuideTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.48,
    color: colors.ink,
  },
  webGuideMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.inkMuted,
  },
  editorStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 28,
    borderRadius: radii.full,
  },
  statusPillSaved: {
    backgroundColor: colors.successSoft,
  },
  statusPillSaving: {
    backgroundColor: colors.primarySoft,
  },
  statusPillUnsaved: {
    backgroundColor: colors.warningSoft,
  },
  statusPillError: {
    backgroundColor: colors.dangerSoft,
    minHeight: 36,
  },
  statusPillText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
  },
  statusPillTextSaved: {
    color: colors.success,
  },
  statusPillTextSaving: {
    color: colors.primary,
  },
  statusPillTextUnsaved: {
    color: colors.warning,
  },
  statusPillTextError: {
    color: colors.danger,
  },
  saveErrorDetail: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.dangerInk,
  },
  editorScrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  titleInput: {
    fontFamily: fontFamilies.bold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: colors.ink,
    minHeight: 48,
    paddingVertical: spacing.xs,
  },
  editorDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm,
  },
  markdownInput: {
    flex: 1,
    minHeight: 360,
    fontFamily: fontFamilies.mono,
    fontSize: 13.5,
    lineHeight: 22,
    color: colors.ink,
    paddingVertical: spacing.xs,
    paddingRight: spacing.sm,
  },
  charCounterBar: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    alignItems: 'flex-end',
  },
  charCounterText: {
    ...typography.mono,
    color: colors.inkMuted,
  },
  sheetList: {
    gap: 2,
  },
  outlineRow: {
    minHeight: 44,
    paddingVertical: 10,
    paddingRight: spacing.sm,
    borderRadius: radii.md,
    justifyContent: 'center',
  },
  outlineText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  outlineTextL1: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  outlineTextL3: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    color: colors.inkSecondary,
  },
  citationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  citationIconBox: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  citationMeta: {
    flex: 1,
    gap: 4,
  },
  citationTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  citationBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptySheetText: {
    ...typography.bodySm,
    color: colors.inkMuted,
    paddingVertical: spacing.md,
    textAlign: 'center',
  },
  rowPressed: {
    backgroundColor: colors.surfaceHover,
  },
});
