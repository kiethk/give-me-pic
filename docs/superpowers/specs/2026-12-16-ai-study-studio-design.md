# Milestone B — AI Study Studio (Study Guide, Flashcards SM-2, Quiz with Spatial Citations)

> **Date:** 2026-12-16
> **Status:** Hardened — reconciled against Doubt-Driven Adversarial Review (12/12 findings addressed)
> **Program Context:** Milestone B of 4-milestone roadmap:
> 1. **Milestone A (Completed):** Universal Ingestion Pipeline (`PDF`/`DOCX`/`PPTX` + Images, `media_blocks` + `bbox` + cropped figures)
> 2. **Milestone B (this doc):** AI Study Studio (`Study Guide`, `Flashcards` with SM-2 Spaced Repetition, `Quiz` with practice feedback & source citations + Freemium quota)
> 3. **Milestone C:** Bilingual (`VI`/`EN`) Storytelling 3D Landing Page at `/`
> 4. **Milestone D:** Native Mobile App (`mobile/` — React Native Expo, sharing Spring Boot REST API)

---

## 1. Intent & Why

Students have already uploaded lecture photos and PDF/DOCX/PPTX notes into Subjects and can ask ad-hoc questions in `Ask AI`. To surpass NotebookLM for daily exam preparation, Give Me Pic needs an active **Study Studio** (`/dashboard/studio`) that turns a subject's visual archive into three verifiable, interactive study artifacts:

1. **Study Guides (Editable Documents with Embedded Figures):** Synthesizes messy whiteboard photos, slides, and PDFs into one structured Markdown + LaTeX study guide, embedding real cropped `figure` diagrams (`/api/media/{mediaId}/blocks/{blockId}/crop`) and clickable source citations, with inline Markdown editing and Markdown / Print-to-PDF export.
2. **Flashcards (SM-2 Spaced Repetition):** Generates active-recall Q&A cards (supporting LaTeX math) scheduled by SM-2 (`Again` / `Hard` / `Good` / `Easy`), surfacing due cards across all subjects and linking every card's back side straight to its source photo or PDF page (`CitationPreviewModal` with Cobalt Ink `bbox` highlight).
3. **Interactive Quizzes (Practice Mode + Score History):** Generates 4-option multiple-choice questions with immediate per-question explanations grounded in exact source photos/PDF pages, recording attempt history and accuracy trends per quiz.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Add dedicated `com.givemepic.backend.studio` Spring Boot module + Flyway `V16` relational schema (`study_guides`, `flashcard_decks`, `flashcards`, `quizzes`, `quiz_questions`, `quiz_attempts`, plus `usage_monthly.studio_generations_count`).
- Support **async LLM generation** (`POST /api/studio/{guides|decks|quizzes}/generate` → `202 Accepted` with `status = generating`) executing Gemini structured JSON calls strictly **outside `@Transactional`** to prevent Vercel proxy timeouts and Postgres connection exhaustion.
- Enforce Freemium Studio quotas atomically (`Free`: **5** Studio generations/month; `Pro`: **100** Studio generations/month; HTTP `402` triggering `UpgradeProModal` + `Study Studio this month` bar on `/dashboard/profile`).
- Add **`Study Studio`** (`/dashboard/studio`) as a 4th primary nav item on Desktop Left Sidebar (and mobile navigation) using the Antigravity-style collapsible Subject folder tree in the sidebar portal (`sidebarSlotEl`), showing due Flashcards across all subjects and organizing Study Guides, Flashcard Decks, and Quizzes per Subject.
- Reuse `CitationPreviewModal` (including PDF `Page N` canvas + Cobalt Ink `bbox` highlight!) across Study Guide citations, Flashcard back-side sources, and Quiz question explanations.
- Keep all endpoints strictly API-first REST JSON so Milestone D (Expo Mobile) consumes them directly.

### Non-Goals
- Timed countdown Exam Mode or auto-converting wrong quiz answers into flashcards (deferred to Milestone B.2).
- Real-time collaborative editing or rich WYSIWYG block editors like TipTap/ProseMirror (Milestone B uses clean split/toggle Markdown editor + live KaTeX preview + `.md` download + browser Print-to-PDF `@media print`).
- Audio overview / podcast generation.
- Decorative colored dots or rainbow subject stripes (strictly forbidden per `.trail/learnings/2026-12-14-avoid-decorative-colored-dots-and-rainbow-kiethk.md`).

