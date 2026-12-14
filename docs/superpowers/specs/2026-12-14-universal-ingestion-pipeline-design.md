# Milestone A — Universal Ingestion Pipeline (Images + Documents + YOLO Layout + Hybrid OCR)

> **Date:** 2026-12-14
> **Status:** Ready for User Approval (passed Builder Review + Postgres & Security Audit)
> **Program Context:** Milestone A of 4-milestone roadmap:
> 1. **Milestone A (this doc):** Universal Ingestion Pipeline (`PDF`/`DOCX`/`PPTX` + Images with `DocLayout-YOLO` + `PaddleOCR` + `Gemini Vision` hybrid)
> 2. **Milestone B:** AI Study Studio (`Study Guide`, `Flashcards` with Spaced Repetition, `Quiz` with source citations + Freemium quota)
> 3. **Milestone C:** Bilingual (`VI`/`EN`) Storytelling 3D Landing Page at `/`
> 4. **Milestone D:** Native Mobile App (`mobile/` — React Native Expo, sharing Spring Boot REST API)

---

## 1. Intent & Why

Give Me Pic currently processes **images only** via a single `GeminiVisionOcrEngine` call that returns flat Markdown text without spatial layout metadata. To build an AI Study Studio that beats NotebookLM for Vietnamese university students, the underlying data layer must:

1. **Ingest all real study formats** — not just whiteboard/slide photos, but also `PDF`, `DOCX`, and `PPTX` handouts/slides (extracting native text directly at \$0 while automatically running layout + OCR/Vision on embedded images and scanned pages).
2. **Understand visual study content** — slide text, handwritten Vietnamese whiteboard notes, mathematical equations (LaTeX), flowcharts/diagrams, mind maps, and charts/graphs.
3. **Preserve spatial structure (`bbox` + cropped figures)** — knowing *where* on a photo or PDF page each block lives enables:
   - **Exact bounding-box citation highlights** when clicking a citation in `Ask AI` or `Quiz` explanations (a key differentiator over NotebookLM).
   - **Cropped diagram/chart assets** ready to embed inside generated Study Guides and Flashcards in Milestone B.
4. **Reduce LLM dependency & cost** — use self-hosted `DocLayout-YOLO` (ONNX) + `PaddleOCR` (Vietnamese + Latin) for clean printed text (~70–80% of slides/textbooks), reserving `Gemini Vision` strictly for high-value visual regions (diagrams, mind maps, charts, complex math equations, and low-confidence handwriting).

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Accept both **images** (`JPEG`, `PNG`, `WEBP`, `HEIC`) and **documents** (`PDF`, `DOCX`, `PPTX`) through the existing unified `POST /api/media/upload` API (and `Unsorted` inbox / subject assignment flow).
- Introduce a standalone Python `ingestion-service/` (FastAPI + Docker) in the monorepo implementing:
  - Native text extraction for `PDF` (`PyMuPDF`), `DOCX` (`python-docx`), and `PPTX` (`python-pptx`) plus embedded-image / scanned-page detection.
  - Visual layout detection (`DocLayout-YOLO` ONNX) producing typed regions (`text`, `title`, `table`, `equation`, `figure`, `caption`) with normalized `[x1, y1, x2, y2]` bounding boxes (`0.0–1.0`).
  - Hybrid text/visual extraction: `PaddleOCR` (Vietnamese + Latin) for printed text/titles with high confidence; `Gemini Vision` fallback for `figure` (diagrams, mind maps, charts), `equation`, `table` (complex), and low-confidence text (`confidence < 0.85`, e.g., messy handwriting).
  - Automatic cropping of `figure` (diagrams/charts/mind maps) uploaded to S3 for downstream reuse.
