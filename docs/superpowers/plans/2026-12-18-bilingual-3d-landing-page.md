# Milestone C — Bilingual (`VI`/`EN`) Storytelling 3D Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: Per `AGENTS.md`, NEVER run `git commit` or `git push` automatically; leave all changes uncommitted for explicit user confirmation.

**Goal:** Replace the root `/` redirect with a bilingual (`VI` default / `EN`) storytelling 3D landing page powered by Pure `three` (`CanvasTexture` Daylight Study Desk across 4 scroll-driven chapters) with a synchronous CSS 3D fallback, auth-aware CTAs, exact `BillingPlan.java` pricing, and clean 401-to-`/login` dashboard redirect hardening.

**Architecture:** Frontend-only under `frontend/`. `app/page.tsx` is a Next.js Server Component that checks `cookies().get("access_token")` and passes `isAuthenticated: boolean` (zero backend API calls on `/`) to `LandingPageClient.tsx`. `three` is strictly isolated behind `next/dynamic(..., { ssr: false })` inside `StudyDesk3DCanvas.tsx` + `scene-textures.ts`, using `StudyDeskCssFallback.tsx` as both the instant SSR/LCP placeholder and permanent fallback for `prefers-reduced-motion: reduce`, missing WebGL, or `webglcontextlost`. Continuous scroll progress (`0..3`) flows into a mutable ref (zero React re-renders per scroll pixel).

**Tech Stack:** Next.js 16.3 (App Router, Webpack), React 19, TypeScript 5, Tailwind CSS v4, Three.js (`three` + `@types/three`), Lucide React, Node 24 native test runner (`node --test`), Playwright E2E.

**Spec:** `docs/superpowers/specs/2026-12-18-bilingual-3d-landing-page-design.md`

## Global Constraints

- **Zero backend changes:** `/` makes zero `/api/**` calls; pricing & quota numbers MUST match `backend/src/main/java/com/givemepic/backend/billing/service/BillingPlan.java` verbatim (`Free`: 20 photos, 5 documents, 30 questions, 5 Study Studio, 500 MB; `Pro`: `49,000đ/month` or `490,000đ/year`, 500 photos, 100 documents, 500 questions, 100 Study Studio, 10 GB).
- **Give Me Pic visual identity (`DESIGN.md`):** Daylight Paper `#f9f9ff`, Pure Sheet `#ffffff`, Cobalt Ink `#0050cb`, Deep Slate Ink `#111c2d`, Plus Jakarta Sans (Vietnamese) + JetBrains Mono `tabular-nums`, Flat-By-Default stationary cards (`1px` hairline borders, no ambient card shadows). Zero dark neon AI gradients, zero decorative colored dots or rainbow stripes, zero fake testimonials/metrics.
- **Strictly 1 WebGL context & zero Three.js bundle leak:** `three` is imported ONLY inside the `next/dynamic(..., { ssr: false })` boundary (`StudyDesk3DCanvas.tsx` and `scene-textures.ts`). Never import `three` from `app/page.tsx`, `LandingPageClient.tsx`, or dashboard routes.
- **Clean GPU lifecycle & accessibility:** Cap `devicePixelRatio <= 2`, pause rAF when `document.hidden` or off-screen (`IntersectionObserver`), handle `webglcontextlost` -> fallback, dispose every geometry/material/texture/renderer on unmount, respect `prefers-reduced-motion: reduce`, `>= 44px` mobile tap targets, and zero horizontal overflow at `375×812`.
- **No auto-commit (`AGENTS.md`):** Leave all edits uncommitted in working tree until the user confirms.

## Review Focus

