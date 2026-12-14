# Milestone A — Universal Ingestion Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable Give Me Pic to ingest both study photos (`JPEG`/`PNG`/`WEBP`/`HEIC`) and documents (`PDF`/`DOCX`/`PPTX`) through a hybrid Python layout+OCR/Vision service, persisting spatial `media_blocks` (bounding boxes + cropped figures) for exact citation highlights and future Study Studio generation.

**Architecture:** A standalone FastAPI service (`ingestion-service/`) handles native document parsing (`PyMuPDF`, `python-docx`, `python-pptx`), visual layout detection (`DocLayout-YOLO` ONNX), printed OCR (`PaddleOCR` VI+Latin), and `Gemini Vision` fallback for diagrams/mind maps/charts/equations/low-confidence handwriting via an async job API (`POST /v1/jobs`, `GET /v1/jobs/{id}`). Spring Boot orchestrates S3 presigned direct uploads for 25 MB documents, runs HTTP job polling outside `@Transactional`, batch-inserts `media_blocks` + block-linked `document_chunks`, streams protected files/crops via `InputStreamResource`, and enriches chat citations for Next.js Web (and future Expo Mobile).

**Tech Stack:** Python 3.11 + FastAPI + PyMuPDF + python-docx + python-pptx + ONNX Runtime (`DocLayout-YOLO`) + PaddleOCR + pytest; Java 21 + Spring Boot 4.1 + Flyway + PostgreSQL/pgvector + AWS SDK S3; Next.js 16.3 + React 19 + TypeScript + Tailwind v4 + Playwright.

