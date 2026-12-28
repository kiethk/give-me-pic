"use client";

/**
 * use-upload-queue.ts
 *
 * React hook that wraps the IndexedDB upload queue with:
 *  - Online/offline detection via navigator.onLine + window events
 *  - Automatic queue processing when the network comes back
 *  - Manual retry trigger
 *
 * Components only interact with this hook — never touch upload-queue.ts directly.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaItem } from "@/lib/api-client";

function generateId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    // Fallback for non-HTTPS (e.g. LAN) environments where crypto API is restricted
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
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
import {
    clearFailedUploads,
    enqueue,
    getAllUploads,
    getUploads,
    QueuedUpload,
    removeFromQueue,
    updateStatus,
} from "@/lib/upload-queue";

export type { QueuedUpload };

export type UploadQueueErrorCode = "interrupted" | "quota" | "upload_failed";

export interface QueuedUploadItem extends QueuedUpload {
    errorCode?: UploadQueueErrorCode;
}

function inferErrorCode(item: QueuedUpload): UploadQueueErrorCode | undefined {
    if (item.status !== "failed") return undefined;
    const msg = item.errorMessage ?? "";
    if (msg === "Upload interrupted.") return "interrupted";
    if (msg === "Quota limit reached. Upgrade to Pro to continue.") return "quota";
    if (msg === "Upload failed." || /^Upload failed \(\d+\)$/.test(msg)) return "upload_failed";
    return undefined;
}

interface UseUploadQueue {
    /** Full queue snapshot — used to render pending/failed badges in the UI. */
    queue: QueuedUploadItem[];
    isOnline: boolean;
    /** True while the auto-retry loop is running. */
    isProcessing: boolean;
    /** Non-null when a 429 rate limit is active — shows how many seconds remain. */
    rateLimitMessage: string | null;
    /** Structured seconds remaining for an active 429 rate limit. */
    rateLimitSeconds: number | null;
    /** Non-null when a 402 quota limit was hit during queued upload. */
    quotaExceededMessage: string | null;
    /** Clear the active quota exceeded banner message. */
    clearQuotaError: () => void;
    /**
     * Enqueue a file for upload. If online, starts uploading immediately.
     * If offline, stores in IndexedDB and uploads when the connection returns.
     */
    addToQueue(subjectId: string | null, file: File, buffer: ArrayBuffer, caption?: string): Promise<void>;
    /** Manual trigger — useful for a "Retry failed" button. */
    retryFailed(): void;
    /** Remove an individual item from the queue (dismiss/cancel). */
    removeItem(clientUploadId: string): Promise<void>;
    /** Clear all failed items from the queue. */
    clearFailed(): Promise<void>;
}

