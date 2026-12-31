# OCR & RAG Optimization — Batch 1 (Đợt 1) Plan

**Date:** 2026-12-29  
**Scope:** `ingestion-service/` (image preprocessing, Vision encoding/prompt ordering, PDF font corruption escalation), `backend/` (`batchEmbedContents`, L2-normalization, safe chunk overlap)  
**Cross-model review:** Skipped by user choice (proceeding with 12 reconciled single-model adversarial review findings).

## OCR & Indexing Pipeline

```mermaid
flowchart TD
    U["Photo / PDF / DOCX / PPTX"] --> S3["Supabase S3"]
    S3 --> BE["Spring Boot Backend (OcrTransactionService)"]
    BE -->|"POST /v1/jobs + X-Request-Id"| ING["Python ingestion-service (Slim 512MB)"]
    ING --> PDF["PyMuPDF page check (<5ms)"]
    PDF -->|"Clean digital"| NATIVE["Native text (0 tokens)"]
    PDF -->|"Scanned / corrupt font"| PRE["preprocessor.py (EXIF + white-bg RGB + <=1600px + conditional UnsharpMask)"]
    ING -->|"Image / embedded image"| PRE
    PRE --> VLM["Gemini 3.1 Flash-Lite (prompt-before-image, temp default 1.0, mediaResolution)"]
    NATIVE --> MERGE["MediaBlocks"]
    VLM --> MERGE
    MERGE --> CHUNK["ChunkCreationService (~150-char same-page overlap, atomic eq/table/fig)"]
    CHUNK --> EMB["EmbeddingService (batchEmbedContents <=100 + L2-normalize 768-dim)"]
    EMB --> DB[("PostgreSQL + pgvector")]
```

## Reconciled Adversarial Review Findings (12/12)

1. Kept `EmbeddingProvider.embed(String)` as core method so all existing Mockito stubs pass untouched.
2. Kept `document_chunks.content` clean (no hardcoded `[Subject | FileName]` header) and `split()` signature unchanged; all `ChunkCreationServiceTests` assertions remain valid.
3. Capped image encoding at `1600px` `LANCZOS` `JPEG Q85` (not `2048px 4:4:4`) to stay under Vercel `/ai-proxy` `4.5 MB` body limit even on 4-crop batches.
4. Did NOT set `temperature: 0.0` (Gemini 3 docs warn it triggers repetition loops).
5. Included `"model": "models/" + model` in every `batchEmbedContents` request item; fail fast on `429` in `EmbeddingService` (no 303-call retry storm).
6. Deferred asymmetric `taskType` until a full re-embedding migration exists so legacy untyped vectors remain compatible with `RELEVANCE_THRESHOLD = 0.72`; added `NaN`/`Infinity`/zero-norm guards in `l2Normalize`.
7. Deferred dynamic contextual headers to Batch 2 (Hybrid Search RRF) to avoid stale subjects, filename leaks, and prompt injection.
8. Ran `ImageOps.exif_transpose` BEFORE RGB conversion, composited alpha onto white `(255,255,255)`, capped longest edge before NumPy `float32`, never upscaled `<800px`, guarded `<3x3` images.
9. Logged `blur_score`/`glare_ratio` for observability instead of surfacing false-positive white-board glare warnings in `partialWarning`.
10. Preserved `OcrTransactionService` failure messages and completed EN/VI localization.
11. Added optional `media_resolution` parameter with default `None` (backwards compatible) and reordered prompt-before-image in both `extract_single` and `extract_batch`.
12. Expanded `pdf_parser` corruption check beyond `\ufffd` to cover PUA (`U+E000..U+F8FF`) and `(cid:N)`, capped PDF pixmap DPI to prevent decompression bombs, and preprocessed embedded PDF images.
