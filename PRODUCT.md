# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are Vietnamese university students and self-learners taking classes or studying from visual course material.

- **Situation:** Capturing whiteboard notes, presentation slides, and textbook pages during live lectures—often one-handed on mobile over unstable campus Wi-Fi or cellular data—then revising across multiple courses before quizzes and exams.
- **Job to be done:** Turn a disorganized phone camera roll of lecture photos into a subject-organized knowledge base where they can ask questions in natural language and immediately verify answers against the exact original photo.

## Product Purpose

Give Me Pic transforms classroom whiteboard photos, lecture slides, and textbook pages into an interactive, citation-backed study knowledge base.

It exists because visual study material trapped in smartphone galleries is unindexed, hard to search during revision, and easy to lose track of across a semester. Success means a student can snap a photo mid-lecture without friction, trust it will upload and transcribe reliably even on flaky networks, and later get accurate exam-prep answers grounded directly in their own captured photos.

## Positioning

Give Me Pic combines **classroom-speed, offline-first mobile capture and subject organization** with **citation-backed AI Q&A that links every answer directly to the exact source photograph**.

Unlike general-purpose AI chat tools (which require manually re-uploading photos per conversation and do not organize a semester's visual archive) or general note apps and desktop-first study notebooks (which lack a mobile-first offline whiteboard capture queue tied to subject folders and photo-level citations), Give Me Pic owns the full loop from lecture-hall capture to verifiable revision.

## Operating Context

- **Capture environment:** Fast-paced lecture halls where whiteboards are erased quickly, connections drop intermittently, and students capture photos one-handed on mobile (installable PWA) or upload batches on desktop.
- **Study & revision environment:** Desktop or mobile review sessions organized by subject and semester, scanning photo grids, checking OCR status, and asking questions in `Ask AI` scoped to a single subject or across all subjects.
- **Core materials:** Handwritten whiteboard notes, mathematical formulas and equations, diagrams, lecture slides, and textbook pages—including Vietnamese-language study content.
- **Core workflows:**
  1. Authenticate via email/password (with forgot/reset password) or Google OAuth.
  2. Capture via camera or multi-file upload into a chosen subject or the `Unsorted` inbox, backed by an offline-resilient client upload queue with retry and recovery.
  3. Automatic background vision OCR, text chunking, and vector indexing, with visible processing/failure states and retry paths.
  4. Streaming AI tutor (`Ask AI`) with chat history, subject filtering, markdown/math rendering, and clickable citations opening the referenced source photo.
  5. Account profile, usage tracking, and self-serve Pro upgrade via PayOS VietQR.

## Capabilities and Constraints

- **Implemented capabilities (Phases 1–5):**
  - Auth: email/password, password reset, Google OAuth, JWT access token + rotating `httpOnly` refresh cookie.
  - Organization: `Subjects` (CRUD, semester, archive) and `Unsorted` photo inbox.
  - Media & RAG: camera/file upload (HEIC/JPEG normalization), offline-resilient upload queue, async Gemini Vision OCR, semantic chunking, 768-dim `pgvector` cosine retrieval, SSE streaming chat with citations.
  - PWA: installable web app (`@ducanh2912/next-pwa`), service worker shell, `/offline` fallback page.
  - Billing & quotas: Free tier (20 photos/month, 30 AI questions/month, 500 MB storage) and Pro tier (49,000đ/month or 490,000đ/year via PayOS VietQR).
- **Language & market:** English UI copy with full Vietnamese note/OCR support and Vietnam-local VND/VietQR billing.
- **Platform boundary:** `web` (responsive desktop + mobile-first PWA) is the sole active platform; a native mobile app (Phase 7) is explicitly deferred.
- **Surface boundaries:** Root `/` currently redirects authenticated users to `/dashboard/chat` and unauthenticated users to `/login`. A public marketing/landing page at `/` is planned for later.
- **Product terminology:** Use `Ask AI`, `Subjects`, `Unsorted`, `Upload`, `Profile`, and `Pro` consistently across surfaces.
- **Explicitly undecided:**
  - Scope, messaging, and launch timing of the future public landing page at `/`.
  - Phase 6 production domain and hosting topology finalization.
  - Phase 7 native mobile strategy (Capacitor wrapper vs. separate React Native/Flutter app).

## Brand Commitments

- **Product name:** Give Me Pic (short name: `GiveMePic`).
- **Voice:** Pragmatic, clear, student-oriented utility in English UI copy; direct status feedback over marketing fluff.
- **Existing assets:**
  - App icons: `frontend/app/icon.png` and `frontend/public/icons/` (`icon-192x192.png`, `icon-512x512.png`, `apple-touch-icon.png`, `favicon.*`).
  - Auth visual asset: `frontend/public/login-background.png`.
- **Incumbent design record:** `frontend/DESIGN.md` exists in the repository and is preserved separately from product truth.

## Evidence on Hand

- **Working product implementation:** End-to-end backend (`backend/`) and frontend (`frontend/`) covering Auth, Subjects, Media/OCR, Streaming RAG Chat, PWA, and PayOS VietQR Billing.
- **Internal evaluation & test fixtures:** RAGAS evaluation script and ground-truth dataset (`evaluation/evaluate_ragas.py`, `evaluation/dataset/ground_truth_rag.json`) and Playwright E2E setup (`frontend/e2e/`).
- **Absences (do not fabricate):** No published user counts, student testimonials, university partnerships, press coverage, or public accuracy/speed benchmarks exist yet. Future surfaces must not invent social proof or metrics.

## Product Principles

1. **Classroom-speed capture first:** Never block or drop a photo taken mid-lecture; support one-handed capture, `Unsorted` quick-dumping, and offline-resilient upload retries before requiring organization.
2. **Verifiable grounding over fluent guessing:** AI answers earn trust during exam prep only when every answer links clearly back to the exact source whiteboard or slide photo.
3. **Scanability and honest system state:** Make every asynchronous step—uploading, queued offline, OCR processing, OCR failed, quota usage—legible and actionable so students never face silent gaps.
4. **Real utility for real student workflows:** Prioritize fast daily operation across mobile capture and desktop study over decorative complexity, and never fabricate claims or proof.

## Accessibility & Inclusion

- **Mobile classroom ergonomics:** Touch-friendly targets usable one-handed on mobile devices, with 16px minimum input sizing to prevent iOS Safari auto-zoom disruption.
- **Language & math readability:** Proper rendering of Vietnamese diacritics and mathematical notation (LaTeX/KaTeX) inside study answers.
- **Resilience on constrained networks:** Actionable offline and retry feedback for unstable campus Wi-Fi and mobile data.
- **Open decision:** Formal WCAG conformance target has not yet been mandated beyond practical legibility and mobile usability.
