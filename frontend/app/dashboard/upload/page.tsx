"use client";

import { ChangeEvent, DragEvent, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
    AlertCircle,
    Camera,
    Check,
    ChevronDown,
    Clock,
    ImagePlus,
    Loader2,
    Sparkles,
    Upload,
    UploadCloud,
    WifiOff,
    X,
} from "lucide-react";
import { createSubject, getSubjects, suggestSubject, Subject } from "@/lib/api-client";
import { useUploadQueue } from "@/lib/use-upload-queue";
import { consumePendingUploadFiles, subscribePendingUploadFiles } from "@/lib/pending-upload-store";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";

function Thumbnail({ buffer, type, alt }: { buffer: ArrayBuffer; type: string; alt: string }) {
    const [url, setUrl] = useState("");
    useEffect(() => {
        if (!buffer) return;
        const blob = new Blob([buffer], { type });
        const u = URL.createObjectURL(blob);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setUrl(u);
        return () => URL.revokeObjectURL(u);
    }, [buffer, type]);
    if (!url) return null;
    return (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
            src={url}
            alt={alt}
            className="h-full w-full object-cover"
            onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
            }}
        />
    );
}

function inferMimeType(fileName: string, currentType?: string): string {
    if (currentType && currentType.startsWith("image/")) {
        return currentType;
    }
    const lower = fileName.toLowerCase();
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".heic")) return "image/heic";
    return currentType || "";
}

interface StagedFile {
    file: File;
    buffer: ArrayBuffer;
    previewUrl: string;
}

