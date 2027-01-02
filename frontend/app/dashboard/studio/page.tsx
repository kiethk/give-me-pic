"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    AlertCircle,
    ArrowRight,
    BookOpen,
    ChevronDown,
    Folder,
    FolderOpen,
    GraduationCap,
    HelpCircle,
    Inbox,
    Layers,
    Loader2,
    MoreVertical,
    Pencil,
    Plus,
    Trash2,
} from "lucide-react";
import {
    deleteFlashcardDeck,
    deleteQuiz,
    deleteStudyGuide,
    FlashcardDeckSummary,
    getStudioOverview,
    getSubjects,
    QuizSummary,
    StudioOverview,
    StudyGuideSummary,
    Subject,
    updateFlashcardDeck,
    updateQuiz,
    updateStudyGuide,
} from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import { BottomSheet } from "@/components/BottomSheet";
import { useDashboardShell } from "@/components/DashboardShellContext";
import { GenerateStudioModal, StudioArtifactType } from "@/components/studio/GenerateStudioModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

type StudioTab = "guides" | "decks" | "quizzes";
type SubjectFilterValue = "all" | "unassigned" | string;

function formatCompactDate(iso: string, bcp47: string): string {
    try {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return "";
        return new Intl.DateTimeFormat(bcp47, {
            month: "short",
            day: "numeric",
        }).format(d);
    } catch {
        return "";
    }
}

interface SubjectFilterTreeProps {
    subjects: Subject[];
    selectedFilter: SubjectFilterValue;
    countsByKey: Record<string, number>;
    totalCount: number;
    unassignedCount: number;
    inBottomSheet?: boolean;
    onSelect: (value: SubjectFilterValue) => void;
}

function SubjectFilterTree({
    subjects,
    selectedFilter,
    countsByKey,
    totalCount,
    unassignedCount,
    inBottomSheet = false,
    onSelect,
}: SubjectFilterTreeProps) {
    const { t } = useI18n();
    const showUnassigned = unassignedCount > 0 || selectedFilter === "unassigned";

    return (
        <div
            className={`flex flex-1 min-h-0 flex-col ${
                inBottomSheet ? "px-4 pb-5 pt-2" : "border-t border-border"
            }`}
        >
            <div className={inBottomSheet ? "pb-2" : "px-3 pb-1.5 pt-2.5"}>
                <span className="px-1 text-xs font-medium text-ink-muted">{t("nav.subjects")}</span>
            </div>

            <div
                className={`flex-1 min-h-0 overflow-y-auto space-y-0.5 ${
                    inBottomSheet ? "" : "px-2 pb-3"
                }`}
            >
                <button
                    type="button"
                    aria-pressed={selectedFilter === "all"}
                    onClick={() => onSelect("all")}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                        selectedFilter === "all"
                            ? "bg-primary-soft font-semibold text-primary"
                            : "font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                    }`}
                >
                    <Layers
                        className={`h-3.5 w-3.5 shrink-0 ${
                            selectedFilter === "all" ? "text-primary" : "text-ink-muted"
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{t("studio.allSubjects")}</span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
                        {totalCount}
                    </span>
                </button>

                {subjects.map((subject) => {
                    const selected = selectedFilter === subject.id;
                    const count = countsByKey[subject.id] ?? 0;
                    return (
                        <button
                            key={subject.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => onSelect(subject.id)}
                            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                selected
                                    ? "bg-primary-soft font-semibold text-primary"
                                    : "font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                            }`}
                        >
                            {selected ? (
                                <FolderOpen
                                    className="h-3.5 w-3.5 shrink-0 text-primary"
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
                            <span className="min-w-0 flex-1 truncate">{subject.name}</span>
                            <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
                                {count}
                            </span>
                        </button>
                    );
                })}

                {showUnassigned && (
                    <button
                        type="button"
                        aria-pressed={selectedFilter === "unassigned"}
                        onClick={() => onSelect("unassigned")}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            selectedFilter === "unassigned"
                                ? "bg-primary-soft font-semibold text-primary"
                                : "font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                        }`}
                    >
                        {selectedFilter === "unassigned" ? (
                            <FolderOpen
                                className="h-3.5 w-3.5 shrink-0 text-primary"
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
                        <span className="min-w-0 flex-1 truncate">{t("studio.unassigned")}</span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
                            {unassignedCount}
                        </span>
                    </button>
                )}
            </div>
        </div>
    );
}

