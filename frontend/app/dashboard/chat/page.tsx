"use client";

import Image from "next/image";
import { FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
    AlertTriangle,
    ArrowUp,
    Check,
    ChevronDown,
    ChevronUp,
    Copy,
    FileText,
    Folder,
    FolderOpen,
    History,
    ImageIcon,
    Layers,
    Loader2,
    Pencil,
    Plus,
    Presentation,
    Sparkles,
    Square,
} from "lucide-react";
import {
    askChatStream,
    ChatCitation,
    ChatHistoryMessage,
    ChatSession,
    getChatSessionMessages,
    getChatSessions,
    getSubjects,
    inferSourceType,
    QuotaExceededError,
    Subject,
    renameChatSession,
} from "@/lib/api-client";
import { BottomSheet } from "@/components/BottomSheet";
import { CitationPreviewModal } from "@/components/CitationPreviewModal";
import { useDashboardShell } from "@/components/DashboardShellContext";
import { useI18n } from "@/components/I18nProvider";
import { Button } from "@/components/ui/Button";
import { deduplicateCitations } from "@/lib/citation-helpers";
import type { TranslateFn } from "@/lib/i18n";

function generateTempId(prefix: string): string {
    return `${prefix}-${Date.now()}`;
}

const ALL_SUBJECTS_FOLDER_KEY = "__all__";
const MAX_VISIBLE_FOLDER_SESSIONS = 5;

