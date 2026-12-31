# Give Me Pic — Development Plan

> This is a living document. Update `## Current Status`, `## Completed`,
> `## In Progress`, and `## Not Started` as work progresses. Any change to
> `## Locked-in Decisions` requires explicit user confirmation first.

## Current Status

Phase: Phase 6 (Production Hardening & Launch Readiness) — Phases 6A, 6B, 6C & 6D complete; ready for Public Beta launch on Render resume (01/01)
Last updated: 2026-12-31

## Completed

- [x] Repo structure decided: monorepo, `backend/` + `frontend/` + `ingestion-service/`
- [x] Full database schema drafted (see below) for all modules: auth, subject, media, RAG, billing
- [x] Auth module (backend): `User` entity, `POST /api/auth/register`, `POST /api/auth/login`, set/change password, forgot/reset password & Gmail SMTP emails
- [x] JWT auth working end-to-end via httpOnly cookie + `Authorization: Bearer` + CORS
- [x] Next.js frontend scaffolded (App Router, TypeScript, Tailwind), production build passes
- [x] Subject module (backend): `Subject` entity, CRUD endpoints, AI subject suggestion & auto-classification
- [x] Media module (backend): `Media` entity, S3/Supabase storage, presigned upload, nullable subject & Unsorted inbox
- [x] Phase 2: RAG Pipeline (OCR, Chunking, Embedding, Similarity search, POST /api/chat)
- [x] Phase 2: Frontend chat UI with citations
- [x] Frontend: register/login/forgot/reset password pages calling the auth API
- [x] Frontend: capture/upload page, photo grid grouped by subject, Clean Workspace Canvas UI refactor
- [x] Phase 3: Reliability & Offline-First (Rate limiting queue, Error states for every async step)
- [x] Backend tests for auth, billing, media, subject, and chat modules (126/126 passing)
- [x] Phase 4: PWA (installable web app, offline fallback)
- [x] Google OAuth Sign-In (backend token verification, user auto-linking, GIS popup button)
- [x] PWA iOS UX: Fix auto-zoom on input focus (16px minimum font size, locked viewport scale)
- [x] PWA Upload Queue: Add dismiss/clear-all buttons and auto-recovery for interrupted uploads
- [x] Chat streaming via SSE (POST /api/chat/stream, typewriter client queue, stop generating)
- [x] Phase 5: Billing/subscription tracking (`subscriptions`, `usage_monthly`, PayOS VietQR, quota enforcement)
- [x] Partial Phase 6 Infra: CI/CD (Render backend + Vercel frontend), S3/Supabase storage, Vercel US East Gemini proxy
- [x] Milestone A — Universal Ingestion Pipeline (`ingestion-service/` FastAPI + `PyMuPDF`/`python-docx`/`python-pptx` + `DocLayout-YOLO` ONNX + `PaddleOCR` + `Gemini Vision` hybrid; Flyway `V15` `media_blocks` & document quotas; hardened S3 upload & streaming delivery; spatial `bbox` citations; client-side Image/PDF/DOCX/PPTX preview, PDF thumbnails, and `Ctrl+V` clipboard upload)
- [x] Milestone B — AI Study Studio (Flyway `V16` studio tables & monthly studio quota `5` Free / `100` Pro with automatic refund on failure; Spring Boot `studio` module with async Gemini JSON generation, SM-2 `PESSIMISTIC_WRITE` review & server-side quiz scoring; Focus Canvas frontend with Google Docs-style TipTap v3 Study Guide + Outline + Sources drawer, Quizlet-style 3D Flashcards + `Smart schedule` toggle + `Cards in this set`, and Quizlet-style `Learn`/`Test` Quizzes + Results Summary; 149/149 backend tests + 9/9 frontend unit tests + 9/9 Playwright E2E + live E2E verified)
- [x] Milestone C — Bilingual (`VI`/`EN`) Editorial Daylight Phone-in-Hand Scrollytelling Landing Page at `/` (auth-aware Server Component `frontend/app/page.tsx` with zero `/api/**` calls; `401 -> /login` dashboard redirect fix; lazily loaded GSAP `ScrollTrigger` Raise-to-Shoot classroom capture with `%`-locked hand/thumb layers, shutter flash & formula detection; borderless 3-step vertical rail showcasing real `390×800 @2x` Mobile PWA Retina screenshots of Upload, Ask AI with Sources, and Study Studio 3D Flashcards; exact `BillingPlan.java` Free/Pro pricing, accessible FAQ accordion, Mobile `375px` Tap-to-Capture, and `prefers-reduced-motion` parity; 22/22 unit tests + 15/15 Playwright E2E + live Chrome audit verified)
- [x] Milestone D (Phase D1) — Native Mobile Foundation (`mobile/` — Expo SDK 54, Expo Go) & Backend Auth/Storage Contracts (Flyway `V17` unique/partial/expiry indexes on `refresh_tokens`; `POST /api/auth/refresh` rotation + replay revocation with `noRollbackFor` + IP-keyed `30 req/min` LRU rate limiter; DB revocation in `POST /api/auth/logout`; daily `@Scheduled` expired-token cleanup; multi-client Google verification; `AwsS3StorageService` presigner endpoint override; `GET /api/media/presigned-url` `contentType` + `MediaService` proxy URL across all 4 retry paths; Expo SDK 54 app with `DESIGN.md` tokens, `SecureStore` + `authGeneration` single-flight refresh client, `credentials: "omit"`, origin-guarded `<Image>` headers, Auth screens, Subjects/Unsorted/MediaDetailModal, `<CameraView>` + per-user `documentDirectory` offline photo queue; 165/165 backend tests + 35/35 mobile unit tests + `tsc --noEmit` + 18/18 `expo-doctor` + Android bundle verified)
- [x] Milestone D (Phase D2) — Grounded Ask AI, Offline KaTeX, Spatial BBox Viewer & Native Polish (`expo/fetch` SSE streaming with trailing UTF-8 carry decoder, single-flight pre-stream `401` refresh, `402`/`429` handling, and bounded `AppState` foreground resync; locally bundled offline KaTeX CSS/WOFF2 + strict-CSP `<MathMarkdownView>`; full-screen dark `#000000` photo & BBox citation lightbox + document excerpt/native viewer; Antigravity subject-grouped chat history + inline rename + scope selector; 3-column phone `PhotoGrid` gallery; `<CameraView>` pinch-to-zoom & landscape capture; RN 0.88 Android Fabric authenticated image disk cache with `401` retry & logout purge; cleaned `ActionSheet` menus; 83/83 mobile unit tests + `tsc --noEmit` + 20/20 `expo-doctor` + live E2E verified)
- [x] Milestone D (Phase D3) — AI Study Studio, Profile & PayOS VietQR Billing + Mobile UI Polish (Study Studio Hub with 3-row cards, subject filter, Today's Review banner & GenerateStudioModal; Study Guide Focus Canvas Read/Edit with internally scrollable offline-KaTeX WebView, capped 10×1.5 MB base64 crops, Outline jump, sanitized Sources, usePreventRemove guard, and .md/PDF expo-print export; 60fps Reanimated 3D Flashcards with Smart schedule toggle, 2-button SM-2 review, Cards in this set KaTeX preview, and Today's Review; Learn/Test/Retry-missed Quizzes; Profile avatar upload, display name, bottom-sheet Set/Change Password with invalidateLocalSession/authNotice, 5 mono usage meters, and app-wide PayOS VietQR UpgradeProModal; unified 3-row Subject cards; 120/120 mobile unit tests + tsc exit 0 + 20/20 expo-doctor + Android 4,369-module export + live 390×844 & 375×667 browser audit verified)
- [x] Multilingual Phase I1 — Backend Language Contracts & Core EN/VI Catalogs (`db3f16a`: Flyway `V18` nullable `users.preferred_language`, `UiLocale` allowlist & `PATCH /api/auth/language` preserving profile fields, `StudioOutputLanguage` 9-code allowlist validated before quota + prompt rules + VI quiz fallback; pure-TS `i18n-engine.ts` + `i18n-format.ts` + `i18n.ts` + canonical `en.json`/`vi.json` catalogs & cross-app parity tests in `mobile/` & `frontend/`; 172/172 backend + 141/141 mobile + 44/44 frontend tests + lint/build passing)
- [x] Multilingual Phase I2 — Mobile (`mobile/`) Full EN/VI Localization & Study Studio Output Language Selector (`beda4f4`: zero-flash dual-settlement `I18nProvider` hydrated before splash hide, `i18n-sync.ts` race-safe cross-device sync, scalable `<LanguagePickerSheet />` in Profile + registry-driven `<LanguageToggleChip />` on Auth, inline collapsible 9-language Output language selector in `GenerateStudioModal`, localized Subjects/Media/Camera/Upload/Chat/Studio/Guides/Flashcards/Quizzes/Profile/UpgradeProModal + verbatim `billing` sync to `frontend/locales/`; 153/153 mobile + 44/44 frontend tests + `tsc` + 20/20 `expo-doctor` + Android 4,378-module export + `0 Alert.alert` / `0 ·`)
- [x] Multilingual Phase I3 — Web (`frontend/`) Full EN/VI Localization, Landing Sync & Study Studio Output Language Selector (`568c795`: `useSyncExternalStore` `I18nProvider` with Safari private-mode fallback & zero hydration warnings, shared `LOCALE_SYNC_EVENT` `Landing ↔ App` sync, `role="menuitemradio"` sidebar/mobile & Profile/Auth language switchers, 9-language Study Studio `outputLanguage` selector, TipTap v3 node-view localization, structured upload-queue error localization; 60/60 unit tests + `tsc` + `lint` + `build` + 23/23 Playwright E2E) + Mobile Uploads redesign (`6718723`), multilingual OCR/empty-text failure handling, and Studio source photo thumbnails with tap-to-preview on Mobile & Web
- [x] Phase 6A — Legal & Public Beta Compliance (Flyway `V19` `users.terms_accepted_at`/`terms_version`; `428 CONSENT_REQUIRED` for first-time Google OAuth sign-ins without consent; `DELETE /api/auth/account` with password/Google re-auth, `5/15min` rate limit, immediate JWT revocation, DB cascade, async S3 prefix cleanup & in-flight OCR crop cleanup; static bilingual VI/EN `/terms` & `/privacy` Web pages and offline Mobile `/legal` screen disclosing Google Gemini API cross-border processing; unchecked Register consent checkboxes & Profile Danger Zone account deletion with local upload-queue purge; 182/182 backend + 60/60 web + 154/154 mobile tests, `tsc`, `eslint`, `next build`, and Babel parse verified)
- [x] Phase 6B — Observability & Production Hardening (Spring Boot Actuator `/actuator/health` + `liveness`/`readiness` with `db` check & `show-details: never`; `RequestIdFilter` + `AsyncConfig` MDC propagation + CORS `X-Request-Id`; `GlobalExceptionHandler` extending `ResponseEntityExceptionHandler` with sanitized 500s; `@Profile({"prod","production"})` `ProductionConfigValidator`; Sentry Spring Boot 4 + `@sentry/nextjs` v11 with strict blank-DSN no-op & PII/query-string scrubbers + Privacy Policy disclosure sync; hardened non-root `backend/Dockerfile` with `-XX:MaxRAMPercentage=60.0` & `PORT` healthcheck; Next.js security headers + `app/error.tsx`/`app/global-error.tsx` + `docs/production-runbook.md`; 193/193 backend + 64/64 web + 154/154 mobile tests, `tsc`, `eslint`, `next build` verified)
- [x] Phase 6C — Deploy `ingestion-service/` Readiness (split `requirements-base.txt`/`requirements-ml.txt` keeping `pytest` CI-only; `Dockerfile` `ARG INSTALL_LOCAL_ML=false` Slim Cloud-Vision profile for 512MB–1GB hosts + `ENABLE_LOCAL_OCR=false` guarded across all 4 pipeline paths; bounded 4–1024B magic-byte parser reads; prod fail-closed validation for `STORAGE_ALLOWED_HOSTS` & Gemini credentials; end-to-end `X-Request-Id` tracing across Backend `IngestionServiceClient` ↔ FastAPI middleware ↔ worker logs; O(1) `/health` probe; `scripts/download_yolo_model.py`; CI pip cache fix + `deploy-ingestion` job in `deploy.yml` + runbook Section 5; 26/26 pytest + 194/194 backend tests verified)
- [x] Phase 6D — Mobile Beta APK via EAS Build (`mobile/app.json` package `com.givemepic.mobile`, `allowBackup: false`, least-privilege `blockedPermissions` removing `RECORD_AUDIO`/`READ_MEDIA_IMAGES`/`READ_MEDIA_VIDEO`, `expo-camera`/`expo-image-picker` audio/barcode flags off, linked `extra.eas.projectId`; `mobile/eas.json` `preview` APK + `production` AAB profiles; strict production HTTPS validation in `env.ts` & `UpgradeProModal.tsx`; accurate Beta Google Sign-In locale copy; `docs/production-runbook.md` Section 6; 157/157 mobile tests, `tsc`, Android 4,379-module export, and first live EAS Android Beta APK built & installed on device)
- [x] OCR & Embedding Optimization (Batch 1) — PIL+NumPy classroom preprocessing (EXIF-before-RGB, white-bg alpha, <=1600px LANCZOS, blur/glare metrics, conditional UnsharpMask + sharpen_mode), PDF corrupted-font escalation & DPI cap, Hybrid Vision Router with 5 guard rules (cross-class NMS, UI/taskbar noise filter, <15% low-coverage fallback, >=3-figure handwritten guard, single-region full-image preservation, cost ceiling guard, non-educational empty-parts handling), PaddleOCR 3.7.0 Windows fix (enable_mkldnn=False, UVDoc off, 8px/12px crop padding), dev-only POST /v1/dev/inspect with LLM token & trace telemetry (404 in prod), Backend :batchEmbedContents (<=100/call) + 768-dim L2 normalization + ~150-char same-page chunk overlap, dual-language monochrome docs/diagrams/ocr-pipeline/ (vi/ + en/ .drawio/.svg), and local git-ignored Vite ocr-test/ workbench (46/46 pytest + 199/199 backend tests verified)