**Spec:** [docs/superpowers/specs/2026-12-14-universal-ingestion-pipeline-design.md](file:///d:/Workspace/give-me-pic/docs/superpowers/specs/2026-12-14-universal-ingestion-pipeline-design.md)

## Global Constraints

- **Database conventions:** All PKs are `UUID` (`gen_random_uuid()`), all timestamps are `TIMESTAMPTZ`, Flyway `ddl-auto: validate`, every FK column has an explicit index, PostgreSQL `ALTER TABLE ... ADD CONSTRAINT` uses `DO $$` guards (never `ADD CONSTRAINT IF NOT EXISTS`).
- **Transaction boundary:** No S3 download/upload or HTTP call to `ingestion-service/` may run inside `@Transactional`; `tryMarkProcessing` must use atomic compare-and-swap (`WHERE ocr_status IN ('pending', 'failed')`).
- **Quotas & caps:** Free = `5` docs/month, `30` PDF/PPTX pages, `15,000` DOCX words; Pro = `100` docs/month, `200` PDF/PPTX pages, `100,000` DOCX words; max document upload = `25 MB`, max image = `20 MB`; `MAX_VISION_CALLS_PER_DOC = 30`.
- **Truncation policy:** Documents exceeding page/word limits are accepted and indexed up to the plan cap (`truncated = true`, `totalPageCount`, `processedPageCount`) with an upgrade banner; never silently truncated without UI notice.
- **Security controls:** Fail-closed `X-Ingestion-Secret` (`hmac.compare_digest`) in non-dev; SSRF allowlist (`STORAGE_ALLOWED_HOSTS`, `allow_redirects=False`, reject private/link-local IPs in prod); ZIP bomb caps (`150 MB` uncompressed, `100:1` ratio, `2,000` entries, no `..`); `resolve_entities=False`; `PIL.Image.MAX_IMAGE_PIXELS = 25_000_000`; crop path regex `^users/{userId}/crops/{mediaId}/\d+_\d+\.png$`; `X-Content-Type-Options: nosniff` + `Content-Security-Policy: default-src 'none'; sandbox` on inline PDFs; no `rehype-raw` in frontend Markdown.
- **Fallback & compatibility:** When `INGESTION_SERVICE_URL` is blank (CI / minimal local dev), images fall back cleanly to `GeminiVisionOcrEngine`; legacy photos without `media_blocks` or `block_id` continue working with zero breakage.
- **Git safety (`AGENTS.md`):** Never run `git commit` or `git push` automatically; leave verified changes in the working tree and wait for explicit user confirmation.

## Review Focus

1. **SSRF & missing secret on `ingestion-service/`:** `POST /v1/jobs` given `downloadUrl = http://169.254.169.254/latest/meta-data/` or a redirecting URL must reject with `400` before any network fetch, and non-dev startup with empty `INGESTION_SERVICE_SECRET` must raise on boot *(pinned in Task 1)*.
2. **ZIP bomb / Zip Slip inside `.docx`/`.pptx`:** A crafted archive exceeding 150 MB uncompressed or containing `../evil.xml` must be rejected before `python-docx`/`python-pptx` opens it, with temporary files cleaned in `finally` *(pinned in Task 2)*.
3. **Presigned S3 upload tampering (`confirm-upload`):** Client requesting a presigned URL for a 1 MB PDF but uploading a 30 MB HTML file or passing another user's `objectKey` must receive `400`/`402` and have the invalid S3 object deleted immediately *(pinned in Task 4)*.
4. **Concurrent duplicate Retry race:** Two simultaneous `OcrTransactionService.process(mediaId)` calls must execute only one worker via atomic CAS `tryMarkProcessing` without hitting `uq_media_blocks_order` or deadlocking *(pinned in Task 5)*.
5. **Legacy photos mixed with new block-indexed documents in Chat Citations & Subject Detail:** `CitationResponse` with `blockId = null, bbox = null, sourceType = "image"` must serialize cleanly on backend and render the photo modal without crashing or drawing a broken overlay on frontend *(pinned in Task 6 & Task 8)*.

---

## File Structure Overview

- **`ingestion-service/` (new Python FastAPI microservice):**
  - `app/config.py`, `app/security.py`, `app/models.py`, `app/s3_client.py`, `app/jobs.py`, `app/main.py`
  - `app/parsers/zip_guard.py`, `pdf_parser.py`, `docx_parser.py`, `pptx_parser.py`
  - `app/vision/layout_detector.py`, `ocr_reader.py`, `gemini_vision.py`, `pipeline.py`
  - `requirements.txt`, `Dockerfile`, `tests/`
- **`backend/` (Spring Boot modular monolith):**
  - Flyway: `V15__universal_ingestion_and_media_blocks.sql`
  - Billing: `BillingPlan.java`, `UsageMonthly.java`, `UsageMonthlyRepository.java`, `BillingSummaryResponse.java`, `QuotaService.java`
  - Media Storage & API: `ObjectStorageService.java`, `AwsS3StorageService.java`, `Media.java`, `MediaBlock.java`, `MediaBlockRepository.java`, `DocumentChunk.java`, `MediaResponse.java`, `MediaBlockResponse.java`, `MediaService.java`, `MediaController.java`, `RateLimitInterceptor.java`
  - Ingestion & RAG: `IngestionServiceClient.java`, `OcrStateService.java`, `OcrTransactionService.java`, `ChunkCreationService.java`, `GeminiEmbeddingProviderTests.java`, `CitationResponse.java`, `ChatService.java`
  - Config/CI: `application.yml`, `.env.example`, `.github/workflows/ci.yml`
- **`frontend/` (Next.js App Router):**
  - `lib/api-client.ts`, `components/CitationPreviewModal.tsx`
  - `app/dashboard/upload/page.tsx`, `subjects/[id]/page.tsx`, `unsorted/page.tsx`, `profile/page.tsx`, `chat/page.tsx`
  - `e2e/ui-layout.spec.ts`

---

### Task 1: Python `ingestion-service/` Core App, Security Guards & Async Job API

**Files:**
- Create: `ingestion-service/requirements.txt`
- Create: `ingestion-service/Dockerfile`
- Create: `ingestion-service/app/__init__.py`
- Create: `ingestion-service/app/config.py`
- Create: `ingestion-service/app/security.py`
- Create: `ingestion-service/app/models.py`
- Create: `ingestion-service/app/s3_client.py`
- Create: `ingestion-service/app/jobs.py`
- Create: `ingestion-service/app/main.py`
- Test: `ingestion-service/tests/test_security_and_jobs.py`

**Interfaces:**
- Produces HTTP API:
  - `GET /health` → `{"status": "ok", "modelsLoaded": bool}`
  - `POST /v1/jobs` (`X-Ingestion-Secret` header; JSON `CreateJobRequest(mediaId: UUID, userId: UUID, sourceType: Literal["image","pdf","docx","pptx"], fileName: str, downloadUrl: str, maxPages: int, maxWords: int)`) → `202` `{"jobId": str}`
  - `GET /v1/jobs/{jobId}` → `JobStatusResponse(jobId, status: Literal["queued","running","completed","failed"], processedPages: int, totalPages: int, result: IngestionResult | None, error: str | None)`
- Produces Python helpers consumed by Task 2:
  - `app.security.validate_download_url(url: str, allowed_hosts: set[str], allow_http_local: bool) -> str`
  - `app.security.build_crop_object_key(user_id: UUID, media_id: UUID, page_number: int, block_index: int) -> str`
  - `app.s3_client.CropUploader.upload_png(object_key: str, png_bytes: bytes) -> str`
  - `app.models.IngestionBlock`, `app.models.IngestionResult`

- [ ] **Step 1: Write failing pytest suite in `ingestion-service/tests/test_security_and_jobs.py`**
  Test cases with exact assertions:
  1. `test_startup_fails_closed_in_prod_without_secret`: `Settings(env="production", ingestion_service_secret="")` raises `ValueError`.
  2. `test_jobs_endpoint_rejects_missing_or_wrong_secret`: `POST /v1/jobs` without `X-Ingestion-Secret` or with wrong secret returns `401`.
  3. `test_ssrf_blocks_metadata_private_ip_and_unlisted_host`: `validate_download_url("http://169.254.169.254/latest/meta-data/", {"s3.example.com"}, False)` and `validate_download_url("https://evil.com/a.pdf", {"s3.example.com"}, False)` raise `ValueError`; valid `https://s3.example.com/bucket/key` succeeds.
  4. `test_crop_key_enforces_uuid_prefix`: `build_crop_object_key(uid, mid, 2, 5)` returns `f"users/{uid}/crops/{mid}/2_5.png"` and rejects negative page/block numbers.
  5. `test_submit_and_poll_job_lifecycle`: mocking the pipeline runner, `POST /v1/jobs` returns `202` with `jobId` and `GET /v1/jobs/{jobId}` returns `status == "completed"` with `IngestionResult`.

- [ ] **Step 2: Run pytest to verify failure**
  Run: `python -m pytest ingestion-service/tests/test_security_and_jobs.py -v`
  Expected: FAIL (`ModuleNotFoundError: No module named 'app'`).

- [ ] **Step 3: Create pinned `ingestion-service/requirements.txt`, `Dockerfile`, and core `app/` modules**
  - Pin exact versions in `requirements.txt` (`fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`, `httpx`, `boto3`, `PyMuPDF`, `python-docx`, `python-pptx`, `Pillow`, `onnxruntime`, `paddleocr`, `paddlepaddle`, `pytest`).
  - `config.py`: `Settings` reading `ENV`, `INGESTION_SERVICE_SECRET`, `STORAGE_ALLOWED_HOSTS`, `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `GEMINI_API_KEY`, `GEMINI_API_BASE_URL`, `GEMINI_PROXY_SECRET`, `OCR_MODEL`, `MAX_VISION_CALLS_PER_DOC=30`; validate fail-closed secret when `ENV != "dev"`.
  - `security.py`: constant-time `hmac.compare_digest` dependency for `X-Ingestion-Secret`; `validate_download_url` resolving DNS via `socket.getaddrinfo`, rejecting loopback/private/link-local/reserved IPs via `ipaddress` when not `allow_http_local`, checking exact host in `allowed_hosts`, enforcing `https` in prod; `httpx.Client(follow_redirects=False)` download helper.
  - `s3_client.py`: `CropUploader` using `boto3` S3 client (`addressing_style: path`) uploading PNG crops only to validated `build_crop_object_key(...)`.
  - `jobs.py` & `main.py`: bounded `ThreadPoolExecutor` job manager with TTL eviction of completed jobs (e.g. 30 min), per-job `tempfile.TemporaryDirectory()` cleanup in `finally`, sanitized error messages (log tracebacks server-side only).
  - `Dockerfile`: Python 3.11-slim, non-root user, pinned `requirements.txt` install, `HEALTHCHECK` on `/health`.

- [ ] **Step 4: Run pytest to verify Task 1 passes**
  Run: `python -m pytest ingestion-service/tests/test_security_and_jobs.py -v`
  Expected: 5/5 PASS.

---

### Task 2: Python Document Parsers (`PDF`, `DOCX`, `PPTX`) & Hybrid Visual Pipeline (`DocLayout-YOLO` + `PaddleOCR` + `Gemini Vision`)

**Files:**
- Create: `ingestion-service/app/parsers/__init__.py`
- Create: `ingestion-service/app/parsers/zip_guard.py`
- Create: `ingestion-service/app/parsers/pdf_parser.py`
- Create: `ingestion-service/app/parsers/docx_parser.py`
- Create: `ingestion-service/app/parsers/pptx_parser.py`
- Create: `ingestion-service/app/vision/__init__.py`
- Create: `ingestion-service/app/vision/layout_detector.py`
- Create: `ingestion-service/app/vision/ocr_reader.py`
- Create: `ingestion-service/app/vision/gemini_vision.py`
- Create: `ingestion-service/app/vision/pipeline.py`
- Modify: `ingestion-service/app/jobs.py` (wire `IngestionPipeline.run(...)`)
- Test: `ingestion-service/tests/test_parsers_and_pipeline.py`

**Interfaces:**
- Consumes: `app.models.IngestionBlock`, `IngestionResult`, `app.s3_client.CropUploader`, `app.security.build_crop_object_key`, `app.config.Settings` (Task 1).
- Produces:
  - `app.parsers.zip_guard.validate_zip_archive(path: Path, max_uncompressed_bytes: int = 150*1024*1024, max_ratio: float = 100.0, max_entries: int = 2000) -> None`
  - `app.vision.pipeline.IngestionPipeline.process(file_path: Path, source_type: str, user_id: UUID, media_id: UUID, max_pages: int, max_words: int) -> IngestionResult`

- [ ] **Step 1: Write failing tests in `ingestion-service/tests/test_parsers_and_pipeline.py`**
  Test cases with exact assertions:
  1. `test_zip_guard_rejects_zip_bomb_and_zip_slip`: archive with `../evil.xml` or `ratio > 100` or `uncompressed > 150MB` raises `ValueError`.
  2. `test_pdf_parser_extracts_native_text_and_truncates_at_max_pages`: synthetic 5-page PDF with `max_pages=3` returns `totalPageCount == 5`, `processedPageCount == 3`, `truncated is True`, native blocks with `ocrEngine == "native-pdf"` and normalized `bbox` in `[0.0, 1.0]`.
  3. `test_pdf_parser_routes_scanned_page_to_visual_pipeline`: page with `< 40` chars + full-page image triggers mocked `VisualPipeline` and preserves returned `bbox` blocks.
  4. `test_docx_parser_enforces_word_limit_and_computes_page_proxy`: synthetic DOCX with 1,200 words and `max_words=600` returns `truncated is True`, `totalPageCount == 3`, `processedPageCount == 2` (`ceil(words/500)`).
  5. `test_visual_pipeline_routes_printed_text_to_paddle_and_figure_to_gemini_with_crop`: mocked YOLO returning `[title, figure, equation]` calls `PaddleOCR` for `title` (kept when `conf >= 0.85`), uploads PNG crop for `figure`, calls `GeminiVision` for `figure` and `equation`.
  6. `test_visual_pipeline_degrades_gracefully_on_vision_cap_and_429`: when `max_vision_calls=1` or Gemini raises `429`, remaining figure block keeps `croppedStoragePath` with `"[Visual diagram — AI description temporarily unavailable]"`, `partialWarning` is non-null, and job still returns `completed`.

- [ ] **Step 2: Run pytest to verify failure**
  Run: `python -m pytest ingestion-service/tests/test_parsers_and_pipeline.py -v`
  Expected: FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implement parsers, `zip_guard`, `DocLayout-YOLO` ONNX wrapper, `PaddleOCR` wrapper, `GeminiVisionClient`, and `IngestionPipeline`**
  - Set `PIL.Image.MAX_IMAGE_PIXELS = 25_000_000` at module init.
  - `zip_guard.py`: inspect `zipfile.ZipFile.infolist()` before `python-docx`/`python-pptx` loads anything; reject `..`, leading `/`, `> 2000` entries, `> 150MB` uncompressed, or ratio `> 100`.
  - `pdf_parser.py`: `PyMuPDF` (`fitz`) reading in 5-page batches, normalizing block bboxes to `[x1/w, y1/h, x2/w, y2/h]`, detecting scanned/vector-heavy pages (`< 40` chars + image `> 50%` or drawings `> 25%` area → rasterize 150–200 DPI) and extracting embedded images `>= 120×120px`.
  - `docx_parser.py` & `pptx_parser.py`: call `validate_zip_archive` first; extract text/tables + embedded images `>= 120×120px`; enforce `resolve_entities=False` on XML parsing.
  - `layout_detector.py`: ONNX Runtime wrapper for `DocLayout-YOLO` sorting boxes in 2-column-aware reading order; fallback to full image `[0, 0, 1, 1]` if 0 confident boxes.
  - `ocr_reader.py`: `PaddleOCR` (`lang="vi"`, Latin+Vietnamese) returning text + mean confidence.
  - `gemini_vision.py`: `httpx` client reusing `GEMINI_API_BASE_URL` + `X-Gemini-Proxy-Secret` (`GEMINI_PROXY_SECRET`) + `GEMINI_API_KEY`, supporting batching up to 4 small crops per request, exponential backoff on 429, and strict per-document cap `MAX_VISION_CALLS_PER_DOC`.
  - `pipeline.py`: assemble `fullMarkdown`, `blocks`, `averageConfidence`, `partialWarning`, and wire into `jobs.py`.

- [ ] **Step 4: Run full Python test suite**
  Run: `python -m pytest ingestion-service/tests -v`
  Expected: All Task 1 + Task 2 tests PASS.

---

### Task 3: Database Migration `V15`, Entities & Quota/Billing Extensions

**Files:**
- Create: `backend/src/main/resources/db/migration/V15__universal_ingestion_and_media_blocks.sql`
- Create: `backend/src/main/java/com/givemepic/backend/media/entity/MediaBlock.java`
- Create: `backend/src/main/java/com/givemepic/backend/media/repository/MediaBlockRepository.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/entity/Media.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/entity/DocumentChunk.java`
- Modify: `backend/src/main/java/com/givemepic/backend/billing/entity/UsageMonthly.java`
- Modify: `backend/src/main/java/com/givemepic/backend/billing/repository/UsageMonthlyRepository.java`
- Modify: `backend/src/main/java/com/givemepic/backend/billing/service/BillingPlan.java`
- Modify: `backend/src/main/java/com/givemepic/backend/billing/dto/BillingSummaryResponse.java`
- Modify: `backend/src/main/java/com/givemepic/backend/billing/service/QuotaService.java`
- Test: `backend/src/test/java/com/givemepic/backend/billing/service/QuotaServiceIntegrationTests.java`

**Interfaces:**
- Produces:
  - `Media`: fields `sourceType`, `totalPageCount`, `processedPageCount`, `truncated`, `ocrWarning`.
  - `MediaBlock`: entity mapped to `media_blocks` (`id`, `mediaId`, `ocrResultId`, `pageNumber`, `blockIndex`, `blockType`, `bboxJson`, `croppedStoragePath`, `contentMarkdown`, `ocrEngine`, `confidenceScore`, `createdAt`).
  - `MediaBlockRepository`: `findByMediaIdOrderByPageNumberAscBlockIndexAsc(UUID mediaId)`, `findByIdAndMediaId(UUID id, UUID mediaId)`, `deleteByMediaId(UUID mediaId)`, `findCroppedPathsByMediaId(UUID mediaId)`.
  - `DocumentChunk`: nullable fields `blockId: UUID`, `pageNumber: Integer`.
  - `BillingPlan`: `FREE_MONTHLY_DOCUMENTS = 5`, `FREE_MAX_DOCUMENT_PAGES = 30`, `FREE_MAX_DOCX_WORDS = 15_000`, `PRO_MONTHLY_DOCUMENTS = 100`, `PRO_MAX_DOCUMENT_PAGES = 200`, `PRO_MAX_DOCX_WORDS = 100_000`.
  - `QuotaService`: `consumeDocumentQuota(UUID userId, long fileSizeBytes)`, `checkDocumentQuota(UUID userId, long fileSizeBytes)`, `maxDocumentPagesFor(UUID userId)`, `maxDocxWordsFor(UUID userId)`; `BillingSummaryResponse` adds `int documentsUsed, int documentsLimit`.

- [ ] **Step 1: Add failing integration tests in `QuotaServiceIntegrationTests.java`**
  Test cases with exact assertions:
  1. `freeUserDocumentQuotaBlocksOnSixthDocument`: 5 calls to `consumeDocumentQuota(userId, 1024)` succeed; 6th throws `QuotaExceededException` with resource `"documents"`.
  2. `proUserDocumentQuotaAllowsUpTo100AndReturns200MaxPages`: `maxDocumentPagesFor(proUserId) == 200`, `maxDocxWordsFor(proUserId) == 100_000`; `getSummary(freeUserId)` returns `documentsLimit == 5`.

- [ ] **Step 2: Run test to verify failure**
  Run: `cd backend; .\mvnw.cmd test -Dtest=QuotaServiceIntegrationTests`
  Expected: FAIL (compilation error — `consumeDocumentQuota` not defined).

- [ ] **Step 3: Write `V15__universal_ingestion_and_media_blocks.sql` and update entities/repositories/QuotaService**
  - `V15` must include:
    - `ALTER TABLE media_files` adding `source_type`, `total_page_count`, `processed_page_count`, `truncated`, `ocr_warning` + `DO $$` guarded `CHECK` constraints (`source_type IN ('image','pdf','docx','pptx')`, `total_page_count >= 1`, `processed_page_count >= 0 AND processed_page_count <= total_page_count`).
    - `CREATE TABLE media_blocks` with all columns, `CHECK` constraints (`page_number >= 1`, `block_index >= 0`, `block_type IN (...)`, `bbox_json` 4-element array check, `confidence_score` `0.0..1.0`), `UNIQUE (media_id, page_number, block_index)`, AND **3 indexes**: `idx_media_blocks_media_page`, `idx_media_blocks_ocr_result_id` (FK index!), and partial `idx_media_blocks_figures`.
    - `ALTER TABLE document_chunks` adding `block_id UUID REFERENCES media_blocks(id) ON DELETE SET NULL`, `page_number INTEGER`, `CHECK (page_number IS NULL OR page_number >= 1)`, and partial index `idx_document_chunks_block_id`.
    - `ALTER TABLE usage_monthly` adding `documents_uploaded_count INTEGER NOT NULL DEFAULT 0` with `CHECK (documents_uploaded_count >= 0)`.
  - Update `UsageMonthlyRepository` with atomic `tryIncrementDocuments(UUID id, UUID userId, String yearMonth, int limit)` mirroring `tryIncrementPhotos`.
  - Update `BillingSummaryResponse` and all callers/tests (`BillingControllerIntegrationTests`).

- [ ] **Step 4: Run backend tests for billing + Hibernate `ddl-auto: validate` context boot**
  Run: `cd backend; .\mvnw.cmd test -Dtest=QuotaServiceIntegrationTests,BillingControllerIntegrationTests,BackendApplicationTests`
  Expected: PASS (Flyway `V15` applies cleanly and Hibernate validates all entities).

---

### Task 4: S3 Storage Streaming/Head/Range/Prefix-Delete & Hardened Presigned Upload/Delivery Endpoints

**Files:**
- Modify: `backend/src/main/java/com/givemepic/backend/media/storage/ObjectStorageService.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/storage/AwsS3StorageService.java`
- Create: `backend/src/main/java/com/givemepic/backend/media/dto/MediaBlockResponse.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/dto/MediaResponse.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/service/MediaService.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/controller/MediaController.java`
- Modify: `backend/src/main/java/com/givemepic/backend/common/ratelimit/RateLimitInterceptor.java`
- Modify: `backend/src/main/resources/application.yml` (add `app.media.max-document-size-bytes: 26214400`)
- Test: `backend/src/test/java/com/givemepic/backend/media/controller/MediaControllerIntegrationTests.java`
- Test: `backend/src/test/java/com/givemepic/backend/media/storage/S3PathTest.java`

**Interfaces:**
- Consumes: `Media`, `MediaBlock`, `MediaBlockRepository`, `QuotaService.consumeDocumentQuota`/`checkDocumentQuota` (Task 3).
- Produces:
  - `ObjectStorageService`: adds `long getObjectSize(String objectKey)`, `byte[] downloadRange(String objectKey, long startInclusive, long endInclusive)`, `InputStream openStream(String objectKey)`, `void deleteByPrefix(String prefix)`.
  - `MediaController` REST endpoints:
    - `GET /api/media/presigned-url` (accepts `sourceType` optional or inferred from `contentType`/`fileName`; enforces photo vs document quota + max size `20MB`/`25MB`)
    - `POST /api/media/confirm-upload` (verifies `objectKey` starts with `users/{userId}/` and no `..`, verifies real S3 `HeadObject` size & magic bytes `%PDF-`/`PK\x03\x04`, deletes invalid S3 object on failure, consumes photo or document quota)
    - `GET /api/media/{id}/file` (streams `InputStreamResource` with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` on inline PDF, `Content-Disposition: attachment` on DOCX/PPTX)
    - `GET /api/media/{id}/blocks` → `List<MediaBlockResponse>`
    - `GET /api/media/{id}/blocks/{blockId}/crop` (streams cropped figure PNG with ownership check + `nosniff`)
  - `MediaResponse`: adds `sourceType`, `totalPageCount`, `processedPageCount`, `truncated`, `ocrWarning`, `fileUrl`.