1. **SSR hydration mismatch on `VI | EN` locale:** Server renders default `"vi"` HTML; client must initialize state to `"vi"` and read `localStorage.getItem("givemepic_landing_locale")` inside `useEffect` (never inside `useState` initializer) to avoid React 19 hydration errors. (Pinned in Task 3 & Task 4 Playwright zero-console-errors test.)
2. **Stale `access_token` redirect loop on `/dashboard`:** Expired or rejected `access_token` cookie must redirect `getProfile()` failures in `dashboard/layout.tsx` and `dashboard/profile/page.tsx` to `/login` (not `/`), while explicit `handleLogout()` still navigates cleanly to `/`. (Pinned in Task 1 & Task 4 Playwright test.)
3. **WebGL unavailability / `webglcontextlost` / `prefers-reduced-motion: reduce`:** Any of these conditions must cleanly render `StudyDeskCssFallback` without throwing uncaught console errors or leaving a blank box. (Pinned in Task 2 & Task 4 Playwright reduced-motion test.)
4. **Sticky positioning inside `html, body { height: 100% }`:** `frontend/app/globals.css` sets `height: 100%` on `html, body`; `LandingPageClient` must NOT wrap the landing page in `overflow-hidden` or a nested `h-full overflow-y-auto` container that breaks `lg:sticky` or `window.scrollY` chapter calculations. (Pinned in Task 3 & Task 4 Playwright scroll test.)
5. **GPU resource leaks on `VI | EN` switch & unmount:** Switching locale in `StudyDesk3DCanvas` must dispose previous `CanvasTexture` instances before assigning new localized textures, and unmount must cancel `requestAnimationFrame`, remove all listeners, and call `renderer.dispose()`. (Pinned in Task 2 code contract & Task 4 E2E locale toggle test.)

---

## File Structure

- **Create:**
  - `frontend/lib/landing-i18n.ts` — Strongly typed `vi` & `en` dictionary (`LandingLocale`, `LandingCopy`, `LANDING_COPY`, `LANDING_LOCALE_STORAGE_KEY`, exact `BillingPlan` constants).
  - `frontend/lib/landing-i18n.test.ts` — Node 24 unit tests verifying `vi`/`en` structural parity and exact `BillingPlan.java` quotas/prices.
  - `frontend/components/landing/scene-math.ts` — Pure 3D scroll & interpolation math (`clampProgress`, `getActiveChapterIndex`, `computeChapterWeight`, `dampValue`, `clampPointerTilt`).
  - `frontend/components/landing/scene-math.test.ts` — Node 24 unit tests for scroll clamping, chapter boundaries, and tilt bounds.
  - `frontend/components/landing/StudyDeskCssFallback.tsx` — Synchronous SSR-safe CSS 3D Daylight Study Desk matching Chapters 0–3 in `vi`/`en`.
  - `frontend/components/landing/scene-textures.ts` — Procedural hi-DPI 2D `<canvas>` texture generator (`createStudyDeskTextures(locale)` + `disposeStudyDeskTextures(bundle)`).
  - `frontend/components/landing/StudyDesk3DCanvas.tsx` — Pure `three` WebGL component (`'use client'`, lazy-loaded `ssr: false`) driving the 4-chapter Daylight Study Desk from `scrollProgressRef`.
  - `frontend/components/landing/LandingPageClient.tsx` — Complete landing page UI (Navbar, Hero + 4-Chapter Scrollytelling, 3-Column Feature Bento, Monthly/Yearly Pricing, 5-Item FAQ Accordion, Final CTA & Footer).
  - `frontend/e2e/landing.spec.ts` — Playwright E2E tests covering desktop `1280×800`, mobile `375×812`, `VI | EN` persistence, authenticated `/`, `prefers-reduced-motion`, and expired `/dashboard` -> `/login` redirect.
- **Modify:**
  - `frontend/package.json` — Add `three` and devDependency `@types/three`.
  - `frontend/app/dashboard/layout.tsx:73-77` — Redirect failed `getProfile()` to `/login` (keep `handleLogout()` navigating to `/`).
  - `frontend/app/dashboard/profile/page.tsx:96-105` — Redirect failed `getProfile()` to `/login`.
  - `frontend/app/page.tsx` — Server Component reading `cookies().get("access_token")`, exporting SEO metadata, rendering `<LandingPageClient isAuthenticated={Boolean(token)} />`.

