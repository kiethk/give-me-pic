"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    ArrowRight,
    Folder,
    FolderOpen,
    Inbox,
    MoreHorizontal,
    Pencil,
    Plus,
    Search,
    Trash2,
    X,
} from "lucide-react";
import { BottomSheet } from "@/components/BottomSheet";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Textarea } from "@/components/ui/Input";
import {
    createSubject,
    CreateSubjectInput,
    deleteSubject,
    getSubjects,
    getUnassignedMedia,
    MediaItem,
    Subject,
    updateSubject,
} from "@/lib/api-client";

const DEFAULT_SUBJECT_COLOR = "#0050cb";

// ── Relative time ─────────────────────────────────────────────────────────────
function relativeTime(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1) return "Just now";
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d ago`;
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// ── Subject modal ─────────────────────────────────────────────────────────────
function SubjectModal({
    subjectToEdit,
    onClose,
    onSuccess,
}: {
    subjectToEdit?: Subject | null;
    onClose: () => void;
    onSuccess: (subject: Subject, isEdit: boolean) => void;
}) {
    const [form, setForm] = useState<CreateSubjectInput>({
        name: subjectToEdit?.name || "",
        description: subjectToEdit?.description || "",
        colorHex: subjectToEdit?.colorHex || DEFAULT_SUBJECT_COLOR,
        semester: subjectToEdit?.semester || "",
    });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState("");

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        if (!form.name.trim()) return;
        setIsSubmitting(true);
        setError("");
        try {
            let saved: Subject;
            if (subjectToEdit) {
                saved = await updateSubject(subjectToEdit.id, {
                    name: form.name.trim(),
                    description: form.description?.trim() || undefined,
                    colorHex: form.colorHex,
                    semester: form.semester?.trim() || undefined,
                    archived: false,
                });
            } else {
                saved = await createSubject({
                    name: form.name.trim(),
                    description: form.description?.trim() || undefined,
                    colorHex: form.colorHex,
                    semester: form.semester?.trim() || undefined,
                });
            }
            onSuccess(saved, !!subjectToEdit);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : (subjectToEdit ? "Failed to update subject." : "Failed to create subject."));
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <BottomSheet open={true} onClose={onClose} title={subjectToEdit ? "Edit subject" : "New subject"}>
            <div className="px-5 py-2">
                <p className="text-sm text-ink-secondary">
                    Organize your lecture photos and study documents by subject.
                </p>

                {error && (
                    <div className="mt-4 rounded-lg border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger-ink">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="mt-5 space-y-4 pb-4">
                    <div>
                        <label htmlFor="subject-name-input" className="block text-sm font-medium text-ink-secondary">
                            Subject name *
                        </label>
                        <Input
                            id="subject-name-input"
                            required
                            value={form.name}
                            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                            placeholder="e.g. Calculus 1"
                            className="mt-1.5 h-11"
                        />
                    </div>

                    <div>
                        <label htmlFor="subject-description-input" className="block text-sm font-medium text-ink-secondary">
                            Description
                        </label>
                        <Textarea
                            id="subject-description-input"
                            value={form.description}
                            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                            rows={2}
                            placeholder="Optional notes…"
                            className="mt-1.5 resize-none py-2.5"
                        />
                    </div>

                    <div>
                        <label htmlFor="subject-semester-input" className="block text-sm font-medium text-ink-secondary">
                            Semester
                        </label>
                        <Input
                            id="subject-semester-input"
                            value={form.semester}
                            onChange={(e) => setForm((f) => ({ ...f, semester: e.target.value }))}
                            placeholder="e.g. 2025-1"
                            className="mt-1.5 h-11"
                        />
                    </div>

                    <div className="pt-2">
                        <Button
                            type="submit"
                            size="lg"
                            loading={isSubmitting}
                            disabled={!form.name.trim()}
                            className="h-11 w-full text-[15px] font-semibold"
                        >
                            {isSubmitting ? "Saving…" : (subjectToEdit ? "Save changes" : "Create subject")}
                        </Button>
                    </div>
                </form>
            </div>
        </BottomSheet>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function SubjectsPage() {
    const router = useRouter();
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [unassignedMedia, setUnassignedMedia] = useState<MediaItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [showSubjectModal, setShowSubjectModal] = useState(false);
    const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
    const [openMenuId, setOpenMenuId] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        async function load() {
            try {
                const [data, unassigned] = await Promise.all([
                    getSubjects(),
                    getUnassignedMedia().catch(() => [] as MediaItem[]),
                ]);
                if (active) {
                    setSubjects((prev) => {
                        const fetched = data.filter((s) => !s.archived);
                        const fetchedIds = new Set(fetched.map((s) => s.id));
                        const newlyCreated = prev.filter((p) => !fetchedIds.has(p.id));
                        return [...newlyCreated, ...fetched];
                    });
                    setUnassignedMedia(unassigned);
                }
            } catch {
                // redirect if unauthenticated
            } finally {
                if (active) {
                    setIsLoading(false);
                }
            }
        }
        load();
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        function handleClickOutside() {
            setOpenMenuId(null);
        }
        if (openMenuId) {
            document.addEventListener("click", handleClickOutside);
            return () => document.removeEventListener("click", handleClickOutside);
        }
    }, [openMenuId]);

    const filteredSubjects = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return subjects;
        return subjects.filter((s) =>
            s.name.toLowerCase().includes(q)
            || (s.description?.toLowerCase().includes(q) ?? false)
            || (s.semester?.toLowerCase().includes(q) ?? false),
        );
    }, [subjects, searchQuery]);

    async function handleDelete(subjectId: string, subjectName: string) {
        if (!confirm(`Are you sure you want to delete "${subjectName}"?`)) return;
        try {
            await deleteSubject(subjectId);
            setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
        } catch (err) {
            alert(err instanceof Error ? err.message : "Failed to delete subject.");
        }
        setOpenMenuId(null);
    }

    return (
        <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-ink">Subjects</h1>
                    <p className="mt-1 text-sm text-ink-secondary">
                        Organize lecture photos, slides, and study spaces
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Link
                        href="/dashboard/unsorted"
                        aria-label={unassignedMedia.length > 0 ? `Unsorted (${unassignedMedia.length})` : "Unsorted"}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                        <Inbox className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                        <span>Unsorted</span>
                        {unassignedMedia.length > 0 && (
                            <Badge variant="primary" className="font-mono tabular-nums">
                                {unassignedMedia.length}
                            </Badge>
                        )}
                    </Link>
                    <Button
                        onClick={() => { setEditingSubject(null); setShowSubjectModal(true); }}
                        aria-label="New subject"
                        className="h-9 w-9 shrink-0 rounded-full p-0 md:w-auto md:rounded-lg md:px-4"
                    >
                        <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span className="hidden md:inline">New subject</span>
                    </Button>
                </div>
            </div>

            {/* Unsorted inbox banner */}
            {!isLoading && unassignedMedia.length > 0 && (
                <Link
                    href="/dashboard/unsorted"
                    className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-soft/60 px-4 py-3 transition-colors duration-150 hover:border-primary/40 hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-surface text-primary">
                            <Inbox className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-ink">Unsorted</span>
                                <Badge variant="primary" className="font-mono tabular-nums">
                                    {unassignedMedia.length}
                                </Badge>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-ink-secondary">
                                {unassignedMedia.some((m) => m.classificationStatus === "pending")
                                    ? "AI is sorting items in the background — or assign manually."
                                    : "Items waiting for a subject assignment."}
                            </p>
                        </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-primary/20 bg-surface px-2.5 py-1.5 text-xs font-semibold text-primary">
                        <span>Review</span>
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                </Link>
            )}

            {/* Search toolbar */}
            {!isLoading && subjects.length > 0 && (
                <div className="mt-5 flex items-center justify-between gap-4">
                    <div className="relative w-full max-w-md">
                        <Search
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <Input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search subjects by name or semester…"
                            aria-label="Search subjects"
                            className="bg-surface pl-9 pr-9 [&::-webkit-search-cancel-button]:appearance-none"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery("")}
                                aria-label="Clear search"
                                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                            >
                                <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                            </button>
                        )}
                    </div>
                    <span className="hidden shrink-0 font-mono text-xs tabular-nums text-ink-muted sm:inline">
                        {searchQuery.trim()
                            ? `${filteredSubjects.length} / ${subjects.length} shown`
                            : `${subjects.length} ${subjects.length === 1 ? "subject" : "subjects"}`}
                    </span>
                </div>
            )}

            {/* Loading state */}
            {isLoading ? (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[...Array(6)].map((_, i) => (
                        <div key={i} className="h-[156px] animate-pulse rounded-xl border border-border bg-surface-subtle" />
                    ))}
                </div>
            ) : filteredSubjects.length > 0 ? (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredSubjects.map((subject) => {
                        return (
                            <Card
                                key={subject.id}
                                className={`relative flex h-full flex-col p-5 transition-colors duration-150 hover:border-border-strong focus-within:border-primary/50 ${
                                    openMenuId === subject.id ? "z-30" : "z-0"
                                }`}
                            >
                                {/* Three-dot menu */}
                                <div className="absolute right-3 top-3.5 z-30">
                                    <button
                                        type="button"
                                        aria-label="Subject options"
                                        aria-expanded={openMenuId === subject.id}
                                        aria-haspopup="menu"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(openMenuId === subject.id ? null : subject.id);
                                        }}
                                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                    >
                                        <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                    {openMenuId === subject.id && (
                                        <div
                                            role="menu"
                                            onClick={(e) => e.stopPropagation()}
                                            className="absolute right-0 top-9 z-30 w-40 rounded-xl border border-border bg-surface py-1 shadow-md"
                                        >
                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setOpenMenuId(null);
                                                    setEditingSubject(subject);
                                                    setShowSubjectModal(true);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:bg-surface-hover focus-visible:outline-none cursor-pointer"
                                            >
                                                <Pencil className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDelete(subject.id, subject.name);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft focus-visible:bg-danger-soft focus-visible:outline-none cursor-pointer"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                                Delete
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {/* Card body */}
                                <button
                                    type="button"
                                    className="flex flex-1 flex-col items-stretch justify-start gap-2 rounded-lg pr-8 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                    onClick={() => router.push(`/dashboard/subjects/${subject.id}`)}
                                >
                                    <div className="flex min-w-0 items-center gap-2">
                                        <Folder
                                            className="h-4 w-4 shrink-0 text-ink-muted"
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                        <h3 className="truncate text-[15px] font-semibold text-ink">
                                            {subject.name}
                                        </h3>
                                    </div>
                                    {subject.description ? (
                                        <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                                            {subject.description}
                                        </p>
                                    ) : (
                                        <p className="text-xs text-ink-muted">No description</p>
                                    )}
                                </button>

                                {/* Footer */}
                                <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                                    {subject.semester ? (
                                        <Badge variant="neutral" className="text-[11px]">
                                            {subject.semester}
                                        </Badge>
                                    ) : (
                                        <span className="text-xs text-ink-muted">—</span>
                                    )}
                                    <span className="ml-auto font-mono text-xs tabular-nums text-ink-muted">
                                        {relativeTime(subject.updatedAt)}
                                    </span>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            ) : subjects.length > 0 ? (
                <div className="mt-10 flex flex-col items-center justify-center rounded-xl border border-border bg-surface px-6 py-12 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-subtle text-ink-muted">
                        <Search className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h3 className="mt-3 text-base font-semibold text-ink">No matching subjects</h3>
                    <p className="mt-1 text-sm text-ink-secondary">
                        No subjects matched &ldquo;{searchQuery.trim()}&rdquo;.
                    </p>
                    <Button
                        variant="outline"
                        size="sm"
                        className="mt-4"
                        onClick={() => setSearchQuery("")}
                    >
                        Clear search
                    </Button>
                </div>
            ) : (
                <div className="mt-10 flex flex-col items-center justify-center rounded-xl border border-border bg-surface px-6 py-14 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                        <FolderOpen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-ink">No subjects yet</h3>
                    <p className="mt-1 max-w-sm text-sm text-ink-secondary">
                        Create your first subject to start organizing your lecture photos and notes.
                    </p>
                    <Button
                        onClick={() => { setEditingSubject(null); setShowSubjectModal(true); }}
                        className="mt-5"
                    >
                        <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        Create subject
                    </Button>
                </div>
            )}

            {/* Subject Modal */}
            {showSubjectModal && (
                <SubjectModal
                    key={editingSubject ? editingSubject.id : "new"}
                    subjectToEdit={editingSubject}
                    onClose={() => {
                        setShowSubjectModal(false);
                        setEditingSubject(null);
                    }}
                    onSuccess={(subject, isEdit) => {
                        if (isEdit) {
                            setSubjects((prev) => prev.map((s) => (s.id === subject.id ? subject : s)));
                        } else {
                            setSubjects((prev) => [subject, ...prev]);
                        }
                    }}
                />
            )}
        </div>
    );
}