- [ ] **Step 1: Add failing tests in `MediaControllerIntegrationTests.java` and `S3PathTest.java`**
  Test cases with exact assertions:
  1. `confirmUploadAcceptsValidPdfAndConsumesDocumentQuota`: stubbed S3 returns `%PDF-1.7` range bytes and size `500_000`; `POST /api/media/confirm-upload` returns `201` with `sourceType == "pdf"`, `fileUrl == "/api/media/{id}/file"`.
  2. `confirmUploadRejectsTamperedSizeOrMagicBytesAndDeletesS3Object`: stubbed S3 returns HTML bytes `<html>` or size `> 25MB` → returns `400` and verifies `objectStorageService.delete(objectKey)` was called.
  3. `confirmUploadRejectsCrossTenantObjectKeyPrefix`: `objectKey = "users/<otherUserId>/a.pdf"` or `"users/<userId>/../other/a.pdf"` → returns `403`/`400` without persisting.
  4. `getMediaFileSetsSecurityHeadersForPdfAndAttachmentForDocx`: `GET /api/media/{id}/file` returns `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox` for PDF, and `Content-Disposition` containing `attachment` for DOCX; another user receives `403`/`404`.
  5. `deleteMediaCleansUpCropPrefixAfterCommit`: deleting a media item invokes `objectStorageService.deleteByPrefix("users/" + userId + "/crops/" + mediaId + "/")`.
  6. `presignedUrlAndConfirmUploadEnforceRateLimit`: `RateLimitInterceptor` covers `/api/media/presigned-url` and `/api/media/confirm-upload`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend; .\mvnw.cmd test -Dtest=MediaControllerIntegrationTests,S3PathTest`
  Expected: FAIL.

- [ ] **Step 3: Implement storage extensions, hardened presigned/confirm flow, streaming `/file` & `/crop` endpoints, `/blocks`, and rate-limit coverage**
  - In `AwsS3StorageService`, set `S3Configuration.builder().pathStyleAccessEnabled(true).build()` on `S3Presigner` as well as `S3Client`.
  - Validate MIME + magic bytes: PDF (`25 50 44 46 2D`), DOCX/PPTX (`50 4B 03 04` ZIP signature), images (`JPEG`/`PNG`/`WEBP`/`HEIC`).
  - Derive `Content-Type` on `/file` strictly from validated DB `sourceType` / allowlisted MIME (never echo arbitrary client MIME).

- [ ] **Step 4: Run tests to verify Task 4 passes**
  Run: `cd backend; .\mvnw.cmd test -Dtest=MediaControllerIntegrationTests,S3PathTest`
  Expected: PASS.

---

### Task 5: Non-Transactional Ingestion Orchestrator, Python `IngestionServiceClient`, Block-Aware Chunking & 429 Debt Test

**Files:**
- Create: `backend/src/main/java/com/givemepic/backend/media/service/IngestionServiceClient.java`
- Create: `backend/src/main/java/com/givemepic/backend/media/service/OcrStateService.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/service/OcrTransactionService.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/service/ChunkCreationService.java`
- Modify: `backend/src/main/resources/application.yml` (add `app.ingestion.base-url`, `app.ingestion.secret`, `spring.jpa.properties.hibernate.jdbc.batch_size: 100`, `order_inserts: true`)
- Modify: `.env.example` (document `INGESTION_SERVICE_URL`, `INGESTION_SERVICE_SECRET`)
- Modify: `.github/workflows/ci.yml` (add Python `ingestion-service` pytest + `pip-audit` job)
- Test: `backend/src/test/java/com/givemepic/backend/media/service/OcrProcessingServiceTests.java`
- Test: `backend/src/test/java/com/givemepic/backend/media/service/ChunkCreationServiceTests.java`
- Test: `backend/src/test/java/com/givemepic/backend/media/service/GeminiEmbeddingProviderTests.java`

**Interfaces:**
- Consumes: `Media`, `MediaBlock`, `MediaBlockRepository`, `QuotaService.maxDocumentPagesFor`/`maxDocxWordsFor` (Task 3); `ObjectStorageService.createDownloadUrl`/`deleteByPrefix` (Task 4); Python `/v1/jobs` API (Task 1–2).
- Produces:
  - `OcrStateService`: `boolean tryMarkProcessing(UUID mediaId)`, `void persistSuccess(UUID mediaId, IngestionOutcome outcome)`, `void persistFailure(UUID mediaId, String sanitizedError)`.
  - `IngestionServiceClient`: `boolean isConfigured()`, `IngestionOutcome ingest(Media media, String downloadUrl, int maxPages, int maxWords)`.
  - `ChunkCreationService.createChunks(UUID mediaId, UUID ocrResultId)`: when `media_blocks` exist, creates block-aware `DocumentChunk` rows with populated `blockId` and `pageNumber` (batch-saved); falls back to raw `OcrResult.rawText` chunking for legacy media without blocks.

- [ ] **Step 1: Add failing unit/integration tests**
  Test cases with exact assertions:
  1. `OcrProcessingServiceTests.tryMarkProcessingAtomicCasPreventsDuplicateConcurrentRuns`: calling `tryMarkProcessing(mediaId)` twice returns `true` then `false`; second invocation exits without calling `IngestionServiceClient`.
  2. `OcrProcessingServiceTests.rejectsTamperedCropPathFromPythonService`: response with `croppedStoragePath = "users/<other>/crops/..."` fails validation and is not persisted.
  3. `OcrProcessingServiceTests.fallsBackToGeminiVisionWhenIngestionUrlIsBlank`: for `sourceType="image"` with blank `INGESTION_SERVICE_URL`, uses `GeminiVisionOcrEngine`; for `sourceType="pdf"`, marks `ocr_status="failed"` with user-safe message `"Document ingestion service is not configured"`.
  4. `ChunkCreationServiceTests.createsBlockAwareChunksKeepingEquationsAndFiguresAtomic`: given 3 blocks `[title, text, figure]` on page 2, produces chunks with `pageNumber == 2`, `figure` in its own atomic chunk with `blockId == figureBlock.id`.
  5. `GeminiEmbeddingProviderTests.embedRetriesOn429HonoringRetryAfterHeader`: mocked `RestClient` returns `429` with `Retry-After: 0` then `200` with 768-dim vector → succeeds on 2nd attempt (closes pre-existing technical debt in `docs/plan.md`).

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend; .\mvnw.cmd test -Dtest=OcrProcessingServiceTests,ChunkCreationServiceTests,GeminiEmbeddingProviderTests`
  Expected: FAIL.

