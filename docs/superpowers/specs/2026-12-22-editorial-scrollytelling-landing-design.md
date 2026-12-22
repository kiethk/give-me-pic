# Give Me Pic — Editorial Daylight Phone-in-Hand Scrollytelling Landing Page (Rev 3)

**Date:** 2026-12-22  
**Status:** Draft (pending user approval)  
**Scope:** Frontend-only redesign of `/` (`frontend/`). Zero backend changes. Preserves existing auth-aware Server Component (`frontend/app/page.tsx`), `VI` default + `VI | EN` toggle, exact `BillingPlan.java` quotas/prices, FAQ, Footer, and `401 -> /login` dashboard redirect fix.

---

## 1. Intent & Why This Redesign Exists

Live visual inspection of the previous implementation at `1280×800` exposed five structural defects:
1. **Viewport collision & clipping:** Cramming a full Hero + full phone into `736px` (`800px - 64px` navbar) made the top phone bezel cut into the Hero CTA buttons at `0%`, while scrolling sliced the bottom 30–35% of the phone (Cobalt shutter button, thumb tap, and bottom navigation bar) completely below the viewport.
2. **Detached hand & missed shutter tap:** Translating a rigidly cut thumb PNG created a visible blurry seam on the right palm edge, the thumb slid *above* the shutter circle instead of pressing its center, and the wrist ended in a hard floating crop on taller viewports.
3. **Visual noise & misaligned OCR overlays:** Sharp unblurred whiteboard behind the phone competed with the viewfinder; the OCR status pill overflowed horizontally; the two BBox highlights missed `(f·g)' = f'g + fg'` and `(f∘g)'(x) = f'(g(x))·g'(x)`.
4. **Stiff motion:** Raw unsmoothed scroll progress produced stepped wheel movement, abrupt screen swaps, and a flat 2D tilted sticker look on the right column.
5. **Flat below-the-fold sections:** `#features` rendered three uniform text-heavy cards with no visual product craft, and monospace commas in `#pricing` created awkward wide gaps (`49, 000đ`).

**Goal:** Rebuild `/` into an Apple-grade, calm, editorial **Raise-to-Shoot** scrollytelling experience that fits `100%` inside `1280×800`, `1366×768`, and `1440×900` viewports without clipping, feels silky smooth via GSAP `ScrollTrigger`, and flows seamlessly into a visual Bento showcase and upgraded Pricing/FAQ.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Zero clipping across `1280×800`–`1920×1080`:** Every phase (Hero `0%`, Raised Capture `22%–36%`, OCR Scan `36%–48%`, Right-Docked Chapters `52%–100%`) keeps 100% of its active focal elements comfortably inside `calc(100svh - 64px)`.
- **Authentic "Raise-to-Shoot" Apple choreography:** At `0%`, the top ~48–52% of the Phone-in-Hand rises cleanly from the bottom viewport edge below a spacious, breathable Hero. Scrolling lifts the phone to dead-center, pulls optical bokeh focus onto the screen, pivots the thumb directly onto the center of the Cobalt shutter button, fires flash + laser OCR scan + exact BBox tracing, withdraws the hand smoothly below the viewport, and glides the exact same phone right in subtle 3D perspective (`rotateY(-7deg) rotateX(1.5deg)`).
- **Editorial Daylight + Cinema Focus world:** Built strictly on `DESIGN.md` tokens (`#f9f9ff` Daylight Paper, `#ffffff` Pure Sheet, `#111c2d` Deep Slate, `#0050cb` Cobalt Ink) with optical depth-of-field blur, studio contact shadows, and restrained Cobalt ambient wash—matching the authenticated dashboard seamlessly.
- **Visual Bento Showcase (`#features`) + Refined Pricing (`#pricing`) + Smooth Motion:** Replace flat feature cards with an asymmetric 3-card Bento Grid featuring live miniature UI visuals, refine Pro pricing presentation + typography, and add subtle GSAP `ScrollTrigger` viewport entrances.
- **Zero `/api/**` calls on `/`, zero hydration/console errors, strict `prefers-reduced-motion` and Mobile `375×812` parity.**