---

### Task 1: Bilingual Copy Dictionary, 3D Scroll Math Helpers & Auth-Redirect Hardening

**Files:**
- Create: `frontend/lib/landing-i18n.ts`
- Test: `frontend/lib/landing-i18n.test.ts`
- Create: `frontend/components/landing/scene-math.ts`
- Test: `frontend/components/landing/scene-math.test.ts`
- Modify: `frontend/app/dashboard/layout.tsx:73-78`
- Modify: `frontend/app/dashboard/profile/page.tsx:96-106`

**Interfaces:**
- Produces (`frontend/lib/landing-i18n.ts`):
  - `export type LandingLocale = "vi" | "en";`
  - `export const LANDING_LOCALE_STORAGE_KEY = "givemepic_landing_locale";`
  - `export const BILLING_LIMITS` (verbatim `BillingPlan.java` constants: `freePhotos: 20`, `freeDocs: 5`, `freeDocPages: 30`, `freeQuestions: 30`, `freeStudio: 5`, `freeStorageLabel: "500 MB"`, `proMonthlyVnd: 49_000`, `proYearlyVnd: 490_000`, `proPhotos: 500`, `proDocs: 100`, `proDocPages: 200`, `proQuestions: 500`, `proStudio: 100`, `proStorageLabel: "10 GB"`)
  - `export interface LandingCopy` (typed sections: `nav`, `hero`, `chapters` (length 4), `stageUi`, `features` (length 3), `pricing`, `faq` (length 5), `finalCta`, `footer`)
  - `export const LANDING_COPY: Record<LandingLocale, LandingCopy>`
  - `export function parseStoredLocale(raw: string | null): LandingLocale`
- Produces (`frontend/components/landing/scene-math.ts`):
  - `export const CHAPTER_COUNT = 4;`
  - `export function clampProgress(value: number): number` (clamps to `[0, 3]`, NaN -> `0`)
  - `export function getActiveChapterIndex(progress: number): 0 | 1 | 2 | 3`
  - `export function computeChapterWeight(progress: number, chapterIndex: number): number` (`[0, 1]` peak at `progress === chapterIndex`)
  - `export function dampValue(current: number, target: number, lambda: number, dt: number): number`
  - `export function clampPointerTilt(normalizedCoord: number, maxRadians?: number): number` (default `maxRadians = Math.PI / 30` = `6°`)

- [ ] **Step 1: Write failing unit tests in `frontend/lib/landing-i18n.test.ts` and `frontend/components/landing/scene-math.test.ts`**

`frontend/lib/landing-i18n.test.ts`:
- Assert `LANDING_COPY.vi` and `LANDING_COPY.en` both have 4 chapters, 3 feature pillars, 5 FAQs, non-empty strings across all fields.
- Assert `BILLING_LIMITS` matches `BillingPlan.java` verbatim (`20`, `5`, `30`, `5`, `500`, `100`, `500`, `100`, `49000`, `490000`).
- Assert `parseStoredLocale("en") === "en"`, `parseStoredLocale("vi") === "vi"`, `parseStoredLocale(null) === "vi"`, `parseStoredLocale("fr") === "vi"`.

`frontend/components/landing/scene-math.test.ts`:
- Assert `clampProgress(-1) === 0`, `clampProgress(4.5) === 3`, `clampProgress(Number.NaN) === 0`.
- Assert `getActiveChapterIndex(0) === 0`, `getActiveChapterIndex(0.49) === 0`, `getActiveChapterIndex(0.51) === 1`, `getActiveChapterIndex(2.6) === 3`.
- Assert `computeChapterWeight(1, 1) === 1`, `computeChapterWeight(0, 1) === 0`, `computeChapterWeight(1.5, 1) === 0.5`.
- Assert `clampPointerTilt(2) <= Math.PI / 30 + 1e-9` and `clampPointerTilt(-2) >= -Math.PI / 30 - 1e-9`.
- Assert `dampValue(0, 1, 8, 0.016)` moves strictly between `0` and `1` and handles large `dt` safely (`dt` clamped to `0.05`).