export default function StudyStudioPage() {
    const { t, bcp47 } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    const { sidebarSlotEl, isSidebarCollapsed, expandSidebar } = useDashboardShell();

    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [overview, setOverview] = useState<StudioOverview | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState("");

    const [activeTab, setActiveTab] = useState<StudioTab>("guides");
    const [selectedFilter, setSelectedFilter] = useState<SubjectFilterValue>("all");
    const [showGenerateModal, setShowGenerateModal] = useState(false);
    const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [actionTarget, setActionTarget] = useState<{
        type: StudioArtifactType;
        id: string;
        title: string;
    } | null>(null);
    const [renameTarget, setRenameTarget] = useState<{
        type: StudioArtifactType;
        id: string;
        title: string;
    } | null>(null);
    const [renameDraft, setRenameDraft] = useState("");
    const [renameError, setRenameError] = useState("");
    const [isRenaming, setIsRenaming] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<{
        type: StudioArtifactType;
        id: string;
        title: string;
    } | null>(null);

    const prevGeneratingCountRef = useRef<number>(0);

    const refreshData = useCallback(async () => {
        try {
            const [overviewRes, subjectsRes] = await Promise.all([
                getStudioOverview(),
                getSubjects(),
            ]);
            setOverview(overviewRes);
            setSubjects(subjectsRes);
            setError("");
        } catch (err) {
            setError(err instanceof Error ? err.message : tRef.current("studio.loadFailed"));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        Promise.all([getStudioOverview(), getSubjects()])
            .then(([overviewRes, subjectsRes]) => {
                if (cancelled) return;
                setOverview(overviewRes);
                setSubjects(subjectsRes);
                setError("");
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : tRef.current("studio.loadFailed"));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setIsLoading(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const generatingCount = useMemo(() => {
        if (!overview) return 0;
        const g = overview.guides.filter((x) => x.status === "generating").length;
        const d = overview.decks.filter((x) => x.status === "generating").length;
        const q = overview.quizzes.filter((x) => x.status === "generating").length;
        return g + d + q;
    }, [overview]);

    useEffect(() => {
        if (prevGeneratingCountRef.current > 0 && generatingCount < prevGeneratingCountRef.current) {
            window.dispatchEvent(new Event("billing-updated"));
        }
        prevGeneratingCountRef.current = generatingCount;
    }, [generatingCount]);

    useEffect(() => {
        if (generatingCount === 0) return;
        const timer = setInterval(() => {
            getStudioOverview()
                .then((res) => setOverview(res))
                .catch(() => {});
        }, 2000);
        return () => clearInterval(timer);
    }, [generatingCount]);

    const activeSubjects = useMemo(
        () => subjects.filter((s) => !s.archived),
        [subjects],
    );

    const activeSubjectIds = useMemo(
        () => new Set(activeSubjects.map((s) => s.id)),
        [activeSubjects],
    );

    const subjectNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const s of activeSubjects) {
            map.set(s.id, s.name);
        }
        return map;
    }, [activeSubjects]);

    const { countsByKey, totalCount, unassignedCount } = useMemo(() => {
        const counts: Record<string, number> = {};
        let total = 0;
        let unassigned = 0;
        if (!overview) {
            return { countsByKey: counts, totalCount: 0, unassignedCount: 0 };
        }
        const allItems: Array<{ subjectId: string | null }> = [
            ...overview.guides,
            ...overview.decks,
            ...overview.quizzes,
        ];
        for (const item of allItems) {
            total += 1;
            if (item.subjectId && activeSubjectIds.has(item.subjectId)) {
                counts[item.subjectId] = (counts[item.subjectId] ?? 0) + 1;
            } else {
                unassigned += 1;
            }
        }
        return { countsByKey: counts, totalCount: total, unassignedCount: unassigned };
    }, [overview, activeSubjectIds]);

    const matchesFilter = useCallback(
        (subjectId: string | null): boolean => {
            if (selectedFilter === "all") return true;
            if (selectedFilter === "unassigned") {
                return subjectId === null || !activeSubjectIds.has(subjectId);
            }
            return subjectId === selectedFilter;
        },
        [selectedFilter, activeSubjectIds],
    );

    const filteredGuides = useMemo(
        () => (overview?.guides ?? []).filter((g) => matchesFilter(g.subjectId)),
        [overview, matchesFilter],
    );

    const filteredDecks = useMemo(
        () => (overview?.decks ?? []).filter((d) => matchesFilter(d.subjectId)),
        [overview, matchesFilter],
    );

    const filteredQuizzes = useMemo(
        () => (overview?.quizzes ?? []).filter((q) => matchesFilter(q.subjectId)),
        [overview, matchesFilter],
    );

    const dueCountForFilter = useMemo(() => {
        if (!overview) return 0;
        if (selectedFilter === "all") return overview.dueFlashcardsCount;
        return filteredDecks.reduce((sum, d) => sum + d.dueCount, 0);
    }, [overview, selectedFilter, filteredDecks]);

    const activeFilterLabel = useMemo(() => {
        if (selectedFilter === "all") return t("studio.allSubjects");
        if (selectedFilter === "unassigned") return t("studio.unassigned");
        return subjectNameById.get(selectedFilter) ?? t("studio.subjectFallback");
    }, [selectedFilter, subjectNameById, t]);

    function getSubjectBadgeText(subjectId: string | null): string {
        if (subjectId && activeSubjectIds.has(subjectId)) {
            return subjectNameById.get(subjectId) ?? t("studio.subjectFallback");
        }
        return t("studio.unassigned");
    }

    function closeRenameSheet() {
        if (isRenaming) return;
        setRenameTarget(null);
        setRenameDraft("");
        setRenameError("");
    }

    async function handleRenameSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!renameTarget || isRenaming) return;
        const trimmed = renameDraft.trim();
        if (!trimmed) return;
        if (trimmed === renameTarget.title) {
            closeRenameSheet();
            return;
        }
        setIsRenaming(true);
        setRenameError("");
        try {
            if (renameTarget.type === "guide") {
                await updateStudyGuide(renameTarget.id, { title: trimmed });
            } else if (renameTarget.type === "deck") {
                await updateFlashcardDeck(renameTarget.id, { title: trimmed });
            } else {
                await updateQuiz(renameTarget.id, { title: trimmed });
            }
            const refreshed = await getStudioOverview();
            setOverview(refreshed);
            setRenameTarget(null);
            setRenameDraft("");
            setRenameError("");
        } catch (err) {
            setRenameError(err instanceof Error ? err.message : t("studio.renameFailed"));
        } finally {
            setIsRenaming(false);
        }
    }

    async function executeDelete(type: StudioArtifactType, id: string) {
        setDeletingId(id);
        setError("");
        try {
            if (type === "guide") {
                await deleteStudyGuide(id);
            } else if (type === "deck") {
                await deleteFlashcardDeck(id);
            } else {
                await deleteQuiz(id);
            }
            const refreshed = await getStudioOverview();
            setOverview(refreshed);
            setDeleteTarget(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : t("studio.deleteFailed"));
            setDeleteTarget(null);
        } finally {
            setDeletingId(null);
        }
    }

    async function handleDelete(type: StudioArtifactType, id: string, title: string) {
        if (!confirm(t("studio.deleteItemConfirm", { title }))) return;
        await executeDelete(type, id);
    }

    function handleGenerated(type: StudioArtifactType) {
        if (type === "guide") setActiveTab("guides");
        else if (type === "deck") setActiveTab("decks");
        else setActiveTab("quizzes");
        void refreshData();
    }

    const defaultModalType: StudioArtifactType =
        activeTab === "guides" ? "guide" : activeTab === "decks" ? "deck" : "quiz";

    const reviewHref =
        selectedFilter !== "all" && selectedFilter !== "unassigned"
            ? `/dashboard/studio/review?subjectId=${encodeURIComponent(selectedFilter)}`
            : "/dashboard/studio/review";

    const sidebarTree = (
        <SubjectFilterTree
            subjects={activeSubjects}
            selectedFilter={selectedFilter}
            countsByKey={countsByKey}
            totalCount={totalCount}
            unassignedCount={unassignedCount}
            onSelect={(val) => setSelectedFilter(val)}
        />
    );

    return (
        <>
            {sidebarSlotEl && createPortal(sidebarTree, sidebarSlotEl)}

            <div className="mx-auto w-full min-w-0 max-w-5xl px-4 py-4 md:px-8 md:py-8 space-y-4 md:space-y-6">
                {/* Mobile Top Action Bar (subject filter + Generate) */}
                <div className="flex md:hidden items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => setShowMobileFilterSheet(true)}
                        aria-label={t("studio.filterBySubject")}
                        className="inline-flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-left text-sm font-medium text-ink transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                    >
                        {selectedFilter === "unassigned" ? (
                            <Inbox className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                            <FolderOpen className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        <span className="min-w-0 flex-1 truncate">{activeFilterLabel}</span>
                        <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                    </button>

                    <div className="shrink-0">
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => setShowGenerateModal(true)}
                            className="h-10 px-3.5"
                        >
                            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                            {t("studio.generateButton")}
                        </Button>
                    </div>
                </div>

                {/* Desktop Header */}
                <div className="hidden md:flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-2xl font-bold tracking-tight text-ink">{t("studio.title")}</h1>
                        <p className="mt-1 text-sm text-ink-secondary">
                            {t("studio.pageSubtitle")}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isSidebarCollapsed && (
                            <div className="hidden md:block">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={expandSidebar}
                                >
                                    <Folder className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                    {t("studio.showSubjects")}
                                </Button>
                            </div>
                        )}

                        <Button
                            type="button"
                            variant="primary"
                            size="md"
                            onClick={() => setShowGenerateModal(true)}
                        >
                            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                            {t("studio.generateButton")}
                        </Button>
                    </div>
                </div>

                {error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger-ink"
                    >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                        <span>{error}</span>
                    </div>
                )}

                {/* Today's Review Banner */}
                {dueCountForFilter > 0 && (
                    <div className="flex items-center justify-between gap-3 rounded-2xl md:rounded-xl border border-primary/25 bg-primary-soft/50 px-3.5 py-3 md:px-4 md:py-3.5">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
                                <GraduationCap className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                                <p className="md:hidden text-sm font-semibold text-ink">
                                    {t("studio.todayReviewTitle")}
                                </p>
                                <p className="md:hidden text-xs text-ink-secondary font-mono tabular-nums">
                                    {t("studio.dueCount", { count: dueCountForFilter })}
                                </p>
                                <p className="hidden md:block text-sm font-semibold text-ink">
                                    {t("studio.todayReviewCount", { count: dueCountForFilter })}
                                </p>
                                <p className="hidden md:block mt-0.5 text-xs text-ink-secondary">
                                    {t("studio.todayReviewHint")}
                                </p>
                            </div>
                        </div>
                        <Link
                            href={reviewHref}
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 md:px-4 text-xs md:text-sm font-medium text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            <span className="md:hidden">{t("studio.startReview")}</span>
                            <span className="hidden md:inline">{t("studio.reviewToday")}</span>
                            <ArrowRight className="hidden md:block h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                    </div>
                )}

                {/* Tabs */}
                <div
                    role="tablist"
                    aria-label={t("studio.tabsAria")}
                    className="grid grid-cols-3 gap-1 rounded-xl bg-surface-subtle p-1 md:flex md:items-center md:gap-2 md:rounded-none md:bg-transparent md:p-0 md:border-b md:border-border md:pb-3"
                >
                    {[
                        {
                            key: "guides" as StudioTab,
                            label: t("studio.tabGuides"),
                            count: filteredGuides.length,
                            Icon: BookOpen,
                        },
                        {
                            key: "decks" as StudioTab,
                            label: t("studio.tabDecks"),
                            count: filteredDecks.length,
                            Icon: Layers,
                        },
                        {
                            key: "quizzes" as StudioTab,
                            label: t("studio.tabQuizzes"),
                            count: filteredQuizzes.length,
                            Icon: HelpCircle,
                        },
                    ].map(({ key, label, count, Icon }) => {
                        const selected = activeTab === key;
                        return (
                            <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                onClick={() => setActiveTab(key)}
                                className={`inline-flex min-w-0 h-9 items-center justify-center md:justify-start gap-1 md:gap-2 rounded-lg px-1 md:px-3.5 text-[11.5px] sm:text-xs md:text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    selected
                                        ? "bg-surface text-primary font-semibold shadow-xs md:bg-primary-soft md:shadow-none"
                                        : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                }`}
                            >
                                <Icon className="hidden md:block h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                <span className="truncate">{label}</span>
                                <span
                                    className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] md:text-[11px] tabular-nums ${
                                        selected
                                            ? "bg-primary-soft text-primary md:bg-surface"
                                            : "bg-transparent text-ink-muted md:bg-surface-subtle"
                                    }`}
                                >
                                    {count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Content */}
                {isLoading ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {[...Array(4)].map((_, i) => (
                            <Card key={i} className="p-5 space-y-3">
                                <div className="h-4 w-2/3 animate-pulse rounded bg-surface-subtle" />
                                <div className="h-3 w-1/3 animate-pulse rounded bg-surface-subtle" />
                                <div className="h-8 w-24 animate-pulse rounded-lg bg-surface-subtle" />
                            </Card>
                        ))}
                    </div>
                ) : activeTab === "guides" ? (
                    <ArtifactList<StudyGuideSummary>
                        items={filteredGuides}
                        emptyTitle={t("studio.emptyGuidesTitle")}
                        emptyDescription={t("studio.emptyGuidesBody")}
                        onGenerate={() => setShowGenerateModal(true)}
                        renderCard={(guide) => (
                            <Card
                                key={guide.id}
                                data-testid="studio-artifact-card"
                                className="min-w-0 overflow-hidden transition-colors hover:border-border-strong"
                            >
                                {/* Mobile 3-row card layout */}
                                <div className="flex md:hidden items-stretch">
                                    {guide.status === "ready" ? (
                                        <Link
                                            href={`/dashboard/studio/guides/${guide.id}`}
                                            className="flex-1 min-w-0 p-3.5 text-left active:bg-surface-hover transition-colors"
                                        >
                                            <p className="truncate text-xs font-medium text-ink-muted">
                                                {getSubjectBadgeText(guide.subjectId)}
                                            </p>
                                            <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">
                                                {guide.title}
                                            </p>
                                            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-ink-muted">
                                                <span className="font-mono tabular-nums">
                                                    {formatCompactDate(guide.updatedAt || guide.createdAt || "", bcp47)}
                                                </span>
                                            </div>
                                        </Link>
                                    ) : (
                                        <div className="flex-1 min-w-0 p-3.5 text-left">
                                            <p className="truncate text-xs font-medium text-ink-muted">
                                                {getSubjectBadgeText(guide.subjectId)}
                                            </p>
                                            <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">
                                                {guide.title}
                                            </p>
                                            {guide.status === "failed" && (
                                                <p className="mt-1 line-clamp-2 text-xs text-danger-ink">
                                                    {guide.errorMessage || t("studio.generationFailedDeleteRetry")}
                                                </p>
                                            )}
                                            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-ink-muted">
                                                <StatusPill status={guide.status} />
                                                <span className="font-mono tabular-nums">
                                                    {formatCompactDate(guide.updatedAt || guide.createdAt || "", bcp47)}
                                                </span>
                                            </div>
                                        </div>
                                    )}

                                    <button
                                        type="button"
                                        disabled={guide.status === "generating" || deletingId === guide.id}
                                        aria-label={t("studio.moreActionsAria")}
                                        onClick={() =>
                                            setActionTarget({
                                                type: "guide",
                                                id: guide.id,
                                                title: guide.title,
                                            })
                                        }
                                        className="flex w-11 shrink-0 items-center justify-center border-l border-border text-ink-muted transition-colors active:bg-surface-hover hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        {deletingId === guide.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                                        ) : (
                                            <MoreVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                        )}
                                    </button>
                                </div>

                                {/* Desktop card layout (unchanged) */}
                                <div className="hidden md:flex md:h-full md:flex-col md:justify-between md:gap-4 md:p-5">
                                    <div className="space-y-2.5">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                                {guide.status === "ready" ? (
                                                    <Link
                                                        href={`/dashboard/studio/guides/${guide.id}`}
                                                        className="block truncate text-[15px] font-semibold text-ink hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded"
                                                    >
                                                        {guide.title}
                                                    </Link>
                                                ) : (
                                                    <p className="truncate text-[15px] font-semibold text-ink">
                                                        {guide.title}
                                                    </p>
                                                )}
                                            </div>
                                            <StatusPill status={guide.status} />
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                            <Badge variant="neutral">
                                                {getSubjectBadgeText(guide.subjectId)}
                                            </Badge>
                                            <span className="font-mono tabular-nums">
                                                {formatCompactDate(guide.updatedAt || guide.createdAt || "", bcp47)}
                                            </span>
                                        </div>

                                        {guide.status === "failed" && (
                                            <p className="text-xs text-danger-ink">
                                                {guide.errorMessage || t("studio.generationFailedDeleteRetry")}
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                                        {guide.status === "ready" ? (
                                            <Link
                                                href={`/dashboard/studio/guides/${guide.id}`}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                            >
                                                {t("studio.openGuide")}
                                                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                            </Link>
                                        ) : (
                                            <span className="text-xs text-ink-muted">
                                                {guide.status === "generating"
                                                    ? t("studio.preparingGuide")
                                                    : t("studio.unavailable")}
                                            </span>
                                        )}

                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            disabled={guide.status === "generating" || deletingId === guide.id}
                                            loading={deletingId === guide.id}
                                            aria-label={t("studio.deleteItemAria", { title: guide.title })}
                                            onClick={() => handleDelete("guide", guide.id, guide.title)}
                                            className="text-ink-muted hover:text-danger"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                            {t("studio.deleteArtifact")}
                                        </Button>
                                    </div>
                                </div>
                            </Card>
                        )}
                    />
                ) : activeTab === "decks" ? (
                    <ArtifactList<FlashcardDeckSummary>
                        items={filteredDecks}
                        emptyTitle={t("studio.emptyDecksTitle")}
                        emptyDescription={t("studio.emptyDecksBody")}
                        onGenerate={() => setShowGenerateModal(true)}
                        renderCard={(deck) => (
                            <Card
                                key={deck.id}
                                data-testid="studio-artifact-card"
                                className="min-w-0 overflow-hidden transition-colors hover:border-border-strong"
                            >
                                {/* Mobile 3-row card layout */}
                                <div className="flex md:hidden items-stretch">
                                    {deck.status === "ready" ? (
                                        <Link
                                            href={`/dashboard/studio/decks/${deck.id}`}
                                            className="flex-1 min-w-0 p-3.5 text-left active:bg-surface-hover transition-colors"
                                        >
                                            <p className="truncate text-xs font-medium text-ink-muted">
                                                {getSubjectBadgeText(deck.subjectId)}
                                            </p>
                                            <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">
                                                {deck.title}
                                            </p>
                                            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-ink-muted">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="font-mono tabular-nums truncate">
                                                        {t("flashcards.cardCount", { count: deck.cardCount })}
                                                    </span>
                                                    {deck.dueCount > 0 && (
                                                        <Badge variant="primary" className="shrink-0 font-mono tabular-nums">
                                                            {t("studio.dueBadge", { count: deck.dueCount })}
                                                        </Badge>
                                                    )}
                                                </div>
                                                <span className="shrink-0 font-mono tabular-nums">
                                                    {formatCompactDate(deck.updatedAt || deck.createdAt || "", bcp47)}
                                                </span>
                                            </div>
                                        </Link>
                                    ) : (
                                        <div className="flex-1 min-w-0 p-3.5 text-left">
                                            <p className="truncate text-xs font-medium text-ink-muted">
                                                {getSubjectBadgeText(deck.subjectId)}
                                            </p>
                                            <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">
                                                {deck.title}
                                            </p>
                                            {deck.status === "failed" && (
                                                <p className="mt-1 line-clamp-2 text-xs text-danger-ink">
                                                    {deck.errorMessage || t("studio.generationFailedDeleteRetry")}
                                                </p>
                                            )}
                                            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-ink-muted">
                                                <StatusPill status={deck.status} />
                                                <span className="font-mono tabular-nums">
                                                    {formatCompactDate(deck.updatedAt || deck.createdAt || "", bcp47)}
                                                </span>
                                            </div>
                                        </div>
                                    )}

                                    <button
                                        type="button"
                                        disabled={deck.status === "generating" || deletingId === deck.id}
                                        aria-label={t("studio.moreActionsAria")}
                                        onClick={() =>
                                            setActionTarget({
                                                type: "deck",
                                                id: deck.id,
                                                title: deck.title,
                                            })
                                        }
                                        className="flex w-11 shrink-0 items-center justify-center border-l border-border text-ink-muted transition-colors active:bg-surface-hover hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        {deletingId === deck.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                                        ) : (
                                            <MoreVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                        )}
                                    </button>
                                </div>

                                {/* Desktop card layout (unchanged) */}
                                <div className="hidden md:flex md:h-full md:flex-col md:justify-between md:gap-4 md:p-5">
                                    <div className="space-y-2.5">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                                {deck.status === "ready" ? (
                                                    <Link
                                                        href={`/dashboard/studio/decks/${deck.id}`}
                                                        className="block truncate text-[15px] font-semibold text-ink hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded"
                                                    >
                                                        {deck.title}
                                                    </Link>
                                                ) : (
                                                    <p className="truncate text-[15px] font-semibold text-ink">
                                                        {deck.title}
                                                    </p>
                                                )}
                                            </div>
                                            <StatusPill status={deck.status} />
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                            <Badge variant="neutral">
                                                {getSubjectBadgeText(deck.subjectId)}
                                            </Badge>
                                            {deck.status === "ready" && (
                                                <span className="font-mono tabular-nums">
                                                    {t("flashcards.cardCount", { count: deck.cardCount })}
                                                </span>
                                            )}
                                            {deck.status === "ready" && deck.dueCount > 0 && (
                                                <Badge variant="primary" className="font-mono tabular-nums">
                                                    {t("studio.dueBadge", { count: deck.dueCount })}
                                                </Badge>
                                            )}
                                        </div>

                                        {deck.status === "failed" && (
                                            <p className="text-xs text-danger-ink">
                                                {deck.errorMessage || t("studio.generationFailedDeleteRetry")}
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                                        {deck.status === "ready" ? (
                                            <Link
                                                href={`/dashboard/studio/decks/${deck.id}`}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                            >
                                                {t("studio.openDeck")}
                                                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                            </Link>
                                        ) : (
                                            <span className="text-xs text-ink-muted">
                                                {deck.status === "generating"
                                                    ? t("studio.preparingCards")
                                                    : t("studio.unavailable")}
                                            </span>
                                        )}

                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            disabled={deck.status === "generating" || deletingId === deck.id}
                                            loading={deletingId === deck.id}
                                            aria-label={t("studio.deleteItemAria", { title: deck.title })}
                                            onClick={() => handleDelete("deck", deck.id, deck.title)}
                                            className="text-ink-muted hover:text-danger"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                            {t("studio.deleteArtifact")}
                                        </Button>
                                    </div>
                                </div>
                            </Card>
                        )}
                    />
                ) : (
                    <ArtifactList<QuizSummary>
                        items={filteredQuizzes}
                        emptyTitle={t("studio.emptyQuizzesTitle")}
                        emptyDescription={t("studio.emptyQuizzesBody")}
                        onGenerate={() => setShowGenerateModal(true)}
                        renderCard={(quiz) => {
                            const quizScoreVariant =
                                quiz.lastScore !== null && quiz.lastTotal !== null && quiz.lastTotal > 0
                                    ? quiz.lastScore / quiz.lastTotal >= 0.8
                                        ? "success"
                                        : quiz.lastScore / quiz.lastTotal >= 0.5
                                          ? "warning"
                                          : "danger"
                                    : "neutral";
                            return (
                            <Card
                                key={quiz.id}
                                data-testid="studio-artifact-card"
                                className="min-w-0 overflow-hidden transition-colors hover:border-border-strong"
                            >
                                {/* Mobile 3-row card layout */}
                                <div className="flex md:hidden items-stretch">
                                    {quiz.status === "ready" ? (
                                        <Link
                                            href={`/dashboard/studio/quizzes/${quiz.id}`}
                                            className="flex-1 min-w-0 p-3.5 text-left active:bg-surface-hover transition-colors"
                                        >
                                            <p className="truncate text-xs font-medium text-ink-muted">
                                                {getSubjectBadgeText(quiz.subjectId)}
                                            </p>
                                            <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">
                                                {quiz.title}
                                            </p>
                                            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-ink-muted">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="font-mono tabular-nums truncate">
                                                        {t("quiz.questionCount", { count: quiz.questionCount })}
                                                    </span>
                                                    {quiz.lastScore !== null && quiz.lastTotal !== null && (
                                                        <Badge variant={quizScoreVariant} className="shrink-0 font-mono tabular-nums">
                                                            {`${quiz.lastScore}/${quiz.lastTotal}`}
                                                        </Badge>
                                                    )}
                                                </div>
                                                <span className="shrink-0 font-mono tabular-nums">
                                                    {formatCompactDate(quiz.updatedAt || quiz.createdAt || "", bcp47)}
                                                </span>
                                            </div>
                                        </Link>
                                    ) : (
                                        <div className="flex-1 min-w-0 p-3.5 text-left">
                                            <p className="truncate text-xs font-medium text-ink-muted">
                                                {getSubjectBadgeText(quiz.subjectId)}
                                            </p>
                                            <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">
                                                {quiz.title}
                                            </p>
                                            {quiz.status === "failed" && (
                                                <p className="mt-1 line-clamp-2 text-xs text-danger-ink">
                                                    {quiz.errorMessage || t("studio.generationFailedDeleteRetry")}
                                                </p>
                                            )}
                                            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-ink-muted">
                                                <StatusPill status={quiz.status} />
                                                <span className="font-mono tabular-nums">
                                                    {formatCompactDate(quiz.updatedAt || quiz.createdAt || "", bcp47)}
                                                </span>
                                            </div>
                                        </div>
                                    )}

                                    <button
                                        type="button"
                                        disabled={quiz.status === "generating" || deletingId === quiz.id}
                                        aria-label={t("studio.moreActionsAria")}
                                        onClick={() =>
                                            setActionTarget({
                                                type: "quiz",
                                                id: quiz.id,
                                                title: quiz.title,
                                            })
                                        }
                                        className="flex w-11 shrink-0 items-center justify-center border-l border-border text-ink-muted transition-colors active:bg-surface-hover hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        {deletingId === quiz.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                                        ) : (
                                            <MoreVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                        )}
                                    </button>
                                </div>

                                {/* Desktop card layout (unchanged) */}
                                <div className="hidden md:flex md:h-full md:flex-col md:justify-between md:gap-4 md:p-5">
                                    <div className="space-y-2.5">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                                {quiz.status === "ready" ? (
                                                    <Link
                                                        href={`/dashboard/studio/quizzes/${quiz.id}`}
                                                        className="block truncate text-[15px] font-semibold text-ink hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded"
                                                    >
                                                        {quiz.title}
                                                    </Link>
                                                ) : (
                                                    <p className="truncate text-[15px] font-semibold text-ink">
                                                        {quiz.title}
                                                    </p>
                                                )}
                                            </div>
                                            <StatusPill status={quiz.status} />
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                            <Badge variant="neutral">
                                                {getSubjectBadgeText(quiz.subjectId)}
                                            </Badge>
                                            {quiz.status === "ready" && (
                                                <span className="font-mono tabular-nums">
                                                    {t("quiz.questionCount", { count: quiz.questionCount })}
                                                </span>
                                            )}
                                            {quiz.status === "ready" &&
                                                quiz.lastScore !== null &&
                                                quiz.lastTotal !== null && (
                                                    <Badge variant="neutral" className="font-mono tabular-nums">
                                                        {t("studio.lastScore", {
                                                            score: quiz.lastScore,
                                                            total: quiz.lastTotal,
                                                        })}
                                                    </Badge>
                                                )}
                                        </div>

                                        {quiz.status === "failed" && (
                                            <p className="text-xs text-danger-ink">
                                                {quiz.errorMessage || t("studio.generationFailedDeleteRetry")}
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                                        {quiz.status === "ready" ? (
                                            <Link
                                                href={`/dashboard/studio/quizzes/${quiz.id}`}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                            >
                                                {t("studio.practiceQuiz")}
                                                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                            </Link>
                                        ) : (
                                            <span className="text-xs text-ink-muted">
                                                {quiz.status === "generating"
                                                    ? t("studio.preparingQuiz")
                                                    : t("studio.unavailable")}
                                            </span>
                                        )}

                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            disabled={quiz.status === "generating" || deletingId === quiz.id}
                                            loading={deletingId === quiz.id}
                                            aria-label={t("studio.deleteItemAria", { title: quiz.title })}
                                            onClick={() => handleDelete("quiz", quiz.id, quiz.title)}
                                            className="text-ink-muted hover:text-danger"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                            {t("studio.deleteArtifact")}
                                        </Button>
                                    </div>
                                </div>
                            </Card>
                            );
                        }}
                    />
                )}
            </div>

            <GenerateStudioModal
                open={showGenerateModal}
                onClose={() => setShowGenerateModal(false)}
                subjects={subjects}
                defaultSubjectId={
                    selectedFilter !== "all" && selectedFilter !== "unassigned"
                        ? selectedFilter
                        : null
                }
                defaultType={defaultModalType}
                onGenerated={handleGenerated}
            />

            <BottomSheet
                open={showMobileFilterSheet}
                onClose={() => setShowMobileFilterSheet(false)}
                title={t("studio.filterBySubject")}
            >
                <SubjectFilterTree
                    subjects={activeSubjects}
                    selectedFilter={selectedFilter}
                    countsByKey={countsByKey}
                    totalCount={totalCount}
                    unassignedCount={unassignedCount}
                    inBottomSheet
                    onSelect={(val) => {
                        setSelectedFilter(val);
                        setShowMobileFilterSheet(false);
                    }}
                />
            </BottomSheet>

            {/* Mobile Card Actions Sheet (Rename / Delete) */}
            <BottomSheet
                open={actionTarget !== null}
                onClose={() => setActionTarget(null)}
                title={actionTarget?.title}
            >
                <div className="px-4 pb-6 pt-1 space-y-1">
                    <button
                        type="button"
                        onClick={() => {
                            if (!actionTarget) return;
                            const target = actionTarget;
                            setActionTarget(null);
                            setRenameDraft(target.title);
                            setRenameError("");
                            setRenameTarget(target);
                        }}
                        className="flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3.5 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-hover active:bg-surface-subtle cursor-pointer"
                    >
                        <Pencil className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("studio.renameArtifact")}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            if (!actionTarget) return;
                            const target = actionTarget;
                            setActionTarget(null);
                            setDeleteTarget(target);
                        }}
                        className="flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3.5 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft/50 active:bg-danger-soft cursor-pointer"
                    >
                        <Trash2 className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("studio.deleteArtifact")}</span>
                    </button>
                </div>
            </BottomSheet>

            {/* Rename Artifact Sheet */}
            <BottomSheet
                open={renameTarget !== null}
                onClose={closeRenameSheet}
                title={t("studio.renameTitle")}
            >
                <form onSubmit={handleRenameSubmit} className="px-4 pb-6 pt-2 space-y-4">
                    <div className="space-y-1.5">
                        <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            placeholder={t("studio.renamePlaceholder")}
                            aria-label={t("studio.renamePlaceholder")}
                            disabled={isRenaming}
                            maxLength={255}
                            autoFocus
                            className="h-11 w-full rounded-xl border border-border bg-canvas px-3.5 text-base text-ink placeholder:text-ink-muted outline-none focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
                        />
                        {renameError && (
                            <p role="alert" className="text-xs text-danger-ink">
                                {renameError}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isRenaming}
                            onClick={closeRenameSheet}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            loading={isRenaming}
                            disabled={isRenaming || !renameDraft.trim()}
                        >
                            {t("common.save")}
                        </Button>
                    </div>
                </form>
            </BottomSheet>

            {/* Confirm Delete Artifact Sheet */}
            <BottomSheet
                open={deleteTarget !== null}
                onClose={() => {
                    if (!deletingId) setDeleteTarget(null);
                }}
                title={t("studio.deleteConfirmTitle")}
            >
                <div className="px-4 pb-6 pt-1 space-y-4">
                    <p className="text-sm text-ink-secondary">
                        {deleteTarget
                            ? t("studio.deleteItemConfirm", { title: deleteTarget.title })
                            : ""}
                    </p>
                    <div className="flex items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={Boolean(deletingId)}
                            onClick={() => setDeleteTarget(null)}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            loading={Boolean(deleteTarget && deletingId === deleteTarget.id)}
                            disabled={Boolean(deletingId)}
                            onClick={() => {
                                if (deleteTarget) {
                                    void executeDelete(deleteTarget.type, deleteTarget.id);
                                }
                            }}
                        >
                            {t("studio.deleteConfirmAction")}
                        </Button>
                    </div>
                </div>
            </BottomSheet>
        </>
    );
}

function StatusPill({ status }: { status: "generating" | "ready" | "failed" }) {
    const { t } = useI18n();
    if (status === "generating") {
        return (
            <Badge variant="primary" className="shrink-0">
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                {t("studio.statusGenerating")}
            </Badge>
        );
    }
    if (status === "failed") {
        return (
            <Badge variant="danger" className="shrink-0">
                {t("studio.statusFailed")}
            </Badge>
        );
    }
    return null;
}

function ArtifactList<T extends { id: string }>({
    items,
    emptyTitle,
    emptyDescription,
    onGenerate,
    renderCard,
}: {
    items: T[];
    emptyTitle: string;
    emptyDescription: string;
    onGenerate: () => void;
    renderCard: (item: T) => React.ReactNode;
}) {
    const { t } = useI18n();
    if (items.length === 0) {
        return (
            <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-subtle text-ink-muted">
                    <GraduationCap className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <h2 className="mt-3 text-base font-semibold text-ink">{emptyTitle}</h2>
                <p className="mt-1 max-w-md text-sm text-ink-muted">{emptyDescription}</p>
                <Button type="button" variant="primary" size="md" onClick={onGenerate} className="mt-4">
                    <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    {t("studio.generateButton")}
                </Button>
            </Card>
        );
    }

    return <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{items.map(renderCard)}</div>;
}