### Non-Goals
- No backend API changes, database migrations, or auth flow changes.
- No Three.js / WebGL scenes (permanently ruled out in `.trail/learnings/2026-12-18-landing-page-uses-phone-in-hand-kiethk.md`).
- No fabricated metrics, testimonials, or unimplemented features.

### Anti-Goals (Failure Conditions)
- Any overlap between Hero CTAs and the phone bezel at `1280×800` or `1366×768`.
- Any clipping of the shutter button or bottom phone nav bar during active scrollytelling phases.
- Any visible detached seam between thumb and palm, or floating cut-off wrist edge on `1440×900` / `1920×1080`.
- Any `overflow-x` horizontal scroll on `375×812` mobile.
- Any scroll-jacking or hidden content when `prefers-reduced-motion: reduce` is active.

---

## 3. Approaches Considered

| Approach | Tradeoffs | Verdict |
|---|---|---|
| **A. Editorial Daylight + Raise-to-Shoot + GSAP ScrollTrigger (`scrub: 0.75`) + Bento Features** | Adds `gsap` (~28 KB gzipped, zero React 19 conflicts via `gsap.context()`). Delivers buttery Apple-like scroll inertia, clean multi-phase scrubbed timeline, viewport-relative geometry, seamless hand-joint rig, and visual Bento cards. | **Selected** |
| **B. Framer Motion (`motion/react`) `useScroll` + `useSpring`** | Nice React spring transitions for card switches, but multi-phase continuous timeline coordination (raise → focus → thumb arc → flash → scan → hand exit → 3D glide) is more verbose and less deterministic to scrub than GSAP Timeline. | Rejected |
| **C. Zero-dependency custom `rAF` + `lerp` + CSS** | 0 KB added, but requires hand-rolling scrub easing, resize invalidation, viewport scroll-reveal observers, and chapter snap choreography. | Rejected |

---

## 4. Visual World, Layout & Exact Scrollytelling Choreography

### 4.1 Sticky Stage & Responsive Phone Geometry (`#story`, Desktop `lg:` >= 1024px)
- **Track:** `<section id="story" className="relative scroll-mt-16">` containing a desktop scroll track of `h-[440vh]` (`hidden lg:block`).
- **Sticky Viewport Container:** `sticky top-16 h-[calc(100svh-64px)] w-full overflow-hidden bg-canvas` — **NO hardcoded `min-h-[680px]`**.
  - At `1280×800`, stage height is exact `736px`.
  - At `1440×900`, stage height is exact `836px`.
  - At `1366×768`, stage height is exact `704px`.
- **Viewport-Proportional Phone Chassis Sizing (builder-verified):**
  - Use CSS custom property `--phone-h: clamp(460px, calc((100svh - 64px) * 0.68), 540px)` and `--phone-w: calc(var(--phone-h) * 0.495)` (exact `~1 : 2.02` proportions):
    - At `1280×800` (`736px` stage): phone is `~248px × 500px`, leaving `118px` top and `118px` bottom breathing room when vertically centered.
    - At `1366×768` (`704px` stage): phone is `~236px × 478px`, leaving `113px` top and `113px` bottom breathing room.
    - At `1440×900` (`836px` stage): phone is `~267px × 540px`, leaving `148px` top and `148px` bottom breathing room.
  - Inside `PhoneScreenViews`: camera footer uses proportional height (`h-[18.5%]`) and shutter uses proportional sizing (`h-[9.5%] aspect-square`) so shutter center stays locked at an invariant `%` coordinate across all viewports; OCR scan bar travels via `%` (`top: 0% → 100%` / `yPercent`), and `Ask AI` BBox preview uses `min-h-0 flex-1` so nothing clips at `460px` minimum height.
  - **Vertical anchoring & Hero balance:** Hero top spacing uses `pt-[clamp(24px,6svh,64px)]`. The phone rig wrapper (`w-[var(--phone-w)] h-[var(--phone-h)]`, flat `transform-style`, no `preserve-3d` to prevent hand z-fighting) is centered inside `inset-0 flex items-center justify-center`, and GSAP drives `y` using a function-based pixel value with `invalidateOnRefresh: true`:
    - At `p = 0` (**Raise-to-Shoot opening**): `y: () => stageEl.clientHeight * 0.46` so the **top ~52% of the phone peeks cleanly up from the bottom edge**, sitting well below the Hero CTAs (`>= 40px` clear gap across `768px`–`900px` heights!) while keeping the wrist smoothly hidden off the bottom edge.
    - At `p = 0.20` (**Raised Center**): `y: 0` — phone sits **dead center** vertically (`100%` of phone + Cobalt shutter + hand visible).
    - At `p = 0.52 → 1.0` (**Right-Docked**): `y: 0`, `x: () => Math.min(290, Math.max(200, stageEl.clientWidth * 0.21))` — phone stays **dead center** vertically in the right half, aligned horizontally with the vertically centered Left Narrative Column.