- [ ] **Step 2: Run tests to verify failure**

Run: `node --test frontend/lib/landing-i18n.test.ts frontend/components/landing/scene-math.test.ts`
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `frontend/lib/landing-i18n.ts` and `frontend/components/landing/scene-math.ts`**

Write complete, natural Vietnamese (`vi`, crisp academic tone without awkward literal translations) and English (`en`) copy matching every section of Spec §4, with exact `BILLING_LIMITS` constants and zero fake testimonials/metrics. Implement `scene-math.ts` pure functions.

- [ ] **Step 4: Run tests to verify pass**

Run: `node --test frontend/lib/landing-i18n.test.ts frontend/components/landing/scene-math.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Harden failed `getProfile()` redirects in `frontend/app/dashboard/layout.tsx` and `frontend/app/dashboard/profile/page.tsx`**

- In `frontend/app/dashboard/layout.tsx:76`: change `.catch(() => router.push("/"));` to `.catch(() => router.push("/login"));` (leave `handleLogout()` at line 130 navigating to `"/"`).
- In `frontend/app/dashboard/profile/page.tsx:104`: change `.catch(() => router.push("/"));` to `.catch(() => router.push("/login"));`.

- [ ] **Step 6: Verify lint & build**

Run: `npm --prefix frontend run lint` and `npm --prefix frontend run build`
Expected: Both exit 0 cleanly.

---

### Task 2: Procedural Daylight `CanvasTexture` + Pure `three` 3D Study Desk + CSS 3D Fallback

**Files:**
- Modify: `frontend/package.json`
- Create: `frontend/components/landing/StudyDeskCssFallback.tsx`
- Create: `frontend/components/landing/scene-textures.ts`
- Create: `frontend/components/landing/StudyDesk3DCanvas.tsx`

**Interfaces:**
- Consumes: `LandingLocale`, `LANDING_COPY` (`frontend/lib/landing-i18n.ts`), `clampProgress`, `computeChapterWeight`, `dampValue`, `clampPointerTilt` (`frontend/components/landing/scene-math.ts`).
- Produces (`frontend/components/landing/StudyDeskCssFallback.tsx`):
  - `export interface StudyDeskFallbackProps { activeChapter: 0 | 1 | 2 | 3; locale: LandingLocale; reducedMotion?: boolean; }`
  - `export function StudyDeskCssFallback(props: StudyDeskFallbackProps)` (renders `data-testid="landing-3d-fallback"` with crisp Daylight CSS 3D layered sheets matching each of the 4 chapters!)
- Produces (`frontend/components/landing/StudyDesk3DCanvas.tsx`):
  - `export interface StudyDesk3DCanvasProps { scrollProgressRef: React.MutableRefObject<number>; activeChapter: 0 | 1 | 2 | 3; locale: LandingLocale; onFallback: () => void; }`
  - `export function StudyDesk3DCanvas(props: StudyDesk3DCanvasProps)` (renders `data-testid="landing-3d-canvas"` `<canvas>` inside a relative container; calls `onFallback()` immediately if WebGL context cannot be created or `webglcontextlost` fires).

- [ ] **Step 1: Install `three` and `@types/three` in `frontend/`**

Run:
```powershell
npm --prefix frontend install three
npm --prefix frontend install -D @types/three
```
Verify clean install with zero peer conflicts against React 19 / Next.js 16.

- [ ] **Step 2: Implement `frontend/components/landing/StudyDeskCssFallback.tsx`**

Build a crisp, SSR-safe Daylight Paper CSS 3D fallback (`data-testid="landing-3d-fallback"`) with zero external assets and zero colored dots:
- Subtle architectural dot/hairline backdrop (`bg-surface-subtle/60 border border-border rounded-2xl`).
- Distinct, clean visual composition for each chapter (`0`: fanned Whiteboard + PDF + PPTX sheets; `1`: Calculus note with Cobalt Ink scan line & `bbox` frames; `2`: highlighted formula `bbox` connected to Ask AI answer card with `Sources (1)`; `3`: Google Docs Outline sheet + flipped 3D Flashcard + Quiz 2×2 `Correct!` card).
- Uses CSS `perspective` / `transform` transitions disabled cleanly when `reducedMotion` is true or under `prefers-reduced-motion: reduce`.

- [ ] **Step 3: Implement `frontend/components/landing/scene-textures.ts`**

Create `createStudyDeskTextures(locale: LandingLocale)` and `disposeStudyDeskTextures(bundle)` using offscreen `document.createElement("canvas")` (`1024×768` / `768×512`) and `THREE.CanvasTexture` (`colorSpace = THREE.SRGBColorSpace`, `anisotropy = 4`):
- `whiteboardSheet`: Clean white paper texture with localized header (`Giải tích 1 · Chương 4` / `Calculus 1 · Chapter 4`), crisp rendered derivative formulas (`(fg)' = f'g + fg'`, `(f ∘ g)'(x) = f'(g(x)) · g'(x)`), and a clean diagram frame.
- `pdfSheet`: Crisp textbook PDF sheet (`PDF · 30p`) with structured columns and formula callout.
- `pptxSheet`: Clean lecture slide (`PPTX · Slide 12`) with title & bullet points.
- `answerSheet`: Ask AI response sheet showing Cobalt Ink `Sources (1)` pill, concise localized explanation, and formula.
- `docsGuideSheet`: Google Docs Study Guide sheet with left Document Outline rail + `816px` paper heading & paragraphs.
- `flashcardFront` & `flashcardBack`: Crisp Quizlet-style flashcard front (`Prompt` / `Câu hỏi`) and back (`Answer` / `Đáp án` with `(f ∘ g)'(x)`).
- `quizSheet`: 2×2 multiple-choice Quiz card with Forest Ink `#1e6e28` `Correct!` option highlight.
- Every texture is stored in the returned `StudyDeskTextureBundle` so `disposeStudyDeskTextures` disposes 100% of them cleanly.

