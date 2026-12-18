# Milestone B — AI Study Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the AI Study Studio (`/dashboard/studio`) enabling students to turn uploaded photos and PDF/DOCX/PPTX notes per Subject into editable Study Guides (with embedded cropped figures), SM-2 Spaced Repetition Flashcards, and interactive Quizzes — all backed by verifiable spatial citations (`bbox` / `pageNumber`) and Freemium monthly quotas.

**Architecture:** A new `com.givemepic.backend.studio` Spring Boot module backed by Flyway `V16` (6 normalized relational tables + `usage_monthly.studio_generations_count`) dispatches async generation via `studioTaskExecutor` strictly outside `@Transactional`, buffering Gemini `streamGenerateContent` JSON (`responseMimeType: "application/json"`) so Vercel `/ai-proxy` never times out. The Next.js frontend adds `Study Studio` as a 4th primary nav item with an Antigravity-style Subject tree in the sidebar portal, reusing `CitationPreviewModal` (including PDF canvas `bbox` highlights) across Study Guides, Flashcard backs, and Quiz explanations.

**Tech Stack:** Java 21 + Spring Boot 4.1 + Flyway + PostgreSQL + Jackson + JUnit 5/MockMvc; Next.js 16.3 + React 19 + TypeScript + Tailwind v4 + `react-markdown`/`rehype-katex` + Playwright.

