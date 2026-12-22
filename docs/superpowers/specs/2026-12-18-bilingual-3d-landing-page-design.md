# Milestone C — Bilingual (`VI`/`EN`) Storytelling 3D Landing Page Design

Date: 2026-12-18
Status: Draft (awaiting user approval)
Scope: Frontend-only (`frontend/`), replacing the `/` redirect in `frontend/app/page.tsx` with a public bilingual storytelling 3D landing page, plus 2-line auth-redirect cleanup in `dashboard/layout.tsx` and `dashboard/profile/page.tsx`. Zero backend API or database changes.

---

## 1. Intent & Why

Currently `frontend/app/page.tsx` immediately redirects unauthenticated visitors to `/login` and authenticated users to `/dashboard/chat`. Visitors have no way to understand what Give Me Pic does, see its verifiable `bbox` citation workflow or Google Docs / Quizlet Study Studio in action, or review transparent Free/Pro pricing before signing up.

Milestone C delivers a flagship public landing page at `/` that:
- Communicates Give Me Pic's complete end-to-end study loop (**Capture/Upload → Hybrid OCR & Layout → Ask AI with Verifiable Spatial Citations → Study Studio Docs/Flashcards/Quizzes**) through an interactive scroll-driven **Three.js 3D Daylight Study Desk**.
- Supports instant **Vietnamese (`VI`, default) / English (`EN`)** switching with zero URL flicker and persisted preference.
- Remains faithful to Give Me Pic's **Quiet Study Desk** identity (`DESIGN.md`: `#f9f9ff` Daylight Paper, `#ffffff` Pure Sheet, `#0050cb` Cobalt Ink, `#111c2d` Deep Slate Ink, Plus Jakarta Sans + JetBrains Mono) — explicitly rejecting dark-mode neon AI clichés, fake user testimonials, and invented metrics.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Auth-Aware Public `/` Route & Clean Auth Redirects:** Server Component `frontend/app/page.tsx` checks `cookies().get("access_token")` and passes only `isAuthenticated: boolean` (never the token value, zero backend API calls from `/`) to the client landing page. Guests see `Đăng nhập` (`/login`) + `Dùng miễn phí` (`/register`); signed-in users remain on `/` and see `Mở không gian học →` (`/dashboard/chat`). Update failed `getProfile()` (`401` / expired token) redirects in `frontend/app/dashboard/layout.tsx` and `frontend/app/dashboard/profile/page.tsx` from `router.push("/")` to `router.push("/login")` so expired sessions and unauthenticated PWA launches never bounce into a stale-cookie loop (explicit `logout()` clears cookies and lands cleanly on `/`).
2. **Bilingual `VI` / `EN` (Default `VI`):** Segmented `VI | EN` switcher in the sticky navbar (and footer) persists to `localStorage` (`givemepic_landing_locale`), updates `document.documentElement.lang`, and switches 100% of page copy **and** 3D canvas sheet textures immediately.
3. **True Three.js 3D Storytelling (`Pure three`):** A single persistent WebGL `<canvas>` (lazy-loaded via `next/dynamic(..., { ssr: false })`) renders a tactile Daylight Studio 3D Study Desk driven smoothly by scroll progress across **4 chapters**, with subtle pointer parallax and direct chapter-pill controls.
4. **Resilient CSS 3D Fallback & Performance:** Immediately renders a clean **CSS 3D Study Desk Fallback** before WebGL hydrates and falls back permanently when WebGL is unavailable, `webglcontextlost` occurs, or `prefers-reduced-motion: reduce` is active. Zero external HDRI/CDN fetches; pauses animation when off-screen or tab hidden; disposes all GPU resources on unmount.
5. **100% Honest Proof & Exact Backend Pricing:** All feature copy reflects shipped Milestone A & B features, and Pricing matches `backend/.../BillingPlan.java` verbatim (`Free`: 20 photos, 5 documents, 30 questions, 5 Study Studio generations, 500 MB; `Pro`: `49,000đ/month` or `490,000đ/year` via PayOS VietQR — 500 photos, 100 documents, 500 questions, 100 Study Studio generations, 10 GB).

