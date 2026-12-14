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
    Copy,
    FileText,
    History,
    ImageIcon,
    Loader2,
    Menu,
    MessageSquare,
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
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";

function generateTempId(prefix: string): string {
    return `${prefix}-${Date.now()}`;
}

interface ChatSidebarContentProps {
    subjects: Subject[];
    sessions: ChatSession[];
    currentSessionId: string | null;
    subjectFilter: string;
    editingSessionId: string | null;
    editingTitle: string;
    isRenaming: boolean;
    onStartNewChat: () => void;
    onChangeSubjectFilter: (value: string) => void;
    onSelectSession: (sessionId: string) => void;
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
    onStartNewChat,
    onChangeSubjectFilter,
    onSelectSession,
    onStartRename,
    onChangeEditingTitle,
    onCancelRename,
    onSubmitRename,
}: ChatSidebarContentProps) {
    return (
        <div className="flex flex-1 min-h-0 flex-col border-t border-border">
            <div className="p-3 pb-2">
                <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={onStartNewChat}
                    className="w-full"
                >
                    <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    New chat
                </Button>
            </div>

            <div className="px-3 py-2">
                <label className="block px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Search scope
                </label>
                <Select
                    value={subjectFilter}
                    onChange={(e) => onChangeSubjectFilter(e.target.value)}
                    className="mt-1.5 h-9 px-2.5 py-1 text-xs"
                >
                    <option value="">All subjects</option>
                    {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                            {s.name}
                        </option>
                    ))}
                </Select>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-3 pt-1">
                <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    History
                </p>
                <div className="mt-1.5 space-y-0.5">
                    {sessions.length === 0 ? (
                        <p className="px-1 py-2 text-xs text-ink-muted">No conversations yet.</p>
                    ) : (
                        sessions.map((session) => (
                            <div key={session.sessionId} className="group relative flex items-center">
                                {editingSessionId === session.sessionId ? (
                                    <form
                                        onSubmit={(e) => onSubmitRename(e, session.sessionId)}
                                        className="flex w-full items-center gap-1.5 py-1"
                                    >
                                        <input
                                            autoFocus
                                            value={editingTitle}
                                            onChange={(e) => onChangeEditingTitle(e.target.value)}
                                            className="h-8 flex-1 rounded-lg border border-primary bg-surface px-2.5 text-xs text-ink outline-none focus:ring-2 focus:ring-primary/15"
                                            disabled={isRenaming}
                                            onBlur={onCancelRename}
                                        />
                                    </form>
                                ) : (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => onSelectSession(session.sessionId)}
                                            className={`flex flex-1 min-w-0 items-center rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors cursor-pointer ${
                                                currentSessionId === session.sessionId
                                                    ? "bg-primary-soft font-medium text-primary"
                                                    : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                            }`}
                                        >
                                            <MessageSquare
                                                className="mr-2 h-3.5 w-3.5 shrink-0 opacity-70"
                                                strokeWidth={1.75}
                                            />
                                            <span className="truncate pr-6">
                                                {session.title || "New conversation"}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onStartRename(session)}
                                            className="absolute right-1.5 opacity-0 group-hover:opacity-100 rounded-md border border-border bg-surface p-1 text-ink-muted hover:text-primary transition-opacity cursor-pointer"
                                            title="Rename"
                                            aria-label="Rename"
                                        >
                                            <Pencil className="h-3 w-3" strokeWidth={1.75} />
                                        </button>
                                    </>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}

export default function ChatPage() {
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

    // Stores the last failed send payload so it can be retried inline
    const [failedPayload, setFailedPayload] = useState<{
        question: string;
        sessionId: string | null;
        subjectId: string | null;
    } | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const chatContainerRef = useRef<HTMLDivElement>(null);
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
            setError(loadError instanceof Error ? loadError.message : "Could not load chat history.");
        }
    }

    async function loadSessionMessages(sessionId: string) {
        setIsLoadingHistory(true);
        try {
            setMessages(await getChatSessionMessages(sessionId));
        } catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : "Could not load session messages.");
        } finally {
            setIsLoadingHistory(false);
        }
    }

    function handleSelectSession(sessionId: string) {
        if (isStreaming) {
            handleStopGenerating();
        }
        setCurrentSessionId(sessionId);
        loadSessionMessages(sessionId);
    }

    function startNewChat() {
        if (isStreaming) {
            handleStopGenerating();
        }
        setCurrentSessionId(null);
        setMessages([]);
        setFailedPayload(null);
        setError("");
        typewriterQueueRef.current = "";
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
                            setCurrentSessionId(data.sessionId);
                            loadSessions();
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
                        loadSessions();
                    },
                    onError: (streamErr) => {
                        stopTypewriter();
                        const errorText = streamErr.message || "Could not complete answer.";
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
                            ? { ...m, content: "(Generation stopped)" }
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
                    sendError instanceof Error ? sendError.message : "Could not send question.";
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
                            setCurrentSessionId(data.sessionId);
                            loadSessions();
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
                        loadSessions();
                    },
                    onError: (streamErr) => {
                        stopTypewriter();
                        const errorText = streamErr.message || "Could not complete answer.";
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
                            ? { ...m, content: "(Generation stopped)" }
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
                    retryError instanceof Error ? retryError.message : "Could not send question.";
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
            getSubjects().then(setSubjects),
        ]).catch(() => {
            // Handled gracefully: layout redirects to login if unauthenticated
        });
    }, []);

    async function handleRenameSubmit(e: FormEvent, sessionId: string) {
        e.preventDefault();
        const trimmed = editingTitle.trim();
        setIsRenaming(true);
        try {
            await renameChatSession(sessionId, trimmed);
            await loadSessions();
            setEditingSessionId(null);
        } catch (err) {
            alert(err instanceof Error ? err.message : "Cannot rename session");
        } finally {
            setIsRenaming(false);
        }
    }

    useEffect(() => {
        if (shouldAutoScrollRef.current) {
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }
    }, [messages]);

    const activeSessionTitle = currentSessionId
        ? sessions.find((s) => s.sessionId === currentSessionId)?.title || "Chat"
        : "New conversation";
    const activeSubject = subjectFilter ? subjects.find((s) => s.id === subjectFilter) : null;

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
                        onChangeSubjectFilter={setSubjectFilter}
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
                        <h2 className="truncate text-base font-semibold text-ink tracking-tight">
                            {activeSessionTitle}
                        </h2>
                        {activeSubject && (
                            <Badge variant="primary" dot className="shrink-0">
                                {activeSubject.name}
                            </Badge>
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
                            <History className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Show history
                        </Button>
                    )}
                </div>

                {/* Mobile controls (Subject filter + New Chat + History) */}
                <div className="md:hidden flex flex-col border-b border-border bg-surface shrink-0">
                    <div className="flex items-center gap-2 px-3 pt-2.5 pb-1">
                        <button
                            type="button"
                            onClick={() => setShowHistorySheet(true)}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-secondary active:bg-surface-subtle transition-colors cursor-pointer"
                            aria-label="History"
                        >
                            <Menu className="h-5 w-5" strokeWidth={1.75} />
                        </button>

                        <h2 className="flex-1 truncate text-center text-[15px] font-semibold text-ink">
                            {currentSessionId
                                ? sessions.find((s) => s.sessionId === currentSessionId)?.title ||
                                  "Chat"
                                : "New chat"}
                        </h2>

                        <button
                            type="button"
                            onClick={startNewChat}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-primary active:bg-primary-soft transition-colors cursor-pointer"
                            aria-label="New chat"
                        >
                            <Plus className="h-5 w-5" strokeWidth={1.75} />
                        </button>
                    </div>

                    <div className="flex gap-1.5 overflow-x-auto no-scrollbar px-3 pb-2.5 pt-0.5">
                        <button
                            type="button"
                            onClick={() => setSubjectFilter("")}
                            className={`shrink-0 h-7 rounded-full px-3 text-[11px] font-semibold transition-colors active:scale-95 cursor-pointer ${
                                subjectFilter === ""
                                    ? "bg-primary text-white"
                                    : "bg-surface-subtle text-ink-secondary"
                            }`}
                        >
                            All
                        </button>
                        {subjects.map((s) => (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => setSubjectFilter(s.id)}
                                className={`shrink-0 h-7 rounded-full px-3 text-[11px] font-semibold transition-colors active:scale-95 cursor-pointer ${
                                    subjectFilter === s.id
                                        ? "bg-primary text-white"
                                        : "bg-surface-subtle text-ink-secondary"
                                }`}
                            >
                                {s.name}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Error banner */}
                {error && (
                    <div className="mx-4 md:mx-6 mt-4 flex items-center gap-2.5 rounded-xl border border-danger/30 bg-danger-soft/50 px-4 py-3 text-sm text-danger-ink">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} />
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
                            <p className="text-sm text-ink-muted">Loading conversation…</p>
                        </div>
                    ) : messages.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-primary-soft text-primary">
                                <Sparkles className="h-6 w-6" strokeWidth={1.75} />
                            </div>
                            <p className="mt-4 text-base font-semibold text-ink">
                                What do you want to ask about your notes?
                            </p>
                            <p className="mt-1 max-w-sm text-sm text-ink-muted">
                                Answers will cite the exact photos you uploaded.
                            </p>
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

                                if (message.role === "user") {
                                    return (
                                        <div key={message.messageId} className="flex justify-end">
                                            <div className="max-w-[85%] md:max-w-xl rounded-2xl rounded-tr-sm bg-surface-subtle px-4 py-2.5 text-sm text-ink leading-relaxed">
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
                                            <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft/50 px-4 py-3 text-sm text-danger-ink">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <AlertTriangle
                                                        className="h-4 w-4 shrink-0 text-danger"
                                                        strokeWidth={1.75}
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
                                                        Retry
                                                    </Button>
                                                )}
                                            </div>
                                        ) : (
                                            <>
                                                <div className="prose prose-slate max-w-none text-sm text-ink leading-relaxed prose-p:my-2 prose-pre:my-2 prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink">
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

                                                {/* Citations / Sources collapsible dropdown */}
                                                {!isError &&
                                                    message.role === "assistant" &&
                                                    message.citations &&
                                                    message.citations.length > 0 && (
                                                        <div className="mt-3">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    toggleSources(message.messageId)
                                                                }
                                                                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer"
                                                            >
                                                                <ImageIcon
                                                                    className="h-3.5 w-3.5 text-ink-muted"
                                                                    strokeWidth={1.75}
                                                                />
                                                                <span>
                                                                    Sources ({message.citations.length})
                                                                </span>
                                                                <ChevronDown
                                                                    className={`h-3.5 w-3.5 transition-transform duration-200 ${
                                                                        isSourcesOpen
                                                                            ? "rotate-180"
                                                                            : ""
                                                                    }`}
                                                                    strokeWidth={1.75}
                                                                />
                                                            </button>

                                                            {isSourcesOpen && (
                                                                <div className="mt-2 flex flex-wrap gap-2.5 pt-1">
                                                                    {message.citations.map(
                                                                        (citation, idx) => {
                                                                            const sourceType =
                                                                                citation.sourceType ??
                                                                                inferSourceType(citation.fileName, null);
                                                                            const isDoc = sourceType !== "image";
                                                                            const DocIcon =
                                                                                sourceType === "pptx"
                                                                                    ? Presentation
                                                                                    : FileText;

                                                                            if (isDoc && citation.croppedImageUrl) {
                                                                                return (
                                                                                    <button
                                                                                        key={citation.chunkId}
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            setPreviewCitation(citation)
                                                                                        }
                                                                                        className="group relative h-20 w-24 overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-primary cursor-pointer"
                                                                                        title={`View ${citation.fileName}${citation.pageNumber ? ` (Page ${citation.pageNumber})` : ""}`}
                                                                                    >
                                                                                        <Image
                                                                                            src={citation.croppedImageUrl}
                                                                                            alt={`${citation.fileName} figure`}
                                                                                            fill
                                                                                            unoptimized
                                                                                            className="object-cover transition-transform group-hover:scale-105"
                                                                                        />
                                                                                        <span className="absolute bottom-1 left-1 rounded bg-ink/80 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white">
                                                                                            {citation.pageNumber != null
                                                                                                ? `p.${citation.pageNumber}`
                                                                                                : sourceType.toUpperCase()}
                                                                                        </span>
                                                                                    </button>
                                                                                );
                                                                            }

                                                                            if (isDoc) {
                                                                                return (
                                                                                    <button
                                                                                        key={citation.chunkId}
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            setPreviewCitation(citation)
                                                                                        }
                                                                                        className="flex h-20 min-w-[128px] max-w-[176px] flex-col justify-between rounded-xl border border-border bg-surface p-2.5 text-left transition-colors hover:border-primary cursor-pointer"
                                                                                        title={`View ${citation.fileName}${citation.pageNumber ? ` (Page ${citation.pageNumber})` : ""}`}
                                                                                    >
                                                                                        <div className="flex items-center justify-between gap-1.5">
                                                                                            <DocIcon
                                                                                                className="h-4 w-4 shrink-0 text-primary"
                                                                                                strokeWidth={1.75}
                                                                                                aria-hidden="true"
                                                                                            />
                                                                                            <span className="rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tabular-nums text-primary">
                                                                {citation.pageNumber != null
                                                                                                    ? `p.${citation.pageNumber}`
                                                                                                    : sourceType}
                                                                                            </span>
                                                                                        </div>
                                                                                        <p className="line-clamp-2 text-[11px] font-medium leading-tight text-ink">
                                                                                            {citation.fileName}
                                                                                        </p>
                                                                                    </button>
                                                                                );
                                                                            }

                                                                            return (
                                                                                <button
                                                                                    key={citation.chunkId}
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setPreviewCitation(citation)
                                                                                    }
                                                                                    className="group relative h-20 w-20 overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-primary cursor-pointer"
                                                                                    title={`View source citation ${
                                                                                        idx + 1
                                                                                    }`}
                                                                                >
                                                                                    <Image
                                                                                        src={citation.imageUrl}
                                                                                        alt={`Source ${
                                                                                            idx + 1
                                                                                        }`}
                                                                                        fill
                                                                                        unoptimized
                                                                                        className="object-cover transition-transform group-hover:scale-105"
                                                                                    />
                                                                                </button>
                                                                            );
                                                                        }
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                {/* Action buttons (copy response) */}
                                                {!isStreamingThis && displayContent && (
                                                    <div className="mt-2 flex items-center gap-2 text-ink-muted opacity-80 group-hover:opacity-100 transition-opacity">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleCopy(
                                                                    displayContent,
                                                                    message.messageId
                                                                )
                                                            }
                                                            className="flex items-center gap-1 rounded-md p-1 hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer"
                                                            title="Copy response"
                                                            aria-label="Copy response"
                                                        >
                                                            {copiedMessageId ===
                                                            message.messageId ? (
                                                                <>
                                                                    <Check
                                                                        className="h-3.5 w-3.5 text-success"
                                                                        strokeWidth={1.75}
                                                                    />
                                                                    <span className="text-[11px] font-medium text-success">
                                                                        Copied
                                                                    </span>
                                                                </>
                                                            ) : (
                                                                <Copy
                                                                    className="h-3.5 w-3.5"
                                                                    strokeWidth={1.75}
                                                                />
                                                            )}
                                                        </button>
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
                <form
                    onSubmit={handleSend}
                    className="shrink-0 border-t border-border bg-surface px-4 md:px-6 py-3 md:py-4"
                >
                    <div className="mx-auto flex w-full max-w-3xl items-center gap-3 rounded-xl border border-border-strong bg-canvas/60 px-4 py-2 transition-colors focus-within:border-primary focus-within:bg-surface focus-within:ring-2 focus-within:ring-primary/15">
                        <input
                            value={question}
                            onChange={(e) => setQuestion(e.target.value)}
                            placeholder="Ask anything about your notes…"
                            disabled={isSending || isStreaming}
                            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none disabled:opacity-60"
                        />
                        {isStreaming && (
                            <button
                                type="button"
                                onClick={handleStopGenerating}
                                className="flex items-center gap-1.5 rounded-lg border border-danger bg-surface px-2.5 py-1 text-xs font-semibold text-danger hover:bg-danger-soft/40 active:scale-95 transition-colors cursor-pointer"
                                title="Stop generating"
                            >
                                <Square className="h-2.5 w-2.5 fill-current" strokeWidth={1.75} />
                                <span>Stop</span>
                            </button>
                        )}
                        <button
                            type="submit"
                            disabled={isSending || isStreaming || !question.trim()}
                            aria-label="Send message"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-white hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                            {isSending && !isStreaming ? (
                                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                            ) : (
                                <ArrowUp className="h-4 w-4" strokeWidth={2} />
                            )}
                        </button>
                    </div>
                </form>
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
                title="Chat History"
            >
                <div className="px-5 py-2">
                    <div className="space-y-1 pb-4">
                        {sessions.length === 0 ? (
                            <p className="py-4 text-center text-sm text-ink-muted">
                                No conversations yet.
                            </p>
                        ) : (
                            sessions.map((session) => (
                                <div key={session.sessionId} className="relative flex items-center">
                                    {editingSessionId === session.sessionId ? (
                                        <form
                                            onSubmit={(e) => handleRenameSubmit(e, session.sessionId)}
                                            className="flex w-full items-center gap-2 py-2"
                                        >
                                            <input
                                                autoFocus
                                                value={editingTitle}
                                                onChange={(e) => setEditingTitle(e.target.value)}
                                                className="h-10 flex-1 rounded-lg border border-primary bg-surface px-3 text-sm text-ink outline-none"
                                                disabled={isRenaming}
                                                onBlur={() => setEditingSessionId(null)}
                                            />
                                        </form>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    handleSelectSession(session.sessionId);
                                                    setShowHistorySheet(false);
                                                }}
                                                className={`flex flex-1 items-center rounded-xl px-4 py-3.5 text-left text-[15px] transition-colors cursor-pointer ${
                                                    currentSessionId === session.sessionId
                                                        ? "bg-primary-soft font-medium text-primary"
                                                        : "text-ink hover:bg-surface-hover"
                                                }`}
                                            >
                                                <MessageSquare
                                                    className="mr-3 h-4 w-4 shrink-0 opacity-60"
                                                    strokeWidth={1.75}
                                                />
                                                <span className="truncate pr-8">
                                                    {session.title || "New conversation"}
                                                </span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setEditingSessionId(session.sessionId);
                                                    setEditingTitle(session.title || "");
                                                }}
                                                className="absolute right-3 p-2 text-ink-muted hover:text-primary cursor-pointer"
                                                title="Rename"
                                                aria-label="Rename"
                                            >
                                                <Pencil className="h-4 w-4" strokeWidth={1.75} />
                                            </button>
                                        </>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </BottomSheet>
        </div>
    );
}
