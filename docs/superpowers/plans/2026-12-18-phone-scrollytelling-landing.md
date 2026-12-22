# Milestone C (Revision 2) — Phone-in-Hand Classroom Scrollytelling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: Per `AGENTS.md`, NEVER run `git commit` or `git push` automatically; leave all changes uncommitted for explicit user confirmation.

**Goal:** Replace the floating Three.js sheets with an Apple-style photorealistic **Phone-in-Hand Classroom Scrollytelling** landing page at `/` (lecture hall backdrop + hand holding a live HTML smartphone + thumb tapping Cobalt shutter button with flash & OCR scan → hand withdraws & phone glides smoothly to the right column showing live Mobile PWA screens beside 3 narrative chapters on the left), while keeping Navbar `VI | EN`, Pricing, FAQ, Footer, and 401-to-`/login` redirects and removing `three`.

**Architecture:** Frontend-only under `frontend/`. Task 1 generates `lecture-board-bg.jpg`, `hand-hold-back.png`, and `hand-thumb-overlay.png` via `image-generator` (Nano Banana) + Python Pillow alpha de-fringing (`ingestion-service/.venv`), and uninstalls `three` / `@types/three` + deletes obsolete 3D files. Task 2 builds pure `scrollytelling-math.ts` (TDD) and updates `landing-i18n.ts`. Task 3 builds pure HTML/CSS `PhoneScreenViews.tsx` (5 live localized Give Me Pic Mobile PWA screens) and GPU-composited `PhoneScrollytellingHero.tsx` wired into `LandingPageClient.tsx`. Task 4 verifies via Playwright E2E + visual screenshot inspection.

**Tech Stack:** Next.js 16.3, React 19, TypeScript 5, Tailwind CSS v4, Nano Banana (`image-generator`), Python Pillow (alpha matting), Lucide React, Node 24 native test runner (`node --test`), Playwright E2E.

**Spec:** `docs/superpowers/specs/2026-12-18-phone-scrollytelling-landing-design.md`

## Global Constraints

- **Zero backend changes & zero `/api/**` calls on `/`:** Exact `BillingPlan.java` limits (`20/5/30/5/500 MB` vs `500/100/500/100/10 GB`, `49,000đ` / `490,000đ`) remain verbatim.
- **Zero `three` / WebGL dependencies:** Uninstall `three` & `@types/three` and delete all 5 obsolete floating-sheets files.
- **Single pure HTML/CSS phone chassis across all phases (`p = 0 → 1`):** Hand PNGs contain hand/thumb geometry only (zero photographed phone body) sandwiching the HTML phone chassis (`z-10` back hand, `z-20` phone, `z-30` thumb overlay) so there is zero crossfade jump when gliding to the right.
- **60fps scroll & `DESIGN.md` craft:** Passive scroll listener + `requestAnimationFrame` writes `transform`/`opacity` directly to DOM refs (React state updates ONLY on discrete step changes). No eyebrows above headings, no decorative colored dots, no `border-2` on rounded cards, no fake testimonials/metrics.
- **No auto-commit (`AGENTS.md`):** Leave all edits uncommitted until explicit user confirmation.

## Review Focus

