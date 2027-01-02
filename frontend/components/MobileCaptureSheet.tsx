"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
    Camera,
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Clock,
    FileUp,
    FolderOpen,
    Image as ImageIcon,
    Loader2,
    Plus,
    Sparkles,
} from "lucide-react";
import { BottomSheet } from "@/components/BottomSheet";
import { useI18n } from "@/components/I18nProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
    createSubject,
    getSubjects,
    inferMediaMimeType,
    inferSourceType,
    Subject,
} from "@/lib/api-client";
import { setPendingUploadFiles } from "@/lib/pending-upload-store";
import { normalizePathname } from "@/lib/pwa-utils";
import { getUploads } from "@/lib/upload-queue";

export interface MobileCaptureSheetProps {
    open: boolean;
    onClose: () => void;
    initialSubjectId?: string | null;
    hideQueueLink?: boolean;
}

type SheetStep = "actions" | "subjects" | "new-subject";

const ACCEPTED_DOCUMENT_TYPES =
    ".pdf,.docx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation";

export function MobileCaptureSheet({
    open,
    onClose,
    initialSubjectId = null,
    hideQueueLink = false,
}: MobileCaptureSheetProps) {
    const router = useRouter();
    const pathname = usePathname();
    const { t } = useI18n();

    const [step, setStep] = useState<SheetStep>("actions");
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [destinationSubjectId, setDestinationSubjectId] = useState<string | null>(
        initialSubjectId ?? null,
    );
    const [pendingCount, setPendingCount] = useState(0);
    const [newSubjectName, setNewSubjectName] = useState("");
    const [creatingSubject, setCreatingSubject] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    const cameraInputRef = useRef<HTMLInputElement>(null);
    const galleryInputRef = useRef<HTMLInputElement>(null);
    const docInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!open) return;
        let active = true;
        const frame = requestAnimationFrame(() => {
            if (!active) return;
            setStep("actions");
            setDestinationSubjectId(initialSubjectId ?? null);
            setNewSubjectName("");
            setNotice(null);
        });

        getSubjects()
            .then((list) => {
                if (active) {
                    setSubjects(list.filter((s) => !s.archived));
                }
            })
            .catch(() => {});

        getUploads(["pending", "uploading", "failed"])
            .then((list) => {
                if (active) {
                    setPendingCount(list.length);
                }
            })
            .catch(() => {
                if (active) setPendingCount(0);
            });

        return () => {
            active = false;
            cancelAnimationFrame(frame);
        };
    }, [open, initialSubjectId]);

    const selectedSubject =
        subjects.find((s) => s.id === destinationSubjectId) ?? null;

    function handleFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
        const fileList = event.target.files;
        if (!fileList || fileList.length === 0) {
            event.target.value = "";
            return;
        }

        const rawFiles = Array.from(fileList);
        const normalizedFiles = rawFiles.map((file, idx) => {
            let fileName = file.name;
            const lowerName = fileName.toLowerCase();
            if (lowerName === "image.jpg" || lowerName === "image.jpeg") {
                const ext = lowerName.endsWith(".jpeg") ? "jpeg" : "jpg";
                fileName = `photo_${Date.now()}_${idx}.${ext}`;
            }
            const fileType = inferMediaMimeType(fileName, file.type);
            if (fileName !== file.name || fileType !== file.type) {
                return new File([file], fileName, {
                    type: fileType,
                    lastModified: file.lastModified,
                });
            }
            return file;
        });

        const validFiles = normalizedFiles.filter((file) => {
            const sourceType = inferSourceType(file.name, file.type);
            if (sourceType !== "image") return true;
            const lower = file.name.toLowerCase();
            return (
                file.type.startsWith("image/") ||
                lower.endsWith(".jpg") ||
                lower.endsWith(".jpeg") ||
                lower.endsWith(".png") ||
                lower.endsWith(".webp") ||
                lower.endsWith(".heic") ||
                lower.endsWith(".heif")
            );
        });

        event.target.value = "";

        if (validFiles.length === 0) {
            setNotice(t("upload.unsupportedFormatsDetail"));
            return;
        }

        setPendingUploadFiles(validFiles, destinationSubjectId);
        onClose();
        if (normalizePathname(pathname) !== "/dashboard/upload") {
            router.push("/dashboard/upload");
        }
    }

    async function handleCreateQuickSubject(e: FormEvent) {
        e.preventDefault();
        const trimmed = newSubjectName.trim();
        if (!trimmed) return;
        setNotice(null);
        setCreatingSubject(true);
        try {
            const created = await createSubject({ name: trimmed });
            setSubjects((prev) => [created, ...prev]);
            setDestinationSubjectId(created.id);
            setNewSubjectName("");
            setStep("actions");
        } catch (err) {
            setNotice(err instanceof Error ? err.message : t("subjects.createFailed"));
        } finally {
            setCreatingSubject(false);
        }
    }

    const sheetTitle =
        step === "subjects"
            ? t("subjects.saveTo")
            : step === "new-subject"
              ? t("subjects.newSubject")
              : t("upload.addNotes");

    return (
        <>
            {/* Keep hidden file inputs mounted OUTSIDE BottomSheet so iOS Safari never drops onChange when the sheet closes */}
            <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleFilesSelected}
            />
            <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleFilesSelected}
            />
            <input
                ref={docInputRef}
                type="file"
                accept={ACCEPTED_DOCUMENT_TYPES}
                multiple
                className="hidden"
                onChange={handleFilesSelected}
            />

            <BottomSheet open={open} onClose={onClose} title={sheetTitle}>
                <div className="px-5 pb-6 pt-2">
                    {notice && (
                        <div
                            role="alert"
                            className="mb-3 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-ink"
                        >
                            {notice}
                        </div>
                    )}

                    {step === "actions" && (
                        <div className="space-y-3.5">
                            <button
                                type="button"
                                onClick={() => setStep("subjects")}
                                className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface-subtle/70 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                            >
                                <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-ink-secondary">
                                    {selectedSubject ? (
                                        <FolderOpen className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                    ) : (
                                        <Sparkles className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                    )}
                                    {t("subjects.saveTo")}
                                </span>
                                <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-ink">
                                    <span className="truncate">
                                        {selectedSubject ? selectedSubject.name : t("subjects.autoSortByAi")}
                                    </span>
                                    <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                </span>
                            </button>

                            <div className="grid grid-cols-3 gap-2.5">
                                <button
                                    type="button"
                                    aria-label={t("nav.takePhoto")}
                                    onClick={() => cameraInputRef.current?.click()}
                                    className="flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl bg-primary px-2 text-white shadow-sm transition-colors hover:bg-primary-hover active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
                                >
                                    <Camera className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
                                    <span className="text-xs font-semibold">{t("upload.camera")}</span>
                                </button>

                                <button
                                    type="button"
                                    aria-label={t("nav.chooseLibrary")}
                                    onClick={() => galleryInputRef.current?.click()}
                                    className="flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border border-border-strong bg-surface px-2 text-primary transition-colors hover:bg-surface-hover active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    <ImageIcon className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
                                    <span className="text-xs font-semibold">{t("upload.photos")}</span>
                                </button>

                                <button
                                    type="button"
                                    aria-label={t("upload.uploadFilesAria")}
                                    onClick={() => docInputRef.current?.click()}
                                    className="flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border border-border-strong bg-surface px-2 text-primary transition-colors hover:bg-surface-hover active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    <FileUp className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
                                    <span className="text-xs font-semibold">{t("upload.files")}</span>
                                </button>
                            </div>

                            {!hideQueueLink && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onClose();
                                        router.push("/dashboard/upload");
                                    }}
                                    className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    <span className="flex items-center gap-2.5 text-sm font-medium text-ink">
                                        <Clock className="h-4 w-4 text-ink-secondary" strokeWidth={1.75} aria-hidden="true" />
                                        {t("upload.recentAndUploads")}
                                    </span>
                                    <span className="flex items-center gap-2">
                                        {pendingCount > 0 && (
                                            <Badge variant="primary" className="font-mono tabular-nums">
                                                {pendingCount}
                                            </Badge>
                                        )}
                                        <ChevronRight className="h-4 w-4 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                    </span>
                                </button>
                            )}
                        </div>
                    )}

                    {step === "subjects" && (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <button
                                    type="button"
                                    onClick={() => setStep("actions")}
                                    className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
                                >
                                    <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                    {t("common.back")}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setNotice(null);
                                        setStep("new-subject");
                                    }}
                                    className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-surface-tint cursor-pointer"
                                >
                                    <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                    {t("subjects.newSubject")}
                                </button>
                            </div>

                            <div className="max-h-[45dvh] divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setDestinationSubjectId(null);
                                        setStep("actions");
                                    }}
                                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover cursor-pointer"
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-ink">
                                            {t("subjects.autoSortByAi")}
                                        </p>
                                        <p className="mt-0.5 text-xs text-ink-muted">
                                            {t("subjects.autoSortHint")}
                                        </p>
                                    </div>
                                    {destinationSubjectId === null && (
                                        <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={2.25} aria-hidden="true" />
                                    )}
                                </button>

                                {subjects.map((subject) => (
                                    <button
                                        key={subject.id}
                                        type="button"
                                        onClick={() => {
                                            setDestinationSubjectId(subject.id);
                                            setStep("actions");
                                        }}
                                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover cursor-pointer"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium text-ink">
                                                {subject.name}
                                            </p>
                                            {subject.semester && (
                                                <p className="mt-0.5 truncate text-xs text-ink-muted">
                                                    {subject.semester}
                                                </p>
                                            )}
                                        </div>
                                        {destinationSubjectId === subject.id && (
                                            <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={2.25} aria-hidden="true" />
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {step === "new-subject" && (
                        <form onSubmit={(e) => void handleCreateQuickSubject(e)} className="space-y-3.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setNotice(null);
                                    setStep("subjects");
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
                            >
                                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                {t("common.back")}
                            </button>

                            <Input
                                value={newSubjectName}
                                onChange={(e) => setNewSubjectName(e.target.value)}
                                placeholder={t("subjects.namePlaceholder")}
                                aria-label={t("subjects.nameLabel")}
                                disabled={creatingSubject}
                                className="h-11"
                                autoFocus
                            />

                            <Button
                                type="submit"
                                size="lg"
                                disabled={creatingSubject || !newSubjectName.trim()}
                                className="h-11 w-full text-sm font-semibold"
                            >
                                {creatingSubject && (
                                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                                )}
                                {t("subjects.createAction")}
                            </Button>
                        </form>
                    )}
                </div>
            </BottomSheet>
        </>
    );
}
