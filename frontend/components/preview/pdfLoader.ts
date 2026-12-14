import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

export async function getPdfJs() {
    if (!pdfjsPromise) {
        pdfjsPromise = import("pdfjs-dist").then((mod) => {
            if (typeof window !== "undefined" && !mod.GlobalWorkerOptions.workerSrc) {
                mod.GlobalWorkerOptions.workerSrc = new URL(
                    "pdfjs-dist/build/pdf.worker.min.mjs",
                    import.meta.url,
                ).toString();
            }
            return mod;
        });
    }
    return pdfjsPromise;
}

export async function openPdfDocument(src: string | File): Promise<{
    loadingTask: PDFDocumentLoadingTask;
    doc: PDFDocumentProxy;
}> {
    const pdfjs = await getPdfJs();
    const verbosity = pdfjs.VerbosityLevel?.ERRORS ?? 0;

    let loadingTask: PDFDocumentLoadingTask;
    if (typeof src === "string") {
        loadingTask = pdfjs.getDocument({
            url: src,
            withCredentials: true,
            verbosity,
        });
    } else {
        const data = await src.arrayBuffer();
        loadingTask = pdfjs.getDocument({
            data,
            verbosity,
        });
    }

    const doc = await loadingTask.promise;
    return { loadingTask, doc };
}