### 4.2 Seamless Hand & Articulated Thumb Craft (Eliminating the Seam & Missed Tap)
To eliminate BOTH the blurry detached stump seam AND the missed shutter tap:
1. **Percentage-locked unified canvas:** Both `hand-hold-back.png` and `hand-thumb-overlay.png` share identical final `(W × H)` dimensions and are positioned in exact `%` units relative to `phoneRigRef` (`w-[var(--phone-w)] h-[var(--phone-h)]`) with explicit `max-w-none` (preventing Tailwind v4 preflight `max-width: 100%` clamping).
2. **Seamless palm-bridge thumb & tapered wrist fade (Python Pillow/NumPy):**
   - Extend the lower wrist/forearm downward with a smooth alpha gradient fade across the bottom `14%` so no hard flat cut ever floats mid-screen on `1440×900` / `1080p`.
   - Give `hand-thumb-overlay.png` a feathered palm-bridge overlap on the right knuckle; derive exact `transformOrigin` and arc offsets *after* regeneration via a Python composite overlay check so the thumb pivots purely around its true CMC knuckle (zero detached right-edge stump seam!) and lands **dead-center on the Cobalt Ink shutter circle (`50% x`, camera footer center)**.
   - Render a soft radial **thumb contact shadow** (`rgba(11, 18, 32, 0.35)`) on the phone glass that tracks the tap and tightens at impact.

### 4.3 Five-Phase GSAP Timeline (`gsap.matchMedia` + `ScrollTrigger`, `scrub: 0.75`)
All desktop continuous motion runs inside `gsap.matchMedia()` scoped to `"(min-width: 1024px) and (prefers-reduced-motion: no-preference)"` (ensuring clean React 19 Strict Mode cleanup via `mm.revert()` and zero broken `0px`-height ScrollTrigger on mobile):
- **Trigger alignment:** `ScrollTrigger.create({ trigger: desktopTrackEl, start: "top 64px", end: "bottom bottom", scrub: 0.75, invalidateOnRefresh: true })` (matching the `64px` sticky header offset so `progress = 0` begins on the very first pixel of scroll!).
- **State & test sync:** Discrete React state (`activeScreen`, `activeChapter`) and `stageEl.dataset.timelineProgress = tl.progress().toFixed(3)` update from `tl.eventCallback("onUpdate", ...)` reading scrubbed `tl.progress()` (guarded by refs for zero per-frame React renders).
- **Smooth navigation:** Clicking `01 · 02 · 03` chapter buttons or `"Cuộn để chụp"` (targeting `0.38` so the visitor sees the crisp OCR BBox scan rather than peak white flash) computes `targetY = st.start + fraction * (st.end - st.start)` and calls `window.scrollTo({ top: targetY, behavior: isInsideStory ? "auto" : "smooth" })` so `scrub: 0.75` delivers one clean inertia ease without double-easing!
- **Phase 0 (`0.00 → 0.20`) — Opening Hero & Raise-to-Shoot:**
  - `0.00`: Bright lecture classroom backdrop with subtle optical bokeh (`blur(3px)`, warm daylight upper paper scrim) so the Hero headline + subtitle + CTAs breathe cleanly above the half-risen phone.
  - `0.00 → 0.20`: Hero copy gently rises & fades out (`y: 0 -> -40px`, `opacity: 1 -> 0`); classroom bokeh deepens (`blur(3px -> 7px)`) with a subtle peripheral focus vignette pulling eyes to the phone; Phone-in-Hand rises smoothly to `y: 0` (dead center) as viewfinder autofocus corner brackets tighten inward (`scale: 1.08 -> 1.0`).