- [ ] **Step 3: Implement `IngestionServiceClient`, `OcrStateService`, refactored `OcrTransactionService`, block-aware `ChunkCreationService`, and CI job**
  - Remove `@Transactional` from `OcrTransactionService.process(UUID mediaId)` so S3 presigned URL creation and `IngestionServiceClient` polling execute strictly outside DB transactions.
  - Validate every `croppedStoragePath` against `^users/{userId}/crops/{mediaId}/\d+_\d+\.png$`.
  - Sanitize caught exceptions before calling `persistFailure` (log full stack trace server-side; persist only bounded generic message).
  - Batch-insert `media_blocks` and `document_chunks` using JDBC batching (`hibernate.jdbc.batch_size=100`, `order_inserts=true`) and delete stale S3 crops after successful re-OCR commit.
  - Add `ingestion-service` job to `.github/workflows/ci.yml` running `pytest` + `pip-audit -r ingestion-service/requirements.txt`.

- [ ] **Step 4: Run full backend test suite**
  Run: `cd backend; .\mvnw.cmd test -Dtest=OcrProcessingServiceTests,ChunkCreationServiceTests,GeminiEmbeddingProviderTests`
  Expected: PASS.

---

### Task 6: Spatial Chat Citations (`bbox`, `pageNumber`, `sourceType`, `croppedImageUrl`) & Prompt-Injection Delimiters