export function useUploadQueue(onUploadSuccess?: (uploaded?: MediaItem) => void): UseUploadQueue {
    const [queue, setQueue] = useState<QueuedUploadItem[]>([]);
    const [isOnline, setIsOnline] = useState<boolean>(true);
    const [isProcessing, setIsProcessing] = useState(false);
    const [rateLimitMessage, setRateLimitMessage] = useState<string | null>(null);
    const [rateLimitSeconds, setRateLimitSeconds] = useState<number | null>(null);
    const [quotaExceededMessage, setQuotaExceededMessage] = useState<string | null>(null);
    const processingRef = useRef(false); // guard against concurrent runs
    const rateLimitUntilRef = useRef<number>(0); // epoch ms when rate limit expires
    const errorCodeMapRef = useRef<Map<string, UploadQueueErrorCode>>(new Map());

    // -----------------------------------------------------------------------
    // Sync IDB → React state
    // -----------------------------------------------------------------------

    const refreshQueue = useCallback(async () => {
        try {
            const all = await getAllUploads();
            // Keep only items that are not "done" (done items are deleted from IDB,
            // but show them briefly by keeping them in state until the next refresh)
            const mapped: QueuedUploadItem[] = all.map((item) => {
                if (item.status !== "failed") {
                    errorCodeMapRef.current.delete(item.clientUploadId);
                    return item;
                }
                const errorCode =
                    errorCodeMapRef.current.get(item.clientUploadId) ?? inferErrorCode(item);
                return errorCode ? { ...item, errorCode } : item;
            });
            setQueue(mapped);
        } catch {
            // IDB not available (SSR) — ignore
        }
    }, []);

    // -----------------------------------------------------------------------
    // Queue processor
    // -----------------------------------------------------------------------

    const processQueue = useCallback(async () => {
        if (processingRef.current) return;
        processingRef.current = true;
        setIsProcessing(true);
        setQuotaExceededMessage(null);

        try {
            const pending = await getUploads(["pending", "failed"]);

            for (const item of pending) {
                if (!navigator.onLine) break;

                // Respect active rate limit — wait out the remaining time
                const waitMs = rateLimitUntilRef.current - Date.now();
                if (waitMs > 0) {
                    await new Promise((resolve) => setTimeout(resolve, waitMs));
                    setRateLimitMessage(null);
                    setRateLimitSeconds(null);
                }

                await updateStatus(item.clientUploadId, "uploading");
                await refreshQueue();

                try {
                    // Reconstruct a File from the ArrayBuffer stored in IndexedDB
                    const fileType = inferMimeType(item.fileName, item.fileType) || item.fileType || "image/jpeg";
                    const file = new File([item.fileBuffer], item.fileName, { type: fileType });
                    const params = new URLSearchParams();
                    if (item.subjectId) params.append("subjectId", item.subjectId);
                    if (item.caption) params.append("caption", item.caption);
                    params.append("clientUploadId", item.clientUploadId);

                    const response = await fetch(
                        `/api/media/upload?${params.toString()}`,
                        {
                            method: "POST",
                            credentials: "include",
                            body: (() => {
                                const fd = new FormData();
                                fd.append("file", file);
                                return fd;
                            })(),
                        },
                    );

                    if (response.status === 429) {
                        // Parse Retry-After header (seconds)
                        const parsedRetry = parseInt(response.headers.get("Retry-After") ?? "60", 10);
                        const retryAfterSec =
                            Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 60;
                        rateLimitUntilRef.current = Date.now() + retryAfterSec * 1000;
                        setRateLimitSeconds(retryAfterSec);
                        setRateLimitMessage(
                            `Upload rate limit reached. Retrying in ${retryAfterSec} second${retryAfterSec !== 1 ? "s" : ""}.`,
                        );
                        // Put this item back to pending so it's retried after the wait
                        errorCodeMapRef.current.delete(item.clientUploadId);
                        await updateStatus(item.clientUploadId, "pending");
                        await refreshQueue();
                        break; // exit loop; processQueue will be called again after wait
                    }

                    if (!response.ok) {
                        const data = await response.json().catch(() => null);
                        if (response.status === 402 || data?.code === "QUOTA_EXCEEDED") {
                            const errorMessage =
                                data?.message || "Quota limit reached. Upgrade to Pro to continue.";
                            errorCodeMapRef.current.set(item.clientUploadId, "quota");
                            await updateStatus(item.clientUploadId, "failed", errorMessage);
                            setQuotaExceededMessage(errorMessage);
                            window.dispatchEvent(
                                new CustomEvent("open-upgrade-modal", {
                                    detail: { message: errorMessage, quotaType: data?.quotaType },
                                }),
                            );
                            await refreshQueue();
                            break; // stop loop so remaining queued items do not keep hitting 402
                        }

                        const errorMessage = data?.message || data?.error || `Upload failed (${response.status})`;
                        throw new Error(errorMessage);
                    }

                    const uploaded = (await response.json().catch(() => undefined)) as MediaItem | undefined;
                    errorCodeMapRef.current.delete(item.clientUploadId);
                    await removeFromQueue(item.clientUploadId);
                    setQuotaExceededMessage(null);
                    onUploadSuccess?.(uploaded);
                } catch (err) {
                    const msg = err instanceof Error ? err.message : "Upload failed.";
                    errorCodeMapRef.current.set(item.clientUploadId, "upload_failed");
                    await updateStatus(item.clientUploadId, "failed", msg);
                }

                await refreshQueue();
            }
        } finally {
            processingRef.current = false;
            setIsProcessing(false);
            await refreshQueue();
        }
    }, [onUploadSuccess, refreshQueue]);

    // -----------------------------------------------------------------------
    // Online / offline event listeners
    // -----------------------------------------------------------------------

    useEffect(() => {
        // Initialise queue from IDB and recover interrupted uploads
        async function initQueue() {
            try {
                const all = await getAllUploads();
                // If any item was left in "uploading" state from a previously closed tab/crash,
                // recover it to "failed" so it can be retried or dismissed.
                for (const item of all) {
                    if (item.status === "uploading") {
                        errorCodeMapRef.current.set(item.clientUploadId, "interrupted");
                        await updateStatus(item.clientUploadId, "failed", "Upload interrupted.");
                    }
                }
            } catch {
                // ignore
            }
            await refreshQueue();

            if (navigator.onLine) {
                processQueue();
            }
        }

        initQueue();

        function handleOnline() {
            setIsOnline(true);
            processQueue();
        }
        function handleOffline() {
            setIsOnline(false);
        }

        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);

        return () => {
            window.removeEventListener("online", handleOnline);
            window.removeEventListener("offline", handleOffline);
        };
        // processQueue is stable (useCallback with stable deps)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        function handleBillingUpdated() {
            setQuotaExceededMessage(null);
            if (navigator.onLine) {
                processQueue();
            }
        }

        window.addEventListener("billing-updated", handleBillingUpdated);
        return () => window.removeEventListener("billing-updated", handleBillingUpdated);
    }, [processQueue]);

    // -----------------------------------------------------------------------
    // Public actions
    // -----------------------------------------------------------------------

    const addToQueue = useCallback(
        async (subjectId: string | null, file: File, buffer: ArrayBuffer, caption?: string) => {
            const clientUploadId = generateId();
            const fileType = inferMimeType(file.name, file.type) || file.type || "image/jpeg";

            await enqueue({
                clientUploadId,
                subjectId,
                caption: caption ?? null,
                fileName: file.name,
                fileBuffer: buffer,
                fileType,
                fileSizeBytes: file.size,
            });

            await refreshQueue();

            // Attempt immediate upload if online
            if (navigator.onLine) {
                processQueue();
            }
        },
        [processQueue, refreshQueue],
    );

    const retryFailed = useCallback(() => {
        if (navigator.onLine) {
            processQueue();
        }
    }, [processQueue]);

    const removeItem = useCallback(
        async (clientUploadId: string) => {
            errorCodeMapRef.current.delete(clientUploadId);
            await removeFromQueue(clientUploadId);
            await refreshQueue();
        },
        [refreshQueue],
    );

    const clearFailed = useCallback(async () => {
        await clearFailedUploads();
        await refreshQueue();
    }, [refreshQueue]);

    const clearQuotaError = useCallback(() => {
        setQuotaExceededMessage(null);
    }, []);

    return {
        queue,
        isOnline,
        isProcessing,
        rateLimitMessage,
        rateLimitSeconds,
        quotaExceededMessage,
        clearQuotaError,
        addToQueue,
        retryFailed,
        removeItem,
        clearFailed,
    };
}