export default function UploadPage() {
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [selectedSubjectId, setSelectedSubjectId] = useState("");
    const [newSubjectName, setNewSubjectName] = useState("");
    const [caption, setCaption] = useState("");
    const [isDragging, setIsDragging] = useState(false);
    const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [aiStatusMessage, setAiStatusMessage] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);

    const {
        queue,
        isOnline,
        rateLimitMessage,
        quotaExceededMessage,
        clearQuotaError,
        addToQueue,
        retryFailed,
        removeItem,
        clearFailed,
    } = useUploadQueue();

    useEffect(() => {
        getSubjects()
            .then((data) => {
                const active = data.filter((s) => !s.archived);
                setSubjects(active);
                if (active.length > 0) {
                    setSelectedSubjectId(active[0].id);
                }
            })
            .catch(() => {});
    }, []);

    const handleIncomingFiles = useCallback(
        async (files: FileList | File[]) => {
            try {
                const rawFiles = Array.from(files);
                if (rawFiles.length === 0) return;

                const normalizedFiles = rawFiles.map((file, idx) => {
                    let fileName = file.name;
                    const lowerName = fileName.toLowerCase();
                    if (lowerName === "image.jpg" || lowerName === "image.jpeg") {
                        const ext = lowerName.endsWith(".jpeg") ? "jpeg" : "jpg";
                        fileName = `photo_${Date.now()}_${idx}.${ext}`;
                    }

                    const fileType = inferMimeType(fileName, file.type);
                    if (fileName !== file.name || fileType !== file.type) {
                        return new File([file], fileName, {
                            type: fileType,
                            lastModified: file.lastModified,
                        });
                    }
                    return file;
                });

                const validFiles = normalizedFiles.filter((f) => {
                    return (
                        f.type.startsWith("image/") ||
                        f.name.toLowerCase().endsWith(".jpg") ||
                        f.name.toLowerCase().endsWith(".jpeg") ||
                        f.name.toLowerCase().endsWith(".png") ||
                        f.name.toLowerCase().endsWith(".webp") ||
                        f.name.toLowerCase().endsWith(".heic")
                    );
                });

                if (validFiles.length === 0) {
                    alert(
                        "No valid images selected. Please select JPG, PNG, WEBP, or HEIC images."
                    );
                    return;
                }

                const staged: StagedFile[] = await Promise.all(
                    validFiles.map(async (file) => {
                        const buffer = await file.arrayBuffer();
                        const previewUrl = URL.createObjectURL(file);
                        return { file, buffer, previewUrl };
                    })
                );

                setStagedFiles((prev) => [...prev, ...staged]);

                // Run AI suggestion using the first file
                const firstFile = staged[0].file;
                setIsAnalyzing(true);
                setAiStatusMessage("");

                try {
                    const suggestion = await suggestSubject(firstFile);
                    if (suggestion.matchedSubjectId) {
                        setSelectedSubjectId(suggestion.matchedSubjectId);
                        const matched = subjects.find(
                            (s) => s.id === suggestion.matchedSubjectId
                        );
                        setAiStatusMessage(
                            `Matched existing subject: ${
                                matched ? matched.name : suggestion.suggestedName || "Existing Subject"
                            }`
                        );
                    } else if (suggestion.isNew && suggestion.suggestedName) {
                        setSelectedSubjectId("__new__");
                        setNewSubjectName(suggestion.suggestedName);
                        setAiStatusMessage(`Suggested new subject: ${suggestion.suggestedName}`);
                    } else if (subjects.length === 0) {
                        setSelectedSubjectId("__new__");
                    }
                } catch {
                    if (subjects.length === 0) {
                        setSelectedSubjectId("__new__");
                    }
                } finally {
                    setIsAnalyzing(false);
                }
            } catch (error) {
                alert(
                    `Error reading files: ${
                        error instanceof Error ? error.message : String(error)
                    }`
                );
            }
        },
        [subjects]
    );

    function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
        if (e.target.files) handleIncomingFiles(e.target.files);
        if (fileInputRef.current) fileInputRef.current.value = "";
        if (cameraInputRef.current) cameraInputRef.current.value = "";
    }

    function handleDrop(e: DragEvent) {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files) handleIncomingFiles(e.dataTransfer.files);
    }

    function removeStagedFile(index: number) {
        setStagedFiles((prev) => {
            const copy = [...prev];
            URL.revokeObjectURL(copy[index].previewUrl);
            copy.splice(index, 1);
            return copy;
        });
    }

    useEffect(() => {
        const pending = consumePendingUploadFiles();
        if (pending.length > 0) {
            const timer = setTimeout(() => {
                handleIncomingFiles(pending);
            }, 0);
            return () => clearTimeout(timer);
        }

        const unsubscribe = subscribePendingUploadFiles((files) => {
            if (files.length > 0) {
                const consumed = consumePendingUploadFiles();
                if (consumed.length > 0) {
                    handleIncomingFiles(consumed);
                }
            }
        });

        return unsubscribe;
    }, [handleIncomingFiles]);

    async function handleStartUpload() {
        if (stagedFiles.length === 0) return;

        let targetSubjectId = selectedSubjectId;

        if (targetSubjectId === "__new__" || (!targetSubjectId && subjects.length === 0)) {
            const nameToCreate = newSubjectName.trim();
            if (!nameToCreate) {
                alert("Please enter a subject name.");
                return;
            }

            setIsSubmitting(true);
            try {
                const created = await createSubject({ name: nameToCreate });
                targetSubjectId = created.id;
                setSubjects((prev) => [created, ...prev]);
                setSelectedSubjectId(created.id);
            } catch (err) {
                alert(
                    `Could not create subject: ${
                        err instanceof Error ? err.message : String(err)
                    }`
                );
                setIsSubmitting(false);
                return;
            }
        }

        if (!targetSubjectId) {
            alert("Please select or create a subject first.");
            return;
        }

        setIsSubmitting(true);
        try {
            for (const item of stagedFiles) {
                if (item.file.size > 20 * 1024 * 1024) {
                    alert("Warning: An image is larger than 20MB. Upload might fail.");
                }
                await addToQueue(targetSubjectId, item.file, item.buffer, caption || undefined);
            }

            // Cleanup previews
            stagedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
            setStagedFiles([]);
            setCaption("");
            setAiStatusMessage("");
        } catch (error) {
            alert(`Upload failed: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
            setIsSubmitting(false);
        }
    }

    const uploading = queue.filter((u) => u.status === "uploading" || u.status === "pending");
    const failed = queue.filter((u) => u.status === "failed");

    return (
        <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
            {/* Header */}
            <div>
                <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-ink">
                    Upload photos
                </h1>
                <p className="hidden md:block mt-1 text-sm text-ink-secondary">
                    Drag and drop lecture images, notes, or study documents — the system will
                    process them automatically.
                </p>
                <p className="md:hidden mt-1 text-[13px] text-ink-secondary">
                    Take photos or select images from your gallery.
                </p>
            </div>

            {/* Alert banners */}
            {!isOnline && (
                <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
                    <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>
                        No connection — files will be queued and sent when you&apos;re back online.
                    </span>
                </div>
            )}

            {rateLimitMessage && (
                <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
                    <Clock className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{rateLimitMessage}</span>
                </div>
            )}

            {quotaExceededMessage && (
                <div className="mt-4 flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3.5 text-sm text-ink sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                        <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                            strokeWidth={1.75}
                        />
                        <div>
                            <p className="font-semibold text-ink">Quota limit reached</p>
                            <p className="mt-0.5 text-[13px] text-ink-secondary">
                                {quotaExceededMessage}
                            </p>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                        <Button
                            type="button"
                            size="sm"
                            onClick={() =>
                                window.dispatchEvent(
                                    new CustomEvent("open-upgrade-modal", {
                                        detail: { message: quotaExceededMessage },
                                    })
                                )
                            }
                        >
                            Upgrade Pro
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={clearQuotaError}
                            aria-label="Dismiss quota alert"
                        >
                            Dismiss
                        </Button>
                    </div>
                </div>
            )}

            {/* 2-Column Workspace */}
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
                {/* Left Column: Dropzone / Mobile Actions, Staged Strip, Active & Failed Queues */}
                <div className="space-y-5 lg:col-span-7">
                    {/* Drop zone (Desktop) */}
                    <div
                        onDragOver={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={handleDrop}
                        className={`hidden md:flex flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
                            isDragging
                                ? "border-primary bg-primary-soft"
                                : "border-border-strong bg-surface hover:border-primary hover:bg-surface-hover"
                        }`}
                    >
                        <div
                            className={`flex h-12 w-12 items-center justify-center rounded-xl transition-colors ${
                                isDragging
                                    ? "bg-primary text-white"
                                    : "bg-primary-soft text-primary"
                            }`}
                        >
                            <UploadCloud className="h-6 w-6" strokeWidth={1.75} />
                        </div>
                        <div>
                            <p className="text-base font-semibold text-ink">Drop images here</p>
                            <p className="mt-0.5 text-xs text-ink-muted">
                                Supports JPG, PNG, WEBP (max 20 MB/file)
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            onClick={() => fileInputRef.current?.click()}
                            className="bg-primary-soft text-primary border-transparent hover:bg-surface-hover"
                        >
                            Choose from Gallery
                        </Button>
                    </div>

                    {/* Mobile Actions (Take Photo + Choose from Gallery) */}
                    <div className="flex flex-col gap-3 md:hidden">
                        <Button
                            type="button"
                            variant="primary"
                            size="lg"
                            onClick={() => cameraInputRef.current?.click()}
                            className="h-12 w-full text-[15px]"
                        >
                            <Camera className="h-5 w-5" strokeWidth={1.75} />
                            Take Photo
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="lg"
                            onClick={() => fileInputRef.current?.click()}
                            className="h-12 w-full bg-primary-soft text-primary border-transparent text-[15px]"
                        >
                            <ImagePlus className="h-5 w-5" strokeWidth={1.75} />
                            Choose from Gallery
                        </Button>
                    </div>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={handleFileChange}
                    />
                    <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={handleFileChange}
                    />

                    {/* Staged files preview strip */}
                    {stagedFiles.length > 0 && (
                        <Card className="p-4">
                            <div className="flex items-center justify-between pb-3">
                                <span className="text-sm font-semibold text-ink">
                                    Selected photos ({stagedFiles.length})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        stagedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
                                        setStagedFiles([]);
                                    }}
                                    className="text-xs font-medium text-danger hover:underline cursor-pointer"
                                >
                                    Clear all
                                </button>
                            </div>
                            <div className="flex gap-3 overflow-x-auto py-1">
                                {stagedFiles.map((item, idx) => (
                                    <div
                                        key={idx}
                                        className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-border bg-canvas"
                                    >
                                        <Image
                                            src={item.previewUrl}
                                            alt={caption || "Staged photo"}
                                            fill
                                            unoptimized
                                            className="object-cover"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => removeStagedFile(idx)}
                                            aria-label="Remove image"
                                            className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
                                        >
                                            <X className="h-3 w-3" strokeWidth={2} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    )}

                    {/* Upload progress list */}
                    {uploading.length > 0 && (
                        <div>
                            <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold text-ink">Uploading</p>
                                <Badge variant="primary" className="font-mono tabular-nums">
                                    {uploading.length}
                                </Badge>
                            </div>
                            <div className="mt-3 space-y-2.5">
                                {uploading.map((item, idx) => {
                                    const displayName =
                                        item.caption?.trim() ||
                                        (uploading.length > 1 ? `Photo ${idx + 1}` : "Photo");
                                    return (
                                        <div
                                            key={item.clientUploadId}
                                            className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3"
                                        >
                                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-primary-soft">
                                                <Thumbnail
                                                    buffer={item.fileBuffer}
                                                    type={item.fileType}
                                                    alt={displayName}
                                                />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-medium text-ink">
                                                    {displayName}
                                                </p>
                                                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-primary-soft">
                                                    <div
                                                        className={`h-full rounded-full bg-primary transition-all ${
                                                            item.status === "uploading"
                                                                ? "w-3/4"
                                                                : "w-0"
                                                        }`}
                                                    />
                                                </div>
                                                <p className="mt-1 text-[11px] text-ink-muted">
                                                    {item.status === "uploading"
                                                        ? "Uploading…"
                                                        : "Waiting for connection"}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => removeItem(item.clientUploadId)}
                                                title="Cancel upload"
                                                aria-label="Cancel upload"
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-danger transition-colors cursor-pointer"
                                            >
                                                <X className="h-3.5 w-3.5" strokeWidth={2} />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Failed items */}
                    {failed.length > 0 && (
                        <div>
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <p className="text-sm font-semibold text-danger">Failed</p>
                                    <Badge variant="danger" className="font-mono tabular-nums">
                                        {failed.length}
                                    </Badge>
                                </div>
                                <div className="flex items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={clearFailed}
                                        className="text-xs font-medium text-ink-muted hover:text-danger transition-colors cursor-pointer"
                                    >
                                        Clear all
                                    </button>
                                    <button
                                        type="button"
                                        onClick={retryFailed}
                                        className="text-xs font-medium text-primary underline underline-offset-2 hover:text-primary-hover cursor-pointer"
                                    >
                                        Retry all
                                    </button>
                                </div>
                            </div>
                            <div className="mt-3 space-y-2">
                                {failed.map((item, idx) => {
                                    const displayName =
                                        item.caption?.trim() ||
                                        (failed.length > 1 ? `Photo ${idx + 1}` : "Photo");
                                    return (
                                        <div
                                            key={item.clientUploadId}
                                            className="flex items-center gap-3 rounded-xl border border-danger/30 bg-danger-soft/40 px-3 py-2.5"
                                        >
                                            <AlertCircle
                                                className="h-4 w-4 shrink-0 text-danger"
                                                strokeWidth={1.75}
                                            />
                                            <p className="min-w-0 flex-1 truncate text-sm text-danger-ink">
                                                {displayName}
                                            </p>
                                            {item.errorMessage && (
                                                <span
                                                    className="max-w-[150px] shrink-0 truncate text-xs text-ink-muted"
                                                    title={item.errorMessage}
                                                >
                                                    {item.errorMessage}
                                                </span>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => removeItem(item.clientUploadId)}
                                                title="Dismiss"
                                                aria-label="Dismiss failed upload"
                                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-danger-ink hover:bg-danger-soft transition-colors cursor-pointer"
                                            >
                                                <X className="h-3.5 w-3.5" strokeWidth={2} />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                {/* Right Column: Sticky Metadata & Upload CTA */}
                <div className="lg:col-span-5">
                    <Card className="p-5 space-y-4 lg:sticky lg:top-6">
                        {/* AI Status Indicator */}
                        {isAnalyzing && (
                            <div className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary-soft px-3 py-2.5 text-xs font-medium text-primary">
                                <Loader2
                                    className="h-4 w-4 shrink-0 animate-spin"
                                    strokeWidth={1.75}
                                />
                                <span>Analyzing image to suggest subject...</span>
                            </div>
                        )}

                        {aiStatusMessage && !isAnalyzing && (
                            <div className="flex items-center gap-2 rounded-lg border border-success/25 bg-success-soft px-3 py-2.5 text-xs font-medium text-success">
                                <Sparkles className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                                <span className="flex-1">{aiStatusMessage}</span>
                                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                            </div>
                        )}

                        {/* Subject selector */}
                        <div>
                            <label className="block text-sm font-medium text-ink-secondary">
                                Upload to subject
                            </label>
                            <div className="relative mt-1.5">
                                <Select
                                    value={selectedSubjectId}
                                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                                    className="appearance-none pr-9 bg-surface"
                                >
                                    {subjects.length === 0 ? (
                                        <option value="__new__">+ Create new subject</option>
                                    ) : (
                                        <>
                                            {subjects.map((s) => (
                                                <option key={s.id} value={s.id}>
                                                    {s.name}
                                                </option>
                                            ))}
                                            <option value="__new__">+ Create new subject</option>
                                        </>
                                    )}
                                </Select>
                                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-ink-muted">
                                    <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
                                </div>
                            </div>
                        </div>

                        {/* New Subject Name input (when creating new subject) */}
                        {(selectedSubjectId === "__new__" || subjects.length === 0) && (
                            <div className="rounded-xl border border-primary/25 bg-primary-soft/40 p-3.5">
                                <label className="block text-xs font-semibold uppercase tracking-wider text-primary">
                                    New subject name
                                </label>
                                <Input
                                    value={newSubjectName}
                                    onChange={(e) => setNewSubjectName(e.target.value)}
                                    placeholder="e.g. International Economics"
                                    className="mt-1.5 bg-surface"
                                />
                            </div>
                        )}

                        {/* Caption */}
                        <div>
                            <label className="block text-sm font-medium text-ink-secondary">
                                Caption (optional)
                            </label>
                            <Input
                                value={caption}
                                onChange={(e) => setCaption(e.target.value)}
                                placeholder="e.g. Chapter 3 — Integration"
                                className="mt-1.5 bg-surface"
                            />
                        </div>

                        {/* Submit Upload CTA */}
                        <Button
                            type="button"
                            variant="primary"
                            size="lg"
                            loading={isSubmitting}
                            disabled={stagedFiles.length === 0 || isSubmitting}
                            onClick={handleStartUpload}
                            className="w-full"
                        >
                            {!isSubmitting && <Upload className="h-4 w-4" strokeWidth={1.75} />}
                            {stagedFiles.length === 0
                                ? "Select photos to upload"
                                : isSubmitting
                                ? "Uploading…"
                                : `Upload ${stagedFiles.length} photo${
                                      stagedFiles.length > 1 ? "s" : ""
                                  }`}
                        </Button>
                    </Card>
                </div>
            </div>
        </div>
    );
}