function formatCompactRelativeAge(iso: string, t: TranslateFn): string {
    const timestamp = new Date(iso).getTime();
    if (Number.isNaN(timestamp)) return "";
    const diffMs = Math.max(0, Date.now() - timestamp);
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return t("chat.ageNow");
    if (minutes < 60) return t("chat.ageMinutes", { count: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return t("chat.ageHours", { count: hours });
    const days = Math.floor(hours / 24);
    if (days < 7) return t("chat.ageDays", { count: days });
    if (days < 30) return t("chat.ageWeeks", { count: Math.floor(days / 7) });
    if (days < 365) return t("chat.ageMonths", { count: Math.max(1, Math.floor(days / 30)) });
    return t("chat.ageYears", { count: Math.floor(days / 365) });
}

interface ChatSidebarContentProps {
    subjects: Subject[];
    sessions: ChatSession[];
    currentSessionId: string | null;
    subjectFilter: string;
    editingSessionId: string | null;
    editingTitle: string;
    isRenaming: boolean;
    inBottomSheet?: boolean;
    onStartNewChat: (targetSubjectId?: string) => void;
    onSelectSession: (session: ChatSession) => void;
    onStartRename: (session: ChatSession) => void;
    onChangeEditingTitle: (value: string) => void;
    onCancelRename: () => void;
    onSubmitRename: (e: FormEvent, sessionId: string) => void;
}

function ChatSidebarContent({
    subjects,
    sessions,
    currentSessionId,
    subjectFilter,
    editingSessionId,
    editingTitle,
    isRenaming,
    inBottomSheet = false,
    onStartNewChat,
    onSelectSession,
    onStartRename,
    onChangeEditingTitle,
    onCancelRename,
    onSubmitRename,
}: ChatSidebarContentProps) {
    const { t } = useI18n();
    const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
    const [showAllMap, setShowAllMap] = useState<Record<string, boolean>>({});

    const activeSubjectIds = new Set(subjects.map((s) => s.id));
    const currentSession = currentSessionId
        ? sessions.find((s) => s.sessionId === currentSessionId) ?? null
        : null;

    const activeFolderKey = currentSession
        ? currentSession.subjectId && activeSubjectIds.has(currentSession.subjectId)
            ? currentSession.subjectId
            : ALL_SUBJECTS_FOLDER_KEY
        : subjectFilter && activeSubjectIds.has(subjectFilter)
          ? subjectFilter
          : ALL_SUBJECTS_FOLDER_KEY;

    const sortedSessions = [...sessions].sort(
        (a, b) =>
            new Date(b.updatedAt || b.createdAt).getTime() -
            new Date(a.updatedAt || a.createdAt).getTime(),
    );

    const folders: Array<{
        key: string;
        subjectId: string;
        name: string;
        isAllSubjects: boolean;
        items: ChatSession[];
    }> = [
        ...subjects.map((subject) => ({
            key: subject.id,
            subjectId: subject.id,
            name: subject.name,
            isAllSubjects: false,
            items: sortedSessions.filter((s) => s.subjectId === subject.id),
        })),
        {
            key: ALL_SUBJECTS_FOLDER_KEY,
            subjectId: "",
            name: t("chat.scopeAll"),
            isAllSubjects: true,
            items: sortedSessions.filter(
                (s) => !s.subjectId || !activeSubjectIds.has(s.subjectId),
            ),
        },
    ];

    return (
        <div
            className={`flex flex-1 min-h-0 flex-col ${
                inBottomSheet ? "px-4 pb-5 pt-1" : "border-t border-border"
            }`}
        >
            {/* Top header row */}
            <div
                className={`flex items-center justify-between gap-2 ${
                    inBottomSheet ? "pb-2" : "px-3 pb-1.5 pt-2.5"
                }`}
            >
                <span className="px-1 text-xs font-medium text-ink-muted">
                    {t("nav.subjects")}
                </span>
                <button
                    type="button"
                    onClick={() => onStartNewChat()}
                    aria-label={t("chat.newChat")}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                >
                    <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>{t("chat.newChat")}</span>
                </button>
            </div>

            {/* Collapsible Subject folder tree */}
            <div
                className={`flex-1 min-h-0 overflow-y-auto space-y-1 ${
                    inBottomSheet ? "" : "px-2 pb-3"
                }`}
            >
                {folders.map((folder) => {
                    const defaultExpanded =
                        folder.key === activeFolderKey || folder.items.length > 0;
                    const isExpanded = expandedOverrides[folder.key] ?? defaultExpanded;
                    const isActiveFolder = folder.key === activeFolderKey;
                    const isShowingAll = !!showAllMap[folder.key];
                    const hasMore = folder.items.length > MAX_VISIBLE_FOLDER_SESSIONS;
                    const visibleSessions =
                        hasMore && !isShowingAll
                            ? folder.items.slice(0, MAX_VISIBLE_FOLDER_SESSIONS)
                            : folder.items;

                    return (
                        <div key={folder.key} className="space-y-0.5">
                            {/* Folder row */}
                            <div className="group/folder relative flex items-center">
                                <button
                                    type="button"
                                    aria-expanded={isExpanded}
                                    onClick={() =>
                                        setExpandedOverrides((prev) => ({
                                            ...prev,
                                            [folder.key]: !isExpanded,
                                        }))
                                    }
                                    className={`flex flex-1 min-w-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        isActiveFolder
                                            ? "font-semibold text-ink hover:bg-surface-hover"
                                            : "font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                    }`}
                                >
                                    {folder.isAllSubjects ? (
                                        <Layers
                                            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    ) : isExpanded ? (
                                        <FolderOpen
                                            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Folder
                                            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    )}
                                    <span className="min-w-0 flex-1 truncate pr-6">
                                        {folder.name}
                                    </span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setExpandedOverrides((prev) => ({
                                            ...prev,
                                            [folder.key]: true,
                                        }));
                                        onStartNewChat(folder.subjectId);
                                    }}
                                    aria-label={t("chat.newChatInFolderAria", { name: folder.name })}
                                    title={t("chat.newChatInFolderAria", { name: folder.name })}
                                    className="absolute right-1 flex h-6 w-6 items-center justify-center rounded-md text-ink-muted opacity-100 md:opacity-0 md:group-hover/folder:opacity-100 md:group-focus-within/folder:opacity-100 focus-visible:opacity-100 hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-opacity cursor-pointer"
                                >
                                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                            </div>

                            {/* Nested session rows */}
                            {isExpanded && (
                                <div className="ml-2 pl-4 space-y-0.5">
                                    {folder.items.length === 0 ? (
                                        <p className="px-2 py-1 text-[11px] text-ink-muted">
                                            {t("chat.noChatsYet")}
                                        </p>
                                    ) : (
                                        <>
                                            {visibleSessions.map((session) => {
                                                const isActive = currentSessionId === session.sessionId;
                                                const relativeAge = formatCompactRelativeAge(
                                                    session.updatedAt || session.createdAt,
                                                    t,
                                                );

                                                return (
                                                    <div
                                                        key={session.sessionId}
                                                        className="group/session relative flex items-center"
                                                    >
                                                        {editingSessionId === session.sessionId ? (
                                                            <form
                                                                onSubmit={(e) =>
                                                                    onSubmitRename(e, session.sessionId)
                                                                }
                                                                className="flex w-full items-center gap-1.5 py-0.5"
                                                            >
                                                                <input
                                                                    autoFocus
                                                                    aria-label={t("chat.renameConversationTitle")}
                                                                    value={editingTitle}
                                                                    onChange={(e) =>
                                                                        onChangeEditingTitle(e.target.value)
                                                                    }
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === "Escape") {
                                                                            e.preventDefault();
                                                                            onCancelRename();
                                                                        }
                                                                    }}
                                                                    className="h-8 flex-1 rounded-lg border border-primary bg-surface px-2.5 text-base md:text-xs text-ink outline-none focus:ring-2 focus:ring-primary/15"
                                                                    disabled={isRenaming}
                                                                    onBlur={onCancelRename}
                                                                />
                                                            </form>
                                                        ) : (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onSelectSession(session)}
                                                                    aria-current={isActive ? "page" : undefined}
                                                                    className={`flex flex-1 min-w-0 items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                                                        isActive
                                                                            ? "bg-surface-tint font-medium text-ink"
                                                                            : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                                                    }`}
                                                                >
                                                                    <span className="min-w-0 flex-1 truncate">
                                                                        {session.title || t("chat.newConversation")}
                                                                    </span>
                                                                    {relativeAge && (
                                                                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted md:group-hover/session:hidden md:group-focus-within/session:hidden">
                                                                            {relativeAge}
                                                                        </span>
                                                                    )}
                                                                </button>

                                                                <button
                                                                    type="button"
                                                                    onClick={() => onStartRename(session)}
                                                                    className="ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-opacity cursor-pointer md:hidden md:absolute md:right-1.5 md:ml-0 md:border md:border-border md:bg-surface md:group-hover/session:flex md:group-focus-within/session:flex focus-visible:flex"
                                                                    title={t("chat.renameConversationTitle")}
                                                                    aria-label={t("chat.renameConversationTitle")}
                                                                >
                                                                    <Pencil
                                                                        className="h-3 w-3"
                                                                        strokeWidth={1.75}
                                                                        aria-hidden="true"
                                                                    />
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                );
                                            })}

                                            {hasMore && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setShowAllMap((prev) => ({
                                                            ...prev,
                                                            [folder.key]: !isShowingAll,
                                                        }))
                                                    }
                                                    className="w-full rounded-md px-2 py-1 text-left text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                >
                                                    {isShowingAll ? t("chat.showLess") : t("chat.showMore")}
                                                </button>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default function ChatPage() {
    const { t } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    const starterPrompts = [
        t("chat.starterPromptFormulas"),
        t("chat.starterPromptConcepts"),
        t("chat.starterPromptQuestions"),
    ];

    const { sidebarSlotEl, isSidebarCollapsed, expandSidebar } = useDashboardShell();

    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [sessions, setSessions] = useState<ChatSession[]>([]);
    const [messages, setMessages] = useState<ChatHistoryMessage[]>([]);
    const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
    const [subjectFilter, setSubjectFilter] = useState<string>("");
    const [question, setQuestion] = useState("");
    const [error, setError] = useState(""); // global error — only for full-page failures
    const [isSending, setIsSending] = useState(false);
    const [isStreaming, setIsStreaming] = useState(false);
    const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
    const [isLoadingHistory, setIsLoadingHistory] = useState(false);
    const [previewCitation, setPreviewCitation] = useState<ChatCitation | null>(null);
    const [showHistorySheet, setShowHistorySheet] = useState(false);
    const [showMobileScopeSheet, setShowMobileScopeSheet] = useState(false);
    const [showMobileRenameSheet, setShowMobileRenameSheet] = useState(false);
    const [mobileRenameDraft, setMobileRenameDraft] = useState("");
    const [mobileRenameError, setMobileRenameError] = useState("");
    const [isMobileRenaming, setIsMobileRenaming] = useState(false);
    const [openSourcesMap, setOpenSourcesMap] = useState<Record<string, boolean>>({});
    const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

    // Typewriter streaming queue refs
    const typewriterQueueRef = useRef<string>("");
    const typewriterTimerRef = useRef<NodeJS.Timeout | null>(null);
    const isStreamCompletedRef = useRef<boolean>(false);
    const activeAssistantIdRef = useRef<string | null>(null);

    // Rename state
    const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
    const [editingTitle, setEditingTitle] = useState("");
    const [isRenaming, setIsRenaming] = useState(false);

    // Header inline rename state
    const [draftTitle, setDraftTitle] = useState<string | null>(null);
    const [isEditingHeaderTitle, setIsEditingHeaderTitle] = useState(false);
    const [headerTitleDraft, setHeaderTitleDraft] = useState("");
    const [isRenamingHeader, setIsRenamingHeader] = useState(false);
    const [headerRenameError, setHeaderRenameError] = useState("");
    const draftTitleRef = useRef<string | null>(null);
    const pendingDraftRenameRef = useRef<Promise<void> | null>(null);
    const headerTitleInputRef = useRef<HTMLInputElement>(null);
    const headerEditActionRef = useRef<"idle" | "committing" | "cancelling">("idle");

    // Stores the last failed send payload so it can be retried inline
    const [failedPayload, setFailedPayload] = useState<{
        question: string;
        sessionId: string | null;
        subjectId: string | null;
    } | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const chatContainerRef = useRef<HTMLDivElement>(null);
    const questionInputRef = useRef<HTMLInputElement>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    const shouldAutoScrollRef = useRef(true);

    const handleScroll = () => {
        const el = chatContainerRef.current;
        if (!el) return;
        const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 100;
        shouldAutoScrollRef.current = isAtBottom;
    };

    const stopTypewriter = () => {
        if (typewriterTimerRef.current) {
            clearInterval(typewriterTimerRef.current);
            typewriterTimerRef.current = null;
        }
        typewriterQueueRef.current = "";
        isStreamCompletedRef.current = false;
        activeAssistantIdRef.current = null;
    };

    const startTypewriter = (assistantId: string) => {
        stopTypewriter();
        activeAssistantIdRef.current = assistantId;
        typewriterQueueRef.current = "";
        isStreamCompletedRef.current = false;

        typewriterTimerRef.current = setInterval(() => {
            const queue = typewriterQueueRef.current;
            if (queue.length > 0) {
                // Adaptive step size: 1-4 chars per 16ms tick
                const chunkSize = queue.length > 80 ? 4 : queue.length > 30 ? 2 : 1;
                const chars = queue.slice(0, chunkSize);
                typewriterQueueRef.current = queue.slice(chunkSize);

                setMessages((current) =>
                    current.map((m) =>
                        m.messageId === activeAssistantIdRef.current
                            ? { ...m, content: m.content + chars }
                            : m
                    )
                );
            } else if (isStreamCompletedRef.current) {
                stopTypewriter();
                setIsStreaming(false);
                setStreamingMessageId(null);
            }
        }, 16);
    };

    function handleStopGenerating() {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }
        stopTypewriter();
        setIsStreaming(false);
        setIsSending(false);
        setStreamingMessageId(null);
    }

    const toggleSources = (messageId: string) => {
        setOpenSourcesMap((prev) => ({
            ...prev,
            [messageId]: !prev[messageId],
        }));
    };

    const handleCopy = async (text: string, messageId: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedMessageId(messageId);
            setTimeout(() => setCopiedMessageId(null), 2000);
        } catch {
            // ignore clipboard permissions errors
        }
    };

    useEffect(() => {
        return () => {
            if (typewriterTimerRef.current) {
                clearInterval(typewriterTimerRef.current);
            }
        };
    }, []);

    async function loadSessions() {
        try {
            setSessions(await getChatSessions());
        } catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : tRef.current("chat.loadFailed"));
        }
    }

    async function loadSessionMessages(sessionId: string) {
        setIsLoadingHistory(true);
        try {
            setMessages(await getChatSessionMessages(sessionId));
        } catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : tRef.current("chat.loadMessagesFailed"));
        } finally {
            setIsLoadingHistory(false);
        }
    }

    function handleSelectSession(session: ChatSession) {
        if (isStreaming) {
            handleStopGenerating();
        }
        draftTitleRef.current = null;
        setDraftTitle(null);
        setIsEditingHeaderTitle(false);
        setHeaderTitleDraft("");
        setHeaderRenameError("");
        setCurrentSessionId(session.sessionId);
        setSubjectFilter(session.subjectId ?? "");
        loadSessionMessages(session.sessionId);
    }

    function startNewChat(targetSubjectId?: string) {
        if (isStreaming) {
            handleStopGenerating();
        }
        if (targetSubjectId !== undefined) {
            setSubjectFilter(targetSubjectId);
        }
        draftTitleRef.current = null;
        setDraftTitle(null);
        setIsEditingHeaderTitle(false);
        setHeaderTitleDraft("");
        setHeaderRenameError("");
        setCurrentSessionId(null);
        setMessages([]);
        setFailedPayload(null);
        setError("");
        typewriterQueueRef.current = "";
        questionInputRef.current?.focus();
    }

    function applyCreatedSessionMetadata(createdSessionId: string) {
        setCurrentSessionId(createdSessionId);
        const pendingDraft = draftTitleRef.current?.trim();
        if (pendingDraft) {
            draftTitleRef.current = null;
            setDraftTitle(null);
            const renamePromise = (async () => {
                try {
                    await renameChatSession(createdSessionId, pendingDraft);
                    await loadSessions();
                    setSessions((prev) =>
                        prev.map((s) =>
                            s.sessionId === createdSessionId ? { ...s, title: pendingDraft } : s
                        )
                    );
                } catch (err) {
                    setHeaderRenameError(
                        err instanceof Error ? err.message : tRef.current("chat.renameFailed")
                    );
                } finally {
                    pendingDraftRenameRef.current = null;
                }
            })();
            pendingDraftRenameRef.current = renamePromise;
            return;
        }
        loadSessions();
    }

    async function handleSend(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const trimmed = question.trim();
        if (!trimmed || isSending || isStreaming) return;

        setIsSending(true);
        setIsStreaming(true);
        setQuestion("");
        setFailedPayload(null);
        shouldAutoScrollRef.current = true;

        const tempUserMessage: ChatHistoryMessage = {
            messageId: generateTempId("user"),
            role: "user",
            content: trimmed,
            createdAt: new Date().toISOString(),
            citations: [],
        };

        const assistantId = generateTempId("assistant");
        setStreamingMessageId(assistantId);

        const tempAssistantMessage: ChatHistoryMessage = {
            messageId: assistantId,
            role: "assistant",
            content: "",
            createdAt: new Date().toISOString(),
            citations: [],
        };

        setMessages((current) => [...current, tempUserMessage, tempAssistantMessage]);

        const payload = {
            question: trimmed,
            sessionId: currentSessionId,
            subjectId: subjectFilter || null,
        };

        const abortController = new AbortController();
        abortControllerRef.current = abortController;
        startTypewriter(assistantId);

        try {
            await askChatStream(
                payload,
                {
                    onMetadata: (data) => {
                        if (!currentSessionId && data.sessionId) {
                            applyCreatedSessionMetadata(data.sessionId);
                        }
                        setMessages((current) =>
                            current.map((m) =>
                                m.messageId === assistantId
                                    ? { ...m, citations: data.citations }
                                    : m
                            )
                        );
                    },
                    onDelta: (deltaText) => {
                        typewriterQueueRef.current += deltaText;
                    },
                    onDone: () => {
                        isStreamCompletedRef.current = true;
                        if (pendingDraftRenameRef.current) {
                            void pendingDraftRenameRef.current.then(() => loadSessions());
                        } else {
                            loadSessions();
                        }
                    },
                    onError: (streamErr) => {
                        stopTypewriter();
                        const errorText = streamErr.message || tRef.current("chat.completeAnswerFailed");
                        setMessages((current) =>
                            current.map((m) =>
                                m.messageId === assistantId
                                    ? { ...m, content: `__error__${errorText}` }
                                    : m
                            )
                        );
                        setFailedPayload(payload);
                        setIsStreaming(false);
                        setStreamingMessageId(null);
                    },
                },
                abortController.signal
            );
        } catch (sendError: unknown) {
            stopTypewriter();
            if (abortController.signal.aborted) {
                setMessages((current) =>
                    current.map((m) =>
                        m.messageId === assistantId && !m.content
                            ? { ...m, content: tRef.current("chat.generationStopped") }
                            : m
                    )
                );
            } else if (sendError instanceof QuotaExceededError) {
                setMessages((current) =>
                    current.filter(
                        (m) =>
                            m.messageId !== tempUserMessage.messageId &&
                            m.messageId !== assistantId
                    )
                );
                setQuestion(trimmed);
                window.dispatchEvent(
                    new CustomEvent("open-upgrade-modal", {
                        detail: {
                            message: sendError.message,
                            quotaType: sendError.quotaType,
                        },
                    })
                );
            } else {
                const errorText =
                    sendError instanceof Error ? sendError.message : tRef.current("chat.sendQuestionFailed");
                setMessages((current) =>
                    current.map((m) =>
                        m.messageId === assistantId
                            ? { ...m, content: `__error__${errorText}` }
                            : m
                    )
                );
                setFailedPayload(payload);
            }
            setIsStreaming(false);
            setStreamingMessageId(null);
        } finally {
            setIsSending(false);
            abortControllerRef.current = null;
        }
    }

    async function handleRetry() {
        if (!failedPayload || isSending || isStreaming) return;
        setMessages((current) => current.filter((m) => !m.content.startsWith("__error__")));

        const payload = failedPayload;
        setIsSending(true);
        setIsStreaming(true);
        setFailedPayload(null);
        shouldAutoScrollRef.current = true;

        const assistantId = generateTempId("assistant");
        setStreamingMessageId(assistantId);

        const tempAssistantMessage: ChatHistoryMessage = {
            messageId: assistantId,
            role: "assistant",
            content: "",
            createdAt: new Date().toISOString(),
            citations: [],
        };
        setMessages((current) => [...current, tempAssistantMessage]);

        const abortController = new AbortController();
        abortControllerRef.current = abortController;
        startTypewriter(assistantId);

        try {
            await askChatStream(
                payload,
                {
                    onMetadata: (data) => {
                        if (!currentSessionId && data.sessionId) {
                            applyCreatedSessionMetadata(data.sessionId);
                        }
                        setMessages((current) =>
                            current.map((m) =>
                                m.messageId === assistantId
                                    ? { ...m, citations: data.citations }
                                    : m
                            )
                        );
                    },
                    onDelta: (deltaText) => {
                        typewriterQueueRef.current += deltaText;
                    },
                    onDone: () => {
                        isStreamCompletedRef.current = true;
                        if (pendingDraftRenameRef.current) {
                            void pendingDraftRenameRef.current.then(() => loadSessions());
                        } else {
                            loadSessions();
                        }
                    },
                    onError: (streamErr) => {
                        stopTypewriter();
                        const errorText = streamErr.message || tRef.current("chat.completeAnswerFailed");
                        setMessages((current) =>
                            current.map((m) =>
                                m.messageId === assistantId
                                    ? { ...m, content: `__error__${errorText}` }
                                    : m
                            )
                        );
                        setFailedPayload(payload);
                        setIsStreaming(false);
                        setStreamingMessageId(null);
                    },
                },
                abortController.signal
            );
        } catch (retryError: unknown) {
            stopTypewriter();
            if (abortController.signal.aborted) {
                setMessages((current) =>
                    current.map((m) =>
                        m.messageId === assistantId && !m.content
                            ? { ...m, content: tRef.current("chat.generationStopped") }
                            : m
                    )
                );
            } else if (retryError instanceof QuotaExceededError) {
                setMessages((current) =>
                    current.filter((m) => m.messageId !== assistantId)
                );
                window.dispatchEvent(
                    new CustomEvent("open-upgrade-modal", {
                        detail: {
                            message: retryError.message,
                            quotaType: retryError.quotaType,
                        },
                    })
                );
            } else {
                const errorText =
                    retryError instanceof Error ? retryError.message : tRef.current("chat.sendQuestionFailed");
                setMessages((current) =>
                    current.map((m) =>
                        m.messageId === assistantId
                            ? { ...m, content: `__error__${errorText}` }
                            : m
                    )
                );
                setFailedPayload(payload);
            }
            setIsStreaming(false);
            setStreamingMessageId(null);
        } finally {
            setIsSending(false);
            abortControllerRef.current = null;
        }
    }

    useEffect(() => {
        Promise.all([
            getChatSessions().then(setSessions),
            getSubjects().then((list) => setSubjects(list.filter((s) => !s.archived))),
        ]).catch(() => {
            // Handled gracefully: layout redirects to login if unauthenticated
        });
    }, []);

    async function handleRenameSubmit(e: FormEvent, sessionId: string) {
        e.preventDefault();
        const trimmed = editingTitle.trim();
        if (!trimmed) {
            setEditingSessionId(null);
            return;
        }
        setIsRenaming(true);
        try {
            await renameChatSession(sessionId, trimmed);
            await loadSessions();
            setEditingSessionId(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : tRef.current("chat.renameFailed"));
        } finally {
            setIsRenaming(false);
        }
    }

    useEffect(() => {
        if (isEditingHeaderTitle && headerTitleInputRef.current) {
            headerTitleInputRef.current.focus();
            headerTitleInputRef.current.select();
        }
    }, [isEditingHeaderTitle]);

    useEffect(() => {
        if (shouldAutoScrollRef.current) {
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }
    }, [messages]);

    const activeSessionTitle = currentSessionId
        ? sessions.find((s) => s.sessionId === currentSessionId)?.title || t("chat.chatFallbackTitle")
        : draftTitle || t("chat.newConversation");
    const activeSubject = subjectFilter ? subjects.find((s) => s.id === subjectFilter) : null;
    const isScopeLocked = currentSessionId !== null || messages.length > 0;

    function startHeaderRename() {
        if (isRenamingHeader) return;
        headerEditActionRef.current = "idle";
        setHeaderRenameError("");
        setHeaderTitleDraft(activeSessionTitle);
        setIsEditingHeaderTitle(true);
    }

    function cancelHeaderRename() {
        headerEditActionRef.current = "cancelling";
        setIsEditingHeaderTitle(false);
        setHeaderTitleDraft("");
    }

    async function commitHeaderRename() {
        if (headerEditActionRef.current !== "idle") return;
        headerEditActionRef.current = "committing";

        const trimmed = headerTitleDraft.trim();
        if (!trimmed || trimmed === activeSessionTitle) {
            setIsEditingHeaderTitle(false);
            setHeaderTitleDraft("");
            return;
        }

        if (!currentSessionId) {
            draftTitleRef.current = trimmed;
            setDraftTitle(trimmed);
            setIsEditingHeaderTitle(false);
            setHeaderTitleDraft("");
            setHeaderRenameError("");
            return;
        }

        const targetSessionId = currentSessionId;
        const previousSessions = sessions;
        setSessions((prev) =>
            prev.map((s) =>
                s.sessionId === targetSessionId ? { ...s, title: trimmed } : s
            )
        );
        setIsEditingHeaderTitle(false);
        setHeaderTitleDraft("");
        setIsRenamingHeader(true);
        setHeaderRenameError("");

        try {
            await renameChatSession(targetSessionId, trimmed);
        } catch (err) {
            setSessions(previousSessions);
            setHeaderRenameError(
                err instanceof Error ? err.message : tRef.current("chat.renameFailed")
            );
        } finally {
            setIsRenamingHeader(false);
        }
    }

    function openMobileRenameSheet() {
        if (!currentSessionId) return;
        setMobileRenameDraft(activeSessionTitle);
        setMobileRenameError("");
        setShowMobileRenameSheet(true);
    }

    function closeMobileRenameSheet() {
        if (isMobileRenaming) return;
        setShowMobileRenameSheet(false);
        setMobileRenameDraft("");
        setMobileRenameError("");
    }

    async function handleMobileRenameSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!currentSessionId || isMobileRenaming) return;
        const trimmed = mobileRenameDraft.trim();
        if (!trimmed || trimmed === activeSessionTitle) {
            closeMobileRenameSheet();
            return;
        }
        const targetSessionId = currentSessionId;
        const previousSessions = sessions;
        setIsMobileRenaming(true);
        setMobileRenameError("");
        setSessions((prev) =>
            prev.map((s) =>
                s.sessionId === targetSessionId ? { ...s, title: trimmed } : s
            )
        );
        try {
            await renameChatSession(targetSessionId, trimmed);
            setShowMobileRenameSheet(false);
            setMobileRenameDraft("");
            setMobileRenameError("");
        } catch (err) {
            setSessions(previousSessions);
            setMobileRenameError(
                err instanceof Error ? err.message : t("chat.renameFailed")
            );
        } finally {
            setIsMobileRenaming(false);
        }
    }

    return (
        <div className="flex h-full flex-col">
            {/* Portal Desktop Chat Sidebar into Unified Left Sidebar */}
            {sidebarSlotEl &&
                !isSidebarCollapsed &&
                createPortal(
                    <ChatSidebarContent
                        subjects={subjects}
                        sessions={sessions}
                        currentSessionId={currentSessionId}
                        subjectFilter={subjectFilter}
                        editingSessionId={editingSessionId}
                        editingTitle={editingTitle}
                        isRenaming={isRenaming}
                        onStartNewChat={startNewChat}
                        onSelectSession={handleSelectSession}
                        onStartRename={(session) => {
                            setEditingSessionId(session.sessionId);
                            setEditingTitle(session.title || "");
                        }}
                        onChangeEditingTitle={setEditingTitle}
                        onCancelRename={() => setEditingSessionId(null)}
                        onSubmitRename={handleRenameSubmit}
                    />,
                    sidebarSlotEl
                )}

            {/* ── Chat area ── */}
            <div className="relative flex flex-1 min-h-0 flex-col overflow-hidden bg-surface">
                {/* Slim Desktop Chat Header */}
                <div className="hidden md:flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-6">
                    <div className="flex min-w-0 items-center gap-2.5">
                        {isEditingHeaderTitle ? (
                            <input
                                ref={headerTitleInputRef}
                                type="text"
                                value={headerTitleDraft}
                                onChange={(e) => setHeaderTitleDraft(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        void commitHeaderRename();
                                    } else if (e.key === "Escape") {
                                        e.preventDefault();
                                        cancelHeaderRename();
                                    }
                                }}
                                onBlur={() => {
                                    if (headerEditActionRef.current !== "idle") return;
                                    void commitHeaderRename();
                                }}
                                aria-label={t("chat.renameTitleAria")}
                                disabled={isRenamingHeader}
                                className="h-8 min-w-[180px] max-w-[360px] rounded-lg border border-primary bg-surface px-2.5 text-base font-semibold tracking-tight text-ink outline-none focus:ring-2 focus:ring-primary/20"
                            />
                        ) : (
                            <h2
                                onDoubleClick={startHeaderRename}
                                title={t("chat.doubleClickRename")}
                                className="cursor-text truncate rounded-md px-1 -mx-1 py-0.5 text-base font-semibold text-ink tracking-tight transition-colors hover:bg-surface-hover/70"
                            >
                                {activeSessionTitle}
                            </h2>
                        )}
                        {headerRenameError && (
                            <span role="alert" className="truncate text-xs text-danger-ink">
                                {headerRenameError}
                            </span>
                        )}
                    </div>
                    {isSidebarCollapsed && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={expandSidebar}
                            className="shrink-0"
                        >
                            <History className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            {t("nav.showHistory")}
                        </Button>
                    )}
                </div>

                {/* Mobile controls (History + Session title + Rename + New Chat) */}
                <div className="md:hidden flex items-center gap-1.5 border-b border-border bg-surface px-3 py-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setShowHistorySheet(true)}
                        className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-canvas px-3 text-left text-ink active:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors cursor-pointer"
                        aria-label={t("chat.historyAria")}
                    >
                        <History className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.85} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">
                            {activeSessionTitle}
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                        {currentSessionId && (
                            <button
                                type="button"
                                onClick={openMobileRenameSheet}
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-canvas text-ink-secondary active:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors cursor-pointer"
                                aria-label={t("chat.renameConversationTitle")}
                            >
                                <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => startNewChat()}
                            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-white active:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors cursor-pointer"
                            aria-label={t("chat.newChat")}
                        >
                            <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                            <span>{t("chat.newChat")}</span>
                        </button>
                    </div>
                </div>

                {/* Error banner */}
                {error && (
                    <div
                        role="alert"
                        className="mx-4 md:mx-6 mt-4 flex items-center gap-2.5 rounded-xl border border-danger/30 bg-danger-soft/50 px-4 py-3 text-sm text-danger-ink"
                    >
                        <AlertTriangle className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                        <span>{error}</span>
                    </div>
                )}

                {/* Messages */}
                <div
                    ref={chatContainerRef}
                    onScroll={handleScroll}
                    className="flex-1 overflow-y-auto px-4 md:px-6 py-6"
                >
                    {isLoadingHistory ? (
                        <div className="flex h-full items-center justify-center">
                            <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                            <p className="text-sm text-ink-muted">{t("chat.loadingConversation")}</p>
                        </div>
                    ) : messages.length === 0 ? (
                        <div className="mx-auto flex h-full w-full max-w-xl flex-col items-center justify-center px-2 text-center">
                            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                                <Sparkles className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                            </div>
                            <h2 className="mt-4 text-lg font-semibold tracking-tight text-ink">
                                {t("chat.askAboutNotesTitle")}
                            </h2>
                            <p className="mt-1 text-sm text-ink-secondary">
                                {t("chat.askAboutNotesBody")}
                            </p>

                            <div className="mt-6 grid w-full gap-2">
                                {starterPrompts.map((prompt) => (
                                    <button
                                        key={prompt}
                                        type="button"
                                        onClick={() => {
                                            setQuestion(prompt);
                                            questionInputRef.current?.focus();
                                        }}
                                        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-canvas/70 px-4 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:border-border-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                    >
                                        <span>{prompt}</span>
                                        <ArrowUp className="h-3.5 w-3.5 shrink-0 rotate-45 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="mx-auto w-full max-w-3xl space-y-6">
                            {messages.map((message) => {
                                const isError = message.content.startsWith("__error__");
                                const displayContent = isError
                                    ? message.content.replace("__error__", "")
                                    : message.content;
                                const isStreamingThis =
                                    isStreaming && message.messageId === streamingMessageId;
                                const isSourcesOpen = !!openSourcesMap[message.messageId];
                                const uniqueCitations =
                                    message.role === "assistant"
                                        ? deduplicateCitations(message.citations ?? [])
                                        : [];
                                const photoCitations = uniqueCitations.filter(
                                    (c) =>
                                        (c.sourceType ?? inferSourceType(c.fileName, null)) ===
                                        "image"
                                );
                                const docCitations = uniqueCitations.filter(
                                    (c) =>
                                        (c.sourceType ?? inferSourceType(c.fileName, null)) !==
                                        "image"
                                );

                                if (message.role === "user") {
                                    return (
                                        <div key={message.messageId} className="flex justify-end">
                                            <div className="max-w-[85%] md:max-w-xl whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-surface-subtle px-4 py-2.5 text-sm text-ink leading-relaxed">
                                                {displayContent}
                                            </div>
                                        </div>
                                    );
                                }

                                return (
                                    <div
                                        key={message.messageId}
                                        className="group flex w-full flex-col"
                                    >
                                        {isError ? (
                                            <div
                                                role="alert"
                                                className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft/50 px-4 py-3 text-sm text-danger-ink"
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <AlertTriangle
                                                        className="h-4 w-4 shrink-0 text-danger"
                                                        strokeWidth={1.75}
                                                        aria-hidden="true"
                                                    />
                                                    <span>{displayContent}</span>
                                                </div>
                                                {failedPayload && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        onClick={handleRetry}
                                                        disabled={isSending || isStreaming}
                                                        className="shrink-0"
                                                    >
                                                        {t("common.retry")}
                                                    </Button>
                                                )}
                                            </div>
                                        ) : (
                                            <>
                                                <div className="prose prose-sm max-w-none text-ink leading-relaxed prose-headings:font-semibold prose-headings:text-ink prose-strong:text-ink prose-code:text-ink prose-a:text-primary prose-p:my-2 prose-pre:my-2 prose-pre:rounded-lg prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink">
                                                    {displayContent ? (
                                                        <ReactMarkdown
                                                            remarkPlugins={[remarkGfm, remarkMath]}
                                                            rehypePlugins={[rehypeKatex]}
                                                        >
                                                            {displayContent}
                                                        </ReactMarkdown>
                                                    ) : null}
                                                    {isStreamingThis && (
                                                        <span className="ml-0.5 inline-block animate-pulse select-none font-bold text-primary">
                                                            ▍
                                                        </span>
                                                    )}
                                                </div>

                                                {/* Assistant footer (Copy + Sources toggle pills) */}
                                                {!isStreamingThis && displayContent && (
                                                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-ink-muted opacity-100 md:opacity-80 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleCopy(
                                                                    displayContent,
                                                                    message.messageId
                                                                )
                                                            }
                                                            className="inline-flex h-8 min-w-[32px] md:h-7 md:min-w-[28px] items-center justify-center gap-1 rounded-full md:rounded-md border border-border md:border-transparent bg-canvas md:bg-transparent px-2 md:px-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors cursor-pointer"
                                                            title={t("chat.copyResponse")}
                                                            aria-label={t("chat.copyResponse")}
                                                        >
                                                            {copiedMessageId ===
                                                            message.messageId ? (
                                                                <>
                                                                    <Check
                                                                        className="h-3.5 w-3.5 text-success"
                                                                        strokeWidth={2}
                                                                        aria-hidden="true"
                                                                    />
                                                                    <span className="hidden md:inline text-[11px] font-medium text-success">
                                                                        {t("common.copied")}
                                                                    </span>
                                                                </>
                                                            ) : (
                                                                <Copy
                                                                    className="h-3.5 w-3.5"
                                                                    strokeWidth={1.75}
                                                                    aria-hidden="true"
                                                                />
                                                            )}
                                                        </button>

                                                        {message.role === "assistant" &&
                                                            uniqueCitations.length > 0 && (
                                                                <button
                                                                    type="button"
                                                                    aria-expanded={isSourcesOpen}
                                                                    onClick={() =>
                                                                        toggleSources(message.messageId)
                                                                    }
                                                                    className={`inline-flex items-center gap-1.5 rounded-full md:rounded-lg border px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors cursor-pointer ${
                                                                        isSourcesOpen
                                                                            ? "border-primary/30 bg-primary-soft text-primary"
                                                                            : "border-border bg-canvas text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                                                    }`}
                                                                >
                                                                    <ImageIcon
                                                                        className={`h-3.5 w-3.5 ${
                                                                            isSourcesOpen
                                                                                ? "text-primary"
                                                                                : "text-ink-muted"
                                                                        }`}
                                                                        strokeWidth={1.75}
                                                                        aria-hidden="true"
                                                                    />
                                                                    <span>
                                                                        {t("chat.sources")} (
                                                                        <span className="font-mono tabular-nums">
                                                                            {uniqueCitations.length}
                                                                        </span>
                                                                        )
                                                                    </span>
                                                                    {isSourcesOpen ? (
                                                                        <ChevronUp
                                                                            className="h-3.5 w-3.5"
                                                                            strokeWidth={1.75}
                                                                            aria-hidden="true"
                                                                        />
                                                                    ) : (
                                                                        <ChevronDown
                                                                            className="h-3.5 w-3.5"
                                                                            strokeWidth={1.75}
                                                                            aria-hidden="true"
                                                                        />
                                                                    )}
                                                                </button>
                                                            )}
                                                    </div>
                                                )}

                                                {/* Expanded deduplicated citations */}
                                                {!isStreamingThis &&
                                                    displayContent &&
                                                    message.role === "assistant" &&
                                                    uniqueCitations.length > 0 &&
                                                    isSourcesOpen && (
                                                        <div className="mt-2.5 space-y-2 pt-0.5">
                                                            {photoCitations.length > 0 && (
                                                                <div className="flex flex-wrap gap-2 md:gap-2.5">
                                                                    {photoCitations.map((citation, idx) => (
                                                                        <button
                                                                            key={`${citation.chunkId ?? citation.mediaId}-${idx}`}
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setPreviewCitation(citation)
                                                                            }
                                                                            className="group relative h-16 w-16 md:h-20 md:w-20 overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                                            title={t("chat.viewSourceCitationTitle", {
                                                                                index: idx + 1,
                                                                            })}
                                                                        >
                                                                            <Image
                                                                                src={citation.imageUrl}
                                                                                alt={t("chat.sourceAlt", {
                                                                                    index: idx + 1,
                                                                                })}
                                                                                fill
                                                                                unoptimized
                                                                                className="object-cover transition-transform group-hover:scale-105"
                                                                            />
                                                                            <span className="hidden md:inline-flex absolute bottom-1 left-1 items-center gap-1 rounded bg-ink/80 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white">
                                                                                <ImageIcon className="h-2.5 w-2.5" strokeWidth={1.75} aria-hidden="true" />
                                                                                {`#${idx + 1}`}
                                                                            </span>
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {docCitations.length > 0 && (
                                                                <>
                                                                    {/* Mobile compact horizontal document citation cards */}
                                                                    <div className="flex flex-col gap-2 md:hidden">
                                                                        {docCitations.map((citation, idx) => {
                                                                            const sourceType =
                                                                                citation.sourceType ??
                                                                                inferSourceType(citation.fileName, null);
                                                                            const DocIcon =
                                                                                sourceType === "pptx"
                                                                                    ? Presentation
                                                                                    : FileText;
                                                                            return (
                                                                                <button
                                                                                    key={`${citation.chunkId ?? citation.mediaId}-${idx}`}
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setPreviewCitation(citation)
                                                                                    }
                                                                                    className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-canvas px-3 py-2 text-left transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                                                >
                                                                                    {citation.croppedImageUrl ? (
                                                                                        <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-border bg-surface">
                                                                                            <Image
                                                                                                src={citation.croppedImageUrl}
                                                                                                alt={t("chat.figureAlt", {
                                                                                                    name: citation.fileName,
                                                                                                })}
                                                                                                fill
                                                                                                unoptimized
                                                                                                className="object-cover"
                                                                                            />
                                                                                        </span>
                                                                                    ) : (
                                                                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                                                                            <DocIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                                                                        </span>
                                                                                    )}
                                                                                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink">
                                                                                        {citation.fileName}
                                                                                    </span>
                                                                                    <span className="shrink-0 rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tabular-nums text-ink-secondary">
                                                                                        {citation.pageNumber != null
                                                                                            ? t("chat.pageBadge", {
                                                                                                  page: citation.pageNumber,
                                                                                              })
                                                                                            : sourceType}
                                                                                    </span>
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>

                                                                    {/* Desktop document & cropped-figure citation cards */}
                                                                    <div className="hidden md:flex md:flex-wrap md:gap-2.5">
                                                                        {docCitations.map((citation, idx) => {
                                                                            const sourceType =
                                                                                citation.sourceType ??
                                                                                inferSourceType(citation.fileName, null);
                                                                            const DocIcon =
                                                                                sourceType === "pptx"
                                                                                    ? Presentation
                                                                                    : FileText;

                                                                            if (citation.croppedImageUrl) {
                                                                                return (
                                                                                    <button
                                                                                        key={`${citation.chunkId ?? citation.mediaId}-${idx}`}
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            setPreviewCitation(citation)
                                                                                        }
                                                                                        className="group relative h-20 w-24 overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                                                        title={
                                                                                            citation.pageNumber != null
                                                                                                ? t("chat.viewCitationPageTitle", {
                                                                                                      name: citation.fileName,
                                                                                                      page: citation.pageNumber,
                                                                                                  })
                                                                                                : t("chat.viewCitationTitle", {
                                                                                                      name: citation.fileName,
                                                                                                  })
                                                                                        }
                                                                                    >
                                                                                        <Image
                                                                                            src={citation.croppedImageUrl}
                                                                                            alt={t("chat.figureAlt", {
                                                                                                name: citation.fileName,
                                                                                            })}
                                                                                            fill
                                                                                            unoptimized
                                                                                            className="object-cover transition-transform group-hover:scale-105"
                                                                                        />
                                                                                        <span className="absolute bottom-1 left-1 inline-flex items-center gap-1 rounded bg-ink/80 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white">
                                                                                            <DocIcon className="h-2.5 w-2.5" strokeWidth={1.75} aria-hidden="true" />
                                                                                            {citation.pageNumber != null
                                                                                                ? t("chat.pageBadge", {
                                                                                                      page: citation.pageNumber,
                                                                                                  })
                                                                                                : sourceType.toUpperCase()}
                                                                                        </span>
                                                                                    </button>
                                                                                );
                                                                            }

                                                                            return (
                                                                                <button
                                                                                    key={`${citation.chunkId ?? citation.mediaId}-${idx}`}
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setPreviewCitation(citation)
                                                                                    }
                                                                                    className="flex h-20 min-w-[136px] max-w-[188px] flex-col justify-between rounded-xl border border-border bg-surface p-2.5 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                                                                    title={
                                                                                        citation.pageNumber != null
                                                                                            ? t("chat.viewCitationPageTitle", {
                                                                                                  name: citation.fileName,
                                                                                                  page: citation.pageNumber,
                                                                                              })
                                                                                            : t("chat.viewCitationTitle", {
                                                                                                  name: citation.fileName,
                                                                                              })
                                                                                    }
                                                                                >
                                                                                    <div className="flex items-center justify-between gap-1.5">
                                                                                        <DocIcon
                                                                                            className="h-4 w-4 shrink-0 text-primary"
                                                                                            strokeWidth={1.75}
                                                                                            aria-hidden="true"
                                                                                        />
                                                                                        <span className="rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tabular-nums text-primary">
                                                                                            {citation.pageNumber != null
                                                                                                ? t("chat.pageBadge", {
                                                                                                      page: citation.pageNumber,
                                                                                                  })
                                                                                                : sourceType}
                                                                                        </span>
                                                                                    </div>
                                                                                    <p className="line-clamp-2 text-[11px] font-medium leading-tight text-ink">
                                                                                        {citation.fileName}
                                                                                    </p>
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </>
                                                            )}
                                                        </div>
                                                    )}
                                            </>
                                        )}
                                    </div>
                                );
                            })}
                            <div ref={messagesEndRef} />
                        </div>
                    )}
                </div>

                {/* Input bar */}
                <div className="shrink-0 border-t border-border bg-surface px-3.5 py-2.5 md:px-6 md:py-3">
                    <div className="mx-auto w-full max-w-3xl">
                        <div className="mb-2 flex items-center">
                            {isScopeLocked ? (
                                <span
                                    data-testid="composer-subject-readonly"
                                    title={t("chat.scopeLockedHint")}
                                    className="inline-flex h-8 max-w-full cursor-default items-center gap-1.5 rounded-full md:rounded-lg border border-border bg-canvas px-3 md:px-2.5 text-xs font-medium text-ink-secondary"
                                >
                                    {activeSubject ? (
                                        <Folder
                                            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Layers
                                            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    )}
                                    <span className="truncate">
                                        {activeSubject ? activeSubject.name : t("chat.scopeAll")}
                                    </span>
                                </span>
                            ) : (
                                <>
                                    {/* Mobile scope pill opening BottomSheet */}
                                    <button
                                        type="button"
                                        onClick={() => setShowMobileScopeSheet(true)}
                                        disabled={isSending || isStreaming}
                                        aria-label={t("chat.scopeAria")}
                                        className="md:hidden inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-border bg-canvas px-3 text-xs font-medium text-ink transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-60 cursor-pointer"
                                    >
                                        {activeSubject ? (
                                            <FolderOpen
                                                className="h-3.5 w-3.5 shrink-0 text-primary"
                                                strokeWidth={1.85}
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <Layers
                                                className="h-3.5 w-3.5 shrink-0 text-primary"
                                                strokeWidth={1.85}
                                                aria-hidden="true"
                                            />
                                        )}
                                        <span className="truncate">
                                            {activeSubject ? activeSubject.name : t("chat.scopeAll")}
                                        </span>
                                        <ChevronDown
                                            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    </button>

                                    {/* Desktop native select (unchanged) */}
                                    <div className="hidden md:inline-flex relative h-8 max-w-full items-center rounded-lg border border-border bg-surface text-ink transition-colors hover:border-border-strong focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                                        {activeSubject ? (
                                            <Folder
                                                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 shrink-0 text-ink-muted"
                                                strokeWidth={1.75}
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <Layers
                                                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 shrink-0 text-ink-muted"
                                                strokeWidth={1.75}
                                                aria-hidden="true"
                                            />
                                        )}
                                        <select
                                            aria-label={t("chat.scopeAria")}
                                            data-testid="composer-subject-select"
                                            value={subjectFilter}
                                            onChange={(e) => setSubjectFilter(e.target.value)}
                                            disabled={isSending || isStreaming}
                                            className="h-full max-w-full appearance-none bg-transparent pl-7 pr-7 text-xs font-medium text-ink outline-none cursor-pointer disabled:opacity-60"
                                        >
                                            <option value="">{t("chat.scopeAll")}</option>
                                            {subjects.map((subject) => (
                                                <option key={subject.id} value={subject.id}>
                                                    {subject.name}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown
                                            className="pointer-events-none absolute right-2 h-3.5 w-3.5 shrink-0 text-ink-muted"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    </div>
                                </>
                            )}
                        </div>

                        <form onSubmit={handleSend} className="w-full">
                            <div className="flex w-full items-center gap-2.5 rounded-2xl md:rounded-xl border border-border-strong bg-canvas/60 px-3.5 py-2 transition-colors focus-within:border-primary focus-within:bg-surface focus-within:ring-2 focus-within:ring-primary/15">
                            <input
                                ref={questionInputRef}
                                value={question}
                                onChange={(e) => setQuestion(e.target.value)}
                                placeholder={t("chat.composerPlaceholder")}
                                aria-label={t("chat.composerAria")}
                                disabled={isSending || isStreaming}
                                className="flex-1 bg-transparent text-base md:text-sm text-ink placeholder:text-ink-muted outline-none disabled:opacity-60"
                            />
                            {isStreaming ? (
                                <button
                                    type="button"
                                    onClick={handleStopGenerating}
                                    aria-label={t("chat.stopGeneratingAria")}
                                    className="flex h-8 shrink-0 items-center gap-1.5 rounded-full md:rounded-lg border border-danger/30 bg-danger-soft/50 px-2.5 text-xs font-semibold text-danger-ink hover:bg-danger-soft active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30 transition-colors cursor-pointer"
                                    title={t("chat.stopGeneratingAria")}
                                >
                                    <Square className="h-2.5 w-2.5 fill-current" strokeWidth={1.75} aria-hidden="true" />
                                    <span>{t("chat.stop")}</span>
                                </button>
                            ) : (
                                <button
                                    type="submit"
                                    disabled={isSending || !question.trim()}
                                    aria-label={t("chat.sendMessageAria")}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full md:rounded-lg bg-primary text-white hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                >
                                    {isSending ? (
                                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                                    ) : (
                                        <ArrowUp className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                                    )}
                                </button>
                            )}
                        </div>
                        </form>
                        <p className="mt-2 hidden md:block text-center text-[11px] text-ink-muted">
                            {t("chat.disclaimer")}
                        </p>
                        <p className="mt-1.5 md:hidden text-center text-[11px] text-ink-muted truncate">
                            {t("chat.disclaimerShort")}
                        </p>
                    </div>
                </div>
            </div>

            {/* Citation preview modal */}
            <CitationPreviewModal
                citation={previewCitation}
                onClose={() => setPreviewCitation(null)}
            />

            {/* Mobile History Sheet */}
            <BottomSheet
                open={showHistorySheet}
                onClose={() => setShowHistorySheet(false)}
                title={t("chat.historyTitle")}
            >
                <div className="max-h-[65vh] overflow-y-auto">
                    <ChatSidebarContent
                        subjects={subjects}
                        sessions={sessions}
                        currentSessionId={currentSessionId}
                        subjectFilter={subjectFilter}
                        editingSessionId={editingSessionId}
                        editingTitle={editingTitle}
                        isRenaming={isRenaming}
                        inBottomSheet
                        onStartNewChat={(targetSubjectId) => {
                            startNewChat(targetSubjectId);
                            setShowHistorySheet(false);
                        }}
                        onSelectSession={(session) => {
                            handleSelectSession(session);
                            setShowHistorySheet(false);
                        }}
                        onStartRename={(session) => {
                            setEditingSessionId(session.sessionId);
                            setEditingTitle(session.title || "");
                        }}
                        onChangeEditingTitle={setEditingTitle}
                        onCancelRename={() => setEditingSessionId(null)}
                        onSubmitRename={handleRenameSubmit}
                    />
                </div>
            </BottomSheet>

            {/* Mobile Subject Scope Picker Sheet */}
            <BottomSheet
                open={showMobileScopeSheet}
                onClose={() => setShowMobileScopeSheet(false)}
                title={t("chat.scopeLabel")}
            >
                <div className="max-h-[60vh] overflow-y-auto px-4 pb-6 pt-1 space-y-1.5">
                    <button
                        type="button"
                        onClick={() => {
                            setSubjectFilter("");
                            setShowMobileScopeSheet(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                            !subjectFilter
                                ? "bg-primary-soft text-primary"
                                : "text-ink hover:bg-surface-hover active:bg-surface-subtle"
                        }`}
                    >
                        <Layers
                            className={`h-4 w-4 shrink-0 ${
                                !subjectFilter ? "text-primary" : "text-ink-muted"
                            }`}
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                            {t("chat.scopeAll")}
                        </span>
                        {!subjectFilter && (
                            <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />
                        )}
                    </button>

                    {subjects.map((subject) => {
                        const isSelected = subjectFilter === subject.id;
                        return (
                            <button
                                key={subject.id}
                                type="button"
                                onClick={() => {
                                    setSubjectFilter(subject.id);
                                    setShowMobileScopeSheet(false);
                                }}
                                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                                    isSelected
                                        ? "bg-primary-soft text-primary"
                                        : "text-ink hover:bg-surface-hover active:bg-surface-subtle"
                                }`}
                            >
                                <FolderOpen
                                    className={`h-4 w-4 shrink-0 ${
                                        isSelected ? "text-primary" : "text-ink-muted"
                                    }`}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                                    {subject.name}
                                </span>
                                {isSelected && (
                                    <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />
                                )}
                            </button>
                        );
                    })}
                </div>
            </BottomSheet>

            {/* Mobile Rename Active Session Sheet */}
            <BottomSheet
                open={showMobileRenameSheet}
                onClose={closeMobileRenameSheet}
                title={t("chat.renameConversationTitle")}
            >
                <form onSubmit={handleMobileRenameSubmit} className="px-4 pb-6 pt-2 space-y-4">
                    <div className="space-y-1.5">
                        <input
                            type="text"
                            value={mobileRenameDraft}
                            onChange={(e) => setMobileRenameDraft(e.target.value)}
                            placeholder={t("chat.renamePlaceholder")}
                            aria-label={t("chat.renameTitleAria")}
                            disabled={isMobileRenaming}
                            maxLength={200}
                            autoFocus
                            className="h-11 w-full rounded-xl border border-border bg-canvas px-3.5 text-base text-ink placeholder:text-ink-muted outline-none focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
                        />
                        {mobileRenameError && (
                            <p role="alert" className="text-xs text-danger-ink">
                                {mobileRenameError}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isMobileRenaming}
                            onClick={closeMobileRenameSheet}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            loading={isMobileRenaming}
                            disabled={isMobileRenaming || !mobileRenameDraft.trim()}
                        >
                            {t("common.save")}
                        </Button>
                    </div>
                </form>
            </BottomSheet>
        </div>
    );
}