## In Progress

- [ ] Phase 6E: Public Beta Go-Live (resume/deploy Render Backend on 01/01 via GitHub Actions `Deploy` `workflow_dispatch`, end-to-end smoke test Web + Android Beta APK + Render `ingestion-service`, optional custom domain/DNS & paid Gemini quota)

## Technical Debt / TODO

- [ ] Download and configure `YOLO_MODEL_PATH` (`DocLayout-YOLO` ONNX weights) for production/local `ingestion-service/` deployment (currently falls back cleanly to full-image `Gemini Vision` when `YOLO_MODEL_PATH` is unset).

## Not Started

- [ ] Phase 6: Remaining Production Hardening (deploy `ingestion-service/`, paid Gemini quota, domain/DNS, Sentry/Actuator monitoring, Postgres backups, HNSW vector index at scale)
- [ ] Phase 6 (Legal & Launch Compliance):
  - Paid Pro Live (VN): business/household registration + tax ID, MoIT e-commerce notification (`online.gov.vn` + footer badge), PDPL (Law 91/2025/QH15) data/cross-border compliance before enabling live PayOS keys
  - Mobile Store Submission (if publishing to App Store / Google Play): review/replace in-app VietQR digital subscription flow with store-compliant In-App Purchase (or web-only upgrade)

