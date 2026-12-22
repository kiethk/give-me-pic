# Milestone C (Revision 2) — Phone-in-Hand Classroom Scrollytelling Landing Page

Date: 2026-12-18
Status: Draft (awaiting user approval)
Supersedes: `docs/superpowers/specs/2026-12-18-bilingual-3d-landing-page-design.md` (floating Three.js sheets dropped per user feedback; recorded in `.trail/learnings/2026-12-18-landing-page-uses-phone-in-hand-kiethk.md`)
Scope: Frontend-only (`frontend/`). Zero backend API or database changes.

---

## 1. Intent & Creative Direction

Replace the rejected floating-paper Three.js scene with an **Apple-keynote photorealistic scrollytelling landing page** grounded directly in Give Me Pic's real classroom moment:

1. **Opening Hero (Center Stage):** A daylight university lecture classroom with a calculus whiteboard fills the background behind a realistic hand holding a smartphone aimed straight at the board. Crisp Apple-style Hero headline + Primary CTA sit cleanly above the phone in the first viewport.
2. **The Shutter Moment (Scroll Down):** As the visitor scrolls, the thumb glides inward and taps the Cobalt Ink shutter button inside the live phone viewfinder → camera shutter flash fires → the whiteboard photo freezes inside the phone screen and a Cobalt Ink OCR scan highlights the formula `bbox`.
3. **The Glide to the Right (Scrollytelling Reveal):** The hand gently withdraws downward, the classroom backdrop dissolves into Give Me Pic's clean Daylight Paper (`#f9f9ff`), and **the same smartphone glides smoothly from the center to the right side of the screen** — displaying live, pixel-sharp HTML Mobile PWA screens of Give Me Pic while the left column tells the 3-step product story (**Capture & Auto-Sort → Ask AI with Verifiable `bbox` Citations → Study Studio Docs/Flashcards/Quizzes**).
4. **Below the Scrollytelling Stage:** Keep the verified bilingual (`VI` default | `EN`) Navbar, 3-Column Capabilities (`#features`), exact `BillingPlan.java` Free/Pro Pricing (`#pricing`), 5-Item FAQ Accordion (`#faq`), Final CTA, Footer, auth-aware `app/page.tsx`, and 401-to-`/login` redirects. Uninstall unused `three` / `@types/three` and delete the obsolete floating-sheets files.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Photorealistic Editorial Assets (`Nano Banana`):** Generate high-resolution daylight classroom whiteboard background (`lecture-board-bg.jpg`) and studio-lit hand-holding-phone + articulated thumb PNG layers with clean alpha transparency (`frontend/public/landing/`), visually verified via `read_file` for anatomical accuracy and zero edge halos.
2. **Razor-Sharp Live HTML Phone Screen:** Every UI screen inside the smartphone bezel (Camera Viewfinder, OCR Scan, Upload/Subjects Auto-Sort, Ask AI with `bbox` Citation, Study Studio Flashcards/Docs/Quiz) is built in real HTML/CSS/Tailwind — crisp on Retina displays, zero blurry textures, and switches instantaneously between `VI` and `EN`.
3. **60fps GPU-Composited Scroll Choreography:** Drive all continuous motion (hero fade, thumb press, shutter flash, hand exit, classroom backdrop dissolve, phone center-to-right glide) via a single passive scroll listener updating DOM `transform`/`opacity` directly inside `requestAnimationFrame` — zero React `setState` per scroll pixel!
4. **Clean Mobile (`375×812`) & `prefers-reduced-motion` Experience:** Mobile renders a vertical Apple Hero + interactive Phone-in-Hand capture preview followed by a 3-tab phone screen showcase (zero sticky-scroll traps, zero horizontal overflow). `prefers-reduced-motion: reduce` disables scroll motion & camera flash and shows a clean static layout.
5. **Lean Bundle & Zero Dead Code:** Remove `three`, `@types/three`, `StudyDesk3DCanvas.tsx`, `scene-textures.ts`, `StudyDeskCssFallback.tsx`, `scene-math.ts`, and `scene-math.test.ts`.