- [ ] **Step 4: Implement `frontend/components/landing/StudyDesk3DCanvas.tsx`**

Build the Pure `three` WebGL scene:
- Pre-check WebGL availability safely inside `try { ... } catch { onFallback(); return; }`; listen for `webglcontextlost` (`e.preventDefault(); onFallback();`).
- `WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" })`, `setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))`, `outputColorSpace = THREE.SRGBColorSpace`.
- Soft Daylight Studio lighting: `HemisphereLight(0xffffff, 0xdbe4ff, 1.35)` + `DirectionalLight(0xffffff, 0.95)` + subtle fill `DirectionalLight(0xe7eeff, 0.45)`.
- Subtle architectural desk plane (`GridHelper` or hairline mesh in `#c2c6d8` at low opacity `0.22`) anchoring depth without clutter.
- 3D sheet meshes (`BoxGeometry` thin rounded-feel paper slabs with white side material `#e2e8f0` + crisp front/back `MeshStandardMaterial` using `CanvasTexture`), plus Cobalt Ink (`#0050cb`) translucent scan beam mesh (`MeshBasicMaterial` `transparent: true`) and 3 crisp `LineSegments` (`EdgesGeometry`) `bbox` highlight frames + subtle Cobalt citation connector line!
- **4-Chapter Smooth Choreography driven by `scrollProgressRef.current` (`0..3`) via `dampValue`:**
  - Chapter 0 (`Capture`): Whiteboard, PDF, and PPTX slabs fan in gracefully from left/right/top onto the desk with gentle idle float.
  - Chapter 1 (`OCR & Layout`): PDF/PPTX recede subtly; Whiteboard glides center-front; Cobalt scan bar sweeps vertically while 3 `bbox` wireframe frames pop forward in Z-depth.
  - Chapter 2 (`Ask AI + Citation`): Whiteboard shifts left with formula `bbox` glowing Cobalt; Answer Card glides in on right; Cobalt connector line illuminates between the highlighted region and `Sources (1)`.
  - Chapter 3 (`Study Studio`): Scene morphs cleanly into the Study Studio triad — Google Docs sheet (left), **actively flipping 3D Flashcard** (center, smooth periodic `rotateY`/`rotateX` flip showing Front ↔ Back!), and Quiz 2×2 card (right).