**Spec:** [docs/superpowers/specs/2026-12-16-ai-study-studio-design.md](file:///d:/Workspace/give-me-pic/docs/superpowers/specs/2026-12-16-ai-study-studio-design.md)

## Global Constraints

- **Database conventions:** All PKs are `UUID` (`gen_random_uuid()`), all timestamps are `TIMESTAMPTZ`, Flyway `ddl-auto: validate`, `flashcards.ease_factor` is `DOUBLE PRECISION` (mapped to Java `Double`), every FK column has an explicit index, partial indexes `WHERE status = 'generating'` exist on `study_guides`/`flashcard_decks`/`quizzes`, `ALTER TABLE ... ADD CONSTRAINT` uses `DO $$` guards, `@Id @GeneratedValue` left `null` before `saveAll()` for JDBC batching (`batch_size=100`), and every `@Modifying` query carries `(clearAutomatically = true, flushAutomatically = true)` for OSIV safety.
- **Transaction boundary & concurrency:** Never run Gemini HTTP calls inside `@Transactional`; use dedicated `studioTaskExecutor`, `@EnableScheduling` + `@Scheduled(fixedDelay = 120_000)` + `ApplicationReadyEvent` stale-job sweeper (>10 min), `TaskRejectedException` refund guard, `PESSIMISTIC_WRITE` row lock on `POST /flashcards/{cardId}/review`, max `2` concurrent `generating` jobs per user, and `409 Conflict` on `DELETE`/`PATCH` while `status = 'generating'`.
- **Quotas & refunds:** `FREE_MONTHLY_STUDIO_GENERATIONS = 5`, `PRO_MONTHLY_STUDIO_GENERATIONS = 100`; atomic increment on `POST /generate` (HTTP `402` on exceed) persisting `quota_year_month` on the artifact row; conditional `UPDATE ... SET status = 'failed' WHERE id = :id AND status = 'generating'` refunding `GREATEST(0, studio_generations_count - 1)` **ONLY when `rowsUpdated == 1`**.
- **Canonical SM-2:** `again` (`q=1`) → `repetitions=0, intervalDays=0, easeFactor=max(1.3, ef-0.2), nextReviewAt=now+10m`; `hard/good/easy` (`q=3/4/5`) → rep 0: `1d` (`4d` for `easy`), rep 1: `6d`, rep >= 2: `max(1, round(interval * ef * (0.8|1.0|1.3)))`, `ef = max(1.3, ef + (0.1 - (5-q)*(0.08 + (5-q)*0.02)))`.
- **Security controls:** Strict `user_id` ownership checks on every endpoint; `subjectId` required on `POST /generate` (`is_archived = false`) and every `mediaId` (`@Size(max = 20)`) validated against both `userId` and `subjectId` (`ocr_status='completed'`); escape `</?document_content\b` inside untrusted OCR text before wrapping in `<document_content>` delimiters; filter every LLM `sourceRef`/`embeddedFigureRef` against owned `blockRefMap`; strict image regex `^/api/media/[0-9a-fA-F-]{36}/blocks/[0-9a-fA-F-]{36}/crop$` in Study Guide `ReactMarkdown` AND server-side `PATCH` (`@Size(max = 200_000)`, owned `mediaId`), block ALL `<img>` in Flashcard/Quiz Markdown, zero `rehype-raw`; server-side quiz scoring rejecting duplicate/unknown `questionId`s & non-ready quizzes; dedicated `ActionType.STUDIO` in `RateLimitingService`; `Cache-Control: no-store` on Studio GET endpoints.
- **UI & repo conventions:** Zero decorative colored dots or rainbow subject stripes, English UI copy (`"Study Studio this month"` everywhere), top-level Java imports only, hide raw technical image filenames, unified `max-w-5xl` containers, `CitationPreviewModal` keyed by `chunkId ?? blockId ?? mediaId:pageNumber`, mobile Subject filter + collapsed desktop sidebar recovery on `/dashboard/studio`, full `@media print` shell height/overflow override, never commit/push without explicit user confirmation (`AGENTS.md`).

## Review Focus

1. **Atomic quota refund, delete-while-generating & stale-job sweeper:** `markFailedAndRefund` must refund ONLY on `WHERE status = 'generating'` (`updated == 1`), `DELETE` while `generating` returns `409`, and `@Scheduled` sweeper + `TaskRejectedException` never leave rows stuck in `generating` *(pinned in Task 3 & Task 4)*.
2. **Soft-archived Subject (`is_archived = true`) handling:** Deleting a Subject via `DELETE /api/subjects/{id}` sets `is_archived = true` (not SQL `DELETE`); `POST /generate` must reject archived subjects (`400`), and `/dashboard/studio` must group both `subjectId === null` AND `!activeSubjectIds.has(subjectId)` under `Unassigned` & `All subjects` *(pinned in Task 4, Task 6 & Task 8)*.
3. **LLM hallucinated `sourceRef`, external image exfiltration & `<document_content>` breakout:** Strict regex `^/api/media/{uuid}/blocks/{uuid}/crop$` blocks `//evil.com`, reference-style images, and `/api/media/../` traversal in Study Guides; Flashcards/Quizzes block all `<img>`; `</document_content>` in OCR text is escaped *(pinned in Task 2, Task 3, Task 4 & Task 7)*.
4. **`CitationPreviewModal` contract + Quiz scoring exploits + SM-2 lock:** Studio citations populate `imageUrl` and key `CitationPreviewContent` safely without `chunkId`; `POST /attempts` rejects duplicate `questionId`s & `generating` quizzes; `POST /review` uses `PESSIMISTIC_WRITE`; `Practice all` makes 0 `POST /review` calls *(pinned in Task 4, Task 5, Task 7 & Task 8)*.
5. **Gemini SSE timeouts (`X-Proxy-Secret`, `app.studio.model`, 55s read timeout) & Multi-page Print CSS + Mobile Subject Filter:** `GeminiLlmProvider` uses `GeminiClientSupport.PROXY_SECRET_HEADER` + `app.studio.model` + explicit connect/read timeouts + `finishReason` checks; mobile `375×812` has Subject filter & zero overflow; `@media print` overrides `h-full overflow-hidden` shell *(pinned in Task 2, Task 6, Task 7 & Task 8)*.

---

## File Structure Overview

- **`backend/` (Spring Boot):**
  - Flyway: `V16__create_study_studio_tables.sql`
  - Billing: `BillingPlan.java`, `UsageMonthly.java`, `UsageMonthlyRepository.java`, `BillingSummaryResponse.java`, `QuotaService.java`
  - Common/Media: `AsyncConfig.java`, `WebMvcConfig.java`, `RateLimitInterceptor.java`, `LlmProvider.java`, `GeminiLlmProvider.java`, `application.yml`, `.env.example`
  - New `com.givemepic.backend.studio` module:
    - `entity/`: `StudyGuide.java`, `FlashcardDeck.java`, `Flashcard.java`, `Quiz.java`, `QuizQuestion.java`, `QuizAttempt.java`
    - `repository/`: `StudyGuideRepository.java`, `FlashcardDeckRepository.java`, `FlashcardRepository.java`, `QuizRepository.java`, `QuizQuestionRepository.java`, `QuizAttemptRepository.java`
    - `dto/`: `GenerateGuideRequest.java`, `GenerateDeckRequest.java`, `GenerateQuizRequest.java`, `UpdateStudyGuideRequest.java`, `ReviewFlashcardRequest.java`, `SubmitQuizAttemptRequest.java`, `StudioOverviewResponse.java`, `StudyGuideResponse.java`, `FlashcardDeckDetailResponse.java`, `FlashcardItemResponse.java`, `QuizDetailResponse.java`, `QuizQuestionResponse.java`, `QuizAttemptResponse.java`
    - `event/`: `StudioGenerationRequestedEvent.java`
    - `service/`: `StudioContextBuilder.java`, `StudioStateService.java`, `StudioGenerationService.java`, `FlashcardReviewService.java`, `StudioService.java`
    - `controller/`: `StudioController.java`
- **`frontend/` (Next.js App Router):**
  - `lib/api-client.ts` (Studio types & API client methods)
  - `app/dashboard/layout.tsx`, `app/dashboard/profile/page.tsx`, `components/UpgradeProModal.tsx`
  - `components/studio/GenerateStudioModal.tsx`, `components/studio/FlashcardSessionPlayer.tsx`
  - `app/dashboard/studio/page.tsx`, `guides/[id]/page.tsx`, `decks/[id]/page.tsx`, `review/page.tsx`, `quizzes/[id]/page.tsx`
  - `e2e/ui-layout.spec.ts`

---

### Task 1: Flyway `V16`, Studio Entities/Repositories & Studio Quota Billing

**Files:**
- Create: `backend/src/main/resources/db/migration/V16__create_study_studio_tables.sql`
- Create: `backend/src/main/java/com/givemepic/backend/studio/entity/{StudyGuide,FlashcardDeck,Flashcard,Quiz,QuizQuestion,QuizAttempt}.java`
- Create: `backend/src/main/java/com/givemepic/backend/studio/repository/{StudyGuide,FlashcardDeck,Flashcard,Quiz,QuizQuestion,QuizAttempt}Repository.java`
- Modify: `backend/src/main/java/com/givemepic/backend/billing/{service/BillingPlan,entity/UsageMonthly,repository/UsageMonthlyRepository,dto/BillingSummaryResponse,service/QuotaService}.java`
- Test: `backend/src/test/java/com/givemepic/backend/billing/service/QuotaServiceIntegrationTests.java`

**Interfaces:**
- Produces:
  - `BillingPlan`: `FREE_MONTHLY_STUDIO_GENERATIONS = 5`, `PRO_MONTHLY_STUDIO_GENERATIONS = 100`.
  - `BillingSummaryResponse`: adds `int studioGenerationsUsed, int studioGenerationsLimit`.
  - `QuotaService`: `String consumeStudioGenerationQuota(UUID userId)` (returns UTC `yearMonth` for refund tracking; throws `QuotaExceededException("studio", ...)` when exceeded), `void refundStudioGenerationQuota(UUID userId, String yearMonth)`.
  - `FlashcardRepository`: `findByDeckIdOrderByCardIndexAsc(UUID deckId)`, `countByUserIdAndNextReviewAtLessThanEqual(UUID userId, Instant now)`, `findTop50ByUserIdAndNextReviewAtLessThanEqualOrderByNextReviewAtAsc(UUID userId, Instant now)`, `findByIdAndUserId(UUID id, UUID userId)`, plus subject-filtered due query.

- [ ] **Step 1: Add failing integration tests in `QuotaServiceIntegrationTests.java`**
  Test cases:
  1. `freeUserStudioQuotaBlocksOnSixthGenerationAndRefundRestoresSlot`: 5 calls to `consumeStudioGenerationQuota(userId)` succeed; 6th throws `QuotaExceededException` with resource `"studio"`; calling `refundStudioGenerationQuota(userId, yearMonth)` decrements count to 4 and allows a subsequent generation; extra refunds clamp at 0.
  2. `billingSummaryIncludesStudioGenerationLimits`: `getSummary(freeUserId)` returns `studioGenerationsLimit == 5`, `getSummary(proUserId)` returns `studioGenerationsLimit == 100`.

- [ ] **Step 2: Run test to verify failure**
  Run: `cd backend; .\mvnw.cmd test "-Dtest=QuotaServiceIntegrationTests"`
  Expected: FAIL (compilation error — `consumeStudioGenerationQuota` not defined).

- [ ] **Step 3: Write `V16__create_study_studio_tables.sql`, Studio entities/repositories, and Billing updates**
  - `V16` creates all 6 tables (`study_guides`, `flashcard_decks`, `flashcards`, `quizzes`, `quiz_questions`, `quiz_attempts`) with `quota_year_month VARCHAR(7) NOT NULL` on the 3 parent tables, `ease_factor DOUBLE PRECISION NOT NULL DEFAULT 2.5` (Java `Double`) on `flashcards`, every FK indexed, partial indexes `WHERE status = 'generating'` on all 3 parent tables, `CHECK` constraints (`status`, `ease_factor >= 1.3`, `options_json` 4-element array, `correct_option_index BETWEEN 0 AND 3`, `score <= total_questions`), `ON DELETE SET NULL` on `subject_id`/`source_media_id`/`source_block_id`, `ON DELETE CASCADE` on `user_id`/`deck_id`/`quiz_id`, and `ALTER TABLE usage_monthly ADD COLUMN studio_generations_count INTEGER NOT NULL DEFAULT 0` with `DO $$` guarded `CHECK (studio_generations_count >= 0)`.
  - Add batch query methods `MediaBlockRepository.findByMediaIdInOrderByMediaIdAscPageNumberAscBlockIndexAsc(Collection<UUID>)` and `OcrResultRepository.findByMediaIdIn(Collection<UUID>)` (zero N+1!), plus `PESSIMISTIC_WRITE` `FlashcardRepository.findByIdAndUserIdForUpdate(UUID id, UUID userId)` and single `GROUP BY` / `DISTINCT ON` summary projections for `overview`.
  - Add `tryIncrementStudioGenerations` and `decrementStudioGenerations` (`GREATEST(0, studio_generations_count - 1)`) in `UsageMonthlyRepository`, annotated with `@Modifying(clearAutomatically = true, flushAutomatically = true)` for OSIV safety.
  - Add a Postgres JSONB round-trip test (`save` → `flush` → `clear` → `findById`) verifying Hibernate 7 JSONB deserialization for `citations_json`, `options_json`, `answers_json`.
  - Update `BillingSummaryResponse` and all existing test callers (`BillingControllerIntegrationTests`).

- [ ] **Step 4: Run tests and verify Flyway + Hibernate `ddl-auto: validate`**
  Run: `cd backend; .\mvnw.cmd test "-Dtest=QuotaServiceIntegrationTests,BillingControllerIntegrationTests,BackendApplicationTests"`
  Expected: PASS.

---

### Task 2: SSE-Buffered `LlmProvider.generateJson`, `studioTaskExecutor`, Rate Limiting & `StudioContextBuilder`

**Files:**
- Modify: `backend/src/main/java/com/givemepic/backend/common/config/AsyncConfig.java` (add `@EnableScheduling` + `studioTaskExecutor`)
- Modify: `backend/src/main/java/com/givemepic/backend/common/config/WebMvcConfig.java` (add `"/api/studio/**"` rate-limit pattern)
- Modify: `backend/src/main/java/com/givemepic/backend/common/ratelimit/RateLimitingService.java` (add dedicated `ActionType.STUDIO`, e.g. 10 req/hour)
- Modify: `backend/src/main/java/com/givemepic/backend/common/ratelimit/RateLimitInterceptor.java` (normalized URI check routing `POST /api/studio/*/generate` to `ActionType.STUDIO`)
- Modify: `backend/src/main/java/com/givemepic/backend/media/service/LlmProvider.java`
- Modify: `backend/src/main/java/com/givemepic/backend/media/service/GeminiLlmProvider.java` (inject `app.studio.model`, use `GeminiClientSupport.PROXY_SECRET_HEADER` `X-Proxy-Secret`, explicit connect 10s / read 55s timeouts, `Retry-After` header propagation, `finishReason` check, `maxOutputTokens: 4096`)
- Modify: `backend/src/main/resources/application.yml` & `.env.example` (add `app.studio.model: ${GEMINI_STUDIO_MODEL:${GEMINI_CHAT_MODEL:gemini-3.1-flash-lite}}`)
- Create: `backend/src/main/java/com/givemepic/backend/studio/service/StudioContextBuilder.java`
- Test: `backend/src/test/java/com/givemepic/backend/media/service/GeminiLlmProviderStreamingTests.java`
- Test: `backend/src/test/java/com/givemepic/backend/studio/service/StudioContextBuilderTests.java`

**Interfaces:**
- Consumes: `MediaRepository`, `MediaBlockRepository`, `OcrResultRepository`, `GeminiClientSupport`.
- Produces:
  - `LlmProvider.generateJson(String prompt): String` (buffers SSE `streamGenerateContent` chunks with `generationConfig: { responseMimeType: "application/json", temperature: 0.3 }`).
  - `StudioContextBuilder.build(UUID userId, UUID subjectId, List<UUID> requestedMediaIds)`: returns `StudioPromptContext(String formattedContext, Map<String, OwnedBlockRef> refMap, List<UUID> resolvedMediaIds)` where `formattedContext.length() <= 40_000`, every block is wrapped in `<document_content ref="B1" ...>...</document_content>`, legacy media without `media_blocks` synthesizes a block from `ocr_results.raw_text`, and cross-tenant or wrong-subject `mediaIds` throw `400`/`404`.

- [ ] **Step 1: Write failing unit tests in `GeminiLlmProviderStreamingTests.java` and `StudioContextBuilderTests.java`**
  Test cases:
  1. `generateJsonBuffersStreamedSseChunksAndSendsJsonMimeType`: asserts request payload includes `"responseMimeType":"application/json"` and concatenates streamed SSE chunks into valid JSON string.
  2. `contextBuilderRejectsForeignOrWrongSubjectMediaAndCapsAt40kChars`: verifies foreign `mediaId` or media from another subject throws `ResponseStatusException(BAD_REQUEST/NOT_FOUND)`; oversized blocks cap cleanly at `<= 40_000` chars while preserving `figure` and `equation` blocks and wrapping every block in `<document_content ref="B...">...</document_content>`.
  3. `contextBuilderFallsBackToOcrResultForLegacyMediaWithoutBlocks`: media with 0 `media_blocks` produces a valid `B1` ref from `ocr_results.raw_text`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend; .\mvnw.cmd test "-Dtest=GeminiLlmProviderStreamingTests,StudioContextBuilderTests"`
  Expected: FAIL.

- [ ] **Step 3: Implement `generateJson`, `studioTaskExecutor`, `@EnableScheduling`, `ActionType.STUDIO` rate-limit hook, and `StudioContextBuilder`**
  - Keep top-level Java imports only.
  - Use `GeminiClientSupport.PROXY_SECRET_HEADER` (`X-Proxy-Secret`), inject `app.studio.model` into `GeminiLlmProvider`, set explicit connect (10s) and read (55s) timeouts, copy `Retry-After` headers on 429, fail cleanly on `finishReason = MAX_TOKENS` / `SAFETY`, and escape `</?document_content\b` in block bodies inside `StudioContextBuilder` (using batched `findByMediaIdIn` queries, rejecting archived subjects and `@Size(max = 20)` `mediaIds`).

- [ ] **Step 4: Run tests to verify Task 2 passes**
  Run: `cd backend; .\mvnw.cmd test "-Dtest=GeminiLlmProviderStreamingTests,StudioContextBuilderTests"`
  Expected: PASS.

---

### Task 3: Async `StudioGenerationService`, `StudioStateService`, Safe LLM Output Validation & Quota Refund

**Files:**
- Create: `backend/src/main/java/com/givemepic/backend/studio/event/StudioGenerationRequestedEvent.java`
- Create: `backend/src/main/java/com/givemepic/backend/studio/service/StudioStateService.java`
- Create: `backend/src/main/java/com/givemepic/backend/studio/service/StudioGenerationService.java`
- Test: `backend/src/test/java/com/givemepic/backend/studio/service/StudioGenerationServiceTests.java`

**Interfaces:**
- Consumes: `StudioContextBuilder`, `LlmProvider.generateJson`, `QuotaService.refundStudioGenerationQuota`, Studio repositories (Tasks 1–2).
- Produces:
  - `StudioGenerationRequestedEvent(String artifactType, UUID artifactId, UUID userId, UUID subjectId, List<UUID> sourceMediaIds, int requestedCount, String quotaYearMonth)`.
  - `StudioStateService`: short `@Transactional` methods `persistGuideReady`, `persistDeckReady`, `persistQuizReady`, `markFailedAndRefund(String artifactType, UUID artifactId, UUID userId, String sanitizedError)` (atomic conditional `UPDATE ... SET status = 'failed' WHERE id = :id AND status = 'generating'` refunding `quota_year_month` **ONLY when `updated == 1`**), and both `@EventListener(ApplicationReadyEvent.class)` and `@Scheduled(fixedDelay = 120_000)` `recoverStaleGeneratingJobs()` (marks `generating` rows older than 10 min as `failed` and refunds only when conditional update succeeds).
  - `StudioGenerationService`: `@Async("studioTaskExecutor") @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)` handler running strictly **outside `@Transactional`** (plus `TaskRejectedException` catch/refund guard).

- [ ] **Step 1: Write failing tests in `StudioGenerationServiceTests.java`**
  Test cases:
  1. `guideGenerationEmbedsOnlyOwnedFigureCropsAndDropsHallucinatedRefs`: mocked JSON containing valid `B2` (`figure` with `croppedStoragePath`) + fake `B999` + raw external `![evil](https://evil.com/x.png)` embeds `/api/media/{m}/blocks/{b}/crop` for `B2`, strips/blocks external image URL, ignores `B999`, and marks `status == "ready"`.
  2. `deckAndQuizGenerationPersistValidatedCardsAndQuestions`: mocked JSON with 1 invalid quiz question (only 2 options) and 2 valid questions skips/sanitizes invalid option arrays, validates `correctOptionIndex` in `0..3`, resolves owned `sourceBlockId`, and persists cleanly.
  3. `generationFailureMarksFailedSanitizesErrorAndRefundsQuotaOnce`: mocked `generateJson` throwing `RuntimeException("internal http://secret-host 503")` sets `status == "failed"`, stores generic user-safe error without internal URL, and invokes `quotaService.refundStudioGenerationQuota` exactly **once** (a second concurrent `markFailedAndRefund` call affects 0 rows and triggers 0 extra refunds).

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend; .\mvnw.cmd test "-Dtest=StudioGenerationServiceTests"`
  Expected: FAIL.

- [ ] **Step 3: Implement `StudioGenerationRequestedEvent`, `StudioStateService`, and `StudioGenerationService`**
  - Strip markdown fences (` ```json ... ``` `) defensively before Jackson parsing.
  - Sanitize any external Markdown image syntax `![alt](http...)` in LLM Study Guide output so only verified `/api/media/{mediaId}/blocks/{blockId}/crop` paths are embedded.
  - Persist `flashcards` and `quiz_questions` via `saveAll` leveraging Hibernate JDBC batching (`batch_size=100`).

- [ ] **Step 4: Run tests to verify Task 3 passes**
  Run: `cd backend; .\mvnw.cmd test "-Dtest=StudioGenerationServiceTests"`
  Expected: PASS.

---

### Task 4: SM-2 `FlashcardReviewService`, `StudioService` & `StudioController` REST API

**Files:**
- Create: `backend/src/main/java/com/givemepic/backend/studio/dto/{GenerateGuideRequest,GenerateDeckRequest,GenerateQuizRequest,UpdateStudyGuideRequest,ReviewFlashcardRequest,SubmitQuizAttemptRequest,StudioOverviewResponse,StudyGuideResponse,FlashcardDeckDetailResponse,FlashcardItemResponse,QuizDetailResponse,QuizQuestionResponse,QuizAttemptResponse}.java`
- Create: `backend/src/main/java/com/givemepic/backend/studio/service/FlashcardReviewService.java`
- Create: `backend/src/main/java/com/givemepic/backend/studio/service/StudioService.java`
- Create: `backend/src/main/java/com/givemepic/backend/studio/controller/StudioController.java`
- Test: `backend/src/test/java/com/givemepic/backend/studio/service/FlashcardReviewServiceTests.java`
- Test: `backend/src/test/java/com/givemepic/backend/studio/controller/StudioControllerIntegrationTests.java`

**Interfaces:**
- Consumes: Tasks 1–3 repositories/services, `MediaBlockRepository.findByIdIn`, `MediaRepository`, `SubjectRepository`, `CitationResponse`.
- Produces REST API under `/api/studio`:
  - `GET /api/studio/overview?subjectId=`
  - `POST /api/studio/guides/generate` (`202`), `GET /api/studio/guides/{id}`, `PATCH /api/studio/guides/{id}`, `DELETE /api/studio/guides/{id}` (`204`)
  - `POST /api/studio/decks/generate` (`202`), `GET /api/studio/decks/{id}`, `GET /api/studio/flashcards/due?subjectId=`, `POST /api/studio/flashcards/{cardId}/review`, `DELETE /api/studio/decks/{id}` (`204`)
  - `POST /api/studio/quizzes/generate` (`202`), `GET /api/studio/quizzes/{id}`, `POST /api/studio/quizzes/{id}/attempts` (`201`, server-side scoring), `DELETE /api/studio/quizzes/{id}` (`204`)

- [ ] **Step 1: Write failing unit & integration tests**
  Test cases:
  1. `FlashcardReviewServiceTests`: verify exact SM-2 math for `again` (`rep=0, interval=0, ef=max(1.3, ef-0.2), nextReviewAt=+10m`), `hard`, `good` (`rep0->1d, rep1->6d, rep2->round(6*ef)`), `easy` (`rep0->4d`), and `easeFactor` floor `1.3`.
  2. `StudioControllerIntegrationTests` (using `@MockitoBean StudioGenerationService` to avoid async thread races with `@AfterEach` cleanup):
     - `generateGuideDeckQuizEnforcesOwnershipArchivedSubjectAndQuota`: `202` when valid, `400` on archived Subject or `> 20` `mediaIds`, `409` on `>= 2` concurrent `generating` jobs or `DELETE`/`PATCH` while `generating`, `402` on 6th Free generation, `404`/`400` on cross-tenant `subjectId`/`mediaIds`.
     - `quizAttemptScoresStrictlyOnServerRejectsDuplicateQuestionIdsAndNonReadyQuiz`: submitting answers computes exact server `score` and persists `quiz_attempts`; duplicate/unknown `questionId` returns `400`, `generating` quiz returns `409`, another user gets `404`.
     - `archivedOrDeletedSubjectPreservesStudioArtifactsUnderOverview`: archiving a Subject via `DELETE /api/subjects/{id}` AND hard-deleting via SQL both keep Study Guides/Decks/Quizzes returned by `GET /api/studio/overview` (`Cache-Control: no-store`).
     - `guidePatchRejectsExternalImageUrlsAndHydratesSpatialCitations`: `PATCH /api/studio/guides/{id}` validates strict `^/api/media/{uuid}/blocks/{uuid}/crop$` regex (rejecting `//evil.com`, `https://`, `..`, foreign media IDs) & `@Size(max = 200_000)`; `GET /guides/{id}`, `/decks/{id}`, and `/quizzes/{id}` batch-hydrate `CitationResponse` with non-null `imageUrl`, `bbox`, `pageNumber`, `sourceType`, `croppedImageUrl`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend; .\mvnw.cmd test "-Dtest=FlashcardReviewServiceTests,StudioControllerIntegrationTests"`
  Expected: FAIL.

- [ ] **Step 3: Implement DTOs, `FlashcardReviewService`, `StudioService`, and `StudioController`**
  - Batch-fetch `Media` + `MediaBlock` via `findByIdIn` when hydrating citations (zero N+1 queries!).
  - Validate `UpdateStudyGuideRequest` (strip/reject `javascript:` or external image URLs in `contentMarkdown`).

- [ ] **Step 4: Run full backend verification**
  Run: `cd backend; .\mvnw.cmd verify`
  Expected: ALL backend unit & integration tests PASS (0 failures, 0 errors).

---

### Task 5: Frontend Navigation (`Study Studio`), API Client & Profile Studio Quota Bar

**Files:**
- Modify: `frontend/lib/api-client.ts` (add `cache: "no-store"` option on Studio polling calls + optional `chunkId`/`similarityScore` on `ChatCitation`)
- Modify: `frontend/components/CitationPreviewModal.tsx` (key `CitationPreviewContent` by `citation.chunkId ?? citation.blockId ?? `${citation.mediaId}:${citation.pageNumber ?? 0}`` so Studio citations with `chunkId: null` reset state cleanly)
- Modify: `frontend/app/dashboard/layout.tsx` (add `Study Studio` 4th nav item, add `isOnStudioRoute` collapsed-sidebar expand button, ensure symmetric ergonomic mobile bottom nav at `375×812`)
- Modify: `frontend/app/dashboard/profile/page.tsx` (add `"Study Studio this month"` bar + 5 skeleton rows)
- Modify: `frontend/components/UpgradeProModal.tsx`

**Interfaces:**
- Consumes: Task 1 & Task 4 REST contracts.
- Produces in `frontend/lib/api-client.ts`:
  - Extended `BillingSummary` (`studioGenerationsUsed`, `studioGenerationsLimit`), `QuotaType` (`"studio"`).
  - Types: `StudioOverview`, `StudyGuideSummary`, `StudyGuideDetail`, `FlashcardDeckSummary`, `FlashcardDeckDetail`, `FlashcardItem`, `FlashcardRating`, `QuizSummary`, `QuizDetail`, `QuizQuestionItem`, `QuizAttemptItem`.
  - Functions: `getStudioOverview(subjectId?)`, `generateStudyGuide(...)`, `getStudyGuide(id)`, `updateStudyGuide(id, payload)`, `deleteStudyGuide(id)`, `generateFlashcardDeck(...)`, `getFlashcardDeck(id)`, `getDueFlashcards(subjectId?)`, `reviewFlashcard(cardId, rating)`, `deleteFlashcardDeck(id)`, `generateQuiz(...)`, `getQuiz(id)`, `submitQuizAttempt(quizId, answers)`, `deleteQuiz(id)`.

- [ ] **Step 1: Extend `frontend/lib/api-client.ts` with all Studio types and normalized citation helpers**
  - Normalize `Citation` on every guide, flashcard, and quiz question via existing `normalizeCitation` helper so `imageUrl`, `croppedImageUrl`, and `fileUrl` work seamlessly.

- [ ] **Step 2: Add `Study Studio` to `frontend/app/dashboard/layout.tsx` (Desktop & Mobile)**
  - Desktop Left Sidebar nav items: `Ask AI` (`/dashboard/chat`), `Study Studio` (`/dashboard/studio`, Lucide `GraduationCap`), `Subjects` (`/dashboard`), `Upload` (`/dashboard/upload`).
  - Keep `sidebarSlotEl` mounted so `/dashboard/studio` renders its Antigravity-style Subject filter tree via `createPortal` (same pattern as `/dashboard/chat`!).
  - Mobile Bottom Nav: ergonomic 4-slot layout around Camera FAB (`Ask AI`, `Studio`, Camera FAB, `Subjects`) with `44px` tap targets and zero horizontal overflow at `375×812`.

- [ ] **Step 3: Add `Study Studio this month` progress bar in `profile/page.tsx` and update `UpgradeProModal.tsx` plan copy**
  - Match exact `divide-y` row rhythm, `font-mono tabular-nums`, and `<80%` / `>=80%` / `>=100%` semantic bar colors.

- [ ] **Step 4: Run frontend lint & build**
  Run: `npm --prefix frontend run lint; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`
  Expected: 0 ESLint errors, clean build.

---

### Task 6: Frontend Study Studio Hub (`/dashboard/studio`) & `+ Generate` Modal

**Files:**
- Create: `frontend/components/studio/GenerateStudioModal.tsx`
- Create: `frontend/app/dashboard/studio/page.tsx`

**Interfaces:**
- Consumes: `useDashboardShell` (`sidebarSlotEl`, `isSidebarCollapsed`, `expandSidebar`), Studio API functions (Task 5), `Button`, `Card`, `Badge`, `Input`, `Select`.
- Produces:
  - `/dashboard/studio` hub inside unified `max-w-5xl` container with Antigravity-style Subject filter tree in `sidebarSlotEl` (`All subjects`, each active Subject with monochrome `Folder` icon + total item count, and `Unassigned` grouping BOTH `subjectId === null` AND `!activeSubjectIds.has(subjectId)` for soft-archived Subjects — **ZERO colored dots!**) **PLUS a mobile Subject filter selector / `BottomSheet` trigger (`md:hidden`)** and collapsed desktop sidebar `Show subjects` button so mobile and collapsed-sidebar users can always filter by Subject!
  - Due Flashcards banner (`"N flashcards due for review"` + `Start review` → `/dashboard/studio/review`).
  - 3 tabs (`Study Guides` | `Flashcards` | `Quizzes`), `2s` `no-store` polling while any item has `status === "generating"`, delete action (disabled while `generating`), and `+ Generate` modal (`Type`, active `Subject`, optional checkbox list of completed photos/documents in that Subject with friendly photo labels, card/question count select, submit disabled while in flight, `402` handling dispatching `open-upgrade-modal`).

- [ ] **Step 1: Implement `GenerateStudioModal.tsx` and `frontend/app/dashboard/studio/page.tsx`**
  - Strictly obey `.trail/learnings/2026-12-14-avoid-decorative-colored-dots-and-rainbow-kiethk.md` (zero colored dots) and `2026-11-22-hide-technical-image-filenames-across-ui-kiethk.md` (friendly labels for photos, clean filenames for documents).
  - Dispatch `billing-updated` after generation completes/fails so Profile quota stays live.

- [ ] **Step 2: Verify lint and production build**
  Run: `npm --prefix frontend run lint; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`
  Expected: 0 ESLint errors, clean build.

---

### Task 7: Interactive Study Guide, Flashcard SM-2 Review & Quiz Practice Views

**Files:**
- Create: `frontend/components/studio/FlashcardSessionPlayer.tsx`
- Create: `frontend/app/dashboard/studio/guides/[id]/page.tsx`
- Create: `frontend/app/dashboard/studio/decks/[id]/page.tsx`
- Create: `frontend/app/dashboard/studio/review/page.tsx`
- Create: `frontend/app/dashboard/studio/quizzes/[id]/page.tsx`
- Modify: `frontend/app/globals.css` (add minimal `@media print` rules hiding nav/buttons when printing a Study Guide)

**Interfaces:**
- Consumes: `CitationPreviewModal`, Studio API functions (Task 5), `Button`, `Card`, `Badge`, `Input`, `Textarea`.
- Produces:
  - **Study Guide (`/dashboard/studio/guides/[id]`):** Reading view (`max-w-3xl prose`, `react-markdown` + `remark-gfm` + `remark-math` + `rehype-katex`, NO `rehype-raw`, safe image renderer allowing only `/api/media/.../crop`), clickable `Sources (N)` opening `CitationPreviewModal`, `Edit` toggle (Markdown editor + `Save` calling `PATCH`), `Export .md` file download, and `Print / PDF` (`window.print()`).
  - **Flashcard Session (`FlashcardSessionPlayer.tsx` used by `/decks/[id]` & `/review`):**
    - `/decks/[id]` shows deck header (total cards, due count) with **`Study due (N)`** (calls `POST /review` updating SM-2, re-queuing `Again` cards at end of session) AND **`Practice all`** (cramming mode — **0 `POST /review` calls**!).
    - Keyboard shortcuts (`Space` flips card, `1/2/3/4` rates `Again/Hard/Good/Easy` when flipped), KaTeX math on front/back, clickable `View source` pill on card back opening `CitationPreviewModal`.
  - **Quiz Practice (`/dashboard/studio/quizzes/[id]`):** Interactive 4-option (`A/B/C/D`) practice flow with immediate correctness feedback + explanation Markdown/KaTeX + clickable `View source` pill opening `CitationPreviewModal`, final `Submit attempt` (`POST /attempts` showing server score), and previous attempts list (`font-mono tabular-nums`).

- [ ] **Step 1: Implement `FlashcardSessionPlayer.tsx`, the 4 Studio detail pages, and `@media print` CSS**
  - Enforce strict regex `^/api/media/[0-9a-fA-F-]{36}/blocks/[0-9a-fA-F-]{36}/crop$` in Study Guide `ReactMarkdown` custom `img` component (rendering a clean fallback placeholder if a crop returns 404 after re-OCR), and block ALL `<img>` tags in Flashcard and Quiz Markdown renderers (zero `rehype-raw`).
  - In `FlashcardSessionPlayer.tsx`, ignore `Space`/`1-4` keyboard shortcuts when `CitationPreviewModal` is open, focus is on an interactive/editable element, or a review request is in flight (`e.preventDefault()` on `Space`).
  - In `frontend/app/globals.css`, `@media print` must override `html, body`, flex shell wrappers, and `main` to `height: auto !important; max-height: none !important; overflow: visible !important; display: block !important;` so multi-page Study Guides never clip at Page 1.
  - Handle `status === "generating"` (live 2s `no-store` poll) and `status === "failed"` (clean error state + Delete button) gracefully on direct URL loads.

- [ ] **Step 2: Verify lint and production build**
  Run: `npm --prefix frontend run lint; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`
  Expected: 0 ESLint errors, clean build.

---

### Task 8: Playwright E2E Suite & Full Cross-Stack Verification

**Files:**
- Modify: `frontend/e2e/ui-layout.spec.ts`

**Interfaces:**
- Consumes: Tasks 5–7 UI routes and selectors.

- [ ] **Step 1: Add mocked Playwright E2E specs for Milestone B in `frontend/e2e/ui-layout.spec.ts`**
  Assert:
  1. Desktop Sidebar renders `Study Studio` (`/dashboard/studio`), and `/dashboard/studio` renders the Antigravity-style Subject filter tree in `aside`, Due Flashcards banner, 3 tabs, and `+ Generate` modal (`402` opens `UpgradeProModal`), plus clean rendering of an orphaned `subjectId: null` item under `All subjects` / `Unassigned`.
  2. `/dashboard/studio/guides/guide-1` renders Study Guide Markdown + embedded `/api/media/.../crop` figure, supports `Edit` → `Save` (`PATCH`), and clicking a source chip opens `CitationPreviewModal`.
  3. `/dashboard/studio/decks/deck-1` renders `Study due` (calls `POST /api/studio/flashcards/:id/review` with `"good"` and opens `CitationPreviewModal` on `View source`) AND `Practice all` (flips & advances with **0** `POST /review` calls).
  4. `/dashboard/studio/quizzes/quiz-1` reveals instant explanation + `View source` citation on option click and submits `POST /attempts` displaying server score.
  5. `/dashboard/profile` displays `Study Studio this month` with `font-mono`.
  6. Mobile (`375×812`) has zero horizontal overflow (`scrollWidth <= clientWidth`) on `/dashboard/studio` and sub-pages.

- [ ] **Step 2: Run full cross-stack verification**
  - Backend: `cd backend; .\mvnw.cmd verify`
  - Frontend: `npm --prefix frontend run lint; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }; if ($LASTEXITCODE -eq 0) { Push-Location frontend; npx playwright test e2e/ui-layout.spec.ts; Pop-Location }`
  - Learnings check: `trail check`
  Expected: ALL suites PASS with 0 errors and 0 conflicts. Leave all changes uncommitted in working tree and report summary + `git status` for explicit user commit confirmation (`AGENTS.md`).