### Non-Goals
- No desktop browser morphing (keep the smartphone Mobile PWA frame consistently across all scrollytelling steps).
- No Three.js / WebGL dependency (pure GPU-accelerated CSS transforms + real photorealistic editorial assets).
- No changes to `/login`, `/register`, `/dashboard/**` functionality (keep the already-applied 401 -> `/login` fix).

### Anti-Goals
- No uncanny procedural 3D hands or unverified AI hand images with extra/warped fingers.
- No white-box/halo cutout artifacts around the hand or thumb.
- No fake testimonials, invented metrics, dark neon AI gradients, or decorative colored dots.

---

## 3. Asset Production & Compositing Contract (`frontend/public/landing/`)

Assets are generated during Task 1 via the built-in `image-generator` subagent (Nano Banana), cleanly alpha-matted/de-fringed with a one-off Python Pillow script (`ingestion-service/.venv/Scripts/python.exe`), and visually verified via `read_file` before UI coding begins.

**Single Pure HTML/CSS Phone Chassis (Zero Crossfade Jump):** The smartphone body itself is built in crisp HTML/CSS (`rounded-[42px]`, matte Deep Slate bezel `#111c2d`, thin metallic rim, Dynamic Island pill) across ALL phases (`p = 0.00 → 1.00`). Hand PNGs contain **hand/thumb geometry ONLY (zero photographed phone body)** and sandwich the HTML phone chassis cleanly:

| Layer (`z-index`) | Asset | Purpose & Quality Rule |
|---|---|---|
| Backdrop (`z-0`) | `lecture-board-bg.jpg` (`16:9`, ~1920×1080, `<= 300 KB`) | Bright daylight university lecture classroom POV looking at a clean white board with legible calculus derivative formulas (`(fg)' = f'g + fg'`, `(f ∘ g)'(x) = f'(g(x)) · g'(x)`). Inside the phone viewfinder, it renders as a **1.25× zoomed optical camera-lens crop centered on the formulas** (decoupled from viewport aspect ratio so `bbox` highlights never clip). |
| Hand Back (`z-10`) | `hand-hold-back.png` (transparent RGBA PNG, `<= 250 KB`) | Studio-lit right palm & supporting fingertips gripping behind/around the HTML phone bezel on pure transparent alpha (zero white halo). |
| Phone Rig (`z-20`) | Pure HTML/CSS Smartphone + Live Screen | Single persistent phone chassis moving smoothly from center (`x = 0`) to right column (`x = +24%`). |
| Thumb Front (`z-30`) | `hand-thumb-overlay.png` (transparent RGBA PNG, `<= 150 KB`) | Matching articulated right thumb + lower-right palm edge in front of the bezel (`transform-origin: bottom right`), sweeping smoothly inward onto the Cobalt Ink shutter button (`#0050cb`) at `p = 0.18 → 0.26` and withdrawing downward with `hand-hold-back.png` at `p = 0.34 → 0.48`. |

**Seam-Match Guarantee:** Both `hand-hold-back.png` and `hand-thumb-overlay.png` are derived from the same studio-lit Nano Banana generation session (uniform chroma backdrop + Pillow edge de-fringe) so skin tone and daylight shading match 100%, verified over both light and dark test frames via `read_file`.

---

## 4. Scrollytelling Timeline & Visual Architecture

### 4.1 Desktop Sticky Scrollytelling Stage (`lg:`+, `#story`, Track Height `380vh`–`420vh`)

Inside a single sticky viewport (`lg:sticky lg:top-16 lg:h-[calc(100svh-64px)] overflow-x-clip`), normalized scroll progress `p ∈ [0, 1]` drives 5 continuous phases (pure math in `scrollytelling-math.ts`):