- **Phase 1 (`0.20 → 0.34`) — Thumb Press, Ripple & Camera Flash:**
  - `0.20 → 0.27`: Thumb smoothly rotates inward along its knuckle onto the exact center of the Cobalt shutter button; glass contact shadow tightens; Cobalt shutter inner dot compresses (`scale: 1 -> 0.84`) + expanding white/Cobalt ripple ring + phone micro-recoil (`scale: 1 -> 0.985 -> 1`).
  - `0.27 → 0.32`: Crisp white shutter flash peaks at `~0.295` (`opacity: 0 -> 0.82 -> 0`), freezing the captured whiteboard frame (`camera -> ocr` swaps cleanly under flash peak at `0.295`); thumb releases naturally (`0.28 → 0.34`).
  - Top status pill fades in cleanly (`"Đang chụp & quét OCR..."` / `"Capturing & scanning OCR..."`).
- **Phase 2 (`0.30 → 0.48`) — Laser OCR Scan & Exact BBox Tracing:**
  - Inside the phone: compact non-overflowing pill (`"OCR · 2 vùng BBox"` / `"OCR · 2 BBox"`); glowing Cobalt laser scan bar sweeps cleanly from top to bottom of the viewfinder (`0% → 100%`); two Cobalt `1px` BBox frames animate in (`scale: 0.95 -> 1`, `opacity: 0 -> 1`) aligned **pixel-accurately** over `(f·g)' = f'g + fg'` and `(f∘g)'(x) = f'(g(x))·g'(x)` (zero overlap with `"Calculus · Chain & Product Rules"` heading!).
- **Phase 3 (`0.38 → 0.52`) — Hand Withdraws & 3D Perspective Right-Dock:**
  - Hand + thumb slide downward (`y: 0 -> +180px`, `opacity: 1 -> 0`) out of the viewport.
  - Classroom backdrop dissolves seamlessly into Daylight Paper (`#f9f9ff`) while the phone transitions onto a clean directional studio shadow (`0 28px 64px -16px rgba(17,28,45,0.22), 0 10px 24px -10px rgba(0,80,203,0.14)` — real directional offset, no zero-offset neon halo).
  - **The exact same phone chassis** glides smoothly from center (`x: 0`) to right column (`x: +rightOffset`) with subtle 3D perspective (`perspective(1200px) rotateY(-7deg) rotateX(1.5deg)`), floating-object layered studio shadow, and zero vertical clipping (`y = 0`).
  - Left narrative column fades up (`y: +24px -> 0`, `opacity: 0 -> 1`).
- **Phase 4 (`0.52 → 1.00`) — Three Synchronized Product Chapters (Animated Live PWA Screens):**
  - Left column shows editorial section title, sleek segmented chapter rail (`01 · 02 · 03` with animated active indicator + clickable jump targets `[0.58, 0.76, 0.94]`), and crisp animated narrative copy transitions.
  - Right phone smoothly cross-fades & animates between 3 real Give Me Pic mobile screens:
    - **`01` (`0.52 → 0.68`) — Capture & Auto-Sort:** Snapped board thumbnail settles into `Giải tích 1` with animated semantic success check (`bg-success-soft text-success`) + PDF & PPTX cards.
    - **`02` (`0.68 → 0.84`) — Ask AI · BBox:** Student prompt + grounded AI formula `(f ∘ g)'(x) = f'(g(x)) · g'(x)` + pulsing `Sources (1)` badge + pixel-accurate BBox highlight crop around `(f∘g)'(x)`.
    - **`03` (`0.84 → 1.00`) — Study Studio:** Google Docs Study Guide pill + interactive 3D-flippable mini Flashcard (`Chưa nhớ` / `Đã thuộc · 1d` — **single-line, vertically centered, zero wrap!**) + Quiz `Correct!` badge (`bg-success-soft text-success`).

