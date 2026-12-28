"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type MouseEvent,
} from "react";
import {
    AlertCircle,
    ArrowLeft,
    BookOpen,
    Check,
    Download,
    FileText,
    Loader2,
    Printer,
    Trash2,
    X,
} from "lucide-react";
import {
    deleteStudyGuide,
    getStudyGuide,
    updateStudyGuide,
    type ChatCitation,
    type StudyGuideDetail,
} from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import { CitationPreviewModal } from "@/components/CitationPreviewModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
    isDangerousGuideText,
    MAX_GUIDE_MARKDOWN_LENGTH,
    sanitizeGuideMarkdown,
    sanitizeGuideTitle,
} from "@/components/studio/guide-markdown";

function EditorLoadingFallback() {
    const { t } = useI18n();
    return (
        <div className="flex flex-1 min-h-0 items-center justify-center bg-canvas px-4">
            <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                <Loader2
                    className="h-4 w-4 animate-spin text-primary"
                    strokeWidth={1.75}
                    aria-hidden="true"
                />
                <span>{t("guide.loadingEditor")}</span>
            </div>
        </div>
    );
}

const StudyGuideDocsEditor = dynamic(
    () =>
        import("@/components/studio/StudyGuideDocsEditor").then(
            (m) => m.StudyGuideDocsEditor,
        ),
    {
        ssr: false,
        loading: () => <EditorLoadingFallback />,
    },
);

type SaveState = "saved" | "unsaved" | "saving" | "error";

const AUTO_SAVE_DEBOUNCE_MS = 1200;