- Pointer parallax: track pointer over container on desktop (`clampPointerTilt`, max `±6°` eased via `dampValue`), reset smoothly on pointerleave.
- Performance & Cleanup:
  - `ResizeObserver` keeps camera aspect and renderer size synced cleanly without layout thrash.
  - Pause rAF loop whenever `document.hidden` is true OR container is outside viewport (`IntersectionObserver`).
  - Locale change effect: create new localized textures, assign to materials (`needsUpdate = true`), and call `disposeStudyDeskTextures(prevBundle)` immediately!
  - Unmount cleanup: cancel rAF, disconnect observers, remove listeners, dispose every geometry, material, texture, and `renderer.dispose()`.

- [ ] **Step 5: Verify lint & build**

Run: `npm --prefix frontend run lint` and `npm --prefix frontend run build`
Expected: Both exit 0 cleanly.

---

### Task 3: Landing Page UI Sections & Auth-Aware Server Entry (`app/page.tsx`)

**Files:**
- Create: `frontend/components/landing/LandingPageClient.tsx`
- Modify: `frontend/app/page.tsx`

**Interfaces:**
- Consumes: `LANDING_COPY`, `LANDING_LOCALE_STORAGE_KEY`, `parseStoredLocale`, `LandingLocale` (Task 1), `clampProgress`, `getActiveChapterIndex` (Task 1), `StudyDeskCssFallback` (Task 2), `StudyDesk3DCanvas` via `next/dynamic(..., { ssr: false })` (Task 2).
- Produces (`frontend/components/landing/LandingPageClient.tsx`):
  - `export interface LandingPageClientProps { isAuthenticated: boolean; }`
  - `export function LandingPageClient({ isAuthenticated }: LandingPageClientProps)`

- [ ] **Step 1: Implement `frontend/components/landing/LandingPageClient.tsx`**

Build the complete bilingual storytelling landing page strictly honoring `DESIGN.md` and document-level scrolling (NO outer `overflow-hidden` or nested scroll container that breaks `lg:sticky`!):
1. **Locale & Reduced-Motion State (Hydration-Safe):**
   - Initialize `locale` to `"vi"` (matches SSR); inside `useEffect`, read `localStorage.getItem(LANDING_LOCALE_STORAGE_KEY)` via `parseStoredLocale`, update state if `"en"`, and sync `document.documentElement.lang = locale`.
   - `handleSetLocale(next)` updates state + `localStorage.setItem` + `document.documentElement.lang`.
   - Detect `prefers-reduced-motion: reduce` inside `useEffect` (`matchMedia`) -> sets `useFallback = true` when reduced motion is active; also track `webglFailed` callback from `StudyDesk3DCanvas`.
2. **Sticky Navbar (`h-16`, `bg-surface/90 backdrop-blur-md border-b border-border sticky top-0 z-40`):**
   - Brand lockup (`/icons/icon-192x192.png` + `Give Me Pic`), desktop anchor links (`#story`, `#features`, `#pricing`, `#faq`), `VI | EN` toggle (`role="group"`, `aria-label="Language"`, buttons `VI` and `EN` with `aria-pressed`), and auth-aware CTA (`Đăng nhập` + `Dùng miễn phí` for guests; `Mở không gian học →` to `/dashboard/chat` for signed-in users). Mobile `375px`: single crisp row, `>= 44px` tap targets, zero overflow.
