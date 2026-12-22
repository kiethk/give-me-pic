# Editorial Daylight Phone-in-Hand Scrollytelling Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/` into a zero-clipping, Apple-grade "Raise-to-Shoot" Editorial Daylight scrollytelling landing page powered by lazily loaded GSAP `ScrollTrigger`, seamless `%`-locked hand-capture assets, a live-UI Bento `#features` showcase, refined `#pricing`, and smooth accessible `#faq`.

**Architecture:** A single sticky `calc(100svh - 64px)` stage inside a `440vh` desktop track drives one GSAP `ScrollTrigger` timeline (`scrub: 0.75`, `start: "top 64px"`, `end: "bottom bottom"`) scoped via `gsap.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)")`. Phone dimensions scale proportionally (`--phone-h: clamp(460px, calc((100svh - 64px) * 0.68), 540px)`) with `%`-locked hand/thumb layers and proportional camera footer so `100%` of the phone, Cobalt shutter, and bottom nav stay inside `1280×800`, `1366×768`, and `1440×900` viewports. Below `#story`, an asymmetric 3-cell Bento Grid (`BentoFeaturesSection.tsx`), flat-by-default refined `#pricing`, and CSS-grid animated `#faq` complete the page.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, `gsap` + `gsap/ScrollTrigger` (dynamic client import only when `!reducedMotion`), Pillow/NumPy (`ingestion-service/.venv`), Node native test runner (`node --test`), Playwright E2E + live Chrome browser visual verification.