**Files:**
- Modify: `backend/src/main/java/com/givemepic/backend/chat/dto/CitationResponse.java`
- Modify: `backend/src/main/java/com/givemepic/backend/chat/service/ChatService.java`
- Test: `backend/src/test/java/com/givemepic/backend/chat/controller/ChatControllerIntegrationTests.java`
- Test: `backend/src/test/java/com/givemepic/backend/chat/controller/ChatStreamingControllerTests.java`

**Interfaces:**
- Consumes: `Media` (`sourceType`), `MediaBlock` (`bboxJson`, `croppedStoragePath`, `blockType`), `DocumentChunk` (`blockId`, `pageNumber`) (Tasks 3–5).
- Produces:
  - `CitationResponse(UUID chunkId, UUID mediaId, String fileName, String imageUrl, Double similarityScore, String sourceType, Integer pageNumber, UUID blockId, List<Double> bbox, String croppedImageUrl)`.

- [ ] **Step 1: Add failing tests in `ChatControllerIntegrationTests.java` and `ChatStreamingControllerTests.java`**
  Test cases with exact assertions:
  1. `citationsIncludeSpatialMetadataForBlockLinkedChunks`: chat response & SSE `citations` event return `sourceType`, `pageNumber == 2`, `blockId`, `bbox == [0.1, 0.2, 0.8, 0.5]`, and `croppedImageUrl == "/api/media/{mediaId}/blocks/{blockId}/crop"` for a `figure` block.
  2. `citationsRemainBackwardCompatibleForLegacyChunksWithoutBlock`: legacy chunk (`blockId == null`) returns `sourceType == "image"`, `pageNumber == null`, `blockId == null`, `bbox == null`, `croppedImageUrl == null`.
  3. `chatPromptWrapsRetrievedContextInUntrustedDocumentDelimiters`: prompt passed to `LlmProvider` wraps chunk content in `<document_content>...</document_content>` with system instruction treating enclosed text strictly as untrusted study data.