1. **Asset alpha-matte & anatomical quality:** `hand-hold-back.png` and `hand-thumb-overlay.png` must have clean transparent alpha edges (zero white/green halo fringe) and natural finger anatomy, visually inspected via `read_file` before wiring into UI. (Pinned in Task 1.)
2. **Hero above-the-fold fit at `1280×800`:** Hero copy above the centered phone must stay `<= 210px` tall so the Phone-in-Hand viewfinder, Cobalt shutter button, and gripping hand are all clearly visible above the fold at `1280×800` (capability strip relocated below `#story`). (Pinned in Task 3 & Task 4 screenshot inspection.)
3. **Desktop sticky glide without overflow clipping:** Root `<div id="top">` keeps `overflow-x-clip` (never `overflow-hidden`) so `lg:sticky lg:top-16` works cleanly and the phone's bounding box measurably shifts from center to the right half of the `1280px` viewport as the user scrolls `#story`. (Pinned in Task 4 Playwright E2E.)
4. **Hydration-safe `VI | EN` & instant localized Phone UI:** Switching `VI | EN` updates all 5 live HTML phone screens (`camera`, `ocr`, `upload`, `askAi`, `studio`) instantaneously with zero hydration warnings and persists via `localStorage`. (Pinned in Task 4 Playwright E2E.)
5. **Mobile (`375×812`) & `prefers-reduced-motion: reduce`:** Mobile uses vertical Apple Hero + `Tap to capture` button + 3-tab phone tour with zero horizontal overflow (`scrollWidth <= clientWidth`); `prefers-reduced-motion` renders static calm layout with zero scroll motion or camera flash. (Pinned in Task 2 unit tests & Task 4 Playwright E2E.)

---

## File Structure

- **Create:**
  - `frontend/public/landing/lecture-board-bg.jpg` — Daylight university lecture hall calculus whiteboard POV (`<= 300 KB`).
  - `frontend/public/landing/hand-hold-back.png` — Alpha-matted right hand back/grip layer (`<= 250 KB`).
  - `frontend/public/landing/hand-thumb-overlay.png` — Alpha-matted articulated right thumb layer (`<= 150 KB`).
  - `frontend/components/landing/scrollytelling-math.ts` — Pure scroll-progress choreography math (`computeScrollytellingFrame`, `CHAPTER_SCROLL_TARGETS`).
  - `frontend/components/landing/scrollytelling-math.test.ts` — Node 24 unit tests for all 5 phases & reduced-motion state.
  - `frontend/components/landing/PhoneScreenViews.tsx` — Pure HTML/CSS smartphone chassis + 5 localized live Give Me Pic Mobile PWA screens (`camera`, `ocr`, `upload`, `askAi`, `studio`).
  - `frontend/components/landing/PhoneScrollytellingHero.tsx` — Desktop sticky scrollytelling stage (`lg:`+), Mobile interactive tap-to-capture hero + 3-tab tour (`<lg`), and `prefers-reduced-motion` static fallback.
- **Modify:**
  - `frontend/package.json` & `frontend/package-lock.json` — Remove `three` and `@types/three`.
  - `frontend/lib/landing-i18n.ts` & `frontend/lib/landing-i18n.test.ts` — Update Hero (drop eyebrow, add capture cues), 3 right-docked story chapters, and localized Phone UI screen copy.
  - `frontend/components/landing/LandingPageClient.tsx` — Replace Three.js stage with `PhoneScrollytellingHero` and place quiet capability strip below `#story`.
  - `frontend/e2e/landing.spec.ts` — Update E2E assertions for Phone-in-Hand hero, scroll glide to right, Mobile tap-to-capture, and reduced-motion static layout.
- **Delete:**
  - `frontend/components/landing/StudyDesk3DCanvas.tsx`
  - `frontend/components/landing/scene-textures.ts`
  - `frontend/components/landing/StudyDeskCssFallback.tsx`
  - `frontend/components/landing/scene-math.ts`
  - `frontend/components/landing/scene-math.test.ts`

---

### Task 1: Generate & Alpha-Matte Photorealistic Assets + Remove Obsolete `three` Files

**Files:**
- Create: `frontend/public/landing/lecture-board-bg.jpg`, `frontend/public/landing/hand-hold-back.png`, `frontend/public/landing/hand-thumb-overlay.png`
- Modify: `frontend/package.json`
- Delete: `frontend/components/landing/StudyDesk3DCanvas.tsx`, `frontend/components/landing/scene-textures.ts`, `frontend/components/landing/StudyDeskCssFallback.tsx`, `frontend/components/landing/scene-math.ts`, `frontend/components/landing/scene-math.test.ts`