### Non-Goals
- No route-based i18n restructuring (`/vi`, `/en`) — `/` stays a single URL with client-persisted locale (`VI` default for SSR).
- No dashboard/auth page translations (this milestone scopes strictly to `/`).
- No heavy external `.glb`/`.gltf` model downloads or third-party HDRI CDNs (all 3D geometry & hi-DPI `CanvasTexture` assets are procedurally generated locally so they work offline in PWA and keep bundle size lean).
- No invented testimonials, fake university logos, or unverified user counts.

### Anti-Goals (Must Avoid)
- **No dark-mode neon/purple AI-slop gradients** — preserve Daylight Paper + Cobalt Ink studio clarity.
- **No decorative colored dots or rainbow badges** (`.trail/learnings/2026-12-14-avoid-decorative-colored-dots-and-rainbow-kiethk.md`).
- **No multiple WebGL contexts** (strictly 1 `<canvas>` for the entire page).
- **No React `setState` per scroll pixel** (feed scroll progress into refs; only update active chapter index `0..3` when crossing chapter boundaries).
- **No breaking existing routes or E2E tests** (`/login`, `/register`, `/dashboard/**`).

---

## 3. Approaches Considered

| Approach | Summary | Tradeoffs |
|---|---|---|
| **Approach 1 (Selected)** — Pure `three` + Procedural Hi-DPI `CanvasTexture` + Scroll-Driven 4 Chapters + CSS 3D Fallback | Install only `three` + `@types/three` (lazy-loaded `ssr: false`). Render 3D daylight sheets with crisp procedural `CanvasTexture` artwork reacting to scroll progress & pointer parallax; fallback to CSS 3D on reduced-motion / no-WebGL. | Minimal bundle overhead, zero React 19 reconciler fragility, deterministic GPU disposal, instant offline rendering. Requires clean manual Three.js lifecycle & lerp math. |
| **Approach 2 (Rejected)** — React Three Fiber v9 (`@react-three/fiber@^9` + `@react-three/drei`) | Declarative JSX 3D scene with `<Canvas>`, `<Float>`, `<Html>`. | Adds ~200KB+ gzip transitive dependencies, requires `transpilePackages` in `next.config.ts`, and DOM `<Html>` overlays risk scroll z-index jitter on Safari/mobile. |

---

## 4. Page Architecture & Visual Storytelling

### 4.1 Sticky Navigation Bar (`h-16`, `bg-surface/90 backdrop-blur-md`, `border-b border-border`)
- **Left:** Brand lockup (`/icons/icon-192x192.png` + `Give Me Pic` wordmark linking to `#top`).
- **Center (`md:`+):** 3 crisp anchor links (`#story` Cách hoạt động / How it works, `#features` Tính năng / Features, `#pricing` Bảng giá / Pricing, `#faq` FAQ).
- **Right:**
  - Compact `VI | EN` segmented toggle (`role="group"`, `aria-label="Language"`, buttons with `aria-pressed`).
  - Auth-aware CTAs:
    - If `!isAuthenticated`: Ghost `Đăng nhập` / `Sign in` (`/login`, `hidden sm:inline-flex`) + Primary Cobalt `Dùng miễn phí` / `Start free` (`/register`).
    - If `isAuthenticated`: Primary Cobalt `Mở không gian học →` / `Open Workspace →` (`/dashboard/chat`).
- **Mobile (`<md`, `375px`):** Single uncluttered row: Brand lockup + compact `VI|EN` pill + Primary CTA (`>= 44px` tap target, zero hamburger clutter, zero overflow).