3. **Hero + 4-Chapter Scrollytelling Section (`#top` & `#story`):**
   - **Desktop (`lg:`+):** Single 2-column grid (`max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-8 lg:gap-12`) where:
     - Left column (`lg:col-span-5`) starts with Hero `<h1>`, subtitle, Primary + Secondary CTAs, quiet capability strip, followed directly by the **4 narrative story chapters** (`min-h-[58vh]` each, ref array `chapterRefs`).
     - Right column (`lg:col-span-7`) holds the **ONE persistent sticky 3D Stage** (`lg:sticky lg:top-20 lg:h-[min(620px,calc(100svh-112px))]`) containing either `StudyDesk3DCanvas` (lazy-loaded `ssr: false` with `StudyDeskCssFallback` as `loading`) or `StudyDeskCssFallback`, plus a crisp bottom **4-chapter selector pill bar** (`1`–`4` buttons that smooth-scroll to each chapter on desktop or set target progress directly on mobile).
     - Scroll listener (`{ passive: true }`) computes continuous `scrollProgress` (`0..3`) from `chapterRefs` viewport positions into `scrollProgressRef.current` and ONLY calls `setActiveChapter(idx)` when `getActiveChapterIndex(p) !== activeChapterRef.current` (zero per-pixel React re-renders!).
   - **Mobile (`<lg`):** Hero text + CTAs at top, followed by the compact 3D / CSS-3D stage (`h-[290px] sm:h-[340px]`), 4 clickable chapter tabs (`1`–`4`), and the active chapter's narrative card right below (zero horizontal overflow, zero sticky overlap!).
4. **Core Pillars Showcase (`#features`):**
   - 3 flat Pure Sheet cards (`border border-border rounded-xl p-6`, monochrome Lucide icons, zero colored dots): Universal Capture & Auto-Sort, Grounded Ask AI (`bbox` Citations), and AI Study Studio (Docs + Flashcards Smart schedule + Quiz Learn/Test).
5. **Transparent Freemium Pricing (`#pricing`):**
   - Monthly / Yearly billing toggle (`aria-pressed`), 2 flat Pure Sheet cards (`Free` vs `Pro` with Cobalt Ink border & `PRO` badge) using JetBrains Mono `tabular-nums` for every quota and VND price (`0đ`, `49,000đ`, `490,000đ`), PayOS VietQR note, and auth-aware tier-neutral CTAs (`Bắt đầu miễn phí` / `Dùng thử & Nâng cấp Pro` → `/register` for guests; `Mở không gian học` → `/dashboard/chat` and `Quản lý gói Pro` → `/dashboard/profile` for signed-in users).
6. **FAQ Accordion (`#faq`) + Final CTA Band + Minimal Footer:**
   - 5 native `<button aria-expanded>` accordion items.
   - Calm Cobalt Wash final CTA band + clean footer with `VI | EN` toggle and links.

- [ ] **Step 2: Replace `frontend/app/page.tsx` with Auth-Aware Server Component**

Update `frontend/app/page.tsx`:
- Export `metadata` (`title: "Give Me Pic — Không gian ôn thi AI có dẫn nguồn từ ảnh & PDF"`, `description`, `openGraph`).
- Read `const cookieStore = await cookies(); const isAuthenticated = Boolean(cookieStore.get("access_token")?.value);`.
- Render `<LandingPageClient isAuthenticated={isAuthenticated} />` (NO redirect to `/login` or `/dashboard/chat`!).

- [ ] **Step 3: Verify unit tests, lint & build (and verify `three` is NOT in shared chunks)**