### Anti-Goals (Failure even if technically working)
- **Hallucinated or cross-tenant citations / external image URLs:** Every cited `blockId` and embedded figure image MUST be server-validated against the authenticated user's selected `media_blocks`.
- **Holding Postgres transactions open during Gemini API calls** or timing out synchronous Vercel proxy routes (>10–30s).
- **Wiping user progress on source deletion:** Deleting one photo or Subject must NOT destroy a student's edited Study Guide or SM-2 Flashcard deck (`ON DELETE SET NULL` on optional links).
- **Raw HTML XSS in Markdown rendering:** `rehype-raw` remains forbidden; all LLM-generated and user-edited Markdown renders through safe `react-markdown` + `remark-gfm` + `remark-math` + `rehype-katex`.

---

## 3. Architectural Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **Approach 1 (Selected)** | Dedicated `studio` Spring Boot module + normalized relational tables (`V16`) with indexed SM-2 `next_review_at` + `@Async` structured JSON generation outside `@Transactional` | Adds 6 tables and async polling (`2s` until `ready`/`failed`); immune to Vercel HTTP timeouts, fast cross-subject due-card queries via B-tree index, clean REST API for Web + Expo Mobile | **Selected** — optimal Postgres indexing, zero timeout risk, and clean SM-2 update concurrency |
| **Approach 2** | Synchronous REST generation + single polymorphic `study_artifacts(payload_json JSONB)` table | Fewer tables/entities, but risks Vercel proxy timeouts on long generations and forces full JSONB rewrites & scans for SM-2 card reviews | Rejected — poor SM-2 query performance and high timeout failure risk |

---

## 4. Detailed Architecture & Design (Approach 1)

### 4.1 System Component Flow

```mermaid
flowchart LR
    Client["Web / Future Expo Mobile"] -->|"POST /api/studio/{guides|decks|quizzes}/generate"| Ctrl["StudioController"]
    Ctrl -->|"Short TX: check ownership + atomic quota + insert status=generating"| DB[(PostgreSQL)]
    Ctrl -->|"AFTER_COMMIT StudioGenerationRequestedEvent"| Async["StudioGenerationService (@Async)"]
    Async -->|"Short read: load owned media_blocks + figures (capped <= 40k chars)"| DB
    Async -->|"Gemini structured JSON (outside TX, <document_content> delimiters)"| LLM["GeminiLlmProvider"]
    Async -->|"Validate JSON + filter owned blockIds + resolve /crop URLs"| Async
    Async -->|"Short TX batch insert: content/cards/questions + status=ready"| DB
    Client -->|"Poll GET /api/studio/{type}/{id} every 2s until ready|failed"| Ctrl
```

### 4.2 Database Schema (Flyway `V16__create_study_studio_tables.sql`)

Follows `.agents/rules/database-schema.md` AND `supabase-postgres-best-practices` (UUID PKs, `TIMESTAMPTZ`, every FK explicitly indexed, `CHECK` constraints, `DO $$` guards on altered tables, JDBC batch inserts):

1. **`study_guides`** (low-to-medium change rate; user-editable document; hard-delete matches existing `media_files`/`chat_sessions` trade-off):
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL`
   - `title VARCHAR(255) NOT NULL`
   - `content_markdown TEXT NOT NULL DEFAULT ''`
   - `source_media_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_media_ids) = 'array')`
   - `citations_json JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(citations_json) = 'array')`
   - `quota_year_month VARCHAR(7) NOT NULL`
   - `status VARCHAR(20) NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed'))`
   - `error_message TEXT`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Indexes: `idx_study_guides_user_updated (user_id, updated_at DESC)`, `idx_study_guides_subject_id (subject_id) WHERE subject_id IS NOT NULL`, `idx_study_guides_generating (updated_at) WHERE status = 'generating'`.

2. **`flashcard_decks`** (container per generation; rarely changes once ready):
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL`
   - `title VARCHAR(255) NOT NULL`
   - `source_media_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_media_ids) = 'array')`
   - `quota_year_month VARCHAR(7) NOT NULL`
   - `status VARCHAR(20) NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed'))`
   - `error_message TEXT`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Indexes: `idx_flashcard_decks_user_updated (user_id, updated_at DESC)`, `idx_flashcard_decks_subject_id (subject_id) WHERE subject_id IS NOT NULL`, `idx_flashcard_decks_generating (updated_at) WHERE status = 'generating'`.