### 4.2 First Viewport — Hero Section (`#top`)
- Clean asymmetric 2-column grid (`mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center`):
  - **Left Column (`lg:col-span-6`):**
    - Display `<h1>` (`text-3xl sm:text-5xl font-bold tracking-[-0.025em] leading-[1.12] text-ink`):
      - `VI`: *"Biến ảnh bảng trắng & slide thành không gian ôn thi có dẫn nguồn."*
      - `EN`: *"Turn whiteboard photos & slides into a verifiable study workspace."*
    - Concise subtitle (`text-base sm:text-lg text-ink-secondary max-w-xl`): Explains capturing photos / `Ctrl+V` / PDF-DOCX-PPTX → asking AI with exact highlighted source citations → generating Google Docs study guides, 3D flashcards & quizzes.
    - Primary + Secondary CTA row:
      - Primary: `Bắt đầu miễn phí →` / `Start free →` (`/register`, or `Mở không gian học →` `/dashboard/chat` if authenticated).
      - Secondary: `Khám phá hành trình 3D ↓` / `Explore 3D walkthrough ↓` (`#story`).
    - Quiet capability strip (plain monochrome Lucide icons + mono labels, zero colored dots): `JPG · PNG · PDF · DOCX · PPTX` · `KaTeX Math` · `BBox Citations` · `PayOS VietQR`.
  - **Right Column (`lg:col-span-6`):**
    - Compact interactive Hero 3D Preview Card (`aspect-[4/3]` or `h-[320px] sm:h-[380px]`) OR seamlessly bridged into the single persistent 3D stage.
    - **Single-WebGL-Context Rule:** To honor strictly **1 WebGL context** on the page without awkward layout jumps, the **Hero + 4-Chapter Scrollytelling** share ONE unified visual flow:
      - On Desktop (`lg:`+): The top scrollytelling container wraps the Hero + 4 Chapters with a **sticky right-hand 3D Stage (`lg:sticky lg:top-20 lg:h-[calc(100svh-104px)] max-h-[680px]`)**! At `scrollY = 0` (Hero viewport), the 3D Study Desk is immediately visible above the fold in Chapter 0/1 hero pose (floating daylight papers with subtle idle drift + pointer tilt); as the user scrolls straight down through Chapters 1 → 4 on the left column, the SAME live 3D canvas smoothly transitions through all 4 chapters!
      - On Mobile (`<lg`): Hero copy + CTAs sit cleanly above a compact interactive 3D/CSS-3D stage (`h-[280px] sm:h-[340px]`) paired with 4 clickable chapter tabs (`1`–`4`) directly below it so mobile users can tap through every 3D chapter smoothly without awkward sticky-viewport traps!

### 4.3 The 4-Chapter Scroll-Driven 3D Story (`#story`)

| Chapter | Progress (`0..3`) | Narrative Copy (`VI` / `EN`) | 3D Scene Choreography (`Three.js` Daylight Studio) |
|---|---|---|---|
| **1. Capture & Upload** | `0.0` | **Chụp bảng, dán `Ctrl+V`, thả PDF/DOCX/PPTX** — Tự động phân loại theo môn học, sẵn sàng học kể cả khi đang giữa tiết. | Three crisp white 3D sheets (Whiteboard calculus note, PDF textbook page, PPTX slide) fan out gently in daylight perspective above a faint architectural grid plane, converging cleanly onto the center desk. |
| **2. Hybrid OCR & Layout** | `1.0` | **Tách bố cục, chữ viết tay & công thức Toán** — Hybrid OCR nhận diện đoạn văn, công thức LaTeX và biểu đồ kèm tọa độ chuẩn hóa. | The primary lecture sheet glides forward and flattens slightly; a translucent Cobalt Ink (`#0050cb`) scan bar sweeps vertically while 3 crisp hairline 3D frames (`bbox` regions: heading, formula, diagram) pop forward in Z-depth. |
| **3. Ask AI + Verifiable Citations** | `2.0` | **Hỏi đáp AI — bấm là thấy đúng vị trí trên trang gốc** — Mọi câu trả lời đều kèm thẻ nguồn mở ngay khung highlight `bbox` trên ảnh hoặc trang PDF. | Original sheet shifts left with its formula `bbox` region glowing Cobalt Ink; a clean 3D Answer Card glides in on the right (`Sources (1)` badge + KaTeX formula), linked by a subtle Cobalt connector line between the highlighted formula and citation pill. |
| **4. Study Studio (Docs & Quizlet)** | `3.0` | **Tạo Study Guide, Flashcard 3D & Quiz chỉ với 1 chạm** — Sửa tài liệu kiểu Google Docs, lật thẻ 3D kèm Smart schedule và luyện đề Learn/Test. | The scene fans into an iconic Study Studio triad: left Google Docs sheet (with Outline sidebar), center **3D Flashcard actively flipping along its axis** (`Prompt ↔ Answer`), and right Quiz card showing a 2×2 option grid with Forest Ink (`#1e6e28`) `Correct!` highlight. |