- [ ] **Step 2: Run chat tests to verify failure**
  Run: `cd backend; .\mvnw.cmd test -Dtest=ChatControllerIntegrationTests,ChatStreamingControllerTests`
  Expected: FAIL.

- [ ] **Step 3: Update `CitationResponse` and `ChatService`**
  - Batch-fetch `MediaBlock`s by referenced `blockId`s in `ChatService` (avoid N+1 queries on citations!).
  - Keep strict `user_id = :userId` filter in all vector retrieval and history queries.
  - Wrap retrieved context chunks in `<document_content>` delimiters.

- [ ] **Step 4: Run full backend test suite**
  Run: `cd backend; .\mvnw.cmd verify`
  Expected: ALL backend unit & integration tests PASS.

---

### Task 7: Frontend API Client, Document Upload (`PDF`/`DOCX`/`PPTX`), Profile Document Quota & Subject/Unsorted Document Cards

**Files:**
- Modify: `frontend/lib/api-client.ts`
- Modify: `frontend/app/dashboard/upload/page.tsx`
- Modify: `frontend/app/dashboard/subjects/[id]/page.tsx`
- Modify: `frontend/app/dashboard/unsorted/page.tsx`
- Modify: `frontend/app/dashboard/profile/page.tsx`

**Interfaces:**
- Consumes: Task 3–6 backend REST contracts (`MediaResponse`, `MediaBlockResponse`, `BillingSummaryResponse`, `CitationResponse`, `/presigned-url`, `/confirm-upload`, `/api/media/{id}/file`, `/api/media/{id}/blocks`).
- Produces:
  - `frontend/lib/api-client.ts`: updated `MediaItem` (`sourceType`, `totalPageCount`, `processedPageCount`, `truncated`, `ocrWarning`, `fileUrl`), `MediaBlock`, `Citation` (`sourceType`, `pageNumber`, `blockId`, `bbox`, `croppedImageUrl`), `BillingSummary` (`documentsUsed`, `documentsLimit`), and `getMediaBlocks(mediaId: string): Promise<MediaBlock[]>`.

