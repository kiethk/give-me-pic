"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, BookOpen, CheckSquare, FileText, HelpCircle, Layers, Loader2, Sparkles, X } from "lucide-react";
import {
    generateFlashcardDeck,
    generateQuiz,
    generateStudyGuide,
    getMedia,
    inferSourceType,
    MediaItem,
    MediaSourceType,
    QuotaExceededError,
    Subject,
} from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import {
    STUDIO_OUTPUT_LANGUAGES,
    type StudioOutputLanguageCode,
    type TranslateFn,
} from "@/lib/i18n";
import { formatRelativeTimeLocalized } from "@/lib/i18n-format";
import { BottomSheet } from "@/components/BottomSheet";
import { ImageZoomViewer } from "@/components/preview/ImageZoomViewer";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";

export type StudioArtifactType = "guide" | "deck" | "quiz";

interface GenerateStudioModalProps {
    open: boolean;
    onClose: () => void;
    subjects: Subject[];
    defaultSubjectId?: string | null;
    defaultType?: StudioArtifactType;
    onGenerated: (type: StudioArtifactType, id: string) => void;
}

const MAX_SOURCE_MEDIA = 20;

const ARTIFACT_OPTIONS: Array<{
    value: StudioArtifactType;
    labelKey: "studio.typeGuide" | "studio.typeDeck" | "studio.typeQuiz";
    descKey: "studio.typeGuideDesc" | "studio.typeDeckDesc" | "studio.typeQuizDesc";
    Icon: typeof BookOpen;
}> = [
    {
        value: "guide",
        labelKey: "studio.typeGuide",
        descKey: "studio.typeGuideDesc",
        Icon: BookOpen,
    },
    {
        value: "deck",
        labelKey: "studio.typeDeck",
        descKey: "studio.typeDeckDesc",
        Icon: Layers,
    },
    {
        value: "quiz",
        labelKey: "studio.typeQuiz",
        descKey: "studio.typeQuizDesc",
        Icon: HelpCircle,
    },
];

function getFriendlySourceLabel(
    item: MediaItem,
    sourceType: MediaSourceType,
    photoOrdinal: number,
    t: TranslateFn,
): string {
    const trimmed = item.caption?.trim();
    if (trimmed) return trimmed;
    if (sourceType === "image") return t("studio.lecturePhotoIndexed", { index: photoOrdinal });
    return item.fileName;
}

function buildLabeledMediaItems(mediaItems: MediaItem[], t: TranslateFn) {
    let count = 0;
    return mediaItems.map((item) => {
        const sourceType =
            item.sourceType ?? inferSourceType(item.fileName, item.contentType);
        if (sourceType === "image") {
            count += 1;
        }
        return {
            item,
            sourceType,
            label: getFriendlySourceLabel(item, sourceType, count, t),
        };
    });
}