#### Technical 3D Contract (`frontend/components/landing/StudyDesk3DCanvas.tsx` + `scene-textures.ts`)
- **Lighting & Background:** Clear/transparent WebGL background blending seamlessly into the Daylight Paper (`#f9f9ff`) / Mist Tint (`#f0f3ff`) stage container (`alpha: true`, `antialias: true`). Soft HemisphereLight (`#ffffff` sky, `#dbe4ff` ground) + gentle DirectionalLight (`#ffffff`, subtle warm-daylight angle) for crisp paper edge readability without muddy dark shadows.
- **Procedural Hi-DPI `CanvasTexture` (`scene-textures.ts`):**
  - Renders crisp 2D canvas textures (`1024×768` / `768×512`) using system sans + monospace fonts with clean margins, realistic Calculus / Microeconomics / Thermodynamics sample notes (explicitly synthetic academic study examples), formulas (`(f ∘ g)'(x) = f'(g(x)) · g'(x)`), Cobalt Ink highlight boxes, Google Docs outline layout, and Flashcard front/back faces.
  - Supports `locale: "vi" | "en"` so switching language disposes old textures and swaps localized canvas textures cleanly!
- **Interaction & Motion Discipline:**
  - Smooth damped interpolation (`lerp` with delta-time clamp `Math.min(dt, 0.05)`) from current state to target `scrollProgressRef.current` (`0..3`) + subtle pointer tilt (`±6°` max on desktop hover) + clickable Chapter `1–4` pill strip below the canvas (smooth-scrolls on desktop, switches target chapter directly on mobile).
  - Pauses `requestAnimationFrame` when `document.hidden` or when canvas leaves viewport (`IntersectionObserver`).
  - Full cleanup on unmount: cancels rAF, removes resize/pointer/visibility/webglcontextlost listeners, disposes all geometries, materials, textures, and calls `renderer.dispose()`.
- **CSS 3D Fallback (`StudyDeskCssFallback.tsx`):**
  - Renders immediately as the `next/dynamic` loading placeholder (preventing layout shift / blank boxes for LCP!) and stays active if WebGL is unsupported, context is lost, or `prefers-reduced-motion: reduce` is enabled.
  - Uses crisp layered Pure Sheet cards with subtle CSS `perspective(1000px)` transitions matching the exact active chapter (`0..3`) and localized copy!

### 4.4 Core Pillars Showcase (`#features`)
- Clean 3-column grid (`grid-cols-1 md:grid-cols-3 gap-5`) using flat Pure Sheet cards (`border border-border rounded-xl p-6`, zero drop shadows, 1.75px monochrome Lucide icons):
  1. **Universal Capture & Auto-Sort:** Snap photos on mobile PWA, `Ctrl+V` clipboard paste, upload PDF/DOCX/PPTX, automatic subject classification + Unsorted inbox.
  2. **Grounded Ask AI:** Streaming answers with KaTeX math rendering and clickable spatial `bbox` citations back to the exact photo crop or PDF page.
  3. **AI Study Studio:** Google Docs-style WYSIWYG Study Guide (Outline + Export `.md` + PDF print), Quizlet-style 3D Flashcards with `Smart schedule`, and `Learn` / `Test` Quizzes with `Retry missed`.

### 4.5 Transparent Freemium Pricing (`#pricing`)
- Centered section header + Billing Cycle toggle (`Hàng tháng` / `Hàng năm — tiết kiệm 2 tháng` | `Monthly` / `Yearly — save 2 months`).
- 2 balanced flat Pure Sheet cards (`max-w-4xl mx-auto grid md:grid-cols-2 gap-6`):
  - **Free (`0đ` / tháng):**
    - `20` ảnh bài giảng / tháng
    - `5` tài liệu PDF, DOCX, PPTX / tháng (tối đa `30` trang PDF)
    - `30` câu hỏi Ask AI / tháng
    - `5` lượt tạo Study Studio / tháng
    - `500 MB` dung lượng lưu trữ
    - CTA: `Bắt đầu miễn phí` / `Start free` (`/register` for guests), or tier-neutral `Mở không gian học` / `Open Workspace` (`/dashboard/chat` for signed-in users — no extra `/api/billing/summary` call on `/`)
  - **Pro (`49,000đ / tháng` hoặc `490,000đ / năm`, Cobalt Ink border highlight + `PRO` badge, thanh toán PayOS VietQR tức thì):**
    - `500` ảnh bài giảng / tháng
    - `100` tài liệu PDF, DOCX, PPTX / tháng (tối đa `200` trang PDF)
    - `500` câu hỏi Ask AI / tháng
    - `100` lượt tạo Study Studio / tháng
    - `10 GB` dung lượng lưu trữ
    - CTA: `Dùng thử & Nâng cấp Pro` / `Get started with Pro` (`/register` for guests — keeps auth pages untouched), or tier-neutral `Quản lý gói Pro` / `Manage Pro` (`/dashboard/profile` for signed-in users)