- [ ] **Step 1: Generate photorealistic source assets via `image-generator` (Nano Banana)**
  - Generate `lecture-board-bg.jpg`: bright natural daylight university lecture classroom POV from a student desk looking straight at a crisp white whiteboard containing neat dark-marker calculus derivative rules (`(fg)' = f'g + fg'`, `(f ∘ g)'(x) = f'(g(x)) · g'(x)` and a small clean curve sketch), soft warm daylight window light, uncluttered top third for clean headline contrast.
  - Generate studio-lit hand/thumb source image(s) on a pure uniform chroma green (`#00ff00`) background (right hand holding an invisible vertical smartphone width, natural relaxed fingers, separate or cleanly maskable right thumb positioned at lower-right to press inward).
- [ ] **Step 2: Alpha-matte, de-fringe & optimize assets with Python Pillow (`ingestion-service/.venv/Scripts/python.exe`)**
  - Save optimized `frontend/public/landing/lecture-board-bg.jpg` (`<= 300 KB`), `frontend/public/landing/hand-hold-back.png` (`<= 250 KB`, RGBA), and `frontend/public/landing/hand-thumb-overlay.png` (`<= 150 KB`, RGBA).
  - Visually inspect all 3 final assets via `read_file` to confirm natural anatomy and zero halo fringes.
- [ ] **Step 3: Uninstall `three` / `@types/three` and delete the 5 obsolete floating-sheets files**
  - Run `npm --prefix frontend uninstall three @types/three`.
  - Remove `StudyDesk3DCanvas.tsx`, `scene-textures.ts`, `StudyDeskCssFallback.tsx`, `scene-math.ts`, `scene-math.test.ts`.

---

### Task 2: Scrollytelling Timeline Math (`scrollytelling-math.ts`) & Bilingual Copy (`landing-i18n.ts`)

**Files:**
- Create: `frontend/components/landing/scrollytelling-math.ts`
- Test: `frontend/components/landing/scrollytelling-math.test.ts`
- Modify: `frontend/lib/landing-i18n.ts`
- Test: `frontend/lib/landing-i18n.test.ts`

**Interfaces:**
- Produces (`frontend/components/landing/scrollytelling-math.ts`):
  - `export type PhoneScreenId = "camera" | "ocr" | "upload" | "askAi" | "studio";`
  - `export interface ScrollytellingFrame { progress: number; heroOpacity: number; heroTranslateY: number; backdropOpacity: number; backdropBlurPx: number; thumbTapProgress: number; shutterPressed: boolean; flashOpacity: number; ocrScanProgress: number; handOpacity: number; handTranslateY: number; phoneGlideX: number; phoneTiltDeg: number; phoneScale: number; leftColumnOpacity: number; activeScreen: PhoneScreenId; activeChapterIndex: 0 | 1 | 2; captureCaptionOpacity: number; }`
  - `export const CHAPTER_SCROLL_TARGETS: readonly [number, number, number]` (`[0.57, 0.75, 0.93]`)
  - `export function clampUnit(value: number): number`
  - `export function computeScrollytellingFrame(rawProgress: number, reducedMotion?: boolean): ScrollytellingFrame`

- [ ] **Step 1: Write failing tests in `frontend/components/landing/scrollytelling-math.test.ts`**
  - Verify `p = 0`: `heroOpacity === 1`, `phoneGlideX === 0`, `handOpacity === 1`, `activeScreen === "camera"`, `leftColumnOpacity === 0`.
  - Verify `p = 0.26`: `thumbTapProgress > 0.85`, `shutterPressed === true`, `flashOpacity > 0.5`.
  - Verify `p = 0.36`: `activeScreen === "ocr"`, `ocrScanProgress > 0.3`, `handOpacity < 1`, `phoneGlideX > 0`.
  - Verify `p = 0.57`, `0.75`, `0.93`: `phoneGlideX === 1`, `handOpacity === 0`, `backdropOpacity === 0`, `leftColumnOpacity === 1`, `activeScreen` equals `"upload"`, `"askAi"`, `"studio"` and `activeChapterIndex` equals `0`, `1`, `2`.
  - Verify `reducedMotion = true`: `flashOpacity === 0`, `thumbTapProgress === 0`, `shutterPressed === false`.