3. **`flashcards`** (high-frequency review writes — split from `flashcard_decks` by change rate):
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `deck_id UUID NOT NULL REFERENCES flashcard_decks(id) ON DELETE CASCADE`
   - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE` *(denormalized hot-path column for fast cross-subject due queries without joining `flashcard_decks`)*
   - `card_index INTEGER NOT NULL CHECK (card_index >= 0)`
   - `front_markdown TEXT NOT NULL`
   - `back_markdown TEXT NOT NULL`
   - `source_media_id UUID REFERENCES media_files(id) ON DELETE SET NULL`
   - `source_block_id UUID REFERENCES media_blocks(id) ON DELETE SET NULL`
   - `source_page_number INTEGER CHECK (source_page_number IS NULL OR source_page_number >= 1)`
   - `ease_factor DOUBLE PRECISION NOT NULL DEFAULT 2.5 CHECK (ease_factor >= 1.3)`
   - `interval_days INTEGER NOT NULL DEFAULT 0 CHECK (interval_days >= 0)`
   - `repetitions INTEGER NOT NULL DEFAULT 0 CHECK (repetitions >= 0)`
   - `next_review_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `last_reviewed_at TIMESTAMPTZ`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `CONSTRAINT uq_flashcards_deck_order UNIQUE (deck_id, card_index)`
   - Indexes (all FKs + hot SM-2 review paths indexed):
     - `idx_flashcards_user_due (user_id, next_review_at)`
     - `idx_flashcards_deck_due (deck_id, next_review_at)`
     - `idx_flashcards_source_media_id (source_media_id) WHERE source_media_id IS NOT NULL`
     - `idx_flashcards_source_block_id (source_block_id) WHERE source_block_id IS NOT NULL`

4. **`quizzes`**:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL`
   - `title VARCHAR(255) NOT NULL`
   - `source_media_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_media_ids) = 'array')`
   - `quota_year_month VARCHAR(7) NOT NULL`
   - `status VARCHAR(20) NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed'))`
   - `error_message TEXT`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Indexes: `idx_quizzes_user_updated (user_id, updated_at DESC)`, `idx_quizzes_subject_id (subject_id) WHERE subject_id IS NOT NULL`, `idx_quizzes_generating (updated_at) WHERE status = 'generating'`.