## Locked-in Decisions

_(Do not change any of these without proposing the change and getting explicit user confirmation first.)_

- **Repo**: single monorepo, not split repos
- **Backend**: Spring Boot, modular monolith organized by business module (see `.agents/rules/spring-boot-module-structure.md`)
- **Frontend**: Next.js App Router (not Pages Router), TypeScript, Tailwind, PWA support via `@ducanh2912/next-pwa`
- **Database**: PostgreSQL with `pgvector` extension, all primary keys are UUID, all timestamps are `TIMESTAMPTZ`
- **Object storage**: MinIO locally (S3-compatible), real S3 or equivalent in production
- **Auth**: JWT, stored in `httpOnly` cookies (not `localStorage`), access + refresh token pattern
- **Schema migrations**: Flyway, `ddl-auto: validate` (never `update` alongside Flyway)
- **Vector index**: `hnsw`, not `ivfflat` — and no index at all until the table has a realistic amount of data
- **Embedding/LLM provider**: Gemini API (free tier during prototyping; revisit for production quota/billing needs)
- **Git workflow**: human-in-the-loop, AI never commits/pushes without explicit confirmation (see `.agents/rules/git-workflow.md`)

## Full Database Schema

### Module: Auth

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    avatar_url VARCHAR(500),
    subscription_tier VARCHAR(20) NOT NULL DEFAULT 'free',
    storage_quota_bytes BIGINT NOT NULL DEFAULT 524288000,
    storage_used_bytes BIGINT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### Module: Subject