- Persist structured `media_blocks` in PostgreSQL alongside `ocr_results`, and link new `document_chunks` to `block_id` + `page_number` so citations carry exact spatial coordinates.
- Refactor `OcrTransactionService` so network/HTTP/S3 calls run **outside** `@Transactional` (preventing DB connection pool exhaustion during multi-second ingestion).
- Enforce Freemium monthly document quotas (`Free`: 5 docs/month, up to 30 PDF/PPTX pages or ~15,000 DOCX words; `Pro`: 100 docs/month, up to 200 PDF/PPTX pages or ~100,000 DOCX words). Documents exceeding the plan's page/word cap are **accepted and indexed up to the cap** with `truncated = true`, `totalPageCount`, and `processedPageCount` surfaced in a clear upgrade banner (upgrading to Pro and clicking Retry indexes the full document).
- Update Web frontend (`frontend/`) to upload documents (via direct presigned S3 upload to bypass Vercel's 4.5 MB proxy limit), display document/image badges + truncation warnings, and highlight citation bounding boxes on source images (and show page references for documents).

### Non-Goals
- Building Study Guide, Flashcard, or Quiz generation UI/endpoints (Milestone B).
- Building the 3D Landing Page at `/` (Milestone C) or React Native Expo app (Milestone D).
- Replacing `gemini-embedding-001` (768-dim) or adding an HNSW vector index before dataset scale justifies it.
- Full-blown interactive PDF canvas annotation/editing; Milestone A shows page numbers + preview/download + cropped figure previews, with bounding-box overlay rendered on image sources (and rendered page thumbnails if generated).

### Anti-Goals (Failure even if technically working)
- **Degrading handwriting/math/diagram accuracy** by forcing pure OCR on regions OCR cannot understand (mind maps, flowcharts, charts, messy Vietnamese handwriting).
- **Holding open Postgres transactions during Python HTTP calls or S3 uploads**, causing connection timeouts under concurrent uploads.
- **Breaking existing CI/CD or local backend tests** when `ingestion-service/` is not running — Spring Boot must cleanly fall back or allow stubbing when `INGESTION_SERVICE_URL` is blank.
- **Breaking backward compatibility** for already-uploaded photos (`media_files` without `media_blocks` or `document_chunks` with `block_id = NULL`).

---

## 3. Architectural Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **Approach 1 (Selected)** | Dedicated Python `ingestion-service/` (FastAPI + `PyMuPDF`/`python-docx`/`python-pptx` + `DocLayout-YOLO` ONNX + `PaddleOCR` Vietnamese/Latin + `Gemini Vision` fallback) called async via job API from Spring Boot | Adds a Python service to deploy (local Docker / Modal / VPS); keeps container lean (no dual PyTorch+PaddlePaddle `VietOCR` bloat); gives full control over YOLO layout, bounding boxes, figure cropping, \$0 printed OCR, and future fine-tuning for Vietnamese whiteboards | **Selected** — best long-term balance of cost autonomy, diagram/handwriting quality, and spatial metadata for Study Studio |
| **Approach 2** | Python `ingestion-service/` powered by `IBM Docling` (all-in-one parser + layout + table + OCR) + `Gemini Vision` fallback | Less glue code and strong table parsing, but heavier RAM footprint (~1.5–2 GB), slower on CPU, harder to swap/fine-tune lightweight YOLO models | Rejected — heavier infra requirement and less flexible for custom Vietnamese whiteboard detection |
| **Approach 3** | Java `PDFBox`/`POI` inside Spring Boot + ultra-light `DocLayout-YOLO` ONNX microservice only for crop/bbox + `Gemini Vision` for all text reading | Lowest server RAM and fastest initial build, but keeps 100% LLM dependency for printed text OCR | Rejected — does not achieve OCR cost/rate-limit autonomy for printed slides & textbooks |

---

## 4. Detailed Architecture & Design (Approach 1)

### 4.1 System Component Flow

```mermaid
flowchart LR
    Client["Web / Future Expo Mobile"] -->|"Images: POST /api/media/upload<br/>Docs: presigned-url + PUT S3 + confirm-upload"| API["Spring Boot MediaController"]
    API -->|Validate quota + magic bytes + S3 object| S3["S3 / Supabase Storage"]
    API -->|Persist media_files status=pending| DB[(PostgreSQL + pgvector)]
    API -->|AFTER_COMMIT MediaUploadedEvent| Async["OcrProcessingService (@Async)"]
    Async -->|Short TX atomic CAS: pending/failed -> processing| DB
    Async -->|"POST /v1/jobs + poll GET /v1/jobs/{id} (outside TX)"| Py["Python ingestion-service (FastAPI)"]
    Py -->|Allowlisted S3 presigned GET| S3
    Py -->|Native text + embedded images| DocParse["PyMuPDF / python-docx / python-pptx"]
    Py -->|Layout regions + bbox| YOLO["DocLayout-YOLO (ONNX)"]
    YOLO -->|Printed text/title| OCR["PaddleOCR (VI + Latin)"]
    YOLO -->|Diagram/Mindmap/Chart/Math/Low-conf| Gemini["Gemini Vision API"]
    Py -->|Direct upload cropped PNGs| S3
    Py -->|JSON: markdown + blocks + croppedStoragePaths| Async
    Async -->|Short TX batch insert: ocr_results + media_blocks + classify| DB
    Async -->|OcrCompletedEvent| Chunk["ChunkCreationService (block-aware)"]
    Chunk -->|ChunksCreatedEvent| Embed["EmbeddingService (768-dim pgvector)"]
```

### 4.2 Python `ingestion-service/` Contract

Directory at monorepo root: `ingestion-service/` (`app/main.py`, `app/parsers/`, `app/vision/`, `Dockerfile`, `requirements.txt`, `tests/`).

- **Authentication:** Shared secret header `X-Ingestion-Secret: <INGESTION_SERVICE_SECRET>` (optional/skipped only when secret is unset in local dev).
- **Health check:** `GET /health` → `{"status": "ok", "modelsLoaded": true}`.
- **Async Job Contract *(Engineering Call — prevents 120s HTTP timeouts & base64 RAM spikes on 30–200 page PDFs)*:**
  - `POST /v1/jobs` (`application/json`) → returns `202 Accepted` with `{"jobId": "..."}`:
    - Inputs: `mediaId`, `sourceType` (`image | pdf | docx | pptx`), `fileName`, `downloadUrl` (short-lived presigned GET URL generated by Spring Boot — avoids piping 25 MB twice through Spring JVM), `cropUploadPrefix` (or pre-issued presigned PUT target / S3 credentials scoped to `users/{userId}/crops/{mediaId}/`), `maxPages` (`30` Free / `200` Pro), `maxWords` (`15000` Free / `100000` Pro for DOCX).
    - *(Small-image fast path: for single images `sourceType=image`, `POST /v1/ingest` may complete inline within a single request or reuse the same job runner with short polling.)*
  - `GET /v1/jobs/{jobId}` → returns `status` (`queued | running | completed | failed`), `progress` (`processedPages`, `totalPages`), and when `completed`:
    ```json
    {
      "engine": "hybrid-yolo-v1",
      "totalPageCount": 45,
      "processedPageCount": 30,
      "truncated": true,
      "partialWarning": null,
      "averageConfidence": 0.93,
      "fullMarkdown": "# Chapter 3: ...",
      "blocks": [
        {
          "pageNumber": 1,
          "blockIndex": 0,
          "blockType": "title",
          "bbox": [0.05, 0.04, 0.92, 0.11],
          "contentMarkdown": "# Chapter 3: ...",
          "ocrEngine": "paddleocr",
          "confidence": 0.97,
          "croppedStoragePath": null
        },
        {
          "pageNumber": 1,
          "blockIndex": 1,
          "blockType": "figure",
          "bbox": [0.10, 0.25, 0.90, 0.68],
          "contentMarkdown": "### Flowchart: HTTP Request Lifecycle\n```mermaid\nflowchart LR\n...\n```",
          "ocrEngine": "gemini-vision",
          "confidence": 0.95,
          "croppedStoragePath": "users/.../crops/.../1_1.png"
        }
      ]
    }
    ```
- **Routing rules inside `ingestion-service/`:**
  1. **`PDF`:** Open with `PyMuPDF`. Record `totalPageCount`; process pages `1..min(totalPageCount, maxPages)` in batches of 5 pages (`truncated = totalPageCount > maxPages`).
     - Extract native text blocks with coordinates (normalized to `[0..1]`).
     - Detect **scanned page** heuristic: if a page has `< 40` extracted characters AND contains an image covering `> 50%` of page area (or has vector drawings/diagrams covering `> 25%` of area), rasterize the page at 150–200 DPI and run the **Visual Pipeline**.
     - Otherwise, emit native text blocks (`ocrEngine: "native-pdf"`, `confidence: 1.0`) AND extract embedded images (`width >= 120px && height >= 120px`) through the **Visual Pipeline** (so diagrams/charts inside digital PDFs are never lost).
  2. **`DOCX` / `PPTX`:**
     - `PPTX`: `totalPageCount` = slide count; process up to `maxPages` slides (`python-pptx`) + embedded images (`>= 120×120px`).
     - `DOCX` *(Engineering Call — no LibreOffice dependency)*: extract paragraphs/tables via `python-docx`, track cumulative word count up to `maxWords` (`15,000` Free / `100,000` Pro); set `totalPageCount = ceil(totalWords / 500)`, `processedPageCount = ceil(processedWords / 500)`, `truncated = totalWords > maxWords`; extract embedded images (`>= 120×120px`) through the **Visual Pipeline**.
  3. **Visual Pipeline (for `image`, scanned PDF pages, and embedded document images):**
     - Run `DocLayout-YOLO` (ONNX Runtime) to detect regions with normalized `bbox` (`[x1, y1, x2, y2]` in `0.0–1.0`) and class (`title`, `text`, `table`, `equation`, `figure`, `caption`), sorted in reading order (top-to-bottom, left-to-right; 2-column aware).
     - If YOLO returns 0 confident boxes (e.g., pure whiteboard close-up), treat full image `[0, 0, 1, 1]` as a single region and route to `Gemini Vision`.
     - For `text` / `title` / `caption`: run `PaddleOCR` (Vietnamese + Latin only — **no `VietOCR`**, avoiding dual PyTorch + PaddlePaddle image bloat). If mean line confidence `>= 0.85` and non-empty → keep OCR result (`ocrEngine: "paddleocr"`). Otherwise → fallback to `Gemini Vision` (`ocrEngine: "gemini-vision"`).
     - For `equation`: route crop to `Gemini Vision` with strict LaTeX prompt (`$$...$$` / `$...$`).
     - For `table`: route crop to `Gemini Vision` to preserve Markdown column alignment.
     - For `figure` (diagrams, flowcharts, mind maps, charts): **always** crop and upload PNG (capped at max 1200px dimension) directly to S3 (`croppedStoragePath`) AND route crop to `Gemini Vision` with a structured visual-understanding prompt (describe chart axes/values, convert flowcharts/mind maps to structured Markdown hierarchy or Mermaid + key takeaways).
  4. **Vision Budget & Partial-Failure Resilience *(Engineering Call)*:**
     - Batch up to 4 small crops (`equation`/`text` fallback) per `Gemini Vision` request where feasible, and enforce a per-document cap of `30` Vision API calls (configurable via `MAX_VISION_CALLS_PER_DOC`).
     - If a Vision call fails after exponential backoff (429/timeout) or exceeds the per-document cap, **do not fail the entire document**: degrade only that block (fall back to `PaddleOCR` text for text/table blocks, or keep `croppedStoragePath` with placeholder `"[Visual diagram — AI description temporarily unavailable]"` for `figure` blocks) and record a non-null `partialWarning` string.
  5. **Gemini API calls from `ingestion-service/`:** Reuse the same `GEMINI_API_BASE_URL` + `GEMINI_PROXY_SECRET` + `GEMINI_API_KEY` env pattern already proven in Spring Boot (so region routing via Vercel US East proxy works identically).

### 4.3 Spring Boot Integration & Degradation Strategy

- **No long-lived DB transactions & duplicate-retry protection:** Refactor `OcrTransactionService` into an orchestrator + short transactional helpers (`tryMarkProcessing`, `persistSuccess`, `persistFailure`) with bounded `statement_timeout` (e.g., 15s for DB writes):
  1. `tryMarkProcessing(mediaId)` — `@Transactional` **atomic compare-and-swap** (`UPDATE media_files SET ocr_status = 'processing', ocr_error = NULL, ocr_warning = NULL WHERE id = :id AND ocr_status IN ('pending', 'failed')`). If 0 rows are updated, abort immediately — prevents duplicate concurrent jobs or deadlocks when a user clicks Retry twice.
  2. Submit async job to `ingestion-service/` (`POST /v1/jobs` with short-lived presigned S3 GET URL) and poll `GET /v1/jobs/{jobId}` with backoff (up to 10 min total timeout for large 200-page PDFs) — **ALL outside any DB transaction**.
  3. Validate every returned `croppedStoragePath` against strict regex `^users/{userId}/crops/{mediaId}/\d+_\d+\.png$` before persisting.
  4. `persistSuccess(mediaId, result)` — `@Transactional`: save/update `ocr_results`, delete stale `media_blocks` for `mediaId` + **batch insert** new `media_blocks` (via JDBC batch size 100 / `JdbcTemplate.batchUpdate` so 200-page PDFs never execute 1,000+ single-row round trips), update `media_files` (`total_page_count`, `processed_page_count`, `truncated`, `ocr_warning`), trigger subject auto-classification, and publish `OcrCompletedEvent`.
  5. **S3 Crop Hygiene (Delete & Retry):** On `MediaService.deleteMedia(...)` and after a successful re-OCR commit, delete orphaned S3 crop objects under `users/{userId}/crops/{mediaId}/` (after DB commit, best-effort with structured logging) so deleted user data does not linger in object storage.
  6. On failure: `persistFailure(mediaId, sanitizedErrorMessage)` — `@Transactional` (log raw stack trace/internal details server-side; persist only user-safe error summary).
- **Clean fallback when `ingestion-service/` is disabled or unavailable:**
  - Config property: `app.ingestion.base-url: ${INGESTION_SERVICE_URL:}`, `app.ingestion.secret: ${INGESTION_SERVICE_SECRET:}`.
  - When `INGESTION_SERVICE_URL` is blank (e.g. CI tests or minimal local dev without Python):
    - For `image`: automatically falls back to existing `GeminiVisionOcrEngine` (producing 1 synthetic `media_block` covering `[0, 0, 1, 1]` or plain `ocr_results`).
    - For `pdf`/`docx`/`pptx`: returns clear actionable error (`"Document ingestion service is not configured"`) instead of crashing silently.

### 4.4 Database Schema Changes (Flyway `V15`)

Follows `.agents/rules/database-schema.md` AND `supabase-postgres-best-practices` (UUID PKs, `TIMESTAMPTZ`, deliberate `ON DELETE`, indexed FKs, `CHECK` constraints, idempotent `DO $$` constraint guards where altering existing tables, JDBC batch inserts):

1. **Extend `media_files`:**
   - `source_type VARCHAR(20) NOT NULL DEFAULT 'image'` + `CHECK (source_type IN ('image', 'pdf', 'docx', 'pptx'))`
   - `total_page_count INTEGER NOT NULL DEFAULT 1` + `CHECK (total_page_count >= 1)`
   - `processed_page_count INTEGER NOT NULL DEFAULT 1` + `CHECK (processed_page_count >= 0 AND processed_page_count <= total_page_count)`
   - `truncated BOOLEAN NOT NULL DEFAULT false`
   - `ocr_warning TEXT` (nullable; stores user-safe truncation or partial-Vision degradation notice)
   - No soft-delete change (inherits existing `media_files` lifecycle).
2. **New table `media_blocks`:**
   - **Relationship:** child of `media_files(id)` (`ON DELETE CASCADE`) and `ocr_results(id)` (`ON DELETE CASCADE`). No soft delete (derived artifact regenerated whenever OCR re-runs).
   - **Change-rate justification:** same low change-rate as `ocr_results` (expensive to compute), separated from `ocr_results` so spatial queries, cropped-figure lookups for Study Guides, and block-level chunk linkage don't bloat `ocr_results` or force rewriting raw Markdown.
   - Columns & Constraints:
     - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
     - `media_id UUID NOT NULL REFERENCES media_files(id) ON DELETE CASCADE`
     - `ocr_result_id UUID NOT NULL REFERENCES ocr_results(id) ON DELETE CASCADE`
     - `page_number INTEGER NOT NULL DEFAULT 1 CHECK (page_number >= 1)`
     - `block_index INTEGER NOT NULL CHECK (block_index >= 0)`
     - `block_type VARCHAR(30) NOT NULL CHECK (block_type IN ('title', 'text', 'table', 'equation', 'figure', 'caption'))`
     - `bbox_json JSONB CHECK (bbox_json IS NULL OR (jsonb_typeof(bbox_json) = 'array' AND jsonb_array_length(bbox_json) = 4))`
     - `cropped_storage_path TEXT` (nullable; S3 object key for cropped `figure`)
     - `content_markdown TEXT NOT NULL`
     - `ocr_engine VARCHAR(30) NOT NULL`
     - `confidence_score REAL CHECK (confidence_score IS NULL OR (confidence_score >= 0.0 AND confidence_score <= 1.0))`
     - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
     - `CONSTRAINT uq_media_blocks_order UNIQUE (media_id, page_number, block_index)`
   - Indexes (**every FK indexed** so `JOIN`s and `ON DELETE CASCADE` never full-scan):
     - `CREATE INDEX idx_media_blocks_media_page ON media_blocks(media_id, page_number, block_index);`
     - `CREATE INDEX idx_media_blocks_ocr_result_id ON media_blocks(ocr_result_id);`
     - `CREATE INDEX idx_media_blocks_figures ON media_blocks(media_id) WHERE block_type = 'figure';` (partial index for fast Study Guide figure retrieval)
3. **Extend `document_chunks`:**
   - `block_id UUID REFERENCES media_blocks(id) ON DELETE SET NULL` (nullable for legacy chunks)
   - `page_number INTEGER CHECK (page_number IS NULL OR page_number >= 1)` (nullable for legacy chunks)
   - `CREATE INDEX idx_document_chunks_block_id ON document_chunks(block_id) WHERE block_id IS NOT NULL;`
   - **Block-aware chunking:** `ChunkingService` splits per `media_block` (merging adjacent small `text`/`title` blocks on the same page up to target chunk size while keeping `equation`, `table`, and `figure` blocks atomic) and inserts chunks in batches so every new chunk knows its exact `page_number` and primary `block_id` → `bbox_json`.
4. **Extend `usage_monthly`:**
   - `documents_uploaded_count INTEGER NOT NULL DEFAULT 0 CHECK (documents_uploaded_count >= 0)`
   - Note on Flyway `V15` migration syntax: PostgreSQL does not support `ADD CONSTRAINT IF NOT EXISTS` — wrap new `ALTER TABLE ... ADD CONSTRAINT` checks in `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = ...) ... END $$;` where appropriate.
   - Updated `BillingPlan` constants:
     - `FREE_MONTHLY_DOCUMENTS = 5`, `FREE_MAX_DOCUMENT_PAGES = 30`, `FREE_MAX_DOCX_WORDS = 15_000`
     - `PRO_MONTHLY_DOCUMENTS = 100`, `PRO_MAX_DOCUMENT_PAGES = 200`, `PRO_MAX_DOCX_WORDS = 100_000`
   - Max upload file size raised cleanly for documents: `25 MB` (configurable via `app.media.max-document-size-bytes`, while images remain `20 MB`).

### 4.5 API-First Contracts (Web + Future Expo Mobile)

1. **Upload Transport *(Engineering Call — bypasses Vercel 4.5 MB proxy limit for 25 MB docs)*:**
   - **Documents (`PDF`, `DOCX`, `PPTX`, up to 25 MB):** use the existing presigned S3 direct-upload flow (`GET /api/media/presigned-url` → direct browser/mobile `PUT` to S3 → `POST /api/media/confirm-upload`), extended to accept `sourceType` and enforce monthly document quota + storage quota before issuing the URL and again atomically on `confirm-upload`. Magic-byte validation (`%PDF-`, ZIP signature for DOCX/PPTX) runs via an S3 byte-range head read during `confirm-upload` (deleting the invalid object if spoofed) and is re-verified in `ingestion-service/`.
   - **Images (`JPEG`, `PNG`, `WEBP`, `HEIC`, up to 20 MB):** continue supporting both `POST /api/media/upload` (including offline IndexedDB queue) and presigned S3 upload.
   - Quota violations return HTTP `402` with `QuotaExceededResponse`.
2. **Asset Delivery *(Engineering Call — avoids 25 MB JVM heap spikes & expired URLs in chat history)*:**
   - Add authenticated streaming endpoints using Spring `InputStreamResource`:
     - `GET /api/media/{id}/file` — streams original PDF/DOCX/PPTX/image with `Content-Type` and `Content-Disposition: inline` (or `attachment` via `?download=true`).
     - `GET /api/media/{id}/blocks/{blockId}/crop` — streams cropped `figure` PNG owned by the authenticated user.
   - Refactor `AwsS3StorageService` to add `InputStream openStream(String objectKey)` and fix `S3Presigner` `pathStyleAccessEnabled(true)` for local MinIO + Supabase S3 parity.
3. **`MediaResponse` DTO** adds:
   - `sourceType`: `"image" | "pdf" | "docx" | "pptx"`
   - `totalPageCount`: `number`
   - `processedPageCount`: `number`
   - `truncated`: `boolean`
   - `ocrWarning`: `string | null`
   - `fileUrl`: `"/api/media/{id}/file"`
4. **`GET /api/media/{id}/blocks`** (new endpoint, auth-guarded by `userId`):
   - Returns ordered list of blocks (`id`, `pageNumber`, `blockIndex`, `blockType`, `bbox`, `croppedImageUrl` pointing to `/api/media/{id}/blocks/{blockId}/crop`, `contentMarkdown`, `ocrEngine`, `confidenceScore`).
5. **`CitationResponse` DTO** (in `/api/chat` and `/api/chat/stream` `citations` event) adds:
   - `sourceType`: `"image" | "pdf" | "docx" | "pptx"`
   - `pageNumber`: `number | null`
   - `blockId`: `UUID | null`
   - `bbox`: `[number, number, number, number] | null`
   - `croppedImageUrl`: `string | null` (`/api/media/{id}/blocks/{blockId}/crop` when citing a `figure` block)

### 4.6 Web Frontend Updates (Milestone A Scope)

- **Upload page (`/dashboard/upload`):** Allow selecting both photos and `PDF`/`DOCX`/`PPTX` files (documents upload via presigned S3 flow with progress indicator; photos continue using offline-capable queue; handle `402` document quota prompt opening `UpgradeProModal`).
- **Subject Detail & Unsorted pages:** Display clean `PDF` / `DOCX` / `PPTX` cards alongside photos (showing page count badge, truncation warning banner *"Indexed 30/45 pages — Upgrade to Pro to index the rest"* when `truncated=true`, OCR/indexing status, and detail modal with extracted Markdown, cropped figures tab, and open/download button).
- **Ask AI Citations (`/dashboard/chat`):**
  - When clicking a citation pointing to an **image** with `bbox`: open the source image modal with a **Cobalt Ink highlight box** drawn over `[x1, y1, x2, y2]` (normalized percentage CSS overlay!).
  - When clicking a citation pointing to a **document**: display page badge (`Page N`) + extracted snippet + cropped figure preview (if figure) + button to open/download source document.
- **Profile Usage Card (`/dashboard/profile`):** Add `Documents this month` progress bar alongside `Photos`, `AI Questions`, and `Storage`.

---

## 5. Security & Threat Model (`security-and-hardening`)

Mapped across all trust boundaries (User → Spring Boot → S3 → Python `ingestion-service/` → `Gemini Vision` → Frontend UI) against OWASP Top 10:2025 and OWASP Top 10 for LLMs (2025):

1. **SSRF & Service-to-Service Auth (`A01:2025`, `A07:2025`):**
   - `ingestion-service/` **fails closed** on startup in non-dev environments if `INGESTION_SERVICE_SECRET` is empty; verifies `X-Ingestion-Secret` using constant-time `hmac.compare_digest`.
   - `downloadUrl` received by `POST /v1/jobs` MUST match an explicit host/scheme allowlist (`STORAGE_ALLOWED_HOSTS`, HTTPS required in prod), forbid HTTP redirects (`allow_redirects=False`), and reject private/loopback/link-local IPv4/IPv6 ranges in prod to prevent SSRF.
   - `mediaId` and `userId` are validated as strict UUIDs; S3 crop keys written by Python and accepted back by Spring Boot must match `^users/{userId}/crops/{mediaId}/\d+_\d+\.png$` (prevents path traversal and cross-tenant overwrite/read).
2. **Untrusted Document Parsing Safety (`A05:2025`, `A06:2025`, `A10:2025`):**
   - Before parsing `DOCX`/`PPTX` (ZIP+XML containers), inspect ZIP metadata: reject total uncompressed size `> 150 MB`, compression ratio `> 100:1`, entry count `> 2,000`, or entries containing `..` / absolute paths (prevents ZIP bombs & Zip Slip).
   - Disable XML external entity resolution (`resolve_entities=False`) and cap decoded image pixel count (`PIL.Image.MAX_IMAGE_PIXELS = 25_000_000`).
   - Run every job inside an isolated `tempfile.TemporaryDirectory()` cleaned up in `finally` with per-job timeout enforcement.
3. **Presigned S3 Upload Integrity & Rate Limiting (`A01:2025`, `A06:2025`):**
   - In `POST /api/media/confirm-upload`: verify `objectKey` strictly starts with `users/{authenticatedUserId}/` (no `..`), run S3 `HeadObject` to confirm **actual uploaded byte size** `<= maxSizeBytes` and fits remaining `storage_quota_bytes`, and run byte-range magic-byte validation (`%PDF-`, ZIP header `PK\x03\x04` for DOCX/PPTX). Immediately delete the S3 object and reject (`400`/`402`) if tampered.
   - Apply `RateLimitInterceptor` to `/api/media/presigned-url` and `/api/media/confirm-upload` alongside `/api/media/upload`.
4. **Stored XSS, Content-Sniffing & Safe LLM Output (`A02:2025`, `LLM05`):**
   - On `GET /api/media/{id}/file` and `GET /api/media/{id}/blocks/{blockId}/crop`: enforce strict `userId` ownership check in SQL (`WHERE id = :id AND user_id = :userId`), derive `Content-Type` from the validated DB `source_type` allowlist, and always send `X-Content-Type-Options: nosniff`. Serve `DOCX`/`PPTX` with `Content-Disposition: attachment` and inline `PDF` with `Content-Security-Policy: default-src 'none'; sandbox` to neutralize embedded PDF scripts/same-origin XSS.
   - Treat all extracted Markdown/Mermaid from OCR and `Gemini Vision` as **untrusted input** (`LLM05`): never enable raw HTML (`rehype-raw`) in `react-markdown`, keep KaTeX safe mode, and use `securityLevel: 'strict'` if Mermaid rendering is enabled.
5. **Prompt Injection & Tenant Isolation in RAG (`LLM01`, `LLM08`, `LLM10`):**
   - Wrap extracted document/OCR text inside explicit untrusted-data delimiters when assembling LLM prompts; enforce tenant isolation (`user_id = :userId`) strictly in SQL on all retrieval, block, and citation queries (never rely on system prompts as an access boundary).
   - Cap Vision calls per document (`MAX_VISION_CALLS_PER_DOC = 30`) and sanitize all error messages stored in `ocr_error` / `ocr_warning` (never expose Python stack traces, internal URLs, S3 bucket names, or raw upstream API responses to clients).
6. **Python Supply Chain Hygiene (`A03:2025`, `LLM03`):**
   - Commit a single authoritative pinned dependency lockfile for `ingestion-service/` (`requirements.txt` / `uv.lock`), pin exact `DocLayout-YOLO` and `PaddleOCR` model versions/checksums, and add `pip-audit` to `.github/workflows/ci.yml`.

---

## 6. Summary of Engineering Calls Made (from Builder Review & Audits)

1. **Lean Python container:** Use `DocLayout-YOLO` (ONNX) + `PaddleOCR` (Vietnamese + Latin) without `VietOCR` (avoids bundling PyTorch alongside PaddlePaddle).
2. **Async job ingestion API:** `POST /v1/jobs` + `GET /v1/jobs/{jobId}` with 5-page batches and direct S3 crop uploads (prevents 120s HTTP timeouts and base64 RAM spikes on 30–200 page PDFs).
3. **Presigned S3 direct upload for 25 MB documents:** Reuses `/presigned-url` + `/confirm-upload` with S3 `HeadObject` size check + byte-range magic-byte validation (bypasses Vercel's 4.5 MB proxy limit and blocks tampered uploads).
4. **DOCX word-count proxy & partial Vision fallback:** Limit DOCX by equivalent words (`15,000` Free / `100,000` Pro) instead of bundling LibreOffice; batch Vision calls + degrade individual failed blocks gracefully instead of aborting whole documents.
5. **Streaming Spring Boot delivery with security headers:** Serve `/api/media/{id}/file` and `/api/media/{id}/blocks/{blockId}/crop` via `InputStreamResource` streaming with `nosniff` + `sandbox` CSP (prevents 25 MB heap spikes, expired presigned URLs, and same-origin PDF XSS).
6. **Postgres concurrency & S3 lifecycle hygiene:** Atomic CAS in `tryMarkProcessing`, FK index on `media_blocks(ocr_result_id)`, `CHECK` constraints, JDBC batch inserts, and S3 crop cleanup on media delete/re-OCR.

---

## 7. What's Left to the Builder

- Exact Python model weights pinning and lazy-loading/caching inside `ingestion-service/Dockerfile` (e.g. `DocLayout-YOLO-DocStructBench` + `PaddleOCR` `vi`/`en` models baked or cached on volume).
- Exact chunk token/character merge thresholds for adjacent `media_blocks` inside `ChunkingService`.
- Exact Gemini Vision prompts for `equation`, `table`, and `figure` (diagram/mind map/chart) blocks, plus unit tests with mocked responses.
- Exact UI styling details for the document preview card and bounding-box highlight pulse animation (must follow `DESIGN.md` tokens).
- Adding a unit test for the existing 429 retry path in `GeminiEmbeddingProviderTests.java` (small pre-existing debt item, can be bundled during backend work).