5. **`quiz_questions`** (immutable once generated):
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE`
   - `question_index INTEGER NOT NULL CHECK (question_index >= 0)`
   - `question_markdown TEXT NOT NULL`
   - `options_json JSONB NOT NULL CHECK (jsonb_typeof(options_json) = 'array' AND jsonb_array_length(options_json) = 4)`
   - `correct_option_index INTEGER NOT NULL CHECK (correct_option_index BETWEEN 0 AND 3)`
   - `explanation_markdown TEXT NOT NULL`
   - `source_media_id UUID REFERENCES media_files(id) ON DELETE SET NULL`
   - `source_block_id UUID REFERENCES media_blocks(id) ON DELETE SET NULL`
   - `source_page_number INTEGER CHECK (source_page_number IS NULL OR source_page_number >= 1)`
   - `CONSTRAINT uq_quiz_questions_order UNIQUE (quiz_id, question_index)`
   - Indexes: `idx_quiz_questions_quiz_id (quiz_id, question_index)`, `idx_quiz_questions_source_media_id (source_media_id) WHERE source_media_id IS NOT NULL`, `idx_quiz_questions_source_block_id (source_block_id) WHERE source_block_id IS NOT NULL`.

6. **`quiz_attempts`** (append-only history per practice run):
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE`
   - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `answers_json JSONB NOT NULL CHECK (jsonb_typeof(answers_json) = 'array')`
   - `score INTEGER NOT NULL CHECK (score >= 0)`
   - `total_questions INTEGER NOT NULL CHECK (total_questions >= 1 AND score <= total_questions)`
   - `completed_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Indexes: `idx_quiz_attempts_quiz_user (quiz_id, user_id, completed_at DESC)`, `idx_quiz_attempts_user_id (user_id, completed_at DESC)`.

7. **Extend `usage_monthly`:**
   - `studio_generations_count INTEGER NOT NULL DEFAULT 0` with `DO $$` guarded `CHECK (studio_generations_count >= 0)`.
   - `BillingPlan` constants: `FREE_MONTHLY_STUDIO_GENERATIONS = 5`, `PRO_MONTHLY_STUDIO_GENERATIONS = 100`.
   - `BillingSummaryResponse` adds `int studioGenerationsUsed, int studioGenerationsLimit`.

### 4.3 Generation Pipeline, Context Assembly & SM-2 Algorithm

- **Dedicated Async Executor & Stale Sweeper:** Configure `studioTaskExecutor` (bounded pool separate from `ocrTaskExecutor` so Studio generations never block OCR uploads), `@EnableScheduling` with a `@Scheduled(fixedDelay = 120_000)` + `ApplicationReadyEvent` sweeper recovering `generating` rows older than 10 minutes via atomic CAS + quota refund, and explicit `TaskRejectedException` catch/refund. Cap active concurrent `generating` jobs per user at `2` (`409 Conflict` if exceeded).
- **Source Context Assembly (max `40,000` chars *(Engineering Call — fast generation under Vercel `/ai-proxy` 60s ceiling)*):**
  - `subjectId` is **required (`@NotNull`)** on `POST /generate`. Verify `subjectId` belongs to `userId` **AND `is_archived = false`** (reject archived subjects with `400`).
  - When explicit `mediaIds` are provided (`@Size(max = 20)`), validate in SQL that every `mediaId` belongs to `userId` **AND** `subject_id = :subjectId` with `ocr_status = 'completed'`. If `mediaIds` is omitted/empty, select up to 20 most recent `completed` media in `subjectId`. Reject with `400` if 0 completed sources exist.
  - Batch-load `media_blocks` (`findByMediaIdIn...`) and fallback `ocr_results` (`findByMediaIdIn`) in 2 queries (zero N+1!).
  - Escape literal `</?document_content\b` inside untrusted block text before wrapping in `<document_content ref="B1" ...>...</document_content>` delimiters.
  - Truncate cleanly at `40,000` chars while always reserving slots for `title`, `equation`, and `figure` blocks.
- **Structured JSON Generation (`LlmProvider.generateJson(String prompt)` *(Engineering Call — SSE buffered)*):**
  - Configure `app.studio.model: ${GEMINI_STUDIO_MODEL:${GEMINI_CHAT_MODEL:gemini-3.1-flash-lite}}` and inject it into `GeminiLlmProvider`.
  - Extend `LlmProvider` / `GeminiLlmProvider` with `generateJson(String prompt)` using `streamGenerateContent` (SSE buffered server-side with `generationConfig: { responseMimeType: "application/json", temperature: 0.3, maxOutputTokens: 4096 }`), using `GeminiClientSupport.PROXY_SECRET_HEADER` (`X-Proxy-Secret`), explicit `RestClient` connect (`10s`) & read (`55s`) timeouts, `Retry-After` header propagation on 429, and `finishReason` validation (`MAX_TOKENS`/`SAFETY` fails cleanly).
  - **Study Guide JSON schema:** `{ title, sections: [{ heading, bodyMarkdown, embeddedFigureRefs: ["B4"], sourceRefs: ["B1","B2"] }] }`. Server assembles final `content_markdown` and **injects verified internal Markdown image links** `![Figure](${cropUrl})` ONLY for `embeddedFigureRefs` matching owned `figure` blocks with non-null `croppedStoragePath`, persists source block refs in `citations_json`, and re-hydrates `CitationResponse` (including `imageUrl: "/api/media/" + mediaId + "/image"` and deterministic `chunkId` fallback) against live `media_files`/`media_blocks` on `GET`.
  - **Flashcard Deck JSON schema:** `{ title, cards: [{ frontMarkdown, backMarkdown, sourceRef }] }` (requested count: `8–20`, default `12`, capped at `25` max).
  - **Quiz JSON schema:** `{ title, questions: [{ questionMarkdown, options: [4 strings], correctOptionIndex: 0..3, explanationMarkdown, sourceRef }] }` (requested count: `5–20`, default `10`, capped at `25` max).
- **Canonical SM-2 Spaced Repetition Formula (`FlashcardReviewService` *(Engineering Call)*):**
  - Ratings: `again` (`q = 1`), `hard` (`q = 3`), `good` (`q = 4`), `easy` (`q = 5`).
  - Exact deterministic transition under a `PESSIMISTIC_WRITE` row lock (`findByIdAndUserIdForUpdate` preventing double-click double-advances):
    - If `q < 3` (`again`): `repetitions = 0`, `intervalDays = 0`, `easeFactor = max(1.3, easeFactor - 0.2)`, `nextReviewAt = now + 10 minutes` (re-queued at end of current review session; *accepted trade-off: refreshing mid-session hides the card from `Study due` for 10 min, while `Practice all` remains 1 click away*).
    - Else (`q >= 3`):
      - `repetitions == 0` → `intervalDays = (q == 5 ? 4 : 1)`
      - `repetitions == 1` → `intervalDays = 6`
      - `repetitions >= 2` → `intervalDays = max(1, round(intervalDays * easeFactor * (q == 3 ? 0.8 : q == 5 ? 1.3 : 1.0)))`
      - `repetitions = repetitions + 1`
      - `easeFactor = max(1.3, easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))`
      - `nextReviewAt = now + intervalDays days`
  - Every review updates `lastReviewedAt = now` in a short single-row `@Transactional` update scoped by `WHERE id = :cardId AND user_id = :userId`.
  - On `/dashboard/studio/decks/[id]`, provide **two explicit study modes**: `Study due (N)` (calls `POST /review` mutating SM-2 schedule) and `Practice all` (exam cramming mode flipping all cards client-side **without mutating** SM-2 state).
- **Atomic Quota Refund & Delete Guards *(Engineering Call)*:**
  - Consume monthly Studio quota atomically on `POST /generate` and persist `quota_year_month` on the artifact row.
  - Reject `DELETE` while `status = 'generating'` (`409 Conflict`) and reject `PATCH /guides/{id}` while `status = 'generating'` (`409 Conflict`).
  - `markFailedAndRefund` performs conditional `UPDATE ... SET status = 'failed', error_message = :err, updated_at = now() WHERE id = :id AND status = 'generating'` and calls `QuotaService.refundStudioGenerationQuota(userId, quotaYearMonth)` **ONLY when `rowsUpdated == 1`** (eliminating double-refund races across concurrent failures or rolling restarts). Every `@Modifying` query uses `(clearAutomatically = true, flushAutomatically = true)` for OSIV safety.

### 4.4 REST API Contracts (`com.givemepic.backend.studio`)

All endpoints require authentication (`@AuthenticationPrincipal UUID userId`) and verify ownership in SQL:

1. **Overview:**
   - `GET /api/studio/overview` → `{ dueFlashcardsCount, guides: StudyGuideSummary[], decks: FlashcardDeckSummary[] (with cardCount, dueCount), quizzes: QuizSummary[] (with questionCount, lastScore, lastTotal) }` (filterable by optional `?subjectId=UUID`).
2. **Study Guides:**
   - `POST /api/studio/guides/generate` `{ subjectId, mediaIds?, title? }` → `202` `StudyGuideResponse` (`status: "generating"`).
   - `GET /api/studio/guides/{id}` → `StudyGuideResponse` (includes hydrated `citations: CitationResponse[]`).
   - `PATCH /api/studio/guides/{id}` `{ title?, contentMarkdown? }` → `200` `StudyGuideResponse` (validates lengths; preserves `citations_json`).
   - `DELETE /api/studio/guides/{id}` → `204`.
3. **Flashcards (SM-2):**
   - `POST /api/studio/decks/generate` `{ subjectId, mediaIds?, title?, cardCount? }` → `202` `FlashcardDeckDetailResponse`.
   - `GET /api/studio/decks/{id}` → `FlashcardDeckDetailResponse` (ordered `cards`, each with hydrated `citation: CitationResponse | null` batched via `MediaBlockRepository.findByIdIn`, zero N+1!).
   - `GET /api/studio/flashcards/due?subjectId=...` → `List<FlashcardItemResponse>` (up to 50 due cards where `next_review_at <= now()`, ready for cross-subject daily review!).
   - `POST /api/studio/flashcards/{cardId}/review` `{ rating: "again" | "hard" | "good" | "easy" }` → `200` updated `FlashcardItemResponse`.
   - `DELETE /api/studio/decks/{id}` → `204`.
4. **Quizzes:**
   - `POST /api/studio/quizzes/generate` `{ subjectId, mediaIds?, title?, questionCount? }` → `202` `QuizDetailResponse`.
   - `GET /api/studio/quizzes/{id}` → `QuizDetailResponse` (ordered `questions` with hydrated `citation: CitationResponse | null` + recent `attempts`).
   - `POST /api/studio/quizzes/{id}/attempts` `{ answers: [{ questionId, selectedOptionIndex }] }` → `201` `QuizAttemptResponse` (server-side scoring against `quiz_questions.correct_option_index` so clients cannot forge scores!).
   - `DELETE /api/studio/quizzes/{id}` → `204`.

### 4.5 Web Frontend UX (`/dashboard/studio`)

Follows `DESIGN.md` (Daylight + Cobalt Ink, crisp hairline borders, **zero decorative colored dots**, English UI copy, `font-mono tabular-nums` counters, unified `max-w-5xl` container):

1. **Navigation (`frontend/app/dashboard/layout.tsx`):**
   - Desktop Left Sidebar: `Ask AI` (`/dashboard/chat`), **`Study Studio`** (`/dashboard/studio`, Lucide `GraduationCap` or `BookOpen`), `Subjects` (`/dashboard`), `Upload` (`/dashboard/upload`).
   - Mobile Bottom Nav: keep ergonomic 1-handed bar (`Ask AI`, `Studio`, Camera FAB, `Subjects`) — 44px touch targets, zero overflow at `375×812`.
2. **Study Studio Hub (`/dashboard/studio`):**
   - **Sidebar Portal (`sidebarSlotEl`):** Antigravity-style Subject filter tree (`All subjects` + every Subject folder with monochrome `Folder` icon + item count — ZERO colored dots!) so selecting a subject filters the Studio workspace cleanly.
   - **Header:** `Study Studio` + primary `+ Generate` button (opens clean modal: pick `Type` [Study Guide / Flashcards / Quiz], `Subject`, optional checkbox subset of completed photos/documents in that Subject, optional card/question count; handles `402` opening `UpgradeProModal`).
   - **Due for Review Strip:** When `dueFlashcardsCount > 0`, show one crisp hairline banner `"N flashcards due for review"` + `Start review` button launching the SM-2 review modal/view across due cards!
   - **3 Clean Filter Tabs:** `Study Guides` | `Flashcards` | `Quizzes` showing crisp cards with `generating` spinner / `ready` metadata / `failed` error + delete action.
3. **Interactive Study Views (sub-routes or full-canvas drawers inside `/dashboard/studio/...`):**
   - **Study Guide View (`/dashboard/studio/guides/[id]`):** Clean reading view (`max-w-3xl prose`, KaTeX math, embedded cropped figures, clickable `Sources` footer opening `CitationPreviewModal`), `Edit` toggle (clean Markdown textarea + `Save` button calling `PATCH`), `Export .md` download button, and `Print / PDF` button (`window.print()` with `@media print` hiding sidebar/buttons!).
   - **Flashcard Review View (`/dashboard/studio/decks/[id]` & `/dashboard/studio/review`):** 3D/crisp flip card (`Space` flips, `1/2/3/4` rates `Again/Hard/Good/Easy`), KaTeX math on front & back, clickable `View source` pill on the card back opening `CitationPreviewModal` straight to the photo/PDF page `bbox`, and completion summary!
   - **Quiz Practice View (`/dashboard/studio/quizzes/[id]`):** Question progress bar (`font-mono tabular-nums`), 4 crisp option cards (`A/B/C/D`), immediate correctness reveal + explanation Markdown + clickable `View source` pill opening `CitationPreviewModal` to the cited photo/PDF page `bbox`, final score submission (`POST /attempts`), and past attempts history list!
4. **Profile Quota Bar (`/dashboard/profile`):** Add `Study Studio this month` (`studioGenerationsUsed / studioGenerationsLimit`) progress bar matching the existing 4 bars.

---

## 5. Security & Hardening Controls (`security-and-hardening`)

1. **IDOR & Tenant Isolation (`A01:2025`):** Every query and mutation filters by `user_id = :authenticatedUserId`; `POST /generate` verifies ownership of `subjectId` and every `mediaId` before deducting quota or spawning async work.
2. **LLM Prompt Injection & Output Validation (`LLM01`, `LLM05`):** Wrap all block text in `<document_content>` delimiters; strictly parse & validate JSON structure (`options.size() == 4`, `0 <= correctOptionIndex <= 3`, bounded string lengths); resolve `sourceRef` strictly through the request's owned `blockRefMap` so the LLM can NEVER inject foreign UUIDs or external image URLs.
3. **XSS & External Image Exfiltration Prevention (`A02:2025`, `LLM05`):** Never enable `rehype-raw`. Validate Study Guide Markdown image URLs against strict regex `^/api/media/[0-9a-fA-F-]{36}/blocks/[0-9a-fA-F-]{36}/crop$` in BOTH `ReactMarkdown`'s custom `img` component (with 404 fallback placeholder) AND server-side on `PATCH /guides/{id}` (verifying `mediaId` belongs to `userId` and `@Size(max = 200_000)` on `contentMarkdown`). Block all `<img>` rendering in Flashcard and Quiz Markdown components.
4. **Abuse & Unbounded Consumption (`LLM10`, `A06:2025`):** Add dedicated `ActionType.STUDIO` (e.g., 10/hour) in `RateLimitingService` + normalized path matching in `RateLimitInterceptor`, enforce atomic monthly Studio quota (`5` Free / `100` Pro) + max `2` concurrent `generating` jobs per user, cap `mediaIds` at `20`, cap prompt context at `40,000` chars, cap generated cards/questions at `25`, and sanitize all `error_message` values.
5. **Server-Side Quiz Scoring & Validation:** `POST /api/studio/quizzes/{id}/attempts` requires `status == 'ready'` and `!questions.isEmpty()` (`409`), rejects duplicate/unknown `questionId`s or out-of-range `selectedOptionIndex` (`400`), and computes `score` strictly on the server from `quiz_questions.correct_option_index`.
6. **Fresh Polling & Soft-Archived Subjects:** Studio GET endpoints send `Cache-Control: no-store` (bypassing `next-pwa` aggressive caching during 2s polling); both `subject_id IS NULL` and soft-archived subjects (`is_archived = true`) remain accessible under `All subjects` / `Unassigned`.

---

## 6. Summary of Engineering Calls Made (from Builder Review)

1. **Automatic quota refund on failed jobs:** Atomically decrement `studio_generations_count` (`GREATEST(0, count - 1)`) whenever an async job fails or a stale `generating` row (>10 min) is recovered on boot, so Free users (5/month) never lose quota to transient LLM errors. No separate `/retry` endpoints — users delete failed items and regenerate cleanly.
2. **Canonical SM-2 `Again` + Dual Deck Modes:** `Again` sets `repetitions = 0, intervalDays = 0, easeFactor = max(1.3, ef - 0.2), nextReviewAt = now + 10 min` and re-queues in-session; `/dashboard/studio/decks/[id]` offers `Study due (N)` (mutates SM-2) alongside `Practice all` (non-mutating exam cramming).
3. **Strict Subject Scope on Generate:** `subjectId` is required (`@NotNull`) on `POST /generate` and every `mediaId` must belong to both `userId` and `subjectId`; artifacts whose Subject is later deleted (`ON DELETE SET NULL`) remain accessible under `All subjects` / `Unassigned`.
4. **SSE-buffered `generateJson` + 40k char cap:** Buffers Gemini `streamGenerateContent` with `responseMimeType: "application/json"` to stay safe under Vercel `/ai-proxy` timeout limits while reusing existing proxy headers and retries.

---

## 7. What's Left to the Builder

- Exact Gemini JSON prompt wording for Study Guides, Flashcards, and Quizzes (with Vietnamese + English bilingual study note fidelity — matching the language of the student's uploaded notes!).
- Exact context selection heuristic when a Subject exceeds `40,000` chars (prioritize headings, equations, figures, and balanced sampling across selected media).
- Exact keyboard shortcut ergonomics (`Space` flip, `1-4` rate) and `@media print` CSS for Study Guide PDF printing.
- Unit & integration test fixtures with mocked `LlmProvider.generateJson(...)` and Playwright E2E specs for `/dashboard/studio`.