| Phase | Progress `p` | Backdrop & Hero | Hand & Thumb Rig | Phone Frame Position | Live HTML Phone Screen | Left Column Copy |
|---|---|---|---|---|---|---|
| **0. Apple Hero** | `0.00 → 0.16` | Full `lecture-board-bg.jpg` with soft daylight top scrim; **compact Hero (`<= 210px` tall)** above phone: no eyebrow, crisp 2-line `<h1>` (`text-3xl lg:text-[40px]`), 1-line subtitle, and compact inline `Bắt đầu miễn phí →` CTA + `Cuộn để chụp ↓` cue (leaving `>= 460px` vertical space for the phone & hand above the fold at `1280×800`) | Hand holds phone centered (`opacity: 1`); thumb rests near bottom-right bezel | Centered horizontally (`translateX(0)`), lower-center viewport | **Camera Viewfinder:** 1.25× zoomed optical lens crop of the calculus whiteboard, focus brackets, `Auto-sort by AI` pill, Cobalt Ink shutter button at bottom | Hidden (`opacity: 0`) |
| **1. Thumb Tap & Capture** | `0.16 → 0.34` | Hero `<h1>`/CTA smoothly glides up & fades out (`0.08 → 0.20`); backdrop subtly deepens focus | Thumb smoothly rotates/translates onto Cobalt shutter (`0.18 → 0.26`), presses (`scale 0.94` at `0.26`), releases (`0.26 → 0.34`) | Centered, subtle tactile micro-recoil (`scale 0.985`) at shutter press (`p = 0.26`) | Shutter button compresses → brief crisp white camera flash (`0.25 → 0.30`) → captured board freezes + Cobalt Ink OCR scan bar sweeps down highlighting 2 formula `bbox` boxes | Compact centered status caption above/below phone (`Đang chụp & tách công thức…` / `Capturing & extracting formulas…`) fades in briefly |
| **2. Hand Exits & Phone Glides Right** | `0.34 → 0.48` | Classroom backdrop dissolves smoothly (`opacity: 1 → 0`) into clean Daylight Paper (`#f9f9ff`) | Hand & thumb smoothly translate down (`+140px`) and fade out (`opacity: 1 → 0`) | **Smoothly glides from center (`x = 0`) to right column (`x = +24%` of container width, `scale = 1.0`)** | Smooth crossfade from captured OCR scan into Screen 1 (`Upload & Auto-Sort`) | Left column narrative container fades in (`opacity: 0 → 1`) |
| **3. Feature Chapters 1–3 (Phone Docked Right)** | `0.48 → 1.00` | Clean Daylight Paper `#f9f9ff` | Hidden (`opacity: 0`) | Docked steadily in the right column (`~46%` right half) with subtle 3D perspective tilt (`rotateY(-4deg)`) | Crossfades cleanly between 3 real Give Me Pic Mobile PWA screens:<br>- **`0.48 → 0.66` (Ch 1 — Capture & Auto-Sort):** Mobile Upload/Subjects UI showing captured note auto-filed into `Giải tích 1`, plus `PDF`/`DOCX`/`PPTX` & `Ctrl+V` chips.<br>- **`0.66 → 0.84` (Ch 2 — Ask AI + Verifiable `bbox`):** Mobile Chat UI with formula answer + expanded `Sources (1)` showing the captured board image with glowing Cobalt Ink `bbox` highlight.<br>- **`0.84 → 1.00` (Ch 3 — Study Studio):** Mobile Study Studio showing Google Docs Study Guide pill, interactive 3D Flashcard (`Still learning` / `Know · Review in 1d`), and Quiz `Correct!` badge. | Left column (`~48%` left half) displays the active narrative chapter (`01`, `02`, `03`) with headline, concise student-focused copy, 2–3 concrete capability bullets, and clickable `01 · 02 · 03` chapter selector buttons (clicking smoothly scrolls to that progress point!). |