```sql
CREATE TABLE subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    description VARCHAR(500),
    color_hex VARCHAR(7) DEFAULT '#4F46E5',
    semester VARCHAR(50),
    is_archived BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_subjects_user_id ON subjects(user_id);
```

### Module: Media

```sql
CREATE TABLE media_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(100),
    size_bytes BIGINT NOT NULL,
    caption VARCHAR(500),
    storage_path VARCHAR(500) NOT NULL,
    url VARCHAR(500) NOT NULL,
    ocr_status VARCHAR(20) NOT NULL DEFAULT 'pending',
    ocr_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_media_user_created_at ON media_files(user_id, created_at DESC);
CREATE INDEX idx_media_subject_created_at ON media_files(subject_id, created_at DESC);
CREATE INDEX idx_media_ocr_status ON media_files(ocr_status) WHERE ocr_status IN ('pending', 'processing', 'failed');
```

### Module: OCR & RAG

```sql
CREATE TABLE ocr_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    media_id UUID NOT NULL UNIQUE REFERENCES media_files(id) ON DELETE CASCADE,
    raw_text TEXT,
    confidence_score REAL,
    ocr_engine VARCHAR(30) NOT NULL,
    error_message TEXT,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    media_id UUID NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
    ocr_result_id UUID NOT NULL REFERENCES ocr_results(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    token_count INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_chunk_media_index UNIQUE (media_id, chunk_index)
);

CREATE INDEX idx_chunks_media_id ON document_chunks(media_id);

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE chunk_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chunk_id UUID NOT NULL UNIQUE REFERENCES document_chunks(id) ON DELETE CASCADE,
    embedding vector(768) NOT NULL,
    model_name VARCHAR(50) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_chunk_embeddings_chunk_id ON chunk_embeddings(chunk_id);

-- Add HNSW index once the table has a realistic amount of data — see
-- .agents/rules/rag-pipeline.md before adding this.
-- CREATE INDEX idx_chunk_embeddings_vector ON chunk_embeddings
--     USING hnsw (embedding vector_cosine_ops);

CREATE TABLE chat_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    title VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE message_citations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id UUID NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    chunk_id UUID NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
    media_id UUID NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
    similarity_score REAL NOT NULL
);

CREATE INDEX idx_chat_sessions_user_id ON chat_sessions(user_id);
CREATE INDEX idx_chat_messages_session_id ON chat_messages(session_id);
CREATE INDEX idx_message_citations_message_id ON message_citations(message_id);
```
```

### Module: Billing (PayOS VietQR & monthly usage quotas)

```sql
CREATE TABLE subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_code BIGINT NOT NULL UNIQUE,
    plan VARCHAR(20) NOT NULL,
    amount_vnd INTEGER NOT NULL,
    status VARCHAR(20) NOT NULL,
    payment_provider VARCHAR(30) NOT NULL DEFAULT 'payos',
    payment_reference VARCHAR(255),
    checkout_url VARCHAR(500),
    qr_code TEXT,
    started_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE usage_monthly (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    year_month VARCHAR(7) NOT NULL,
    photos_uploaded_count INTEGER NOT NULL DEFAULT 0,
    questions_asked_count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(user_id, year_month)
);
```

## Data Flow Summary

A `user` owns many `subjects`. Each `subject` contains many `photos`. Each
`photo` produces exactly one `ocr_result`, which is split into many
`document_chunks`, each with exactly one `chunk_embedding`. When a user asks
a question in a `chat_session`, the assistant's `chat_message` links to
`message_citations`, each pointing to a `document_chunk` and, through it,
the source `photo`. `subscriptions` and `usage_monthly` track the business
model independently and don't block the core product flow.
