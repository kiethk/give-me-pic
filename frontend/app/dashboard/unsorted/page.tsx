"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
    CheckCircle2,
    ChevronDown,
    ChevronLeft,
    FileText,
    Loader2,
    Plus,
    Presentation,
    RotateCw,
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
    MediaSourceType,
    retryProcessing,
    Subject,
    updateMediaSubject,
} from "@/lib/api-client";
import { DocumentDetailModal } from "@/components/DocumentDetailModal";
import { useI18n } from "@/components/I18nProvider";
import { PdfThumbnail } from "@/components/preview/PdfThumbnail";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import type { TranslateFn } from "@/lib/i18n";

type UnsortedTypeFilter = "all" | "photos" | "docs";

function getFriendlyMediaTitle(
    item: MediaItem,
    sourceType: MediaSourceType,
    t: TranslateFn,
): string {
    const trimmed = item.caption?.trim();
    if (trimmed) return trimmed;
    if (sourceType === "image") return t("media.lecturePhoto");
    return item.fileName;
}

export default function UnsortedMediaPage() {
    const { t } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);
    const [items, setItems] = useState<MediaItem[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [typeFilter, setTypeFilter] = useState<UnsortedTypeFilter>("all");
    const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
    const [isRetrying, setIsRetrying] = useState<Record<string, boolean>>({});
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

    // Auto-poll while any item is still being AI-sorted, OCR'd, or indexed in background
    useEffect(() => {
        const hasPending = items.some(
            (m) =>
                m.classificationStatus === "pending" ||
                m.ocrStatus === "pending" ||
                m.ocrStatus === "processing" ||
                m.embeddingStatus === "pending" ||
                m.embeddingStatus === "processing",
        );
        if (!hasPending) return;
        const timer = setInterval(() => {
            void load();
        }, 3500);
        return () => clearInterval(timer);
    }, [items, load]);

    async function handleRetry(mediaId: string) {
        setIsRetrying((p) => ({ ...p, [mediaId]: true }));
        try {
            await retryProcessing(mediaId);
            const resetPatch = {
                ocrStatus: "pending" as const,
                ocrError: null,
                ocrWarning: null,
                embeddingStatus: "pending" as const,
                embeddingError: null,
            };
            setItems((prev) =>
                prev.map((m) => (m.id === mediaId ? { ...m, ...resetPatch } : m)),
            );
            setPreviewMedia((prev) =>
                prev && prev.id === mediaId ? { ...prev, ...resetPatch } : prev,
            );
        } catch (err) {
            alert(err instanceof Error ? err.message : tRef.current("media.processingFailed"));
        } finally {
            setIsRetrying((p) => ({ ...p, [mediaId]: false }));
        }
    }

    async function handleAssign(mediaId: string, subjectId: string) {
        if (!subjectId) return;
        setBusyIds((p) => ({ ...p, [mediaId]: true }));
        try {
            await updateMediaSubject(mediaId, subjectId);
            setItems((prev) => prev.filter((m) => m.id !== mediaId));
            window.dispatchEvent(new Event("media-updated"));
        } catch (err) {
            alert(err instanceof Error ? err.message : tRef.current("subjects.couldNotAssignSubject"));
        } finally {
            setBusyIds((p) => ({ ...p, [mediaId]: false }));
        }
    }

    async function handleDelete(mediaId: string, isDocument = false) {
        if (
            !confirm(
                isDocument
                    ? tRef.current("media.deleteDocConfirmPermanent")
                    : tRef.current("media.deletePhotoConfirmPermanent"),
            )
        ) {
            return;
        }
        setBusyIds((p) => ({ ...p, [mediaId]: true }));
        try {
            await deleteMedia(mediaId);
            setItems((prev) => prev.filter((m) => m.id !== mediaId));
            window.dispatchEvent(new Event("media-updated"));
        } catch (err) {
            alert(
                err instanceof Error
                    ? err.message
                    : isDocument
                    ? tRef.current("media.deleteDocFailed")
                    : tRef.current("media.deletePhotoFailed"),
            );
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
            alert(err instanceof Error ? err.message : tRef.current("subjects.createFailed"));
        } finally {
            setIsCreatingSubject(false);
        }
    }

    const photoCount = items.filter(
        (m) => (m.sourceType ?? inferSourceType(m.fileName, m.contentType)) === "image",
    ).length;
    const docCount = items.length - photoCount;
    const hasBothTypes = photoCount > 0 && docCount > 0;
    const filteredItems = items.filter((m) => {
        if (typeFilter === "all" || !hasBothTypes) return true;
        const isImg = (m.sourceType ?? inferSourceType(m.fileName, m.contentType)) === "image";
        return typeFilter === "photos" ? isImg : !isImg;
    });

    return (
        <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
            <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 rounded-md text-xs font-medium text-ink-secondary transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {t("nav.subjects")}
            </Link>

            <div className="mt-2 flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl font-bold tracking-tight text-ink">
                            {t("subjects.unsortedTitle")}
                        </h1>
                        <Badge variant="primary" className="font-mono tabular-nums">
                            {items.length}
                        </Badge>
                    </div>
                    <p className="mt-1 text-sm text-ink-secondary">
                        {t("subjects.unsortedPageSubtitle")}
                    </p>
                </div>

                <Link
                    href="/dashboard/upload"
                    aria-label={t("nav.upload")}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-full bg-primary text-sm font-medium text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 md:w-auto md:rounded-lg md:px-4"
                >
                    <Upload className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="hidden md:inline">{t("nav.upload")}</span>
                </Link>
            </div>

            {/* Quick create subject inline bar */}
            <form
                onSubmit={handleQuickCreateSubject}
                className="mt-5 flex flex-col gap-2 sm:max-w-md sm:flex-row sm:items-center"
            >
                <Input
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    placeholder={t("subjects.quickCreatePlaceholder")}
                    aria-label={t("subjects.newSubjectNameAria")}
                    className="h-11 bg-surface sm:h-10"
                />
                <Button
                    type="submit"
                    variant="secondary"
                    size="md"
                    loading={isCreatingSubject}
                    disabled={!newSubjectName.trim() || isCreatingSubject}
                    className="h-11 shrink-0 sm:h-10"
                >
                    <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    {t("subjects.addSubject")}
                </Button>
            </form>

            {/* Type filter chips (only when both photos and docs are present) */}
            {!isLoading && hasBothTypes && (
                <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                    <button
                        type="button"
                        onClick={() => setTypeFilter("all")}
                        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            typeFilter === "all"
                                ? "bg-primary text-white"
                                : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                        }`}
                    >
                        {t("media.filterAll")} (<span className="font-mono tabular-nums">{items.length}</span>)
                    </button>
                    <button
                        type="button"
                        onClick={() => setTypeFilter("photos")}
                        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            typeFilter === "photos"
                                ? "border border-primary bg-primary-soft text-primary"
                                : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                        }`}
                    >
                        {t("media.filterPhotos")} (<span className="font-mono tabular-nums">{photoCount}</span>)
                    </button>
                    <button
                        type="button"
                        onClick={() => setTypeFilter("docs")}
                        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                            typeFilter === "docs"
                                ? "border border-primary bg-primary-soft text-primary"
                                : "border border-border bg-surface text-ink-secondary hover:border-border-strong hover:bg-surface-hover"
                        }`}
                    >
                        {t("media.docsFilterShort")} (<span className="font-mono tabular-nums">{docCount}</span>)
                    </button>
                </div>
            )}

            {isLoading ? (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[...Array(3)].map((_, i) => (
                        <div key={i} className="overflow-hidden rounded-xl border border-border bg-surface">
                            <div className="aspect-[4/3] w-full animate-pulse bg-surface-subtle" />
                            <div className="space-y-3 p-4">
                                <div className="space-y-1.5">
                                    <div className="h-4 w-2/3 animate-pulse rounded bg-surface-subtle" />
                                    <div className="h-3 w-1/2 animate-pulse rounded bg-surface-subtle" />
                                </div>
                                <div className="h-11 w-full animate-pulse rounded-lg bg-surface-subtle" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : items.length === 0 ? (
                <Card className="mt-8 flex flex-col items-center px-6 py-12 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-success/20 bg-success-soft text-success">
                        <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-ink">{t("subjects.unsortedCaughtUpTitle")}</h2>
                    <p className="mt-1 max-w-sm text-sm text-ink-secondary">
                        {t("subjects.unsortedCaughtUpBody")}
                    </p>
                    <Link href="/dashboard/upload" className="mt-5">
                        <Button variant="primary">{t("subjects.captureNewSlides")}</Button>
                    </Link>
                </Card>
            ) : (
                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredItems.map((item) => {
                        const isSorting = item.classificationStatus === "pending";
                        const isBusy = !!busyIds[item.id];
                        const sourceType = item.sourceType ?? inferSourceType(item.fileName, item.contentType);
                        const isDocument = sourceType !== "image";
                        const DocIcon = sourceType === "pptx" ? Presentation : FileText;
                        const totalPages = item.totalPageCount ?? 1;
                        const processedPages = item.processedPageCount ?? totalPages;
                        const friendlyTitle = getFriendlyMediaTitle(item, sourceType, t);

                        return (
                            <Card
                                key={item.id}
                                className="flex flex-col overflow-hidden transition-colors duration-150 hover:border-border-strong focus-within:border-primary/50"
                            >
                                <button
                                    type="button"
                                    onClick={() => setPreviewMedia(item)}
                                    className="relative aspect-[4/3] w-full border-b border-border bg-surface-subtle text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    {sourceType === "pdf" ? (
                                        <div className="relative h-full w-full">
                                            <PdfThumbnail
                                                cacheKey={item.id}
                                                src={getMediaFileUrl(item.id, item.fileUrl, false)}
                                            />
                                            <span className="absolute bottom-2 right-2 rounded-md bg-ink/85 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-white">
                                                {item.truncated
                                                    ? t("media.pagesProgress", {
                                                          processed: processedPages,
                                                          total: totalPages,
                                                      })
                                                    : t("media.pageCount", { count: totalPages })}
                                            </span>
                                        </div>
                                    ) : isDocument ? (
                                        <div className="flex h-full w-full flex-col items-center justify-center bg-surface-subtle/70 p-4 text-center">
                                            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                                                <DocIcon className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                                            </div>
                                            <span className="mt-2 font-mono text-xs tabular-nums text-ink-secondary">
                                                {item.truncated
                                                    ? t("media.pagesProgress", {
                                                          processed: processedPages,
                                                          total: totalPages,
                                                      })
                                                    : t("media.pageCount", { count: totalPages })}
                                            </span>
                                        </div>
                                    ) : (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                            src={item.url}
                                            alt={friendlyTitle}
                                            className="h-full w-full object-cover"
                                        />
                                    )}

                                    {(isDocument || isSorting) && (
                                        <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
                                            {isDocument && (
                                                <Badge variant="primary" className="border border-primary/20 uppercase">
                                                    {sourceType}
                                                </Badge>
                                            )}
                                            {isSorting && (
                                                <Badge variant="warning" className="border border-border/60">
                                                    {t("subjects.aiSortingBadge")}
                                                </Badge>
                                            )}
                                        </div>
                                    )}
                                </button>

                                {isDocument && item.truncated && (
                                    <div className="border-b border-warning/30 bg-warning-soft px-3.5 py-2 text-xs leading-snug text-warning">
                                        <span>
                                            {t("media.indexedPagesPrefix", {
                                                processed: processedPages,
                                                total: totalPages,
                                            })}{" "}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                window.dispatchEvent(
                                                    new CustomEvent("open-upgrade-modal", {
                                                        detail: {
                                                            quotaType: "documents",
                                                            message: t("media.indexedPagesUpgradeMessage", {
                                                                processed: processedPages,
                                                                total: totalPages,
                                                            }),
                                                        },
                                                    }),
                                                )
                                            }
                                            className="font-semibold underline hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded cursor-pointer"
                                        >
                                            {t("media.indexedPagesUpgradeCta")}
                                        </button>
                                    </div>
                                )}

                                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                                    <div className="min-w-0">
                                        {(() => {
                                            const visibleTitle = isDocument
                                                ? (item.caption?.trim() || item.fileName)
                                                : (item.caption?.trim() || null);
                                            return (
                                                <>
                                                    {visibleTitle && (
                                                        <p className="truncate text-sm font-semibold text-ink">
                                                            {visibleTitle}
                                                        </p>
                                                    )}
                                                    <p className={`${visibleTitle ? "mt-0.5 " : ""}text-xs text-ink-muted`}>
                                                        {isSorting
                                                            ? t("subjects.aiSortingHint")
                                                            : item.ocrError
                                                            ? t("subjects.ocrErrorPickSubject")
                                                            : isDocument
                                                            ? t("subjects.pickToFileDoc")
                                                            : t("subjects.pickToFilePhoto")}
                                                    </p>
                                                </>
                                            );
                                        })()}
                                    </div>

                                    <div className="flex min-w-0 items-center gap-2">
                                        <div className="relative min-w-0 flex-1">
                                            <Select
                                                aria-label={t("subjects.moveItemAria", { title: friendlyTitle })}
                                                disabled={isBusy || subjects.length === 0}
                                                defaultValue=""
                                                onChange={(e) => void handleAssign(item.id, e.target.value)}
                                                className="h-11 appearance-none bg-surface pr-8 text-xs"
                                            >
                                                <option value="" disabled>
                                                    {subjects.length === 0
                                                        ? t("subjects.createSubjectFirst")
                                                        : t("subjects.assignToSubject")}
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

                                        {(item.ocrStatus === "failed" || item.embeddingStatus === "failed") && (
                                            <button
                                                type="button"
                                                disabled={isBusy || isRetrying[item.id]}
                                                onClick={() => void handleRetry(item.id)}
                                                aria-label={t("media.retryOcr")}
                                                title={t("media.retryOcr")}
                                                className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-danger/30 bg-danger-soft px-3 text-xs font-semibold text-danger transition-colors hover:bg-danger-soft/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30 disabled:opacity-50 cursor-pointer"
                                            >
                                                <RotateCw
                                                    className={`h-3.5 w-3.5 ${isRetrying[item.id] ? "animate-spin" : ""}`}
                                                    strokeWidth={1.75}
                                                    aria-hidden="true"
                                                />
                                                <span className="hidden sm:inline">
                                                    {isRetrying[item.id] ? t("media.retryingOcr") : t("media.retryOcr")}
                                                </span>
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => void handleDelete(item.id, isDocument)}
                                            aria-label={isDocument ? t("media.deleteFile") : t("media.deletePhoto")}
                                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30 disabled:opacity-50 cursor-pointer"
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
                media={previewMedia ? (items.find((m) => m.id === previewMedia.id) ?? previewMedia) : null}
                onClose={() => setPreviewMedia(null)}
                onRetry={handleRetry}
                isRetrying={previewMedia ? Boolean(isRetrying[previewMedia.id]) : false}
            />
        </div>
    );
}