- [ ] **Step 1: Update TypeScript types & API functions in `frontend/lib/api-client.ts`**
  - Extend `MediaItem`, `Citation`, `BillingSummary`, add `MediaBlock` & `getMediaBlocks(mediaId)`.
  - Ensure `uploadMedia(...)` sends `sourceType` (`image | pdf | docx | pptx`) and uses the direct presigned S3 flow for documents (and images) without exceeding `25 MB` for docs / `20 MB` for images.

- [ ] **Step 2: Update `upload/page.tsx` to support `PDF`, `DOCX`, and `PPTX` alongside photos**
  - Update file picker `accept` to include `.pdf,.docx,.pptx` + image types; validate client-side size (`25 MB` docs, `20 MB` images) with clear error message.
  - Render clean Lucide document icons (`FileText` / `Presentation`) for staged documents; bypass IndexedDB offline blob queue for large documents (upload directly via presigned S3 with progress bar, displaying clear offline notice if user is offline when selecting a document).
  - Surface `402` `"documents"` quota error cleanly and trigger `open-upgrade-modal`.

- [ ] **Step 3: Update `subjects/[id]/page.tsx`, `unsorted/page.tsx`, and `profile/page.tsx`**
  - Render document cards (`PDF` / `DOCX` / `PPTX` badge + `N pages` label + truncation warning banner `"Indexed {processed}/{total} pages — Upgrade to Pro to index the rest"` linking to `UpgradeProModal`).
  - Add document detail modal displaying extracted Markdown (`react-markdown` with **no `rehype-raw`**), cropped figures tab (loading `/api/media/{id}/blocks`), and Open / Download buttons hitting `/api/media/{id}/file`.
  - Add `Documents this month` progress bar (`documentsUsed / documentsLimit`) with `font-mono tabular-nums` in `profile/page.tsx`.