- [ ] **Step 2: Run test to verify failure, implement `scrollytelling-math.ts`, re-run to verify PASS**
- [ ] **Step 3: Update `frontend/lib/landing-i18n.ts` and `frontend/lib/landing-i18n.test.ts`**
  - Remove Hero `eyebrow`; add `scrollToCaptureCue`, `captureStatus`, `tapToCapture`, `capturedReplay`, and `phoneUi` localized strings for all 5 live HTML phone screens; adjust `chapters` to the 3 crisp right-docked product story chapters (`01 Capture & Auto-Sort`, `02 Ask AI + BBox Citations`, `03 Study Studio Docs/Flashcards/Quizzes`) while preserving exact `BILLING_LIMITS`, `features` (3), `pricing`, `faq` (5), `finalCta`, and `footer`.
- [ ] **Step 4: Run `node --test frontend/lib/landing-i18n.test.ts frontend/components/landing/scrollytelling-math.test.ts`**
  - Expected: All PASS.

---

### Task 3: Live HTML Phone Screens, Scrollytelling Hero & Landing Integration

**Files:**
- Create: `frontend/components/landing/PhoneScreenViews.tsx`
- Create: `frontend/components/landing/PhoneScrollytellingHero.tsx`
- Modify: `frontend/components/landing/LandingPageClient.tsx`

**Interfaces:**
- Produces (`PhoneScreenViews.tsx`):
  - `export interface PhoneScreenViewsProps { activeScreen: PhoneScreenId; locale: LandingLocale; shutterPressed?: boolean; flashOpacity?: number; ocrScanProgress?: number; onShutterClick?: () => void; }`
- Produces (`PhoneScrollytellingHero.tsx`):
  - `export interface PhoneScrollytellingHeroProps { locale: LandingLocale; isAuthenticated: boolean; reducedMotion: boolean; }`

- [ ] **Step 1: Implement `frontend/components/landing/PhoneScreenViews.tsx`**
  - Pure HTML/CSS smartphone bezel (`rounded-[40px]`, `#111c2d` matte frame, thin inner rim, Dynamic Island, status bar `9:41`, bottom home indicator).
  - 5 crisp live HTML Give Me Pic Mobile PWA screens (`camera`, `ocr`, `upload`, `askAi`, `studio`) localized in `VI`/`EN`, using `lecture-board-bg.jpg` with a `1.25×` zoomed optical crop centered on the calculus formulas for `camera`, `ocr` (with Cobalt scan beam + 2 `bbox` boxes), and `askAi` (`Sources (1)` expanded preview with Cobalt `bbox` highlight)!
  - Studio screen (`studio`) shows Google Docs Study Guide pill, interactive mini Flashcard (`Still learning` / `Know · Review in 1d`), and Quiz `Correct!` pill.
- [ ] **Step 2: Implement `frontend/components/landing/PhoneScrollytellingHero.tsx`**
  - **Desktop (`lg:`+):** `min-h-[400vh]` scroll track + `lg:sticky lg:top-16 lg:h-[calc(100svh-64px)] overflow-x-clip` stage.
    - Compact Apple Hero (`<= 210px` height) centered above phone over `lecture-board-bg.jpg` + subtle daylight top scrim.
    - Layered Phone-in-Hand rig: `hand-hold-back.png` (`z-10`), `PhoneScreenViews` (`z-20`, `data-testid="landing-phone-rig"`), `hand-thumb-overlay.png` (`z-30`, `transform-origin: bottom right`).
    - Passive `scroll` + `rAF` calls `computeScrollytellingFrame(p)` and applies `transform`/`opacity`/`filter` directly on DOM refs (zero per-pixel React re-renders!), smoothly gliding `landing-phone-rig` from center (`x = 0`) to right column (`x = +24%` of stage width) while revealing the left narrative column with clickable `01` · `02` · `03` chapter buttons.
  - **Mobile (`<lg`):** Clean vertical Apple Hero over soft classroom backdrop + centered Phone-in-Hand camera with interactive **`Chạm để chụp thử` / `Tap to capture`** button (plays timed thumb-tap + flash + OCR scan animation) + 3-tab interactive Mobile PWA showcase below (`01`–`03`).
  - **`prefers-reduced-motion: reduce`:** Renders `data-testid="landing-scrollytelling-reduced"` static Hero + clean 2-column desktop / stacked mobile 3-tab showcase (zero scroll glide, zero flash).
