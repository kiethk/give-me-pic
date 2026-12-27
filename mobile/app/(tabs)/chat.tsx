import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  FolderOpen,
  History,
  Layers,
  Pencil,
  Plus,
  Presentation,
  RotateCw,
  Sparkles,
  Square,
} from 'lucide-react-native';
import { ChatHistorySheet } from '../../src/components/ChatHistorySheet';
import { CitationPreviewModal } from '../../src/components/CitationPreviewModal';
import { MathMarkdownView } from '../../src/components/MathMarkdownView';
import { SubjectPickerSheet } from '../../src/components/SubjectPickerSheet';
import { isSafeCropImageUrl } from '../../src/lib/markdown-math';
import {
  AuthenticatedImage,
  Badge,
  BottomSheet,
  Button,
  Input,
} from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useBilling } from '../../src/context/BillingContext';
import { useI18n } from '../../src/context/I18nContext';
import { ApiError, QuotaExceededError, apiClient } from '../../src/lib/api-client';
import { getAuthImageHeaders } from '../../src/lib/auth-headers';
import {
  getChatSessionMessages,
  listChatSessions,
  renameChatSession,
  streamChatAnswer,
} from '../../src/lib/chat-api';
import { findRecoveredSession } from '../../src/lib/chat-folders';
import { deduplicateCitations, inferCitationSourceType } from '../../src/lib/citation-helpers';
import { listSubjects } from '../../src/lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';
import type {
  ChatCitation,
  ChatHistoryMessage,
  ChatSession,
  Subject,
} from '../../src/types/api';

const RESYNC_MAX_ATTEMPTS = 6;
const RESYNC_INTERVAL_MS = 2500;
const COPY_FEEDBACK_MS = 1600;

type ChatMessageItem = {
  id: string;
  serverMessageId?: string | null;
  role: 'user' | 'assistant';
  content: string;
  citations: ChatCitation[];
  createdAt: string;
  streaming?: boolean;
  errorText?: string | null;
  retryQuestion?: string | null;
};

type PendingRecovery = {
  requestId: number;
  knownSessionIds: Set<string>;
  sessionId: string | null;
  subjectId: string | null;
  assistantMsgId: string;
  priorLastMessageId: string | null;
  baselineMessageCount: number;
  sawBackground: boolean;
  droppedInBackground: boolean;
  resyncRunning: boolean;
};