- All numbers use JetBrains Mono `tabular-nums` (`DESIGN.md` Tabular Numerics Rule).

### 4.6 FAQ Accordion (`#faq`) & Final CTA + Footer
- **FAQ (`max-w-3xl mx-auto`):** 5 native accessible accordion items (`<button aria-expanded>` + smooth panel):
  1. Định dạng file nào được hỗ trợ? (`JPG, PNG, WEBP, HEIC, PDF, DOCX, PPTX`, dán ảnh `Ctrl+V`).
  2. AI có đọc được chữ viết tay Tiếng Việt và công thức Toán không? (Hybrid OCR + Gemini Vision + KaTeX).
  3. Làm sao biết AI không bịa câu trả lời? (Spatial `bbox` citation mở ngay ảnh/trang PDF gốc).
  4. Flashcard Smart schedule hoạt động thế nào? (Thẻ chưa nhớ lặp lại sớm, thẻ đã nhớ hẹn ôn ngay trước khi quên).
  5. Thanh toán gói Pro hoạt động ra sao? (PayOS VietQR tự động kích hoạt trong vài giây, không tự động trừ tiền ẩn).
- **Final CTA Band:** Calm Cobalt Wash (`bg-primary-soft/60 border border-primary/20 rounded-2xl`) with crisp headline + primary CTA (`Bắt đầu học miễn phí →` / `Mở không gian học →`).
- **Footer:** Compact single-row (`border-t border-border`) with Give Me Pic mark, `VI | EN` toggle, `/login`, `/register` (or `/dashboard/chat`), and copyright.

---

## 5. Technical, Accessibility & Verification Requirements

1. **Bundle & Core Web Vitals:**
   - `three` MUST be imported ONLY inside the `next/dynamic(..., { ssr: false })` boundary (`StudyDesk3DCanvas.tsx` + `scene-textures.ts`) so zero Three.js bytes leak into `/dashboard/**`, `/login`, or SSR HTML.
   - CSS 3D fallback renders synchronously inside SSR/initial paint so LCP text & hero visual appear immediately with zero CLS.
2. **Accessibility & Mobile (`375×812`):**
   - Zero horizontal overflow (`scrollWidth <= clientWidth`) at `375×812` and `1280×800`.
   - `prefers-reduced-motion: reduce` disables WebGL animation and renders static crisp CSS 3D fallback.
   - Every interactive control uses native `<button>` / `<a>`, explicit `aria-label` / `aria-pressed` / `aria-expanded`, and `focus-visible:ring-2`.
   - `h-full` / scroll layout: notice `frontend/app/layout.tsx` sets `html, body { height: 100%; }` — landing page must scroll smoothly at document level (`min-h-full`) so `position: sticky` and `window.scrollY` / `IntersectionObserver` work natively!
3. **Verification Gates:**
   - Pure unit tests (`node --test`): `landing-i18n.test.ts` (key parity between `vi` & `en`, exact `BillingPlan` pricing numbers) and `scene-math.test.ts` (scroll progress clamping & chapter interpolation math).
   - `npm --prefix frontend run lint` (0 errors) + `npm --prefix frontend run build` (clean Next.js 16 + TypeScript + PWA build).
   - Playwright E2E (`frontend/e2e/landing.spec.ts` or extended `ui-layout.spec.ts`): tests `/` unauthenticated (default `VI` copy, `VI | EN` switch + persistence across reload, 4 story chapters, Monthly/Yearly pricing toggle, FAQ accordion, zero console errors, `375×812` zero overflow) AND `/` authenticated (renders `Mở không gian học` / `Open Workspace` without redirecting away) AND reduced-motion fallback.
   - Visual screenshot inspection (`1280×800` desktop hero + story + pricing & `375×812` mobile) via Playwright + `read_file`.

---

## 6. Left to the Builder

- Exact 3D mesh dimensions, camera FOV/position tweaks, and easing curves within the 4-chapter Daylight Studio choreography.
- Internal helper decomposition under `frontend/components/landing/`.
- Exact Tailwind spacing values within `DESIGN.md` tokens.
