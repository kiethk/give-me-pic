"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    ArrowRight,
    FolderOpen,
    Inbox,
    MoreHorizontal,
    Pencil,
    Plus,
    Search,
    Trash2,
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

// ── Subject colour options ────────────────────────────────────────────────────
const SUBJECT_COLORS = [
    "#0050cb", "#0891b2", "#059669", "#7c3aed",
    "#db2777", "#ea580c", "#ca8a04", "#374151",
];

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
        colorHex: subjectToEdit?.colorHex || SUBJECT_COLORS[0],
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
                <p className="text-sm text-ink-muted">Organise your lecture photos by subject.</p>

                {error && (
                    <div className="mt-4 rounded-lg bg-danger-soft px-4 py-2.5 text-sm text-danger-ink">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="mt-5 space-y-4 pb-4">
                    <div>
                        <label className="block text-sm font-medium text-ink-secondary">Subject name *</label>
                        <Input
                            required
                            value={form.name}
                            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                            placeholder="e.g. Calculus 1"
                            className="mt-1.5 h-11"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-ink-secondary">Description</label>
                        <Textarea
                            value={form.description}
                            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                            rows={2}
                            placeholder="Optional notes…"
                            className="mt-1.5 resize-none py-2.5"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-ink-secondary">Semester</label>
                        <Input
                            value={form.semester}
                            onChange={(e) => setForm((f) => ({ ...f, semester: e.target.value }))}
                            placeholder="e.g. 2025-1"
                            className="mt-1.5 h-11"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-ink-secondary">Colour</label>
                        <div className="mt-2 flex flex-wrap gap-3">
                            {SUBJECT_COLORS.map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    aria-label={`Select color ${c}`}
                                    onClick={() => setForm((f) => ({ ...f, colorHex: c }))}
                                    className={`h-8 w-8 rounded-full cursor-pointer transition-transform hover:scale-110 active:scale-95 ${
                                        form.colorHex === c ? "ring-2 ring-primary ring-offset-2 scale-110" : ""
                                    }`}
                                    style={{ backgroundColor: c }}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="pt-3">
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
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-ink md:text-3xl">Subjects</h1>
                    <p className="mt-1 text-sm text-ink-secondary">
                        Organize lecture photos and study spaces
                    </p>
                </div>
                <Button
                    onClick={() => { setEditingSubject(null); setShowSubjectModal(true); }}
                    aria-label="New subject"
                    className="h-10 w-10 rounded-full p-0 md:h-9 md:w-auto md:rounded-lg md:px-4 shrink-0"
                >
                    <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="hidden md:inline">New subject</span>
                </Button>
            </div>

            {/* Unsorted photos banner */}
            {!isLoading && unassignedMedia.length > 0 && (
                <Link
                    href="/dashboard/unsorted"
                    className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-soft/60 px-4 py-3.5 transition-colors hover:bg-primary-soft"
                >
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-primary border border-primary/20">
                            <Inbox className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-ink">Unsorted photos</span>
                                <Badge variant="primary" className="font-mono tabular-nums">
                                    {unassignedMedia.length}
                                </Badge>
                            </div>
                            <p className="mt-0.5 text-xs text-ink-secondary">
                                {unassignedMedia.some((m) => m.classificationStatus === "pending")
                                    ? "AI is sorting some slides in the background — or assign them manually anytime."
                                    : "Photos that need a subject assigned."}
                            </p>
                        </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
                        <span>Review</span>
                        <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                </Link>
            )}

            {/* Search toolbar */}
            {!isLoading && subjects.length > 0 && (
                <div className="mt-5 relative max-w-md">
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
                        className="pl-9 bg-surface"
                    />
                </div>
            )}

            {/* Loading state */}
            {isLoading ? (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[...Array(6)].map((_, i) => (
                        <div key={i} className="h-36 animate-pulse rounded-xl border border-border bg-surface-tint/60" />
                    ))}
                </div>
            ) : filteredSubjects.length > 0 ? (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredSubjects.map((subject) => {
                        const accentColor = subject.colorHex || SUBJECT_COLORS[0];
                        return (
                            <Card
                                key={subject.id}
                                className={`relative flex flex-col p-5 pt-6 transition-colors hover:border-border-strong ${
                                    openMenuId === subject.id ? "z-30" : "z-0"
                                }`}
                            >
                                {/* Top 3px color accent bar */}
                                <div
                                    className="pointer-events-none absolute inset-x-0 top-0 h-[3px] rounded-t-xl"
                                    style={{ backgroundColor: accentColor }}
                                    aria-hidden="true"
                                />

                                {/* Three-dot menu */}
                                <div className="absolute right-3 top-3.5 z-30">
                                    <button
                                        type="button"
                                        aria-label="Subject options"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(openMenuId === subject.id ? null : subject.id);
                                        }}
                                        className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
                                    >
                                        <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                    {openMenuId === subject.id && (
                                        <div
                                            onClick={(e) => e.stopPropagation()}
                                            className="absolute right-0 top-8 z-30 w-40 rounded-xl border border-border bg-surface py-1 shadow-md"
                                        >
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setOpenMenuId(null);
                                                    setEditingSubject(subject);
                                                    setShowSubjectModal(true);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
                                            >
                                                <Pencil className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDelete(subject.id, subject.name);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft cursor-pointer"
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
                                    className="flex flex-col gap-2 text-left pr-8 cursor-pointer"
                                    onClick={() => router.push(`/dashboard/subjects/${subject.id}`)}
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span
                                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                                            style={{ backgroundColor: accentColor }}
                                            aria-hidden="true"
                                        />
                                        <h3 className="truncate text-[15px] font-semibold text-ink">
                                            {subject.name}
                                        </h3>
                                    </div>
                                    {subject.description ? (
                                        <p className="line-clamp-2 text-xs leading-relaxed text-ink-muted">
                                            {subject.description}
                                        </p>
                                    ) : (
                                        <p className="text-xs text-ink-muted/70">No description</p>
                                    )}
                                </button>

                                {/* Footer */}
                                <div className="mt-4 pt-3 flex items-center justify-between gap-2 border-t border-border">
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
                <div className="mt-14 flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 px-6 text-center">
                    <Search className="h-8 w-8 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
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
                <div className="mt-16 flex flex-col items-center justify-center text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-primary-soft text-primary">
                        <FolderOpen className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 text-lg font-semibold text-ink">No subjects yet</h3>
                    <p className="mt-1 text-sm text-ink-secondary">
                        Create your first subject to start organising your notes.
                    </p>
                    <Button
                        onClick={() => { setEditingSubject(null); setShowSubjectModal(true); }}
                        className="mt-5"
                    >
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