### 4.2 Mobile Experience (`<lg`, `375×812`)
- **No horizontal scroll, no sticky trap:**
  1. **Mobile Apple Hero:** Soft daylight classroom backdrop behind `<h1>`, subtitle, Primary CTA (`Bắt đầu miễn phí →`), and the centered Phone-in-Hand camera rig (`max-w-[260px]`) with a working **`Chạm để chụp thử` / `Tap to capture`** button (triggers the exact thumb-tap + shutter flash + OCR scan animation right on tap!).
  2. **3-Step Interactive Product Tour:** 3 tap-friendly chapter pills (`01 Tự phân loại` · `02 Hỏi AI dẫn nguồn` · `03 Study Studio`, `min-h-[44px]`) controlling the live Mobile PWA phone screen + description card directly below.

### 4.3 `prefers-reduced-motion: reduce`
- Disables scroll-driven translation, thumb movement, and camera flash.
- Renders a calm Hero with the Phone-in-Hand aiming at the lecture board, followed by a clean 2-column (desktop) / stacked (mobile) static 3-step tour with clickable `01`–`03` tabs switching the live HTML phone screen instantaneously (`data-testid="landing-scrollytelling-reduced"`).

### 4.4 Preserved Sections
- **Sticky Navbar (`h-16`):** Brand lockup, anchor links (`#story`, `#features`, `#pricing`, `#faq`), `VI | EN` toggle (`localStorage` persisted, default `VI`), auth-aware CTAs (`Đăng nhập` + `Dùng miễn phí` for guests; `Mở không gian học →` / compact `Vào app` on `<sm` for signed-in users).
- **3-Column Capabilities (`#features`), Monthly/Yearly Pricing (`#pricing` matching `BillingPlan.java` verbatim), 5-Item FAQ (`#faq`), Final CTA Band, Footer:** Preserved from Revision 1 (capability strip relocated cleanly right below `#story` above `#features` so the Hero viewport stays uncluttered for the Phone-in-Hand; `landing-i18n.ts` updated for the 3 right-docked story chapters + capture cue copy).

---

## 5. Technical, Accessibility & Verification Requirements

1. **Zero `three` / WebGL Dependencies:** Remove `three` and `@types/three` from `frontend/package.json`. Zero `/api/**` calls from `/`.
2. **Performance & Core Web Vitals:**
   - Optimize `lecture-board-bg.jpg` + PNG hand/thumb assets (`next/image` or preloaded `<img>` with explicit `width`/`height` for zero CLS).
   - Scroll progress listener is `{ passive: true }` and writes directly to DOM refs inside `requestAnimationFrame`; React state (`activeStep`) updates ONLY when crossing discrete phase boundaries (`0..4`).
3. **Verification Gates:**
   - Unit tests (`node --test`): `landing-i18n.test.ts` + `scrollytelling-math.test.ts` (pins phase intervals, shutter flash window, hand exit window, phone glide `x` interpolation `0 → 1`, and reduced-motion static state).
   - `npm --prefix frontend run lint` (0 errors) + `npm --prefix frontend run build` (clean Next.js 16 + TypeScript + PWA build).
   - Playwright E2E (`frontend/e2e/landing.spec.ts` + `frontend/e2e/ui-layout.spec.ts`): tests Hero Phone-in-Hand + lecture backdrop, scroll-driven thumb tap & phone gliding right (verifying phone bounding box `x` shifts meaningfully to the right half of `1280×800` viewport!), 3 right-docked Mobile PWA screens, `VI | EN` switch + reload persistence, authenticated `/`, `prefers-reduced-motion`, expired `/dashboard` -> `/login`, and `375×812` mobile zero-overflow + tap-to-capture!
   - Visual screenshot inspection via `read_file` of **Hero (center phone in hand over lecture board)**, **Shutter Tap / OCR Flash**, **Right-Docked Phone + Left Narrative (Ask AI `bbox` & Study Studio)**, and **Mobile `375×812`**!