Run:
- `node --test frontend/lib/landing-i18n.test.ts frontend/components/landing/scene-math.test.ts`
- `npm --prefix frontend run lint`
- `npm --prefix frontend run build`
Expected: All exit 0 cleanly with zero TypeScript or ESLint errors.

---

### Task 4: Playwright E2E Suite (`e2e/landing.spec.ts`) & Visual Verification

**Files:**
- Create: `frontend/e2e/landing.spec.ts`

- [ ] **Step 1: Write comprehensive Playwright E2E suite in `frontend/e2e/landing.spec.ts`**

Test cases:
1. **Desktop (`1280×800`) Guest `/` — Bilingual `VI | EN`, 3D Stage, Story Chapters, Pricing & FAQ:**
   - Visits `/` unauthenticated; verifies default Vietnamese `<h1>`, `Dùng miễn phí` + `Đăng nhập` links, zero `/api/**` requests made by `/`, and zero console/page/hydration errors.
   - Verifies either `[data-testid="landing-3d-canvas"]` or `[data-testid="landing-3d-fallback"]` is visible above the fold.
   - Clicks Chapter `2`, `3`, `4` controls -> active chapter updates cleanly.
   - Switches Pricing toggle `Hàng năm` -> verifies `490,000đ` appears, then back to `Hàng tháng` -> `49,000đ`.
   - Expands FAQ item #1 -> verifies `aria-expanded="true"` and answer text visible.
   - Clicks `EN` toggle -> verifies English headline & pricing copy; reloads `/` -> verifies `EN` persists from `localStorage` without hydration error; switches back to `VI`.
2. **Desktop (`1280×800`) Authenticated `/` — Stays on Landing Page with Tier-Neutral CTAs:**
   - Sets cookie `access_token=mock-token` on `http://localhost:3000`, visits `/`.
   - Verifies URL stays `/` (no redirect to `/dashboard/chat`), navbar shows `Mở không gian học`, pricing shows `Mở không gian học` and `Quản lý gói Pro`, zero console errors.
3. **Reduced Motion (`prefers-reduced-motion: reduce`):**
   - Uses `page.emulateMedia({ reducedMotion: 'reduce' })`, visits `/`, verifies `[data-testid="landing-3d-fallback"]` is visible and `[data-testid="landing-3d-canvas"]` has count `0`.
4. **Expired Session `/dashboard` -> `/login` Redirect (No Stale-Cookie Loop):**
   - Sets cookie `access_token=expired-token`, mocks `GET /api/auth/me` with `401`, visits `/dashboard`, verifies redirect lands on `/login` (NOT `/`).
5. **Mobile (`375×812`) `/` — Zero Horizontal Overflow & Interactive Chapter Tabs:**
   - Visits `/` at `375×812`, verifies `document.documentElement.scrollWidth <= document.documentElement.clientWidth`, navbar fits cleanly on 1 row, tapping Chapter `4` tab updates story copy cleanly, zero console errors.

- [ ] **Step 2: Run ALL tests, lint, build & capture visual screenshots**

Run:
1. `node --test frontend/lib/sm2-preview.test.ts frontend/components/studio/guide-markdown.test.ts frontend/lib/landing-i18n.test.ts frontend/components/landing/scene-math.test.ts` — expect all PASS.
2. `npm --prefix frontend run lint` — expect 0 errors.
3. `npm --prefix frontend run build` — expect exit 0.
4. `Push-Location frontend; npx playwright test e2e/landing.spec.ts e2e/ui-layout.spec.ts; Pop-Location` — expect all tests PASS.
5. Capture & visually inspect screenshots (`1280×800` and `375×812`) via Playwright + `read_file`:
   - `landing-hero-desktop-vi.png`, `landing-hero-desktop-en.png`
   - `landing-story-ch3-desktop.png`, `landing-pricing-desktop.png`
   - `landing-hero-mobile-vi.png`
6. Run `trail check` — expect 0 conflicts.
7. Run `git status --short` (do NOT commit or push without explicit user instruction).
