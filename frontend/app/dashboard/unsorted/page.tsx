"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
    CheckCircle2,
    ChevronDown,
    ChevronLeft,
    FileText,
    Inbox,
    Loader2,
    Plus,
    Presentation,
    Trash2,
    Upload,
} from "lucide-react";
import {
    createSubject,
    deleteMedia,
    getMediaFileUrl,
    getSubjects,
    getUnassignedMedia,
    inferSourceType,
    MediaItem,
    Subject,
    updateMediaSubject,
} from "@/lib/api-client";
import { DocumentDetailModal } from "@/components/DocumentDetailModal";
import { PdfThumbnail } from "@/components/preview/PdfThumbnail";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";

export default function UnsortedMediaPage() {
    const [items, setItems] = useState<MediaItem[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
    const [newSubjectName, setNewSubjectName] = useState("");
    const [isCreatingSubject, setIsCreatingSubject] = useState(false);
    const [previewMedia, setPreviewMedia] = useState<MediaItem | null>(null);

    const load = useCallback(async () => {
        try {
            const [mediaList, subjectList] = await Promise.all([
                getUnassignedMedia(),
                getSubjects(),
            ]);
            setItems(mediaList);
            setSubjects(subjectList.filter((s) => !s.archived));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    // Auto-poll while any photo is still being AI-sorted in background
    useEffect(() => {
        const hasPending = items.some((m) => m.classificationStatus === "pending");
        if (!hasPending) return;
        const timer = setInterval(() => {
            void load();
        }, 3500);
        return () => clearInterval(timer);
    }, [items, load]);

    async function handleAssign(mediaId: string, subjectId: string) {
        if (!subjectId) return;
        setBusyIds((p) => ({ ...p, [mediaId]: true }));
        try {
            await updateMediaSubject(mediaId, subjectId);
            setItems((prev) => prev.filter((m) => m.id !== mediaId));
        } catch (err) {
            alert(err instanceof Error ? err.message : "Could not assign subject.");
        } finally {
            setBusyIds((p) => ({ ...p, [mediaId]: false }));
        }
    }

    async function handleDelete(mediaId: string) {
        if (!confirm("Delete this photo permanently?")) return;
        setBusyIds((p) => ({ ...p, [mediaId]: true }));
        try {
            await deleteMedia(mediaId);
            setItems((prev) => prev.filter((m) => m.id !== mediaId));
        } catch (err) {
            alert(err instanceof Error ? err.message : "Could not delete photo.");
        } finally {
            setBusyIds((p) => ({ ...p, [mediaId]: false }));
        }
    }

    async function handleQuickCreateSubject(e: React.FormEvent) {
        e.preventDefault();
        const trimmed = newSubjectName.trim();
        if (!trimmed) return;
        setIsCreatingSubject(true);
        try {
            const created = await createSubject({ name: trimmed });
            setSubjects((prev) => [created, ...prev]);
            setNewSubjectName("");
        } catch (err) {
            alert(err instanceof Error ? err.message : "Could not create subject.");
        } finally {
            setIsCreatingSubject(false);
        }
    }

    return (
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <Link
                        href="/dashboard"
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink"
                    >
                        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        Back to Subjects
                    </Link>
                    <div className="mt-2 flex items-center gap-2.5">
                        <h1 className="text-2xl font-bold tracking-tight text-ink md:text-3xl">
                            Unsorted photos
                        </h1>
                        <Badge variant="primary" className="font-mono tabular-nums">
                            {items.length}
                        </Badge>
                    </div>
                    <p className="mt-1 text-sm text-ink-secondary">
                        Photos waiting for background AI sorting or needing a quick manual subject pick.
                    </p>
                </div>

                <Link href="/dashboard/upload">
                    <Button variant="primary" size="md" className="min-h-[44px]">
                        <Upload className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        Quick Capture
                    </Button>
                </Link>
            </div>

            {/* Quick create subject inline bar */}
            <form
                onSubmit={handleQuickCreateSubject}
                className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:max-w-md"
            >
                <Input
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    placeholder="Quick-create a new subject…"
                    className="h-11 bg-surface"
                />
                <Button
                    type="submit"
                    variant="secondary"
                    size="md"
                    loading={isCreatingSubject}
                    disabled={!newSubjectName.trim() || isCreatingSubject}
                    className="h-11 shrink-0"
                >
                    <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    Add subject
                </Button>
            </form>

            {isLoading ? (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[...Array(3)].map((_, i) => (
                        <div
                            key={i}
                            className="h-64 animate-pulse rounded-xl border border-border bg-surface-tint/60"
                        />
                    ))}
                </div>
            ) : items.length === 0 ? (
                <Card className="mt-8 flex flex-col items-center p-10 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-success-soft text-success">
                        <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-ink">All caught up!</h2>
                    <p className="mt-1 max-w-sm text-sm text-ink-secondary">
                        Every uploaded photo is already organized into a subject.
                    </p>
                    <Link href="/dashboard/upload" className="mt-5">
                        <Button variant="primary">Capture new slides</Button>
                    </Link>
                </Card>
            ) : (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((item) => {
                        const isSorting = item.classificationStatus === "pending";
                        const isBusy = !!busyIds[item.id];
                        const sourceType = item.sourceType ?? inferSourceType(item.fileName, item.contentType);
                        const isDocument = sourceType !== "image";
                        const DocIcon = sourceType === "pptx" ? Presentation : FileText;
                        const totalPages = item.totalPageCount ?? 1;
                        const processedPages = item.processedPageCount ?? totalPages;

                        return (
                            <Card key={item.id} className="overflow-hidden flex flex-col">
                                <button
                                    type="button"
                                    onClick={() => setPreviewMedia(item)}
                                    className="relative aspect-[4/3] w-full bg-surface-subtle text-left cursor-pointer"
                                >
                                    {sourceType === "pdf" ? (
                                        <div className="relative h-full w-full">
                                            <PdfThumbnail
                                                cacheKey={item.id}
                                                src={getMediaFileUrl(item.id, item.fileUrl, false)}
                                            />
                                            <span className="absolute bottom-2 right-2 rounded-md bg-ink/80 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-white">
                                                {item.truncated
                                                    ? `${processedPages}/${totalPages} pages`
                                                    : `${totalPages} ${totalPages === 1 ? "page" : "pages"}`}
                                            </span>
                                        </div>
                                    ) : isDocument ? (
                                        <div className="flex h-full w-full flex-col items-center justify-center bg-surface-subtle/60 p-4 text-center">
                                            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
                                                <DocIcon className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                                            </div>
                                            <span className="mt-2 font-mono text-xs tabular-nums text-ink-secondary">
                                                {item.truncated
                                                    ? `${processedPages}/${totalPages} pages`
                                                    : `${totalPages} ${totalPages === 1 ? "page" : "pages"}`}
                                            </span>
                                        </div>
                                    ) : (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                            src={item.url}
                                            alt={item.caption || item.fileName}
                                            className="h-full w-full object-cover"
                                        />
                                    )}
                                    <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
                                        {isDocument && (
                                            <Badge variant="primary" className="uppercase shadow-sm">
                                                {sourceType}
                                            </Badge>
                                        )}
                                        {isSorting ? (
                                            <Badge variant="warning" dot className="shadow-sm backdrop-blur-md">
                                                AI sorting…
                                            </Badge>
                                        ) : (
                                            <Badge variant="neutral" className="shadow-sm backdrop-blur-md">
                                                <Inbox className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                                Needs subject
                                            </Badge>
                                        )}
                                    </div>
                                </button>

                                {isDocument && item.truncated && (
                                    <div className="border-t border-warning/30 bg-warning-soft px-3.5 py-2 text-xs text-warning">
                                        <span>
                                            Indexed{" "}
                                            <span className="font-mono tabular-nums font-semibold">
                                                {processedPages}/{totalPages}
                                            </span>{" "}
                                            pages —{" "}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                window.dispatchEvent(
                                                    new CustomEvent("open-upgrade-modal", {
                                                        detail: {
                                                            quotaType: "documents",
                                                            message: `Indexed ${processedPages}/${totalPages} pages. Upgrade to Pro to index the rest.`,
                                                        },
                                                    }),
                                                )
                                            }
                                            className="font-semibold underline hover:text-ink cursor-pointer"
                                        >
                                            Upgrade to Pro to index the rest
                                        </button>
                                    </div>
                                )}

                                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-ink">
                                            {item.caption?.trim() || item.fileName}
                                        </p>
                                        <p className="mt-0.5 text-xs text-ink-muted">
                                            {isSorting
                                                ? "Reading text in background…"
                                                : item.ocrError
                                                ? "Could not read text — pick a subject below"
                                                : `Pick a subject to file this ${isDocument ? "document" : "photo"}`}
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <div className="relative flex-1">
                                            <Select
                                                aria-label={`Move ${item.fileName} to subject`}
                                                disabled={isBusy || subjects.length === 0}
                                                defaultValue=""
                                                onChange={(e) => void handleAssign(item.id, e.target.value)}
                                                className="h-11 appearance-none bg-surface pr-8 text-xs"
                                            >
                                                <option value="" disabled>
                                                    {subjects.length === 0
                                                        ? "Create a subject above first"
                                                        : "Assign to subject…"}
                                                </option>
                                                {subjects.map((s) => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.name}
                                                    </option>
                                                ))}
                                            </Select>
                                            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-ink-muted">
                                                {isBusy ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                                ) : (
                                                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                                )}
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => void handleDelete(item.id)}
                                            aria-label={isDocument ? "Delete document" : "Delete photo"}
                                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-danger transition-colors hover:bg-danger-soft disabled:opacity-50 cursor-pointer"
                                        >
                                            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}

            <DocumentDetailModal
                media={previewMedia}
                onClose={() => setPreviewMedia(null)}
            />
        </div>
    );
}