function GenerateStudioModalContent({
    onClose,
    subjects,
    defaultSubjectId,
    defaultType = "guide",
    onGenerated,
    onPreview,
    onClearPreview,
}: Omit<GenerateStudioModalProps, "open"> & {
    onPreview: (item: MediaItem, label: string, trigger: HTMLButtonElement) => void;
    onClearPreview: () => void;
}) {
    const { t } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
    const initialSubjectId = useMemo(() => {
        if (defaultSubjectId && activeSubjects.some((s) => s.id === defaultSubjectId)) {
            return defaultSubjectId;
        }
        return activeSubjects[0]?.id ?? "";
    }, [activeSubjects, defaultSubjectId]);

    const [artifactType, setArtifactType] = useState<StudioArtifactType>(defaultType);
    const [subjectId, setSubjectId] = useState<string>(initialSubjectId);
    const [title, setTitle] = useState("");
    const [cardCount, setCardCount] = useState<number>(12);
    const [questionCount, setQuestionCount] = useState<number>(10);
    const [outputLanguage, setOutputLanguage] = useState<StudioOutputLanguageCode>("auto");

    const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
    const [isLoadingMedia, setIsLoadingMedia] = useState<boolean>(Boolean(initialSubjectId));
    const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    useEffect(() => {
        if (!subjectId) {
            return;
        }

        let cancelled = false;

        getMedia(subjectId)
            .then((items) => {
                if (!cancelled) {
                    setMediaItems(items.filter((m) => m.ocrStatus === "completed"));
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setMediaItems([]);
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setIsLoadingMedia(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [subjectId]);

    function handleSubjectChange(nextSubjectId: string) {
        onClearPreview();
        setSubjectId(nextSubjectId);
        setSelectedMediaIds([]);
        setErrorMessage(null);
        setIsLoadingMedia(Boolean(nextSubjectId));
        if (!nextSubjectId) {
            setMediaItems([]);
        }
    }

    const labeledMediaItems = useMemo(
        () => buildLabeledMediaItems(mediaItems, t),
        [mediaItems, t],
    );

    function toggleMedia(id: string) {
        setSelectedMediaIds((prev) => {
            if (prev.includes(id)) {
                return prev.filter((item) => item !== id);
            }
            if (prev.length >= MAX_SOURCE_MEDIA) {
                return prev;
            }
            return [...prev, id];
        });
    }

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        if (!subjectId || isSubmitting) return;

        setIsSubmitting(true);
        setErrorMessage(null);

        const trimmedTitle = title.trim() || undefined;
        const mediaIds = selectedMediaIds.length > 0 ? selectedMediaIds : undefined;

        try {
            let createdId: string;
            if (artifactType === "guide") {
                const res = await generateStudyGuide({
                    subjectId,
                    mediaIds,
                    title: trimmedTitle,
                    outputLanguage,
                });
                createdId = res.id;
            } else if (artifactType === "deck") {
                const res = await generateFlashcardDeck({
                    subjectId,
                    mediaIds,
                    title: trimmedTitle,
                    cardCount,
                    outputLanguage,
                });
                createdId = res.id;
            } else {
                const res = await generateQuiz({
                    subjectId,
                    mediaIds,
                    title: trimmedTitle,
                    questionCount,
                    outputLanguage,
                });
                createdId = res.id;
            }

            window.dispatchEvent(new Event("billing-updated"));
            onGenerated(artifactType, createdId);
            onClose();
        } catch (err) {
            if (err instanceof QuotaExceededError) {
                onClose();
                window.dispatchEvent(
                    new CustomEvent("open-upgrade-modal", {
                        detail: {
                            message: err.message,
                            quotaType: err.quotaType ?? "studio",
                        },
                    }),
                );
                return;
            }
            setErrorMessage(
                err instanceof Error
                    ? err.message
                    : tRef.current("studio.generateFailed"),
            );
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
            {errorMessage && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger-ink"
                >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                    <span>{errorMessage}</span>
                </div>
            )}

            {/* Artifact Type Selector */}
            <div>
                <span className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    {t("studio.chooseType")}
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                    {ARTIFACT_OPTIONS.map(({ value, labelKey, descKey, Icon }) => {
                        const selected = artifactType === value;
                        return (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setArtifactType(value)}
                                className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    selected
                                        ? "border-primary bg-surface-subtle ring-2 ring-primary/15"
                                        : "border-border bg-canvas hover:border-border-strong hover:bg-surface-hover/50"
                                }`}
                            >
                                <Icon
                                    className={`h-4 w-4 ${selected ? "text-primary" : "text-ink-muted"}`}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                                <span className="mt-2 text-[13px] font-semibold text-ink">{t(labelKey)}</span>
                                <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                                    {t(descKey)}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Subject Select */}
            <div>
                <label
                    htmlFor="studio-generate-subject"
                    className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                >
                    {t("studio.subjectLabel")}
                </label>
                {activeSubjects.length === 0 ? (
                    <p className="mt-1.5 rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink-muted">
                        {t("studio.noActiveSubjects")}
                    </p>
                ) : (
                    <Select
                        id="studio-generate-subject"
                        value={subjectId}
                        onChange={(e) => handleSubjectChange(e.target.value)}
                        className="mt-1.5"
                        required
                    >
                        {activeSubjects.map((subject) => (
                            <option key={subject.id} value={subject.id}>
                                {subject.name}
                            </option>
                        ))}
                    </Select>
                )}
            </div>

            {/* Title & Count */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className={artifactType === "guide" ? "sm:col-span-12" : "sm:col-span-8"}>
                    <label
                        htmlFor="studio-generate-title"
                        className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                    >
                        {t("studio.titleLabel")}
                    </label>
                    <Input
                        id="studio-generate-title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t("studio.titleAutoPlaceholder")}
                        className="mt-1.5"
                    />
                </div>

                {artifactType === "deck" && (
                    <div className="sm:col-span-4">
                        <label
                            htmlFor="studio-generate-card-count"
                            className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                        >
                            {t("studio.cardCountLabel")}
                        </label>
                        <Select
                            id="studio-generate-card-count"
                            value={String(cardCount)}
                            onChange={(e) => setCardCount(Number(e.target.value))}
                            className="mt-1.5 font-mono tabular-nums"
                        >
                            <option value="8">{t("studio.cardCountOption", { count: 8 })}</option>
                            <option value="12">{t("studio.cardCountOption", { count: 12 })}</option>
                            <option value="16">{t("studio.cardCountOption", { count: 16 })}</option>
                            <option value="20">{t("studio.cardCountOption", { count: 20 })}</option>
                        </Select>
                    </div>
                )}

                {artifactType === "quiz" && (
                    <div className="sm:col-span-4">
                        <label
                            htmlFor="studio-generate-question-count"
                            className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                        >
                            {t("studio.questionCountLabel")}
                        </label>
                        <Select
                            id="studio-generate-question-count"
                            value={String(questionCount)}
                            onChange={(e) => setQuestionCount(Number(e.target.value))}
                            className="mt-1.5 font-mono tabular-nums"
                        >
                            <option value="5">{t("studio.questionCountOption", { count: 5 })}</option>
                            <option value="10">{t("studio.questionCountOption", { count: 10 })}</option>
                            <option value="15">{t("studio.questionCountOption", { count: 15 })}</option>
                            <option value="20">{t("studio.questionCountOption", { count: 20 })}</option>
                        </Select>
                    </div>
                )}
            </div>

            {/* Output Language Selector */}
            <div>
                <label
                    htmlFor="studio-generate-output-language"
                    className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                >
                    {t("studioOutputLanguage.label")}
                </label>
                <Select
                    id="studio-generate-output-language"
                    value={outputLanguage}
                    onChange={(e) => setOutputLanguage(e.target.value as StudioOutputLanguageCode)}
                    className="mt-1.5"
                >
                    {STUDIO_OUTPUT_LANGUAGES.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                            {t(`studioOutputLanguage.${opt.code}`)}
                        </option>
                    ))}
                </Select>
            </div>

            {/* Source Media Checkboxes */}
            <div>
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {t("studio.sourcesOptionalLabel")}
                    </span>
                    {selectedMediaIds.length > 0 && (
                        <span className="font-mono text-[11px] tabular-nums text-primary">
                            {t("studio.sourcesSelectedRatio", {
                                selected: selectedMediaIds.length,
                                max: MAX_SOURCE_MEDIA,
                            })}
                        </span>
                    )}
                </div>

                {isLoadingMedia ? (
                    <div className="mt-2 flex items-center gap-2 rounded-xl border border-border bg-canvas px-3.5 py-3 text-xs text-ink-muted">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("studio.loadingSources")}</span>
                    </div>
                ) : mediaItems.length === 0 ? (
                    <div className="mt-2 rounded-xl border border-border bg-canvas px-3.5 py-3 text-xs text-ink-muted">
                        {t("studio.noCompletedSourcesHint")}
                    </div>
                ) : (
                    <>
                        <div className="mt-2 max-h-44 overflow-y-auto divide-y divide-border rounded-xl border border-border bg-canvas/50">
                            {labeledMediaItems.map(({ item, sourceType, label }) => {
                                const isChecked = selectedMediaIds.includes(item.id);
                                const isDisabled =
                                    !isChecked && selectedMediaIds.length >= MAX_SOURCE_MEDIA;
                                const checkboxId = `studio-source-${item.id}`;

                                return (
                                    <div
                                        key={item.id}
                                        className="flex items-center gap-3 px-3 py-2 text-xs transition-colors hover:bg-surface-hover/60"
                                    >
                                        <input
                                            id={checkboxId}
                                            type="checkbox"
                                            checked={isChecked}
                                            disabled={isDisabled}
                                            onChange={() => toggleMedia(item.id)}
                                            className="h-4 w-4 shrink-0 rounded border-border-strong text-primary focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50"
                                        />
                                        {sourceType === "image" && item.url ? (
                                            <button
                                                type="button"
                                                onClick={(e) => onPreview(item, label, e.currentTarget)}
                                                aria-label={t("studio.previewSourcePhotoAria", { label })}
                                                title={t("studio.previewSourcePhotoAria", { label })}
                                                className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-subtle transition-all hover:ring-2 hover:ring-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
                                            >
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                    src={item.url}
                                                    alt={label}
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="h-full w-full object-cover"
                                                />
                                            </button>
                                        ) : null}
                                        <label
                                            htmlFor={checkboxId}
                                            className={`flex min-w-0 flex-1 items-center gap-2 ${
                                                isDisabled
                                                    ? "cursor-not-allowed opacity-50"
                                                    : "cursor-pointer"
                                            }`}
                                        >
                                            <span className="min-w-0 flex-1 truncate font-medium text-ink">
                                                {label}
                                            </span>
                                            <Badge variant="neutral" className="shrink-0 uppercase text-[10px]">
                                                {sourceType === "image" ? t("studio.photoBadge") : sourceType}
                                            </Badge>
                                        </label>
                                    </div>
                                );
                            })}
                        </div>
                        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                            <CheckSquare className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>{t("studio.autoIncludeHint")}</span>
                        </p>
                    </>
                )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button type="button" variant="outline" size="md" onClick={onClose}>
                    {t("common.cancel")}
                </Button>
                <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={isSubmitting}
                    disabled={
                        isSubmitting || !subjectId || isLoadingMedia || mediaItems.length === 0
                    }
                >
                    <Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    {isSubmitting ? t("studio.generatingButton") : t("studio.generateButton")}
                </Button>
            </div>
        </form>
    );
}

export function GenerateStudioModal({
    open,
    onClose,
    subjects,
    defaultSubjectId,
    defaultType,
    onGenerated,
}: GenerateStudioModalProps) {
    const { t, bcp47 } = useI18n();
    const [sessionKey, setSessionKey] = useState(0);
    const [prevOpen, setPrevOpen] = useState(open);
    const [previewTarget, setPreviewTarget] = useState<{ item: MediaItem; label: string } | null>(null);
    const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

    if (open !== prevOpen) {
        setPrevOpen(open);
        setPreviewTarget(null);
        if (open) {
            setSessionKey((k) => k + 1);
        }
    }

    function closePreview() {
        setPreviewTarget(null);
        requestAnimationFrame(() => lastTriggerRef.current?.focus());
    }

    const previewOverlay = previewTarget ? (
        <div
            className="absolute inset-0 z-20 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={previewTarget.label}
        >
            <div
                className="absolute inset-0 bg-ink/75 backdrop-blur-sm"
                onClick={closePreview}
                aria-hidden="true"
            />
            <div className="relative z-10 flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
                <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                    <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-ink">
                            {previewTarget.label}
                        </h3>
                        <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                            {formatRelativeTimeLocalized(previewTarget.item.createdAt, t, bcp47)}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={closePreview}
                        aria-label={t("common.close")}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                    >
                        <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                </div>
                <ImageZoomViewer
                    src={previewTarget.item.url}
                    alt={previewTarget.label}
                    className="rounded-none border-0"
                />
            </div>
        </div>
    ) : undefined;

    return (
        <BottomSheet
            open={open}
            onClose={() => {
                if (previewTarget) {
                    closePreview();
                } else {
                    onClose();
                }
            }}
            title={t("studio.modalHeading")}
            overlay={previewOverlay}
        >
            <GenerateStudioModalContent
                key={sessionKey}
                onClose={onClose}
                subjects={subjects}
                defaultSubjectId={defaultSubjectId}
                defaultType={defaultType}
                onGenerated={onGenerated}
                onPreview={(item, label, trigger) => {
                    lastTriggerRef.current = trigger;
                    setPreviewTarget({ item, label });
                }}
                onClearPreview={() => setPreviewTarget(null)}
            />
        </BottomSheet>
    );
}

export { FileText };