**Spec:** [docs/superpowers/specs/2026-12-22-editorial-scrollytelling-landing-design.md](file:///d:/Workspace/give-me-pic/docs/superpowers/specs/2026-12-22-editorial-scrollytelling-landing-design.md)

## Global Constraints

- **Scope:** Frontend-only (`frontend/`). Zero backend/Flyway changes. Keep `frontend/app/page.tsx`, `frontend/app/dashboard/layout.tsx`, and `frontend/app/dashboard/profile/page.tsx` auth-aware & `401 -> /login` behavior intact.
- **Zero `/api/**` calls on `/`** and **zero console/hydration errors** (preserve `useSyncExternalStore` locale + reduced-motion snapshots).
- **Zero Three.js / WebGL** (`.trail/learnings/2026-12-18-landing-page-uses-phone-in-hand-kiethk.md`).
- **Exact `BillingPlan.java` quotas & VND prices:** Free (`0đ`, `20` photos, `5` docs / `30` PDF pages, `30` questions, `5` studio, `500 MB`); Pro (`49,000đ`/month or `490,000đ`/year, `500` photos, `100` docs / `200` PDF pages, `500` questions, `100` studio, `10 GB`, PayOS VietQR).
- **Design floor (`DESIGN.md` + `impeccable` craft floor):** Semantic tokens only (`bg-canvas`, `bg-surface`, `bg-primary`, `bg-success-soft`, `text-success`, etc.); NO eyebrows/kickers above headings; NO stationary drop shadows on cards (shadows reserved for floating phone & overlays); NO one-sided bars on rounded cards; NO nested bordered card boxes inside Bento cells; NO zero-offset glowing halos.
- **Accessibility & Motion:** `gsap` dynamically imported inside `useEffect` only when `!reducedMotion` (0 GSAP cost under `prefers-reduced-motion: reduce`); below-the-fold sections visible by default (never static `opacity-0`); FAQ uses `grid-rows-[0fr] -> grid-rows-[1fr]` + `inert={!isOpen}` + `invisible/visible` (no `hidden`).
- **Git safety:** Never run `git commit` or `git push` automatically; never edit `docs/plan.md` without explicit confirmation.

## Review Focus

1. **GSAP `scrub: 0.75` vs instant scroll & rapid chapter clicking:** Scrub lag (~750ms) can cause stale bounding boxes in Playwright or double-easing when clicking `01 · 02 · 03` → pinned via `stageEl.dataset.timelineProgress` + `behavior: "auto"` inside `#story` + Playwright `expect.poll` assertions in Task 5.
2. **Desktop ↔ Mobile resize & React 19 Strict Mode double-mount:** Mounting/unmounting or resizing across `1024px` can leave orphaned ScrollTriggers or inline transforms → pinned via `gsap.matchMedia()` cleanup (`mm.revert()`) and explicit unit + E2E coverage across `1280×800`, `1366×768`, and `375×812`.
3. **Hand-to-shutter alignment & wrist bottom edge across viewports (`768px` to `1080px`):** Fixed pixel offsets drift when `--phone-h` scales → pinned via proportional camera footer (`h-[18.5%]`), `%`-locked hand layers with `max-w-none`, bottom wrist alpha fade, and Python composite + live browser visual verification in Task 1 & Task 5.
4. **Ask AI screen overflow at `460px` minimum phone height & OCR BBox accuracy:** Fixed inner heights clip `phone-askai-bbox-preview` at small heights, and wrong coordinates miss `(f·g)'` / `(f∘g)'(x)` → pinned via `min-h-0 flex-1` preview layout and exact visual calibration in Task 3 & Task 5.
5. **FAQ keyboard accessibility & Bento tab CLS:** Hidden-but-focusable FAQ links or jumping Bento height degrade UX → pinned via `inert={!isOpen}`, `min-h-[240px]` Bento Cell 3 stage, and Playwright tests in Task 4 & Task 5.

---

### Task 1: Install `gsap` & Re-Process Seamless Hand/Wrist Assets

**Files:**
- Modify: `frontend/package.json` (`gsap` dependency)
- Modify: `frontend/public/landing/hand-hold-back.png`
- Modify: `frontend/public/landing/hand-thumb-overlay.png`
- Scratch tool: `C:\Users\kieth\.gemini\antigravity\brain\5a1f71a2-1556-4ca7-901e-4c322c56aa4d\scratch\reprocess_hand_v3.py`

**Interfaces:**
- Produces:
  - `frontend/public/landing/hand-hold-back.png` (exact `W × H` RGBA PNG, `<= 250 KB`, bottom `14%` wrist smoothly feathered to `alpha = 0`)
  - `frontend/public/landing/hand-thumb-overlay.png` (exact same `W × H` RGBA PNG, `<= 60 KB`, right-knuckle palm-bridge overlap so pivoting around CMC joint creates zero detached seam)
  - Calibrated `%` constants documented in `scrollytelling-math.ts` (`HAND_LAYER_CSS` & `THUMB_TRANSFORM_ORIGIN` / rest & tap rotation/offset) verified on a `248×500` simulated phone composite preview.

- [ ] **Step 1: Install `gsap` in `frontend/`**
  Run: `npm --prefix frontend install gsap`
  Expected: exit 0, `gsap` listed in `frontend/package.json` `dependencies`.

- [ ] **Step 2: Write & run Python Pillow/NumPy script to re-matte hand & thumb with feathered wrist + erased static back-thumb + palm-bridge overlap**
  Using `C:\Users\kieth\.gemini\antigravity\brain\5a1f71a2-1556-4ca7-901e-4c322c56aa4d\scratch\landing-assets\hand_full_keyed.png` (`680 × 725`, preserving exact original aspect ratio at `480 × 512` — zero vertical stretch):
  - `hand-hold-back.png` (`480 × 512` RGBA, `<= 240 KB`): mask out the protruding thumb tip/shaft on the back layer (preventing double-thumb ghosting when the front thumb pivots) and apply a smooth alpha fade across the bottom `14%` wrist edge so no flat cut ever floats on `1440×900`/`1080p`.
  - `hand-thumb-overlay.png` (exact same `480 × 512` RGBA, `<= 60 KB`): retain right-knuckle palm-bridge wrap so pivoting around the CMC knuckle stays fused cleanly to the hand.
  - Render a 2-panel diagnostic composite (`scratch/landing-assets/hand_v3_tap_check.jpg`) on a `248×500` phone with `18.5%` proportional camera footer showing Rest & Tap poses, and lock exact `HAND_LAYER_CSS` and `THUMB_TRANSFORM_ORIGIN` constants.

- [ ] **Step 3: Visually inspect `hand_v3_tap_check.jpg` via `read_file`**
  Confirm zero green halo, zero detached right-edge stump seam, smooth bottom wrist fade, and bullseye thumb-to-shutter alignment. Adjust mask/origin and re-run if off by even 5px.

---

### Task 2: Update `scrollytelling-math.ts` & `landing-i18n.ts` (TDD)

**Files:**
- Modify: `frontend/components/landing/scrollytelling-math.ts`
- Modify: `frontend/components/landing/scrollytelling-math.test.ts`
- Modify: `frontend/lib/landing-i18n.ts`
- Modify: `frontend/lib/landing-i18n.test.ts`

**Interfaces:**
- Produces in `scrollytelling-math.ts`:
  - `export type PhoneScreenId = "camera" | "ocr" | "upload" | "askAi" | "studio"`
  - `export const CHAPTER_SCROLL_TARGETS: readonly [number, number, number] = [0.58, 0.76, 0.94]`
  - `export const CAPTURE_SCROLL_TARGET = 0.38`
  - `export const HAND_LAYER_CSS = { widthPct: 196, leftPct: -26, topPct: 42 } as const` (calibrated in Task 1)
  - `export const THUMB_TRANSFORM_ORIGIN = "74% 46%"` (calibrated in Task 1)
  - `export function clampUnit(value: number): number`
  - `export function resolveActiveScreen(progress: number): { activeScreen: PhoneScreenId; activeChapterIndex: 0 | 1 | 2 }`
  - `export function computeScrollytellingFrame(rawProgress: number, reducedMotion?: boolean): ScrollytellingFrame` (including `phoneRaiseProgress`, `focusBracketScale`, `shutterRippleScale`, `shutterRippleOpacity`, `thumbShadowOpacity`, `phoneRotateYDeg`, `phoneRotateXDeg`, `vignetteOpacity` — all pinned with explicit assertions in `scrollytelling-math.test.ts`)
- Produces in `landing-i18n.ts`:
  - Compact `phoneUi.ocrScanningBadge`: `"OCR · 2 vùng BBox"` (VI) / `"OCR · 2 BBox"` (EN) (zero horizontal clipping).
  - Single-line `phoneUi.studioKnowInterval`: `"Đã thuộc · 1d"` (VI) / `"Know · 1d"` (EN) (zero 2-line wrap).
  - `bentoUi` localized strings for all 3 Bento visual cells (`vi` and `en` structural parity).

- [ ] **Step 1: Update failing unit tests in `scrollytelling-math.test.ts` and `landing-i18n.test.ts`**
  Add assertions for:
  - `p = 0`: `phoneRaiseProgress === 0`, `activeScreen === "camera"`, `heroOpacity === 1`, `backdropBlurPx === 3` (optical bokeh at rest).
  - `p = 0.20`: `phoneRaiseProgress === 1` (fully raised to center), `heroOpacity === 0`, `focusBracketScale === 1`.
  - `p = 0.27`: `thumbTapProgress > 0.85`, `shutterPressed === true`, `thumbShadowOpacity > 0.5`.
  - `p = 0.295`: `flashOpacity > 0.65`, `activeScreen === "ocr"` (swaps cleanly under flash peak).
  - `p = 0.38`: `activeScreen === "ocr"`, `ocrScanProgress > 0.4`.
  - `p = 0.58 / 0.76 / 0.94`: `phoneGlideX === 1`, `phoneRotateYDeg === -7`, `activeScreen` = `"upload" | "askAi" | "studio"`, `activeChapterIndex` = `0 | 1 | 2`.
  - `reducedMotion = true`: disables flash, thumb tap, tilt/rotateY, and ripple cleanly.
  - `landing-i18n.test.ts`: asserts `bentoUi` non-empty parity across `vi`/`en`, `ocrScanningBadge.length <= 22`, `studioKnowInterval.length <= 16`, and verbatim `BILLING_LIMITS`.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `node --test frontend/components/landing/scrollytelling-math.test.ts frontend/lib/landing-i18n.test.ts`
  Expected: FAIL on new Raise-to-Shoot assertions & `bentoUi`.

- [ ] **Step 3: Implement updated `scrollytelling-math.ts` and `landing-i18n.ts`**
  Update curves, exports, and localized strings matching the spec verbatim.

- [ ] **Step 4: Run tests to verify they pass**
  Run: `node --test frontend/components/landing/scrollytelling-math.test.ts frontend/lib/landing-i18n.test.ts`
  Expected: 100% PASS.

---

### Task 3: Rebuild `PhoneScreenViews.tsx` & `PhoneScrollytellingHero.tsx` (GSAP ScrollTrigger Raise-to-Shoot)

**Files:**
- Modify: `frontend/components/landing/PhoneScreenViews.tsx`
- Modify: `frontend/components/landing/PhoneScrollytellingHero.tsx`

**Interfaces:**
- Consumes: `computeScrollytellingFrame`, `resolveActiveScreen`, `CHAPTER_SCROLL_TARGETS`, `CAPTURE_SCROLL_TARGET`, `LANDING_COPY`
- Produces:
  - `export const PhoneScreenViews = memo(function PhoneScreenViews(props: PhoneScreenViewsProps) ...)`
  - `export function PhoneScrollytellingHero(props: PhoneScrollytellingHeroProps)`

- [ ] **Step 1: Upgrade `PhoneScreenViews.tsx` with proportional layout, exact BBox coordinates & crisp UI**
  - Size desktop chassis via CSS fallback syntax `h-[var(--phone-h,488px)] w-[var(--phone-w,244px)]` (never collapses under Reduced Motion!), compact mobile `h-[448px] w-[224px]`.
  - Keep directional studio shadow strictly on the rounded chassis (`rounded-[38px]`) — never on unrounded `phoneRigRef`.
  - Camera mode:
    - Proportional footer `h-[18.5%]` (`py-[5%] gap-[4%]`) with `shrink-0 h-[54%] aspect-square` Cobalt shutter button so it never squashes or overflows even at `460px` phone height.
    - Add expanding Cobalt ripple ring (`shutterRippleRef` + `shutterRippleActive` prop for mobile), animated focus brackets (`focusBracketsRef`), and `%`-driven glowing Cobalt laser scan bar (`ocrScanBarRef` sweeping `0% → 100%`). Only apply prop-driven inline `style` when imperative ref is omitted (preventing React re-renders from overwriting GSAP ref mutations).
    - Compact non-overflowing top pill (`copy.ocrScanningBadge` / `copy.cameraBadge`, `max-w-[88%]`).
    - Recalibrate `phone-ocr-bbox-1` (`(f·g)' = f'g + fg'`) and `phone-ocr-bbox-2` (`(f∘g)'(x) = f'(g(x))·g'(x)`) strictly onto the two formulas in `lecture-board-bg.jpg`.
  - App screens (`upload`, `askAi`, `studio`):
    - Use semantic tokens only (`bg-success-soft text-success`, `bg-primary`, `bg-canvas`, `bg-surface`).
    - `askAi`: enforce `flex min-h-0 flex-1 flex-col` on BOTH the body wrapper and Grounded AI Card so `phone-askai-bbox-preview` (`min-h-0 flex-1`) never clips at `448px`/`460px`.
    - `studio`: single-line vertically centered buttons (`flex items-center justify-center whitespace-nowrap`) for `Chưa nhớ` / `Đã thuộc · 1d` + reuse `.studio-flip-card` (`rotateX(180deg)` with `prefers-reduced-motion` guard from `globals.css`).
    - Apply `key={activeScreen}` enter animation ONLY to `upload`/`askAi`/`studio` (NEVER remounting camera/OCR DOM mid-flash!).

- [ ] **Step 2: Rebuild `PhoneScrollytellingHero.tsx` with dynamic GSAP `ScrollTrigger` (`scrub: 0.75`)**
  - Dynamic import inside `useEffect` ONLY when `!reducedMotion`, guarded by cancellation flag for React 19 Strict Mode.
  - Set initial `p = 0` visual state directly in JSX (`translate3d(0, calc((100svh - 64px) * 0.46), 0)` on `phoneRigRef`, `blur(3px)` on backdrop, `data-testid="landing-sticky-stage"` + `data-timeline-progress="0.000"` on sticky stage) so SSR/pre-GSAP hydration has ZERO Hero overlap flash!
  - Wrap desktop timeline in `gsap.matchMedia()` for `"(min-width: 1024px) and (prefers-reduced-motion: no-preference)"`:
    - Call `applyFrame(proxy.p)` immediately on mount AND register `onRefresh: () => applyFrame(proxy.p)` so viewport resize recalculates pixel `x`/`y` immediately.
    - Return an explicit teardown callback inside `mm.add(...)` that clears all imperatively mutated inline styles, resets `dataset.timelineProgress`, and nulls `stRef.current`.
    - Apply 3D transform in correct order (`translate3d(x, y, 0) perspective(1200px) rotateY(...) rotateX(...) scale(...)`).
    - `scrollToTrackFraction(fraction)` reads `st.start + fraction * (st.end - st.start)` with DOM fallback (`trackTop - 64 + fraction * (trackHeight - (window.innerHeight - 64))`) if clicked before async GSAP resolves, using `behavior: isInsideStory ? "auto" : "smooth"`.

- [ ] **Step 3: Add `@keyframes phoneScreenIn` in `frontend/app/globals.css`**
  Lightweight opacity + `translateY(6px) -> 0` keyframe (`motion-reduce:animate-none`).

---

### Task 4: Create `BentoFeaturesSection.tsx` & Refine `#pricing`, `#faq`, and `LandingPageClient.tsx`

**Files:**
- Create: `frontend/components/landing/BentoFeaturesSection.tsx`
- Modify: `frontend/components/landing/LandingPageClient.tsx`

**Interfaces:**
- Consumes: `LANDING_COPY[locale].features`, `LANDING_COPY[locale].bentoUi`, `LANDING_COPY[locale].sections`
- Produces: `export function BentoFeaturesSection({ locale, reducedMotion }: { locale: LandingLocale; reducedMotion: boolean })`

- [ ] **Step 1: Build `BentoFeaturesSection.tsx`**
  - Asymmetric `lg:grid-cols-12` Bento Grid (`gap-5`), zero nested card borders (flush `border-t border-border bg-canvas/70` visual wells):
    - **Cell 1 (`lg:col-span-7`):** Universal Capture & Auto-Sort copy + `h-[196px]` visual pipeline (board thumbnail + `Ctrl+V` keycap + `PDF`/`DOCX`/`PPTX` chips → `Giải tích 1` folder + semantic `OCR Ready` tick).
    - **Cell 2 (`lg:col-span-5`):** Ask AI with BBox copy + `h-[196px]` visual citation stage (`(f ∘ g)'(x)` + `Sources (1)` badge + zoomed board crop with Cobalt BBox frame).
    - **Cell 3 (`lg:col-span-12`):** Horizontal editorial split (`lg:grid-cols-12`): left 5 cols copy + checklist; right 7 cols hairline-separated canvas (`min-h-[240px]`) with interactive 3-pill selector (`Study Guide` | `Flashcard 3D` | `Quiz Learn`, clickable flashcard flip, zero CLS).
  - Lazy dynamic import of `gsap` + `ScrollTrigger` inside `useEffect` ONLY when `!reducedMotion` (with `immediateRender: false`, `once: true`, and `mm.revert()` cleanup so deep links, `scrollIntoViewIfNeeded()`, and desktop↔mobile resizes NEVER trap Bento cells at `opacity: 0`).
  - Use `rounded-xl` (`12px`, per `DESIGN.md`) on all Bento cells.

- [ ] **Step 2: Refine `#pricing` & `#faq` in `LandingPageClient.tsx`**
  - Mount `<BentoFeaturesSection locale={locale} reducedMotion={reducedMotion} />` in `#features`.
  - `#pricing`: keep exact `BillingPlan.java` quotas & VND numbers verbatim; highlight Pro card cleanly with full `border-primary/50 bg-primary-soft/25` (zero drop shadow, zero one-sided bar hack); keep `JetBrains Mono` bold `tabular-nums` with tight `tracking-[-0.04em]` per `DESIGN.md`.
  - `#faq`: replace `hidden={!isOpen}` with smooth CSS `grid-rows-[0fr] -> grid-rows-[1fr]` transition (`transition-[grid-template-rows,visibility] duration-200 ease-out motion-reduce:transition-none`) with `inert={!isOpen}` + `invisible/visible` on the grid wrapper and `px-5 pb-5 sm:px-6` strictly inside a nested 3rd wrapper inside `min-h-0 overflow-hidden` (collapses cleanly to `0px` with zero dead gap!).
  - Keep Navbar, Final CTA, Footer, and `VI | EN` `localStorage` persistence clean and intact.

---

### Task 5: Strict Geometry Playwright E2E, Full Verification & Live Browser Visual Audit

**Files:**
- Modify: `frontend/e2e/landing.spec.ts`

**Interfaces:**
- Verifies all contracts in Spec §5 & Review Focus 1–5.

- [ ] **Step 1: Update `frontend/e2e/landing.spec.ts` with deterministic scrub sync & zero-clipping bounding-box assertions**
  - Add helper `scrollStoryTo(page, fraction)` computing exact GSAP bounds (`storyStart = trackTop - 64`, `scrollable = trackHeight - (window.innerHeight - 64)`) AND waiting via `expect.poll` on `[data-testid="landing-sticky-stage"]`'s `data-timeline-progress` within `±0.025` of `fraction`.
  - Assert at `1280×800`:
    1. `p = 0`: Hero primary CTA `boundingBox` sits cleanly above `landing-phone-rig` (`phoneBox.y >= ctaBox.y + ctaBox.height + 12`) — ZERO overlap!
    2. `p = 0.25`: Cobalt `phone-shutter-button` is `100%` inside the viewport (`shutterBox.y >= 64` and `shutterBox.y + shutterBox.height <= 800`).
    3. `p = 0.38`: `data-active-screen="ocr"`, both `phone-ocr-bbox-1` and `phone-ocr-bbox-2` visible, pill not overflowing screen width.
    4. `p = 0.76`: `data-active-screen="askAi"`, `phone-askai-bbox-preview` visible, `landing-phone-rig` `100%` inside viewport (`rightBox.y >= 64` and `rightBox.y + rightBox.height <= 800`) AND shifted right (`rightBox.x > centerBox.x + 140`).
    5. Click `chapter-pill-3` -> `data-active-screen="studio"`; click Bento Cell 3 interactive tabs (`Flashcard 3D` / `Quiz Learn`); toggle Pricing Monthly/Yearly; open FAQ #1 (assert visible & closed FAQ #2 has `inert`); switch `VI | EN` & reload persistence.
  - Assert `1366×768` quick check (phone `100%` inside `768px` height at `p = 0.25` and `p = 0.76`).
  - Keep Authenticated `/`, Reduced Motion, Expired `/dashboard -> /login`, and Mobile `375×812` tests passing with 0 console/hydration errors.

- [ ] **Step 2: Run full automated verification suite**
  1. `node --test frontend/lib/sm2-preview.test.ts frontend/components/studio/guide-markdown.test.ts frontend/lib/landing-i18n.test.ts frontend/components/landing/scrollytelling-math.test.ts`
  2. `npm --prefix frontend run lint` (0 errors)
  3. `npm --prefix frontend run build` (clean Next.js 16 production build)
  4. `Push-Location frontend; npx playwright test e2e/landing.spec.ts e2e/ui-layout.spec.ts --workers=1; Pop-Location` (100% pass)
  5. `trail check` (0 conflicts)

- [ ] **Step 3: Live Chrome `browser` subagent visual audit across `1280×800`, `1440×900`, and `375×812`**
  Re-run the `browser` subagent across `0%`, `25%`, `38%`, `58%`, `76%`, `94%`, `#features` Bento, `#pricing`, `#faq`, and `375×812` mobile. Fix any visual flaw spotted before finishing.
