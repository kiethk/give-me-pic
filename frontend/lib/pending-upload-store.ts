// In-memory transfer store for photos and documents picked from the mobile
// CaptureSheet before navigating to (or updating) /dashboard/upload.

export interface PendingUploadPayload {
    files: File[];
    subjectId?: string | null;
}

let pendingPayload: PendingUploadPayload = { files: [] };
const payloadListeners = new Set<(payload: PendingUploadPayload) => void>();

export function setPendingUploadFiles(files: File[], subjectId?: string | null): void {
    pendingPayload = {
        files: [...files],
        ...(subjectId !== undefined ? { subjectId } : {}),
    };
    const snapshot: PendingUploadPayload = {
        files: [...pendingPayload.files],
        ...(pendingPayload.subjectId !== undefined
            ? { subjectId: pendingPayload.subjectId }
            : {}),
    };
    payloadListeners.forEach((listener) => listener(snapshot));
}

export function getPendingUploadFiles(): File[] {
    return pendingPayload.files;
}

export function consumePendingUploadPayload(): PendingUploadPayload {
    const result: PendingUploadPayload = {
        files: [...pendingPayload.files],
        ...(pendingPayload.subjectId !== undefined
            ? { subjectId: pendingPayload.subjectId }
            : {}),
    };
    pendingPayload = { files: [] };
    return result;
}

export function consumePendingUploadFiles(): File[] {
    return consumePendingUploadPayload().files;
}

export function subscribePendingUploadPayload(
    listener: (payload: PendingUploadPayload) => void,
): () => void {
    payloadListeners.add(listener);
    return () => {
        payloadListeners.delete(listener);
    };
}

export function subscribePendingUploadFiles(listener: (files: File[]) => void): () => void {
    return subscribePendingUploadPayload((payload) => listener(payload.files));
}