- [ ] **Step 4: Run frontend lint and production build**
  Run: `npm --prefix frontend run lint; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`
  Expected: 0 ESLint errors, clean TypeScript + Next.js production build.

---

### Task 8: Frontend Citation Bounding-Box Highlight Overlay & Playwright E2E Verification

**Files:**
- Create: `frontend/components/CitationPreviewModal.tsx`
- Modify: `frontend/app/dashboard/chat/page.tsx`
- Modify: `frontend/e2e/ui-layout.spec.ts`

**Interfaces:**
- Consumes: `Citation` (`sourceType`, `pageNumber`, `blockId`, `bbox`, `croppedImageUrl`), `getMediaBlocks` from `frontend/lib/api-client.ts` (Task 7).
- Produces: `CitationPreviewModal({ citation, onClose })` rendering:
  - Image source with normalized percentage CSS Cobalt Ink highlight box (`left: x1*100%`, `top: y1*100%`, `width: (x2-x1)*100%`, `height: (y2-y1)*100%`, `data-testid="citation-bbox-highlight"`) when `bbox` is a valid 4-number tuple; omits overlay cleanly when `bbox` is null (legacy photo).
  - Document source (`pdf`/`docx`/`pptx`) with `Page N` badge, cropped figure image preview (when `croppedImageUrl` present), extracted block snippet, and `Open source file` button (`/api/media/{id}/file`).

- [ ] **Step 1: Extend `frontend/e2e/ui-layout.spec.ts` with Milestone A UI tests**
  Add mocked Playwright specs asserting:
  1. On `/dashboard/chat`, clicking an image citation with `bbox: [0.1, 0.2, 0.8, 0.5]` opens `CitationPreviewModal` and renders `[data-testid="citation-bbox-highlight"]` with matching percentage styles; clicking a legacy citation (`bbox: null`) opens the image modal with 0 highlight boxes and 0 console errors.
  2. Clicking a PDF citation with `pageNumber: 3` and `croppedImageUrl` shows `"Page 3"` badge and figure preview image.
  3. On `/dashboard/subjects/[id]`, a truncated PDF (`truncated: true, processedPageCount: 30, totalPageCount: 45`) displays the `"30/45"` upgrade warning banner.
  4. On `/dashboard/profile`, `Documents this month` usage bar renders with `font-mono`.

- [ ] **Step 2: Run Playwright test to verify new assertions fail before implementation**
  Run: `npx --prefix frontend playwright test e2e/ui-layout.spec.ts`
  Expected: New Milestone A tests FAIL.

- [ ] **Step 3: Implement `CitationPreviewModal.tsx` and wire into `frontend/app/dashboard/chat/page.tsx`**
  - Keep existing `typewriterTimerRef`, `QuotaExceededError` rollback, and mobile `BottomSheet` untouched.
  - Ensure all tokens follow `DESIGN.md` (zero stray hex colors, `lucide-react` icons, `react-markdown` without `rehype-raw`).

- [ ] **Step 4: Run final verification across all 3 projects (Python + Backend + Frontend)**
  - Python: `python -m pytest ingestion-service/tests -v`
  - Backend: `cd backend; .\mvnw.cmd verify`
  - Frontend: `npm --prefix frontend run lint; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }; if ($LASTEXITCODE -eq 0) { npx --prefix frontend playwright test e2e/ui-layout.spec.ts }`
  - Trail check: `trail check`
  Expected: All suites PASS with 0 errors. Leave changes uncommitted and present summary + `git status` to user for explicit commit approval (`AGENTS.md`).