function mapHistoryToItems(history: ChatHistoryMessage[]): ChatMessageItem[] {
  return history.map((msg) => ({
    id: msg.messageId,
    serverMessageId: msg.messageId,
    role: msg.role,
    content: msg.content,
    citations: msg.citations ?? [],
    createdAt: msg.createdAt,
    streaming: false,
    errorText: null,
    retryQuestion: null,
  }));
}

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const { user, apiBaseUrl, accessToken } = useAuth();
  const { openUpgradeModal, refreshBilling } = useBilling();
  const { t } = useI18n();

  const starterPrompts = useMemo(
    () => [
      t('chat.starterPromptFormulas'),
      t('chat.starterPromptConcepts'),
      t('chat.starterPromptQuestions'),
    ],
    [t],
  );

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState('');

  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [sessionLoadError, setSessionLoadError] = useState<string | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [subjectPickerOpen, setSubjectPickerOpen] = useState(false);
  const [previewCitation, setPreviewCitation] = useState<ChatCitation | null>(null);

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [expandedSourcesByMsgId, setExpandedSourcesByMsgId] = useState<Record<string, boolean>>({});

  const activeRequestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const resyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRecoveryRef = useRef<PendingRecovery | null>(null);
  const sessionsVersionRef = useRef(0);
  const flatListRef = useRef<FlatList<ChatMessageItem> | null>(null);
  const isMountedRef = useRef(true);

  const refreshSessionsVersioned = useCallback(async (): Promise<ChatSession[] | null> => {
    const version = sessionsVersionRef.current + 1;
    sessionsVersionRef.current = version;
    try {
      const fresh = await listChatSessions();
      if (isMountedRef.current && sessionsVersionRef.current === version) {
        setSessions(fresh);
      }
      return fresh;
    } catch {
      return null;
    }
  }, []);

  const activeSubjects = useMemo(
    () => subjects.filter((subject) => !subject.archived),
    [subjects],
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.sessionId === currentSessionId) ?? null,
    [sessions, currentSessionId],
  );

  const activeSubject = useMemo(() => {
    const effectiveSubjectId = activeSession ? activeSession.subjectId : selectedSubjectId;
    if (!effectiveSubjectId) return null;
    return subjects.find((s) => s.id === effectiveSubjectId) ?? null;
  }, [activeSession, selectedSubjectId, subjects]);

  const clearResyncTimer = useCallback(() => {
    if (resyncTimerRef.current) {
      clearTimeout(resyncTimerRef.current);
      resyncTimerRef.current = null;
    }
  }, []);

  const cancelActiveWork = useCallback(() => {
    activeRequestIdRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    clearResyncTimer();
    pendingRecoveryRef.current = null;
    setIsStreaming(false);
  }, [clearResyncTimer]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activeRequestIdRef.current += 1;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      if (resyncTimerRef.current) {
        clearTimeout(resyncTimerRef.current);
        resyncTimerRef.current = null;
      }
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      pendingRecoveryRef.current = null;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let cancelled = false;

      void (async () => {
        const version = sessionsVersionRef.current + 1;
        sessionsVersionRef.current = version;
        try {
          const [subjectList, sessionList] = await Promise.all([
            listSubjects(),
            listChatSessions(),
          ]);
          if (cancelled || !isMountedRef.current) return;
          setSubjects(subjectList);
          if (sessionsVersionRef.current === version) {
            setSessions(sessionList);
          }
        } catch {
          // Non-blocking refresh; keep last known subjects/sessions if offline.
        }
      })();

      return () => {
        cancelled = true;
      };
    }, [user]),
  );

  useEffect(() => {
    if (!user) {
      cancelActiveWork();
      setSubjects([]);
      setSessions([]);
      setCurrentSessionId(null);
      setSelectedSubjectId(null);
      setMessages([]);
      setDraft('');
      setExpandedSourcesByMsgId({});
    }
  }, [cancelActiveWork, user]);

  const runForegroundResync = useCallback(
    async (recovery: PendingRecovery) => {
      if (recovery.resyncRunning) return;
      recovery.resyncRunning = true;

      const { requestId, knownSessionIds, subjectId, assistantMsgId } = recovery;
      let resolvedSessionId = recovery.sessionId;

      const isStale = () =>
        !isMountedRef.current || activeRequestIdRef.current !== requestId;

      const waitInterval = () =>
        new Promise<boolean>((resolve) => {
          if (isStale()) {
            resolve(false);
            return;
          }
          clearResyncTimer();
          resyncTimerRef.current = setTimeout(() => {
            resyncTimerRef.current = null;
            resolve(!isStale());
          }, RESYNC_INTERVAL_MS);
        });

      try {
        for (let attempt = 1; attempt <= RESYNC_MAX_ATTEMPTS; attempt += 1) {
          if (isStale()) return;

          if (!resolvedSessionId) {
            try {
              const freshSessions = await refreshSessionsVersioned();
              if (isStale() || !freshSessions) return;
              const recovered = findRecoveredSession(
                freshSessions,
                knownSessionIds,
                subjectId,
              );
              if (recovered) {
                resolvedSessionId = recovered.sessionId;
                recovery.sessionId = recovered.sessionId;
                setCurrentSessionId(recovered.sessionId);
                setSelectedSubjectId(recovered.subjectId ?? null);
              }
            } catch {
              // Retry on next attempt.
            }
          }

          if (resolvedSessionId) {
            try {
              const serverMessages = await getChatSessionMessages(resolvedSessionId);
              if (isStale()) return;

              const lastMsg = serverMessages[serverMessages.length - 1];
              const isNewAssistantTurn =
                Boolean(lastMsg) &&
                lastMsg.role === 'assistant' &&
                (recovery.priorLastMessageId
                  ? lastMsg.messageId !== recovery.priorLastMessageId
                  : serverMessages.length > recovery.baselineMessageCount);

              if (isNewAssistantTurn) {
                setMessages(mapHistoryToItems(serverMessages));
                pendingRecoveryRef.current = null;
                setIsStreaming(false);
                void refreshSessionsVersioned();
                return;
              }
            } catch {
              // Retry on next attempt.
            }
          }

          if (attempt < RESYNC_MAX_ATTEMPTS) {
            const shouldContinue = await waitInterval();
            if (!shouldContinue) return;
          }
        }

        if (isStale()) return;

        pendingRecoveryRef.current = null;
        setIsStreaming(false);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId && msg.streaming
              ? {
                  ...msg,
                  streaming: false,
                  errorText:
                    msg.content.trim().length > 0
                      ? null
                      : t('chat.backgroundInterruptedError'),
                }
              : msg,
          ),
        );
      } finally {
        recovery.resyncRunning = false;
      }
    },
    [clearResyncTimer, refreshSessionsVersioned, t],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const recovery = pendingRecoveryRef.current;
      if (!recovery) return;

      if (nextState !== 'active') {
        recovery.sawBackground = true;
        return;
      }

      if (nextState === 'active' && recovery.droppedInBackground) {
        void runForegroundResync(recovery);
      }
    });

    return () => {
      subscription.remove();
    };
  }, [runForegroundResync]);

  const handleStartNewChat = useCallback(
    (subjectId: string | null = null) => {
      cancelActiveWork();
      setCurrentSessionId(null);
      setSelectedSubjectId(subjectId);
      setMessages([]);
      setSessionLoadError(null);
      setLoadingSession(false);
      setExpandedSourcesByMsgId({});
    },
    [cancelActiveWork],
  );

  const handleSelectSession = useCallback(
    async (session: ChatSession) => {
      cancelActiveWork();
      const requestId = activeRequestIdRef.current;
      setCurrentSessionId(session.sessionId);
      setSelectedSubjectId(session.subjectId ?? null);
      setMessages([]);
      setSessionLoadError(null);
      setExpandedSourcesByMsgId({});
      setLoadingSession(true);

      try {
        const history = await getChatSessionMessages(session.sessionId);
        if (!isMountedRef.current || activeRequestIdRef.current !== requestId) {
          return;
        }
        setMessages(mapHistoryToItems(history));
      } catch (err) {
        if (!isMountedRef.current || activeRequestIdRef.current !== requestId) {
          return;
        }
        setSessionLoadError(
          err instanceof Error && err.message
            ? err.message
            : t('chat.loadConversationFailed'),
        );
      } finally {
        if (isMountedRef.current && activeRequestIdRef.current === requestId) {
          setLoadingSession(false);
        }
      }
    },
    [cancelActiveWork, t],
  );

  const handleRenameSession = useCallback(
    async (sessionId: string, newTitle: string) => {
      const trimmed = newTitle.trim();
      await renameChatSession(sessionId, trimmed);
      if (!isMountedRef.current) return;
      sessionsVersionRef.current += 1;
      const nowIso = new Date().toISOString();
      const alreadyListed = sessions.some((s) => s.sessionId === sessionId);
      setSessions((prev) => {
        const exists = prev.some((session) => session.sessionId === sessionId);
        if (exists) {
          return prev.map((session) =>
            session.sessionId === sessionId
              ? { ...session, title: trimmed, updatedAt: nowIso }
              : session,
          );
        }
        return [
          {
            sessionId,
            subjectId: selectedSubjectId,
            title: trimmed,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          ...prev,
        ];
      });
      if (!alreadyListed) {
        void refreshSessionsVersioned();
      }
    },
    [refreshSessionsVersioned, selectedSubjectId, sessions],
  );

  const handleOpenRenameSheet = useCallback(() => {
    if (!currentSessionId) return;
    setRenameDraft(activeSession?.title ?? '');
    setRenameError(null);
    setRenameOpen(true);
  }, [activeSession?.title, currentSessionId]);

  const handleSaveTopRename = useCallback(async () => {
    if (!currentSessionId) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenameError(t('chat.renameRequired'));
      return;
    }

    setRenaming(true);
    setRenameError(null);
    try {
      await handleRenameSession(currentSessionId, trimmed);
      if (!isMountedRef.current) return;
      setRenameOpen(false);
      setRenameDraft('');
    } catch (err) {
      if (!isMountedRef.current) return;
      setRenameError(
        err instanceof Error && err.message
          ? err.message
          : t('chat.renameFailed'),
      );
    } finally {
      if (isMountedRef.current) {
        setRenaming(false);
      }
    }
  }, [currentSessionId, handleRenameSession, renameDraft, t]);

  const handleStopGenerating = useCallback(() => {
    activeRequestIdRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    clearResyncTimer();
    pendingRecoveryRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((msg) => {
        if (!msg.streaming) return msg;
        const hasContent = msg.content.trim().length > 0;
        return {
          ...msg,
          streaming: false,
          content: hasContent ? msg.content : t('chat.generationStopped'),
        };
      }),
    );

    void refreshSessionsVersioned();
  }, [clearResyncTimer, refreshSessionsVersioned, t]);

  const sendQuestion = useCallback(
    async (rawQuestion: string, options?: { clearDraft?: boolean; removePairIds?: string[] }) => {
      const trimmed = rawQuestion.trim();
      if (!trimmed || isStreaming || loadingSession) {
        return;
      }

      if (options?.clearDraft) {
        setDraft('');
      }

      activeRequestIdRef.current += 1;
      const requestId = activeRequestIdRef.current;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      clearResyncTimer();

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const knownSessionIds = new Set(sessions.map((s) => s.sessionId));
      const targetSessionId = currentSessionId;
      const targetSubjectId = activeSession ? activeSession.subjectId : selectedSubjectId;

      const baselineMessages = options?.removePairIds?.length
        ? messages.filter((m) => !options.removePairIds!.includes(m.id))
        : messages;
      const priorLastMessage = baselineMessages[baselineMessages.length - 1];
      const priorLastMessageId =
        priorLastMessage?.serverMessageId ??
        (priorLastMessage && !priorLastMessage.id.startsWith('local-')
          ? priorLastMessage.id
          : null);
      const baselineMessageCount = baselineMessages.length;

      const nowIso = new Date().toISOString();
      const userMsgId = `local-user-${Date.now()}-${requestId}`;
      const assistantMsgId = `local-assistant-${Date.now()}-${requestId}`;

      const userBubble: ChatMessageItem = {
        id: userMsgId,
        role: 'user',
        content: trimmed,
        citations: [],
        createdAt: nowIso,
      };

      const assistantPlaceholder: ChatMessageItem = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        citations: [],
        createdAt: nowIso,
        streaming: true,
        errorText: null,
        retryQuestion: trimmed,
      };

      const recovery: PendingRecovery = {
        requestId,
        knownSessionIds,
        sessionId: targetSessionId,
        subjectId: targetSubjectId ?? null,
        assistantMsgId,
        priorLastMessageId,
        baselineMessageCount,
        sawBackground: AppState.currentState !== 'active',
        droppedInBackground: false,
        resyncRunning: false,
      };
      pendingRecoveryRef.current = recovery;

      setSessionLoadError(null);
      setIsStreaming(true);
      setMessages((prev) => {
        const filtered = options?.removePairIds?.length
          ? prev.filter((m) => !options.removePairIds!.includes(m.id))
          : prev;
        return [...filtered, userBubble, assistantPlaceholder];
      });

      let accumulated = '';
      let receivedDone = false;
      let receivedStreamError = false;

      try {
        await streamChatAnswer(
          {
            question: trimmed,
            sessionId: targetSessionId ?? null,
            subjectId: targetSubjectId ?? null,
          },
          {
            onMetadata: (meta) => {
              if (!isMountedRef.current || activeRequestIdRef.current !== requestId) {
                return;
              }
              if (meta.sessionId) {
                recovery.sessionId = meta.sessionId;
                setCurrentSessionId(meta.sessionId);
              }
              const nextCitations = Array.isArray(meta.citations) ? meta.citations : [];
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === assistantMsgId
                    ? {
                        ...msg,
                        serverMessageId: meta.messageId ?? msg.serverMessageId ?? null,
                        citations: nextCitations,
                      }
                    : msg,
                ),
              );
            },
            onDelta: (text) => {
              if (!isMountedRef.current || activeRequestIdRef.current !== requestId) {
                return;
              }
              accumulated += text;
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === assistantMsgId ? { ...msg, content: accumulated } : msg,
                ),
              );
            },
            onDone: (fullContent) => {
              if (!isMountedRef.current || activeRequestIdRef.current !== requestId) {
                return;
              }
              receivedDone = true;
              const finalText = fullContent || accumulated;
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === assistantMsgId
                    ? { ...msg, content: finalText, streaming: false, errorText: null }
                    : msg,
                ),
              );
              void refreshBilling();
            },
            onError: (message) => {
              if (!isMountedRef.current || activeRequestIdRef.current !== requestId) {
                return;
              }
              receivedStreamError = true;
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === assistantMsgId
                    ? {
                        ...msg,
                        streaming: false,
                        errorText: message || t('chat.generateAnswerFailed'),
                      }
                    : msg,
                ),
              );
            },
          },
          controller.signal,
        );

        if (!isMountedRef.current || activeRequestIdRef.current !== requestId) {
          return;
        }

        abortControllerRef.current = null;
        if (!receivedDone && !receivedStreamError && recovery.sawBackground) {
          recovery.droppedInBackground = true;
          if (AppState.currentState === 'active') {
            void runForegroundResync(recovery);
          }
          return;
        }
        if (pendingRecoveryRef.current?.requestId === requestId) {
          pendingRecoveryRef.current = null;
        }
        setIsStreaming(false);

        setMessages((prev) =>
          prev.map((msg) => {
            if (msg.id !== assistantMsgId || !msg.streaming) {
              return msg;
            }
            if (!receivedDone && !receivedStreamError && !accumulated.trim()) {
              return {
                ...msg,
                streaming: false,
                errorText: t('chat.streamUnexpectedEnd'),
              };
            }
            return { ...msg, streaming: false };
          }),
        );

        void refreshSessionsVersioned();
      } catch (err) {
        if (!isMountedRef.current || activeRequestIdRef.current !== requestId) {
          return;
        }

        abortControllerRef.current = null;

        if (err instanceof QuotaExceededError) {
          pendingRecoveryRef.current = null;
          setIsStreaming(false);
          setMessages((prev) =>
            prev.filter((msg) => msg.id !== userMsgId && msg.id !== assistantMsgId),
          );
          setDraft(trimmed);
          openUpgradeModal(
            err.message || t('chat.monthlyQuestionLimit'),
          );
          return;
        }

        if (
          !(err instanceof ApiError) &&
          (AppState.currentState !== 'active' || recovery.sawBackground)
        ) {
          recovery.droppedInBackground = true;
          if (AppState.currentState === 'active') {
            void runForegroundResync(recovery);
          }
          return;
        }

        pendingRecoveryRef.current = null;
        setIsStreaming(false);

        const errorMessage =
          err instanceof ApiError
            ? err.message
            : err instanceof Error && err.message
              ? err.message
              : t('chat.answerNetworkError');

        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId
              ? { ...msg, streaming: false, errorText: errorMessage }
              : msg,
          ),
        );
      }
    },
    [
      activeSession,
      clearResyncTimer,
      currentSessionId,
      isStreaming,
      loadingSession,
      messages,
      openUpgradeModal,
      refreshBilling,
      runForegroundResync,
      selectedSubjectId,
      sessions,
      t,
    ],
  );

  const handleSendDraft = useCallback(() => {
    void sendQuestion(draft, { clearDraft: true });
  }, [draft, sendQuestion]);

  const handleRetryMessage = useCallback(
    (assistantIndex: number, assistantItem: ChatMessageItem) => {
      if (isStreaming || loadingSession) return;
      let question = assistantItem.retryQuestion?.trim() || '';
      const idsToRemove = [assistantItem.id];

      if (assistantIndex > 0) {
        const prevMsg = messages[assistantIndex - 1];
        if (prevMsg && prevMsg.role === 'user') {
          if (!question) {
            question = prevMsg.content.trim();
          }
          idsToRemove.push(prevMsg.id);
        }
      }

      if (!question) return;
      void sendQuestion(question, { removePairIds: idsToRemove });
    },
    [isStreaming, loadingSession, messages, sendQuestion],
  );

  const handleCopyMessage = useCallback(async (msgId: string, content: string) => {
    try {
      await Clipboard.setStringAsync(content);
      if (!isMountedRef.current) return;
      setCopiedMessageId(msgId);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setCopiedMessageId((prev) => (prev === msgId ? null : prev));
        }
      }, COPY_FEEDBACK_MS);
    } catch {
      // Ignore clipboard failures gracefully.
    }
  }, []);

  const handleToggleSources = useCallback((msgId: string) => {
    setExpandedSourcesByMsgId((prev) => ({
      ...prev,
      [msgId]: !prev[msgId],
    }));
  }, []);

  const isScopeEditable = messages.length === 0 && !currentSessionId;
  const scopeLabel = activeSubject ? activeSubject.name : t('chat.scopeAll');
  const sessionTitle = activeSession?.title?.trim() || t('chat.newConversation');
  const canSend = draft.trim().length > 0 && !isStreaming && !loadingSession;

  const renderMessageItem = useCallback(
    ({ item, index }: { item: ChatMessageItem; index: number }) => {
      if (item.role === 'user') {
        return (
          <View style={styles.userRow}>
            <View style={styles.userBubble}>
              <Text selectable style={styles.userText}>
                {item.content}
              </Text>
            </View>
          </View>
        );
      }

      const isStreamingThisMsg = Boolean(item.streaming);
      const isThinking = isStreamingThisMsg && item.content.length === 0;
      const uniqueCitations = deduplicateCitations(item.citations);
      const hasSources = uniqueCitations.length > 0;
      const sourcesExpanded = Boolean(expandedSourcesByMsgId[item.id]);
      const showFooter = !isStreamingThisMsg && item.content.trim().length > 0;
      const isCopied = copiedMessageId === item.id;

      return (
        <View style={styles.assistantRow}>
          <View style={styles.assistantCard}>
            {isThinking ? (
              <View style={styles.thinkingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.thinkingText}>{t('chat.thinking')}</Text>
              </View>
            ) : item.content.length > 0 ? (
              <MathMarkdownView content={item.content} streaming={isStreamingThisMsg} />
            ) : null}

            {item.errorText ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorBoxText}>{item.errorText}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.retryQuestionAria')}
                  disabled={isStreaming}
                  onPress={() => handleRetryMessage(index, item)}
                  style={({ pressed }) => [
                    styles.retryBtn,
                    pressed && styles.retryBtnPressed,
                    isStreaming && styles.btnDisabled,
                  ]}
                >
                  <RotateCw size={14} color={colors.dangerInk} strokeWidth={1.85} />
                  <Text style={styles.retryBtnText}>{t('common.retry')}</Text>
                </Pressable>
              </View>
            ) : null}

            {showFooter ? (
              <View style={styles.footerRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isCopied ? t('chat.copiedAnswerAria') : t('chat.copyAnswerAria')
                  }
                  onPress={() => void handleCopyMessage(item.id, item.content)}
                  style={({ pressed }) => [
                    styles.footerPill,
                    pressed && styles.footerPillPressed,
                  ]}
                >
                  {isCopied ? (
                    <Check size={14} color={colors.success} strokeWidth={2} />
                  ) : (
                    <Copy size={14} color={colors.inkSecondary} strokeWidth={1.75} />
                  )}
                  <Text
                    style={[
                      styles.footerPillText,
                      isCopied && styles.copiedText,
                    ]}
                  >
                    {isCopied ? t('common.copied') : t('media.copy')}
                  </Text>
                </Pressable>

                {hasSources ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: sourcesExpanded }}
                    accessibilityLabel={t('chat.sourcesCount', {
                      count: uniqueCitations.length,
                    })}
                    onPress={() => handleToggleSources(item.id)}
                    style={({ pressed }) => [
                      styles.footerPill,
                      sourcesExpanded && styles.sourcesPillActive,
                      pressed && styles.footerPillPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.footerPillText,
                        sourcesExpanded && styles.sourcesPillActiveText,
                      ]}
                    >
                      {t('chat.sourcesCount', { count: uniqueCitations.length })}
                    </Text>
                    {sourcesExpanded ? (
                      <ChevronUp size={14} color={colors.primary} strokeWidth={1.85} />
                    ) : (
                      <ChevronDown size={14} color={colors.inkSecondary} strokeWidth={1.85} />
                    )}
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {showFooter && hasSources && sourcesExpanded ? (() => {
              const photoCitations = uniqueCitations.filter(
                (c) => inferCitationSourceType(c) === 'image',
              );
              const docCitations = uniqueCitations.filter(
                (c) => inferCitationSourceType(c) !== 'image',
              );

              return (
                <View style={styles.sourcesList}>
                  {photoCitations.length > 0 ? (
                    <View style={styles.photoSourcesRow}>
                      {photoCitations.map((citation, citeIdx) => {
                        const rawThumbPath =
                          citation.imageUrl ||
                          `/api/media/${encodeURIComponent(citation.mediaId)}/image`;
                        const resolvedThumbUri = apiClient.resolveUrl(rawThumbPath);
                        const thumbHeaders = getAuthImageHeaders(
                          resolvedThumbUri,
                          apiBaseUrl,
                          accessToken,
                        );
                        return (
                          <Pressable
                            key={`${citation.chunkId}-${citation.mediaId}-${citeIdx}`}
                            accessibilityRole="button"
                            accessibilityLabel={t('chat.previewSourcePhotoAria')}
                            onPress={() => setPreviewCitation(citation)}
                            style={({ pressed }) => [
                              styles.photoSourceTile,
                              pressed && styles.sourceCardPressed,
                            ]}
                          >
                            <AuthenticatedImage
                              uri={resolvedThumbUri}
                              headers={thumbHeaders}
                              style={styles.photoSourceThumb}
                              resizeMode="cover"
                              fallbackIconSize={18}
                            />
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}

                  {docCitations.map((citation, citeIdx) => {
                    const sourceType = inferCitationSourceType(citation);
                    const rawThumbPath = isSafeCropImageUrl(citation.croppedImageUrl)
                      ? citation.croppedImageUrl
                      : null;
                    const resolvedThumbUri = rawThumbPath
                      ? apiClient.resolveUrl(rawThumbPath)
                      : null;
                    const thumbHeaders = resolvedThumbUri
                      ? getAuthImageHeaders(resolvedThumbUri, apiBaseUrl, accessToken)
                      : undefined;

                    return (
                      <Pressable
                        key={`${citation.chunkId}-${citation.mediaId}-${citeIdx}`}
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.previewSourceAria', {
                          name: citation.fileName?.trim() || t('chat.sourceFallback'),
                        })}
                        onPress={() => setPreviewCitation(citation)}
                        style={({ pressed }) => [
                          styles.sourceCard,
                          pressed && styles.sourceCardPressed,
                        ]}
                      >
                        {resolvedThumbUri ? (
                          <AuthenticatedImage
                            uri={resolvedThumbUri}
                            headers={thumbHeaders}
                            style={styles.sourceThumb}
                            resizeMode="cover"
                            fallbackIconSize={16}
                          />
                        ) : (
                          <View style={styles.sourceIconBadge}>
                            {sourceType === 'pptx' ? (
                              <Presentation
                                size={16}
                                color={colors.primary}
                                strokeWidth={1.75}
                              />
                            ) : (
                              <FileText
                                size={16}
                                color={colors.primary}
                                strokeWidth={1.75}
                              />
                            )}
                          </View>
                        )}

                        <View style={styles.sourceMeta}>
                          <Text numberOfLines={1} style={styles.sourceFileName}>
                            {citation.fileName?.trim() || t('chat.sourceDocument')}
                          </Text>
                        </View>

                        {citation.pageNumber != null ? (
                          <Badge
                            label={
                              sourceType === 'pptx'
                                ? t('media.slideLabel', { number: citation.pageNumber })
                                : t('media.pageLabel', { number: citation.pageNumber })
                            }
                            variant="neutral"
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              );
            })() : null}
          </View>
        </View>
      );
    },
    [
      accessToken,
      apiBaseUrl,
      copiedMessageId,
      expandedSourcesByMsgId,
      handleCopyMessage,
      handleRetryMessage,
      handleToggleSources,
      isStreaming,
      t,
    ],
  );

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 54 : 0}
    >
      <View style={styles.subBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('chat.openHistoryAria')}
          onPress={() => setHistoryOpen(true)}
          style={({ pressed }) => [
            styles.historyBtn,
            pressed && styles.subBarBtnPressed,
          ]}
        >
          <History size={16} color={colors.inkSecondary} strokeWidth={1.85} />
          <Text numberOfLines={1} style={styles.sessionTitleText}>
            {sessionTitle}
          </Text>
          <ChevronDown size={15} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>

        <View style={styles.subBarActions}>
          {currentSessionId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.renameActiveAria')}
              hitSlop={4}
              onPress={handleOpenRenameSheet}
              style={({ pressed }) => [
                styles.renameBtn,
                pressed && styles.subBarBtnPressed,
              ]}
            >
              <Pencil size={15} color={colors.inkSecondary} strokeWidth={1.75} />
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('chat.newConversation')}
            onPress={() => handleStartNewChat(null)}
            style={({ pressed }) => [
              styles.newPillBtn,
              pressed && styles.newPillBtnPressed,
            ]}
          >
            <Plus size={14} color={colors.surface} strokeWidth={2.25} />
            <Text style={styles.newPillText}>{t('chat.newShort')}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.streamContainer}>
        {loadingSession ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.centerStateText}>{t('chat.loadingConversation')}</Text>
          </View>
        ) : sessionLoadError && messages.length === 0 ? (
          <View style={styles.centerState}>
            <View style={styles.sessionErrorCard}>
              <Text style={styles.errorBoxText}>{sessionLoadError}</Text>
              {activeSession ? (
                <Button
                  label={t('common.retry')}
                  variant="outline"
                  size="sm"
                  onPress={() => void handleSelectSession(activeSession)}
                />
              ) : null}
            </View>
          </View>
        ) : messages.length === 0 ? (
          <ScrollView
            style={styles.emptyScroll}
            contentContainerStyle={styles.emptyContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.emptyIconTile}>
              <Sparkles size={24} color={colors.primary} strokeWidth={1.75} />
            </View>
            <Text style={styles.emptyTitle}>{t('chat.emptyTitle')}</Text>
            <Text style={styles.emptySubtitle}>{t('chat.emptyBody')}</Text>

            <View style={styles.starterList}>
              {starterPrompts.map((prompt) => (
                <Pressable
                  key={prompt}
                  accessibilityRole="button"
                  disabled={isStreaming || loadingSession}
                  onPress={() => void sendQuestion(prompt)}
                  style={({ pressed }) => [
                    styles.starterChip,
                    pressed && styles.starterChipPressed,
                  ]}
                >
                  <Text style={styles.starterChipText}>{prompt}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessageItem}
            style={styles.flatList}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => {
              if (isStreaming) {
                flatListRef.current?.scrollToEnd({ animated: false });
              }
            }}
          />
        )}
      </View>

      <View style={styles.composerWrapper}>
        <View style={styles.scopeRow}>
          {isScopeEditable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.scopeEditableAria', { scope: scopeLabel })}
              onPress={() => setSubjectPickerOpen(true)}
              style={({ pressed }) => [
                styles.scopePill,
                styles.scopePillEditable,
                pressed && styles.scopePillPressed,
              ]}
            >
              {activeSubject ? (
                <FolderOpen size={14} color={colors.primary} strokeWidth={1.85} />
              ) : (
                <Layers size={14} color={colors.primary} strokeWidth={1.85} />
              )}
              <Text numberOfLines={1} style={styles.scopeTextEditable}>
                {scopeLabel}
              </Text>
              <ChevronDown size={14} color={colors.inkMuted} strokeWidth={1.75} />
            </Pressable>
          ) : (
            <View
              accessibilityLabel={t('chat.scopeLockedAria', { scope: scopeLabel })}
              style={[styles.scopePill, styles.scopePillLocked]}
            >
              {activeSubject ? (
                <FolderOpen size={14} color={colors.inkMuted} strokeWidth={1.75} />
              ) : (
                <Layers size={14} color={colors.inkMuted} strokeWidth={1.75} />
              )}
              <Text numberOfLines={1} style={styles.scopeTextLocked}>
                {scopeLabel}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.inputRow}>
          <TextInput
            multiline
            value={draft}
            onChangeText={setDraft}
            placeholder={t('chat.inputPlaceholder')}
            placeholderTextColor={colors.placeholder}
            selectionColor={colors.primary}
            editable={!loadingSession}
            textAlignVertical="top"
            accessibilityLabel={t('chat.inputAria')}
            style={[
              styles.composerInput,
              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as never) : undefined,
            ]}
          />

          {isStreaming ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.stopGeneratingAria')}
              onPress={handleStopGenerating}
              style={({ pressed }) => [
                styles.actionCircle,
                styles.stopCircle,
                pressed && styles.stopCirclePressed,
              ]}
            >
              <Square
                size={14}
                color={colors.surface}
                fill={colors.surface}
                strokeWidth={1.75}
              />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.sendQuestionAria')}
              disabled={!canSend}
              onPress={handleSendDraft}
              style={({ pressed }) => [
                styles.actionCircle,
                styles.sendCircle,
                !canSend && styles.sendCircleDisabled,
                pressed && canSend && styles.sendCirclePressed,
              ]}
            >
              <ArrowUp size={18} color={colors.surface} strokeWidth={2.25} />
            </Pressable>
          )}
        </View>

        <Text style={styles.disclaimerText}>{t('chat.disclaimer')}</Text>
      </View>

      <ChatHistorySheet
        visible={historyOpen}
        subjects={subjects}
        sessions={sessions}
        currentSessionId={currentSessionId}
        selectedSubjectId={selectedSubjectId}
        onClose={() => setHistoryOpen(false)}
        onStartNewChat={(subjectId) => handleStartNewChat(subjectId)}
        onSelectSession={(session) => {
          void handleSelectSession(session);
        }}
        onRenameSession={handleRenameSession}
      />

      <SubjectPickerSheet
        visible={subjectPickerOpen}
        title={t('chat.scopeLabel')}
        subtitle={t('chat.scopeSubtitle')}
        subjects={activeSubjects}
        selectedSubjectId={selectedSubjectId}
        allowNullOption
        nullOptionLabel={t('chat.scopeAll')}
        nullOptionSubtitle={t('chat.scopeAllSubtitle')}
        onSelect={(subjectId) => setSelectedSubjectId(subjectId)}
        onClose={() => setSubjectPickerOpen(false)}
      />

      <CitationPreviewModal
        visible={Boolean(previewCitation)}
        citation={previewCitation}
        onClose={() => setPreviewCitation(null)}
      />

      <BottomSheet
        visible={renameOpen}
        onClose={() => {
          if (!renaming) setRenameOpen(false);
        }}
        title={t('chat.renameConversationTitle')}
      >
        <View style={styles.renameSheetBody}>
          <Input
            label={t('chat.titleFieldLabel')}
            value={renameDraft}
            onChangeText={(text) => {
              setRenameDraft(text);
              if (renameError) setRenameError(null);
            }}
            placeholder={t('chat.renamePlaceholder')}
            autoFocus
            editable={!renaming}
            returnKeyType="done"
            onSubmitEditing={() => {
              void handleSaveTopRename();
            }}
            error={renameError}
          />
          <View style={styles.renameSheetActions}>
            <Button
              label={t('common.cancel')}
              variant="outline"
              disabled={renaming}
              onPress={() => setRenameOpen(false)}
              style={styles.renameSheetBtn}
            />
            <Button
              label={t('common.save')}
              variant="primary"
              loading={renaming}
              disabled={renaming || !renameDraft.trim()}
              onPress={() => {
                void handleSaveTopRename();
              }}
              style={styles.renameSheetBtn}
            />
          </View>
        </View>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    backgroundColor: colors.canvas,
  },
  subBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  historyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    minHeight: 36,
  },
  subBarBtnPressed: {
    backgroundColor: colors.surfaceHover,
  },
  sessionTitleText: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
  },
  subBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  renameBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  newPillBtnPressed: {
    backgroundColor: colors.primaryHover,
  },
  newPillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.surface,
  },
  streamContainer: {
    flex: 1,
    minHeight: 0,
  },
  flatList: {
    flex: 1,
    minHeight: 0,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 12,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.sm,
  },
  centerStateText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkMuted,
  },
  sessionErrorCard: {
    width: '100%',
    maxWidth: 340,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.dangerSoft,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyScroll: {
    flex: 1,
    minHeight: 0,
  },
  emptyContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    gap: 10,
  },
  emptyIconTile: {
    width: 52,
    height: 52,
    borderRadius: radii.xl,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 19,
    lineHeight: 25,
    letterSpacing: -0.25,
    color: colors.ink,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSecondary,
    textAlign: 'center',
    maxWidth: 320,
  },
  starterList: {
    width: '100%',
    maxWidth: 400,
    gap: 8,
    marginTop: spacing.sm,
  },
  starterChip: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  starterChipPressed: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  starterChipText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink,
  },
  userRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  userBubble: {
    maxWidth: '84%',
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  userText: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.surface,
  },
  assistantRow: {
    width: '100%',
  },
  assistantCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  thinkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  thinkingText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkMuted,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: colors.dangerSoft,
  },
  errorBoxText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dangerInk,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.dangerInk,
  },
  retryBtnPressed: {
    backgroundColor: colors.surfaceHover,
  },
  btnDisabled: {
    opacity: 0.48,
  },
  retryBtnText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    color: colors.dangerInk,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 2,
  },
  footerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  footerPillPressed: {
    backgroundColor: colors.surfaceHover,
  },
  footerPillText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSecondary,
  },
  copiedText: {
    color: colors.success,
  },
  sourcesPillActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  sourcesPillActiveText: {
    color: colors.primary,
  },
  sourcesList: {
    gap: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  photoSourcesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  photoSourceTile: {
    width: 72,
    height: 72,
    borderRadius: radii.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  photoSourceThumb: {
    width: '100%',
    height: '100%',
  },
  sourceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
  },
  sourceCardPressed: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  sourceThumb: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceSubtle,
  },
  sourceIconBadge: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceMeta: {
    flex: 1,
  },
  sourceFileName: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
  },
  composerWrapper: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 8,
  },
  scopeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scopePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
    maxWidth: '100%',
  },
  scopePillEditable: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSubtle,
  },
  scopePillPressed: {
    backgroundColor: colors.surfaceHover,
  },
  scopePillLocked: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
  },
  scopeTextEditable: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
    flexShrink: 1,
  },
  scopeTextLocked: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkMuted,
    flexShrink: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.xl,
    backgroundColor: colors.canvas,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
  },
  composerInput: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
    maxHeight: 110,
    minHeight: 36,
    paddingTop: Platform.OS === 'ios' ? 7 : 6,
    paddingBottom: Platform.OS === 'ios' ? 7 : 6,
  },
  actionCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendCircle: {
    backgroundColor: colors.primary,
  },
  sendCirclePressed: {
    backgroundColor: colors.primaryHover,
  },
  sendCircleDisabled: {
    opacity: 0.42,
  },
  stopCircle: {
    backgroundColor: colors.danger,
  },
  stopCirclePressed: {
    backgroundColor: colors.dangerInk,
  },
  disclaimerText: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.inkMuted,
    textAlign: 'center',
  },
  renameSheetBody: {
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  renameSheetActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  renameSheetBtn: {
    flex: 1,
  },
});