export default function StudyGuideDetailPage() {
    const { t, bcp47 } = useI18n();
    const tRef = useRef(t);
    const bcp47Ref = useRef(bcp47);
    useEffect(() => {
        tRef.current = t;
        bcp47Ref.current = bcp47;
    }, [t, bcp47]);

    const params = useParams<{ id: string }>();
    const router = useRouter();
    const guideId = params?.id ?? "";

    const [guide, setGuide] = useState<StudyGuideDetail | null>(null);
    const [loadedGuideId, setLoadedGuideId] = useState<string | null>(null);
    const [loadError, setLoadError] = useState("");

    const [title, setTitle] = useState("");
    const [lastValidTitle, setLastValidTitle] = useState("");
    const [titleError, setTitleError] = useState("");

    const [saveState, setSaveState] = useState<SaveState>("saved");
    const [saveError, setSaveError] = useState("");
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState("");

    const [paperWidth, setPaperWidth] = useState<"standard" | "wide">("standard");
    const [outlineOpen, setOutlineOpen] = useState(false);
    const [sourcesOpen, setSourcesOpen] = useState(false);
    const [previewCitation, setPreviewCitation] = useState<ChatCitation | null>(null);

    const latestDraftRef = useRef<{ title: string; contentMarkdown: string }>({
        title: "",
        contentMarkdown: "",
    });
    const lastSavedRef = useRef<{ title: string; contentMarkdown: string }>({
        title: "",
        contentMarkdown: "",
    });
    const lastValidTitleRef = useRef("");
    const inFlightRef = useRef(false);
    const needsFlushRef = useRef(false);
    const isDirtyRef = useRef(false);
    const deletedRef = useRef(false);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingFlushPromiseRef = useRef<Promise<boolean> | null>(null);
    const activeGuideIdRef = useRef(guideId);
    const guideRef = useRef<StudyGuideDetail | null>(null);

    const isLoading = Boolean(guideId) && loadedGuideId !== guideId;

    useEffect(() => {
        guideRef.current = guide;
    }, [guide]);

    // Sync desktop outline rail visibility after hydration (SSR starts false)
    useEffect(() => {
        const rafId = window.requestAnimationFrame(() => {
            if (window.innerWidth >= 1024) {
                setOutlineOpen(true);
            }
        });
        return () => window.cancelAnimationFrame(rafId);
    }, []);

    // Load study guide and reset all auto-save refs/timers when guideId changes
    useEffect(() => {
        if (!guideId) return;

        let cancelled = false;
        activeGuideIdRef.current = guideId;
        deletedRef.current = false;
        inFlightRef.current = false;
        needsFlushRef.current = false;
        isDirtyRef.current = false;
        pendingFlushPromiseRef.current = null;
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        latestDraftRef.current = { title: "", contentMarkdown: "" };
        lastSavedRef.current = { title: "", contentMarkdown: "" };
        lastValidTitleRef.current = "";
        guideRef.current = null;

        getStudyGuide(guideId)
            .then((data) => {
                if (cancelled || activeGuideIdRef.current !== guideId) return;
                const sanitizedMd = sanitizeGuideMarkdown(data.contentMarkdown);
                latestDraftRef.current = {
                    title: data.title,
                    contentMarkdown: sanitizedMd,
                };
                lastSavedRef.current = {
                    title: data.title,
                    contentMarkdown: sanitizedMd,
                };
                lastValidTitleRef.current = data.title;
                guideRef.current = data;

                setGuide(data);
                setTitle(data.title);
                setLastValidTitle(data.title);
                setTitleError("");
                setSaveState("saved");
                setSaveError("");
                setDeleteError("");
                setLoadError("");
                setSourcesOpen(false);
                setPreviewCitation(null);
                setLoadedGuideId(guideId);
            })
            .catch((err) => {
                if (cancelled || activeGuideIdRef.current !== guideId) return;
                setGuide(null);
                setLoadError(
                    err instanceof Error ? err.message : tRef.current("guide.loadFailed"),
                );
                setLoadedGuideId(guideId);
            });

        return () => {
            cancelled = true;
            if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
                debounceTimerRef.current = null;
            }
        };
    }, [guideId]);

    // Poll every 2s while generating; hydrate cleanly on generating -> ready
    const pollingGuideId = guide?.status === "generating" ? guide.id : null;
    useEffect(() => {
        if (!pollingGuideId) return;
        let cancelled = false;

        const timer = setInterval(() => {
            getStudyGuide(pollingGuideId)
                .then((data) => {
                    if (
                        cancelled ||
                        deletedRef.current ||
                        activeGuideIdRef.current !== pollingGuideId
                    ) {
                        return;
                    }
                    if (data.status === "ready") {
                        const sanitizedMd = sanitizeGuideMarkdown(data.contentMarkdown);
                        latestDraftRef.current = {
                            title: data.title,
                            contentMarkdown: sanitizedMd,
                        };
                        lastSavedRef.current = {
                            title: data.title,
                            contentMarkdown: sanitizedMd,
                        };
                        lastValidTitleRef.current = data.title;
                        isDirtyRef.current = false;
                        needsFlushRef.current = false;
                        setTitle(data.title);
                        setLastValidTitle(data.title);
                        setTitleError("");
                        setSaveState("saved");
                        setSaveError("");
                    }
                    guideRef.current = data;
                    setGuide(data);
                    if (data.status !== "generating") {
                        window.dispatchEvent(new Event("billing-updated"));
                    }
                })
                .catch(() => {});
        }, 2000);

        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [pollingGuideId]);

    const flushSave = useCallback(async (): Promise<boolean> => {
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }

        const currentGuide = guideRef.current;
        if (!currentGuide || currentGuide.status !== "ready" || deletedRef.current) {
            return true;
        }

        if (inFlightRef.current) {
            needsFlushRef.current = true;
            if (pendingFlushPromiseRef.current) {
                return pendingFlushPromiseRef.current;
            }
            return true;
        }

        const runLoop = async (): Promise<boolean> => {
            inFlightRef.current = true;
            let allSucceeded = true;

            try {
                while (
                    !deletedRef.current &&
                    activeGuideIdRef.current === currentGuide.id
                ) {
                    needsFlushRef.current = false;

                    const draft = latestDraftRef.current;
                    const sanitizedMarkdown = sanitizeGuideMarkdown(
                        draft.contentMarkdown,
                    );

                    if (sanitizedMarkdown.length > MAX_GUIDE_MARKDOWN_LENGTH) {
                        setSaveState("error");
                        setSaveError(
                            tRef.current("guide.maxLengthError", {
                                max: MAX_GUIDE_MARKDOWN_LENGTH.toLocaleString(bcp47Ref.current),
                            }),
                        );
                        allSucceeded = false;
                        break;
                    }

                    const rawTitle = draft.title;
                    const trimmedTitle = rawTitle.trim();
                    const isTitleInvalid =
                        !trimmedTitle || isDangerousGuideText(rawTitle);
                    const payloadTitle = isTitleInvalid
                        ? lastValidTitleRef.current
                        : sanitizeGuideTitle(rawTitle) || lastValidTitleRef.current;

                    if (
                        payloadTitle === lastSavedRef.current.title &&
                        sanitizedMarkdown === lastSavedRef.current.contentMarkdown
                    ) {
                        if (!needsFlushRef.current) {
                            isDirtyRef.current = false;
                            setSaveState("saved");
                            setSaveError("");
                        }
                        break;
                    }

                    setSaveState("saving");
                    setSaveError("");

                    try {
                        const updated = await updateStudyGuide(currentGuide.id, {
                            title: payloadTitle,
                            contentMarkdown: sanitizedMarkdown,
                        });

                        if (
                            deletedRef.current ||
                            activeGuideIdRef.current !== currentGuide.id
                        ) {
                            break;
                        }

                        lastSavedRef.current = {
                            title: payloadTitle,
                            contentMarkdown: sanitizedMarkdown,
                        };
                        const committedTitle = updated.title || payloadTitle;
                        lastValidTitleRef.current = committedTitle;
                        setLastValidTitle(committedTitle);
                        setGuide((prev) =>
                            prev && prev.id === updated.id
                                ? { ...prev, ...updated }
                                : prev,
                        );

                        const latestAfter = latestDraftRef.current;
                        const latestAfterMd = sanitizeGuideMarkdown(
                            latestAfter.contentMarkdown,
                        );
                        const latestAfterTitleTrimmed = latestAfter.title.trim();
                        const latestAfterTitleValid =
                            latestAfterTitleTrimmed &&
                            !isDangerousGuideText(latestAfter.title)
                                ? sanitizeGuideTitle(latestAfter.title) ||
                                  lastValidTitleRef.current
                                : lastValidTitleRef.current;

                        const hasNewerEdits =
                            needsFlushRef.current ||
                            latestAfterTitleValid !== payloadTitle ||
                            latestAfterMd !== sanitizedMarkdown;

                        if (hasNewerEdits) {
                            continue;
                        }

                        isDirtyRef.current = false;
                        setSaveState("saved");
                        setSaveError("");
                        break;
                    } catch (err) {
                        if (
                            deletedRef.current ||
                            activeGuideIdRef.current !== currentGuide.id
                        ) {
                            break;
                        }
                        setSaveState("error");
                        setSaveError(
                            err instanceof Error
                                ? err.message
                                : tRef.current("guide.saveFailed"),
                        );
                        allSucceeded = false;
                        break;
                    }
                }
            } finally {
                inFlightRef.current = false;
                pendingFlushPromiseRef.current = null;
            }

            return allSucceeded;
        };

        const promise = runLoop();
        pendingFlushPromiseRef.current = promise;
        return promise;
    }, []);

    const scheduleAutoSave = useCallback(() => {
        if (deletedRef.current) return;
        const currentGuide = guideRef.current;
        if (!currentGuide || currentGuide.status !== "ready") return;

        isDirtyRef.current = true;
        setSaveError("");

        if (inFlightRef.current) {
            needsFlushRef.current = true;
            return;
        }

        setSaveState("unsaved");
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = setTimeout(() => {
            debounceTimerRef.current = null;
            void flushSave();
        }, AUTO_SAVE_DEBOUNCE_MS);
    }, [flushSave]);

    // Window-level Ctrl+S / Cmd+S regardless of focused element
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                if (e.defaultPrevented) return;
                e.preventDefault();
                void flushSave();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [flushSave]);

    // Warn before tab close / reload when unsaved, saving, or failed
    useEffect(() => {
        if (
            saveState !== "unsaved" &&
            saveState !== "saving" &&
            saveState !== "error"
        ) {
            return;
        }
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [saveState]);

    const handleTitleChange = (nextValue: string) => {
        setTitle(nextValue);
        setTitleError("");
        latestDraftRef.current = {
            ...latestDraftRef.current,
            title: nextValue,
        };
        scheduleAutoSave();
    };

    const handleTitleBlur = () => {
        const raw = latestDraftRef.current.title;
        const trimmed = raw.trim();

        if (!trimmed || isDangerousGuideText(raw)) {
            const fallback = lastValidTitleRef.current;
            setTitle(fallback);
            latestDraftRef.current = {
                ...latestDraftRef.current,
                title: fallback,
            };
            setTitleError(
                !trimmed
                    ? tRef.current("guide.titleEmptyReverted")
                    : tRef.current("guide.titleDisallowedReverted"),
            );

            const currentSanitizedMd = sanitizeGuideMarkdown(
                latestDraftRef.current.contentMarkdown,
            );
            const stillDirty =
                fallback !== lastSavedRef.current.title ||
                currentSanitizedMd !== lastSavedRef.current.contentMarkdown;

            if (!stillDirty) {
                if (debounceTimerRef.current) {
                    clearTimeout(debounceTimerRef.current);
                    debounceTimerRef.current = null;
                }
                isDirtyRef.current = false;
                needsFlushRef.current = false;
                if (!inFlightRef.current) {
                    setSaveState("saved");
                    setSaveError("");
                }
            } else {
                void flushSave();
            }
            return;
        }

        const cleanedTitle = sanitizeGuideTitle(raw) || lastValidTitleRef.current;
        lastValidTitleRef.current = cleanedTitle;
        setLastValidTitle(cleanedTitle);
        if (cleanedTitle !== raw) {
            setTitle(cleanedTitle);
            latestDraftRef.current = {
                ...latestDraftRef.current,
                title: cleanedTitle,
            };
        }
        setTitleError("");

        const currentSanitizedMd = sanitizeGuideMarkdown(
            latestDraftRef.current.contentMarkdown,
        );
        const hasChanges =
            cleanedTitle !== lastSavedRef.current.title ||
            currentSanitizedMd !== lastSavedRef.current.contentMarkdown;

        if (hasChanges || isDirtyRef.current) {
            void flushSave();
        }
    };

    const handleMarkdownChange = useCallback(
        (nextMarkdown: string) => {
            const sanitized = sanitizeGuideMarkdown(nextMarkdown);
            if (sanitized === latestDraftRef.current.contentMarkdown) {
                return;
            }
            latestDraftRef.current = {
                ...latestDraftRef.current,
                contentMarkdown: sanitized,
            };
            scheduleAutoSave();
        },
        [scheduleAutoSave],
    );

    const handleRequestSave = useCallback(() => {
        void flushSave();
    }, [flushSave]);

    const handleBackClick = async (e: MouseEvent<HTMLAnchorElement>) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
            return;
        }
        const needsFlush =
            isDirtyRef.current ||
            inFlightRef.current ||
            debounceTimerRef.current !== null ||
            saveState === "unsaved" ||
            saveState === "saving";

        if (!needsFlush) {
            return;
        }

        e.preventDefault();
        const ok = await flushSave();
        if (ok && !deletedRef.current) {
            router.push("/dashboard/studio");
        }
    };

    const handleExportMarkdown = () => {
        if (!guide) return;
        const draft = latestDraftRef.current;
        const exportTitle =
            draft.title.trim() && !isDangerousGuideText(draft.title)
                ? sanitizeGuideTitle(draft.title) || lastValidTitleRef.current
                : lastValidTitleRef.current || guide.title;
        const exportMarkdown = sanitizeGuideMarkdown(draft.contentMarkdown);
        const safeSlug =
            exportTitle
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/[đĐ]/g, "d")
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/(^-|-$)/g, "") || "study-guide";
        const content = `# ${exportTitle}\n\n${exportMarkdown}\n`;
        const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${safeSlug}.md`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    };

    const handleDelete = async () => {
        if (
            !guide ||
            guide.status === "generating" ||
            isDeleting ||
            saveState === "saving" ||
            inFlightRef.current
        ) {
            return;
        }
        const displayTitle = title.trim() || lastValidTitleRef.current || guide.title;
        if (!confirm(tRef.current("studio.deleteItemConfirm", { title: displayTitle }))) return;

        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        deletedRef.current = true;
        needsFlushRef.current = false;
        isDirtyRef.current = false;
        setIsDeleting(true);
        setDeleteError("");

        try {
            await deleteStudyGuide(guide.id);
            router.push("/dashboard/studio");
        } catch (err) {
            deletedRef.current = false;
            setDeleteError(
                err instanceof Error ? err.message : tRef.current("guide.deleteFailed"),
            );
            setIsDeleting(false);
        }
    };

    const handleTogglePaperWidth = useCallback(() => {
        setPaperWidth((prev) => (prev === "standard" ? "wide" : "standard"));
    }, []);

    const handleToggleOutline = useCallback(() => {
        setOutlineOpen((prev) => !prev);
    }, []);

    const handleCloseSources = useCallback(() => {
        setSourcesOpen(false);
    }, []);

    const handlePreviewCitation = useCallback((citation: ChatCitation) => {
        setPreviewCitation(citation);
    }, []);

    const paperHeader = useMemo(
        () => (
            <div className="border-b border-border pb-4 mb-6">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink break-words">
                    {title || lastValidTitle}
                </h1>
            </div>
        ),
        [title, lastValidTitle],
    );

    const activeAlertMessage = titleError || saveError || deleteError;

    if (isLoading) {
        return (
            <div className="h-full min-h-0 flex flex-col bg-canvas">
                <div className="flex flex-1 items-center justify-center px-4">
                    <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                        <Loader2
                            className="h-4 w-4 animate-spin text-primary"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span>{t("guide.loadingGuide")}</span>
                    </div>
                </div>
            </div>
        );
    }

    if (!guide) {
        return (
            <div className="h-full min-h-0 flex flex-col bg-canvas">
                <header className="no-print shrink-0 border-b border-border bg-surface px-3 py-1.5 sm:min-h-[56px] sm:px-4 sm:py-2 flex items-center">
                    <Link
                        href="/dashboard/studio"
                        className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        {t("studio.title")}
                    </Link>
                </header>
                <div className="flex-1 overflow-y-auto px-4 py-8">
                    <div className="mx-auto max-w-xl space-y-4">
                        <h1 className="text-xl font-bold tracking-tight text-ink">
                            {t("guide.unavailableTitle")}
                        </h1>
                        <div
                            role="alert"
                            className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger-ink"
                        >
                            <AlertCircle
                                className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                            <span>{loadError || t("guide.notFound")}</span>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    const isReady = guide.status === "ready";
    const isDeleteDisabled =
        guide.status === "generating" || isDeleting || saveState === "saving";

    return (
        <div className="h-full min-h-0 flex flex-col bg-canvas">
            {/* Responsive Sticky Docs Header */}
            <header className="no-print sticky top-0 z-20 shrink-0 border-b border-border bg-surface">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-1.5 sm:min-h-[56px] sm:flex-nowrap sm:gap-2.5 sm:px-4 sm:py-2">
                    {/* Single Back link (Row 1 Left on mobile, Left on desktop) */}
                    <Link
                        href="/dashboard/studio"
                        onClick={handleBackClick}
                        className="order-1 inline-flex shrink-0 min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm sm:text-xs lg:text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                        <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("studio.title")}</span>
                    </Link>

                    {/* Single Delete button (Row 1 Right on mobile, Far Right on desktop) */}
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={t("studio.deleteArtifact")}
                        disabled={isDeleteDisabled}
                        loading={isDeleting}
                        onClick={handleDelete}
                        className="order-2 ml-auto sm:order-4 sm:ml-0 shrink-0 min-h-[44px] sm:min-h-0 px-2.5 text-ink-muted hover:text-danger"
                    >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("studio.deleteArtifact")}</span>
                    </Button>

                    {/* Title input + Save status + Action buttons (Row 2 on mobile, inline on desktop) */}
                    {isReady && (
                        <>
                            <div className="order-3 sm:order-2 flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
                                <FileText
                                    className="hidden sm:block h-4 w-4 shrink-0 text-primary"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                                <input
                                    type="text"
                                    aria-label={t("guide.titleAria")}
                                    value={title}
                                    maxLength={255}
                                    onChange={(e) => handleTitleChange(e.target.value)}
                                    onBlur={handleTitleBlur}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.currentTarget.blur();
                                        }
                                    }}
                                    placeholder={t("guide.untitled")}
                                    className="min-w-0 flex-1 rounded-lg border border-transparent bg-canvas/70 px-2.5 py-1.5 text-base sm:text-sm font-semibold text-ink placeholder:text-ink-muted transition-colors hover:border-border focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
                                />

                                {/* Live Save Status Pill */}
                                {saveState === "saved" && (
                                    <span
                                        role="status"
                                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success"
                                    >
                                        <Check className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                                        {t("guide.statusSaved")}
                                    </span>
                                )}
                                {saveState === "saving" && (
                                    <span
                                        role="status"
                                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary"
                                    >
                                        <Loader2
                                            className="h-3 w-3 shrink-0 animate-spin text-primary"
                                            strokeWidth={2}
                                            aria-hidden="true"
                                        />
                                        {t("guide.statusSaving")}
                                    </span>
                                )}
                                {saveState === "unsaved" && (
                                    <span
                                        role="status"
                                        className="inline-flex shrink-0 items-center rounded-md bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning"
                                    >
                                        {t("guide.statusUnsaved")}
                                    </span>
                                )}
                                {saveState === "error" && (
                                    <span
                                        role="alert"
                                        className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger-ink"
                                    >
                                        <AlertCircle
                                            className="h-3 w-3 shrink-0 text-danger"
                                            strokeWidth={2}
                                            aria-hidden="true"
                                        />
                                        <span>{t("guide.statusSaveFailed")}</span>
                                        <button
                                            type="button"
                                            onClick={() => void flushSave()}
                                            className="font-semibold underline text-danger-ink hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                        >
                                            {t("common.retry")}
                                        </button>
                                    </span>
                                )}
                            </div>

                            {/* Compact Action Buttons */}
                            <div className="order-4 sm:order-3 flex w-full sm:w-auto flex-wrap sm:flex-nowrap items-center gap-1.5 pb-0.5 sm:pb-0 shrink-0">
                                {guide.citations.length > 0 && (
                                    <Button
                                        type="button"
                                        variant={sourcesOpen ? "secondary" : "outline"}
                                        size="sm"
                                        aria-expanded={sourcesOpen}
                                        onClick={() => setSourcesOpen((prev) => !prev)}
                                        className="px-2.5"
                                    >
                                        <BookOpen
                                            className="h-3.5 w-3.5 shrink-0"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {t("guide.sourcesCount", { count: guide.citations.length })}
                                        </span>
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    aria-label={t("guide.exportMdAria")}
                                    onClick={handleExportMarkdown}
                                    className="px-2.5"
                                >
                                    <Download
                                        className="h-3.5 w-3.5 shrink-0"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                    <span>
                                        {t("guide.exportShort")}<span className="hidden lg:inline"> .md</span>
                                    </span>
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    aria-label={t("guide.printPdfAria")}
                                    onClick={() => window.print()}
                                    className="px-2.5"
                                >
                                    <Printer
                                        className="h-3.5 w-3.5 shrink-0"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                    <span>
                                        {t("guide.printShort")}<span className="hidden lg:inline"> / PDF</span>
                                    </span>
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            </header>

            {/* Inline Validation / Save / Delete Error Bar */}
            {activeAlertMessage && (
                <div
                    role="alert"
                    className="no-print shrink-0 flex items-center justify-between gap-2 border-b border-danger/20 bg-danger-soft px-4 py-2 text-xs text-danger-ink"
                >
                    <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle
                            className="h-3.5 w-3.5 shrink-0 text-danger"
                            strokeWidth={2}
                            aria-hidden="true"
                        />
                        <span className="truncate">{activeAlertMessage}</span>
                    </div>
                    <button
                        type="button"
                        aria-label={t("guide.dismissErrorAria")}
                        onClick={() => {
                            setTitleError("");
                            setSaveError("");
                            setDeleteError("");
                        }}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-danger-ink hover:bg-danger/10 cursor-pointer"
                    >
                        <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    </button>
                </div>
            )}

            {/* Main Workspace Body */}
            {guide.status === "generating" ? (
                <div className="flex flex-1 min-h-0 items-center justify-center overflow-y-auto px-4 py-8">
                    <Card className="w-full max-w-lg p-8 text-center space-y-3">
                        <Loader2
                            className="mx-auto h-7 w-7 animate-spin text-primary"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <h1 className="text-lg font-semibold text-ink break-words">
                            {guide.title}
                        </h1>
                        <p className="text-sm text-ink-muted">
                            {t("guide.synthesizing")}
                        </p>
                    </Card>
                </div>
            ) : guide.status === "failed" ? (
                <div className="flex flex-1 min-h-0 items-center justify-center overflow-y-auto px-4 py-8">
                    <Card className="w-full max-w-lg p-6 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <h1 className="text-lg font-semibold text-ink break-words">
                                {guide.title}
                            </h1>
                            <Badge variant="danger">{t("studio.statusFailed")}</Badge>
                        </div>
                        <p className="text-sm text-danger-ink">
                            {guide.errorMessage || t("guide.generationFailed")}
                        </p>
                    </Card>
                </div>
            ) : (
                <StudyGuideDocsEditor
                    key={`${guide.id}-${guide.status}`}
                    initialMarkdown={guide.contentMarkdown}
                    paperWidth={paperWidth}
                    onTogglePaperWidth={handleTogglePaperWidth}
                    outlineOpen={outlineOpen}
                    onToggleOutline={handleToggleOutline}
                    isDirty={saveState === "unsaved" || saveState === "error"}
                    isSaving={saveState === "saving"}
                    onMarkdownChange={handleMarkdownChange}
                    onRequestSave={handleRequestSave}
                    paperHeader={paperHeader}
                    citations={guide.citations}
                    sourcesOpen={sourcesOpen}
                    onCloseSources={handleCloseSources}
                    onPreviewCitation={handlePreviewCitation}
                />
            )}

            <CitationPreviewModal
                citation={previewCitation}
                onClose={() => setPreviewCitation(null)}
            />
        </div>
    );
}