### 4.4 Below-the-Fold Redesign (`#features`, `#pricing`, `#faq`, Final CTA, Footer)
All below-the-fold sections remain visible by default (never static `opacity-0` in CSS) and use subtle GSAP `ScrollTrigger` entrances gated inside `gsap.matchMedia("(prefers-reduced-motion: no-preference)")` with `once: true` (`from({ opacity: 0, y: 16, duration: 0.45, ease: "power2.out" })`):
1. **Quiet Capability Strip:** Crisp hairline row (`JPG · PNG · PDF · DOCX · PPTX`, `KaTeX Math`, `BBox Citations`, `PayOS VietQR`).
2. **`#features` — Asymmetric 3-Cell Bento Grid (`lg:grid-cols-12`, Live Mini-UI Visuals, Zero Nested Card Clutter):**
   - Row 1 (`7 cols + 5 cols` on `lg:`, stacked on `<lg`): both cells use `flex flex-col justify-between overflow-hidden rounded-xl border border-border bg-surface` with a flush hairline-separated bottom visual stage (`h-[196px] border-t border-border bg-canvas/70` — zero Russian-doll nested card boxes!):
     - **Bento Cell 1 (7 cols): Universal Capture & Auto-Sort** — Copy on top + sleek visual flow in the lower canvas showing snapped board thumbnail, `Ctrl+V` keycap badge, and `PDF`/`DOCX`/`PPTX` chips routing into `Giải tích 1` with `OCR Ready` tick.
     - **Bento Cell 2 (5 cols): Ask AI with Verifiable BBox** — Copy on top + focused equation `(f ∘ g)'(x)` + `Sources (1)` chip + zoomed board crop with Cobalt BBox frame directly in the lower canvas.
   - Row 2 (**Bento Cell 3, 12 cols horizontal editorial split**): Left 5 cols copy + checklist; Right 7 cols hairline-separated canvas (`min-h-[240px] border-t lg:border-l lg:border-t-0 border-border bg-canvas/70`) hosting an interactive 3-pill preview (`Study Guide` | `Flashcard 3D` | `Quiz Learn`, zero CLS when switching tabs!).
3. **`#pricing` — Refined Transparent Freemium Pricing (`DESIGN.md` Flat-by-Default):**
   - Exact `BillingPlan.java` quotas & VND prices (`0đ`, `49,000đ`, `490,000đ`) preserved verbatim.
   - **Pro Card hierarchy (zero stationary drop shadow, zero one-sided bar hack):** Crisp full `1px border-primary/50`, subtle `bg-primary-soft/25` surface tint, solid `PRO` pill badge, and smooth Monthly/Yearly segmented toggle.
   - **Price typography (`DESIGN.md` Tabular Numerics Rule):** Keep `JetBrains Mono` bold `tabular-nums` with tight tracking (`tracking-[-0.04em]`) so VND numbers stay 100% aligned with `DESIGN.md` without wide comma gaps.
4. **`#faq`, Final CTA & Footer:**
   - Smooth animated FAQ accordion using CSS `grid-rows-[0fr] -> grid-rows-[1fr]` paired with `inert={!isOpen}` + `invisible/visible` + `motion-reduce:transition-none` (NO `hidden={!isOpen}` so transitions work smoothly while keyboard focus skips closed panels and Playwright `toBeVisible()` stays deterministic).
   - Refined Cobalt Wash Final CTA card + clean minimal Footer using semantic CSS tokens only (`bg-primary`, `bg-success-soft`, `text-success`, zero raw hex/emerald overrides).

### 4.5 Mobile (`375×812`) & Reduced Motion (`prefers-reduced-motion: reduce`)
- **Mobile (`<lg`):**
  - Clean vertical Apple Hero over soft-bokeh classroom backdrop + centered Phone-in-Hand (same `%`-locked hand rig inside `overflow-hidden` frame, zero horizontal scroll!) + working `Chạm để chụp thử` button that animates the thumb right onto the center of the Cobalt shutter, triggers flash, and shows the pixel-aligned OCR BBox scan!
  - Below: 3-tab interactive Mobile PWA showcase (`01 · 02 · 03`), stacked Bento Cards, Pricing, FAQ, Final CTA, Footer.