- [ ] **Step 3: Wire `PhoneScrollytellingHero` into `frontend/components/landing/LandingPageClient.tsx`**
  - Replace the Three.js hero/story block with `<PhoneScrollytellingHero locale={locale} isAuthenticated={isAuthenticated} reducedMotion={reducedMotion} />`.
  - Render the quiet capability strip (`JPG · PNG · PDF · DOCX · PPTX`, `KaTeX Math`, `BBox`, `PayOS VietQR`) right below `#story` above `#features`.
  - Preserve Navbar (`VI | EN`, auth-aware), `#features`, `#pricing`, `#faq`, Final CTA, and Footer intact.
- [ ] **Step 4: Run `lint` & `build`**
  - Run `npm --prefix frontend run lint` and `npm --prefix frontend run build` — expect both exit 0 cleanly.

---

### Task 4: Playwright E2E (`e2e/landing.spec.ts`) & Visual Screenshot Verification

**Files:**
- Modify: `frontend/e2e/landing.spec.ts`

- [ ] **Step 1: Update `frontend/e2e/landing.spec.ts`**
  - Test 1 (`1280×800` Guest `/`): default `VI` Hero + centered `landing-phone-rig` + lecture backdrop visible above the fold; zero `/api/**` calls; zero console/hydration errors; scroll `#story` to ~75% -> verify `landing-phone-rig` bounding box `x` shifts measurably to the right (`rightBox.x > centerBox.x + 150`) and shows Ask AI `bbox` UI + left narrative; click chapter `03` -> Study Studio screen visible; toggle Pricing Monthly/Yearly; expand FAQ #1; switch `VI | EN` -> live phone screen copy updates to English and persists across reload!
  - Test 2 (`1280×800` Authenticated `/`): stays on `/`, tier-neutral CTAs (`Mở không gian học`, `Quản lý gói Pro`).
  - Test 3 (`prefers-reduced-motion: reduce`): renders `[data-testid="landing-scrollytelling-reduced"]` cleanly, clicking chapter `03` switches phone screen without scroll motion.
  - Test 4 (Expired `/dashboard` -> `/login`): unchanged verification that 401 redirects to `/login`.
  - Test 5 (`375×812` Mobile `/`): zero horizontal overflow (`scrollWidth <= clientWidth`), navbar fits cleanly (guest & authenticated), tapping `Chạm để chụp thử` triggers capture state, and tapping chapter `03` updates mobile phone screen.
- [ ] **Step 2: Run full verification & capture 5 visual screenshots**
  - `node --test frontend/lib/sm2-preview.test.ts frontend/components/studio/guide-markdown.test.ts frontend/lib/landing-i18n.test.ts frontend/components/landing/scrollytelling-math.test.ts`
  - `npm --prefix frontend run lint`
  - `npm --prefix frontend run build`
  - `Push-Location frontend; npx playwright test e2e/landing.spec.ts e2e/ui-layout.spec.ts; Pop-Location`
  - Capture & visually inspect via `read_file`: `phone-hero-desktop-vi.png`, `phone-shutter-desktop-vi.png`, `phone-right-askai-desktop-vi.png`, `phone-right-studio-desktop-en.png`, `phone-hero-mobile-vi.png`.
  - Run `trail check` (0 conflicts).
