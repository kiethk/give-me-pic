"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { AlertCircle, BookOpen, CheckSquare, FileText, HelpCircle, Layers, Loader2, Sparkles } from "lucide-react";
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
import { BottomSheet } from "@/components/BottomSheet";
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
    label: string;
    description: string;
    Icon: typeof BookOpen;
}> = [
    {
        value: "guide",
        label: "Study Guide",
        description: "Structured summary + figures",
        Icon: BookOpen,
    },
    {
        value: "deck",
        label: "Flashcards",
        description: "SM-2 active recall cards",
        Icon: Layers,
    },
    {
        value: "quiz",
        label: "Quiz",
        description: "4-option practice test",
        Icon: HelpCircle,
    },
];

function getFriendlySourceLabel(item: MediaItem, sourceType: MediaSourceType, photoOrdinal: number): string {
    const trimmed = item.caption?.trim();
    if (trimmed) return trimmed;
    if (sourceType === "image") return `Lecture photo ${photoOrdinal}`;
    return item.fileName;
}

function buildLabeledMediaItems(mediaItems: MediaItem[]) {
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
            label: getFriendlySourceLabel(item, sourceType, count),
        };
    });
}

function GenerateStudioModalContent({
    onClose,
    subjects,
    defaultSubjectId,
    defaultType = "guide",
    onGenerated,
}: Omit<GenerateStudioModalProps, "open">) {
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
        setSubjectId(nextSubjectId);
        setSelectedMediaIds([]);
        setErrorMessage(null);
        setIsLoadingMedia(Boolean(nextSubjectId));
        if (!nextSubjectId) {
            setMediaItems([]);
        }
    }

    const labeledMediaItems = useMemo(
        () => buildLabeledMediaItems(mediaItems),
        [mediaItems],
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
                const res = await generateStudyGuide({ subjectId, mediaIds, title: trimmedTitle });
                createdId = res.id;
            } else if (artifactType === "deck") {
                const res = await generateFlashcardDeck({
                    subjectId,
                    mediaIds,
                    title: trimmedTitle,
                    cardCount,
                });
                createdId = res.id;
            } else {
                const res = await generateQuiz({
                    subjectId,
                    mediaIds,
                    title: trimmedTitle,
                    questionCount,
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
                    : "Could not start generation. Please try again.",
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
                    Type
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                    {ARTIFACT_OPTIONS.map(({ value, label, description, Icon }) => {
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
                                <span className="mt-2 text-[13px] font-semibold text-ink">{label}</span>
                                <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                                    {description}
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
                    Subject
                </label>
                {activeSubjects.length === 0 ? (
                    <p className="mt-1.5 rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink-muted">
                        Create an active subject and upload notes first.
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
                        Title (optional)
                    </label>
                    <Input
                        id="studio-generate-title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder="Auto-generated from your notes if blank"
                        className="mt-1.5"
                    />
                </div>

                {artifactType === "deck" && (
                    <div className="sm:col-span-4">
                        <label
                            htmlFor="studio-generate-card-count"
                            className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                        >
                            Cards
                        </label>
                        <Select
                            id="studio-generate-card-count"
                            value={String(cardCount)}
                            onChange={(e) => setCardCount(Number(e.target.value))}
                            className="mt-1.5 font-mono tabular-nums"
                        >
                            <option value="8">8 cards</option>
                            <option value="12">12 cards</option>
                            <option value="16">16 cards</option>
                            <option value="20">20 cards</option>
                        </Select>
                    </div>
                )}

                {artifactType === "quiz" && (
                    <div className="sm:col-span-4">
                        <label
                            htmlFor="studio-generate-question-count"
                            className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                        >
                            Questions
                        </label>
                        <Select
                            id="studio-generate-question-count"
                            value={String(questionCount)}
                            onChange={(e) => setQuestionCount(Number(e.target.value))}
                            className="mt-1.5 font-mono tabular-nums"
                        >
                            <option value="5">5 questions</option>
                            <option value="10">10 questions</option>
                            <option value="15">15 questions</option>
                            <option value="20">20 questions</option>
                        </Select>
                    </div>
                )}
            </div>

            {/* Source Media Checkboxes */}
            <div>
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Source notes (optional)
                    </span>
                    {selectedMediaIds.length > 0 && (
                        <span className="font-mono text-[11px] tabular-nums text-primary">
                            {selectedMediaIds.length} / {MAX_SOURCE_MEDIA} selected
                        </span>
                    )}
                </div>

                {isLoadingMedia ? (
                    <div className="mt-2 flex items-center gap-2 rounded-xl border border-border bg-canvas px-3.5 py-3 text-xs text-ink-muted">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
                        <span>Loading completed notes…</span>
                    </div>
                ) : mediaItems.length === 0 ? (
                    <div className="mt-2 rounded-xl border border-border bg-canvas px-3.5 py-3 text-xs text-ink-muted">
                        No completed notes in this subject yet. Upload photos or documents and wait for OCR to complete.
                    </div>
                ) : (
                    <>
                        <div className="mt-2 max-h-44 overflow-y-auto divide-y divide-border rounded-xl border border-border bg-canvas/50">
                            {labeledMediaItems.map(({ item, sourceType, label }) => {
                                const isChecked = selectedMediaIds.includes(item.id);
                                const isDisabled =
                                    !isChecked && selectedMediaIds.length >= MAX_SOURCE_MEDIA;

                                return (
                                    <label
                                        key={item.id}
                                        className={`flex items-center gap-3 px-3 py-2.5 text-xs transition-colors ${
                                            isDisabled
                                                ? "cursor-not-allowed opacity-50"
                                                : "cursor-pointer hover:bg-surface-hover/60"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            disabled={isDisabled}
                                            onChange={() => toggleMedia(item.id)}
                                            className="h-4 w-4 rounded border-border-strong text-primary focus:ring-2 focus:ring-primary/30"
                                        />
                                        <span className="min-w-0 flex-1 truncate font-medium text-ink">
                                            {label}
                                        </span>
                                        <Badge variant="neutral" className="shrink-0 uppercase text-[10px]">
                                            {sourceType === "image" ? "Photo" : sourceType}
                                        </Badge>
                                    </label>
                                );
                            })}
                        </div>
                        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                            <CheckSquare className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>Leave unchecked to include up to 20 recent notes in this subject.</span>
                        </p>
                    </>
                )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button type="button" variant="outline" size="md" onClick={onClose}>
                    Cancel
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
                    {isSubmitting ? "Generating…" : "Generate"}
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
    const [sessionKey, setSessionKey] = useState(0);
    const [prevOpen, setPrevOpen] = useState(open);

    if (open !== prevOpen) {
        setPrevOpen(open);
        if (open) {
            setSessionKey((k) => k + 1);
        }
    }

    return (
        <BottomSheet open={open} onClose={onClose} title="Generate in Study Studio">
            <GenerateStudioModalContent
                key={sessionKey}
                onClose={onClose}
                subjects={subjects}
                defaultSubjectId={defaultSubjectId}
                defaultType={defaultType}
                onGenerated={onGenerated}
            />
        </BottomSheet>
    );
}

export { FileText };