- **Reduced Motion:**
  - `ScrollTrigger` and scrubbed motion are completely bypassed (`data-testid="landing-scrollytelling-reduced"`). Renders static Hero + clean 2-column 3-chapter selector beside the phone, with instant calm state transitions.

---

## 5. Technical Implementation Contracts & File Scope

- **New Dependency:** `gsap` (standard MIT/free GreenSock core + `ScrollTrigger`, imported client-side only inside `"use client"` components).
- **Files to Create / Update:**
  - `frontend/package.json` — install `gsap`.
  - `frontend/public/landing/hand-hold-back.png` & `hand-thumb-overlay.png` — re-processed with feathered bottom wrist fade + palm-bridge thumb base so zero stump seam or floating wrist edge exists.
  - `frontend/lib/landing-i18n.ts` & `frontend/lib/landing-i18n.test.ts` — shorten OCR pill copy (`"OCR · 2 vùng BBox"` / `"OCR · 2 BBox"`), shorten Studio Flashcard know label (`"Đã thuộc · 1d"` / `"Know · 1d"`) so it never wraps onto 2 lines, add Bento visual labels.
  - `frontend/components/landing/scrollytelling-math.ts` & `scrollytelling-math.test.ts` — update phase keyframes & normalized Raise-to-Shoot curves (`0 → 0.20` raise, `0.20 → 0.34` thumb press & flash, `0.32 → 0.48` OCR scan, `0.38 → 0.52` hand exit & 3D right glide, `0.52 → 1.00` 3 chapters with targets `[0.58, 0.76, 0.94]`).
  - `frontend/components/landing/PhoneScreenViews.tsx` — viewport-proportional CSS sizing (`--phone-h`), calibrated viewfinder + exact BBox coordinates, crisp single-line Studio buttons, smooth animated screen transitions & 3D flashcard flip.
  - `frontend/components/landing/PhoneScrollytellingHero.tsx` — GSAP `ScrollTrigger` (`scrub: 0.75`) Raise-to-Shoot timeline, `%`-locked hand rig + thumb glass shadow + ripple, 3D perspective right-dock + directional studio shadow, plus Mobile & Reduced-Motion modes.
  - `frontend/components/landing/BentoFeaturesSection.tsx` — new dedicated Bento Showcase component with interactive mini-UI visuals + GSAP entrance reveals.
  - `frontend/components/landing/LandingPageClient.tsx` — mount upgraded `PhoneScrollytellingHero`, `BentoFeaturesSection`, refined `#pricing`, smooth `#faq`, and GSAP scroll reveals.
  - `frontend/e2e/landing.spec.ts` — add strict bounding-box assertions (waiting via `expect.poll` on `stageEl.dataset.timelineProgress` so `scrub: 0.75` settles deterministically) verifying:
    - `0%` at `1280×800`: Hero CTAs do NOT overlap the phone bezel (`phoneBox.y >= ctaBox.y + ctaBox.height + 12`).
    - `25%` at `1280×800`: Cobalt shutter button is `100%` inside the viewport (`shutterBox.y + shutterBox.height <= 800`).
    - `38%` at `1280×800`: `data-active-screen="ocr"` with both BBox frames visible.
    - `76%` at `1280×800`: Right-docked phone is `100%` inside the viewport (`phoneBox.y >= 64` and `phoneBox.y + phoneBox.height <= 800`) AND shifted into right half (`rightBox.x > centerBox.x + 140`).
    - `375×812` Mobile: zero horizontal overflow, Tap-to-Capture works, navbar fits.
- **Verification Gate:** Unit tests (`node --test`), `npm run lint`, `npm run build`, full Playwright E2E (`landing.spec.ts` + `ui-layout.spec.ts`), `trail check`, AND live Chrome `browser` subagent visual re-audit across all phases at `1280×800`, `1440×900`, and `375×812`.
