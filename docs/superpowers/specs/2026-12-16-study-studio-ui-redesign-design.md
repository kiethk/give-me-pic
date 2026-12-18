# Study Studio UI/UX Redesign — Google Docs & Quizlet Experience

Date: 2026-12-16
Status: Draft (awaiting user approval)
Scope: Frontend-only redesign (`frontend/`), zero backend API or database schema changes.

---

## 1. Intent & Why

Milestone B shipped working Study Guide, Flashcard (SM-2), and Practice Quiz functionality, but the detail views currently feel like generic form cards inside a narrow dashboard column:

- **Study Guide** renders as a flat blog card with a raw Markdown `<textarea>` edit mode — lacking a document workspace, outline navigation, formatting bar, and direct paper editing.
- **Flashcards** swap text flatly inside a plain `<button>` — lacking Quizlet's tactile 3D flip stage, transport bar, live progress counters, interval previews, and bottom term reference list.
- **Quizzes** dump every question into one vertical list with 1-column options — feeling like a survey rather than Quizlet's focused Learn (1-by-1) and Test (exam simulation) study modes.

This redesign brings the proven ergonomics of **Google Docs** (Study Guide) and **Quizlet** (Flashcards & Quizzes) natively into Give Me Pic's **Daylight Paper (`#f9f9ff`) + Pure Sheet (`#ffffff`) + Cobalt Ink (`#0050cb`)** design system.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Focus Canvas Shell:** Detail study routes (`/dashboard/studio/guides/[id]`, `/decks/[id]`, `/quizzes/[id]`, `/review`) automatically hide the main app sidebar and mobile bottom navigation to maximize study space while keeping a single unmistakable `← Study Studio` exit.
2. **Google Docs Study Guide:** Direct WYSIWYG editing on a centered `816px` white paper sheet over a soft desk background, inline editable title + auto-save status in a sticky Docs topbar, sticky formatting toolbar (headings, lists, code, tables, math), collapsible left **Document Outline**, collapsible right **Sources** panel, and clean multi-page PDF print.
3. **Quizlet Flashcards:** Large centered CSS 3D flip card (`rotateX`), crisp Quizlet transport & rating dock (SM-2 `Again/Hard/Good/Easy` with exact next-review interval previews in `due` mode; `←/→`, `Still learning / Know`, Shuffle, Fullscreen in `practice` mode), keyboard shortcuts, and a Quizlet-style **"Cards in this set"** reference list below the stage.
4. **Quizlet Quizzes:** Segmented **`Learn`** (default: 1 question/screen, 2×2 option grid, `1–4` & `Enter` shortcuts, instant feedback + citation) and **`Test`** (full exam simulation without answer spoiling + left question navigator) modes sharing a Quizlet-style **Results Summary** screen with score ring, retry-missed practice, and full answer review.
5. **Zero Backend Changes:** Reuse all existing `/api/studio/**` endpoints and DTO contracts as-is.

### Non-Goals
- No redesign of the Study Studio Hub (`/dashboard/studio`) or `GenerateStudioModal` (keep as-is; already verified clean on desktop and 375px mobile).
- No real-time multiplayer collaboration, comments, or rich font-family/color pickers in Study Guide.
- No new quiz question types (keep 4-option multiple choice matching backend schema) and no backend persistence for client-side "Retry missed" drill rounds.

### Anti-Goals (Must Avoid)
- **No decorative colored dots or rainbow subject stripes** (repo learning `.trail/learnings/2026-12-14-avoid-decorative-colored-dots-and-rainbow-kiethk.md`).
- **No purple Quizlet color cloning** — stay strictly on Give Me Pic semantic tokens (`--color-primary`, `--color-canvas`, `--color-surface`, `--color-success`, `--color-warning`, `--color-danger`).
- **No broken LaTeX or crop images** on Study Guide round-trip save (`PATCH /api/studio/guides/{id}`).
- **No external image loading or raw HTML XSS** in Markdown or TipTap editor.

---

## 3. Approaches Considered

| Approach | Summary | Tradeoffs |
|---|---|---|
| **Approach 1 (Selected)** — TipTap v3 WYSIWYG + Pure CSS 3D Flip + Focus Canvas Shell | Install `@tiptap/react` v3 + `@tiptap/starter-kit` + `@tiptap/markdown` + `@tiptap/extension-table` + custom KaTeX math & safe `/crop` image nodes for Study Guide; pure CSS 3D transforms for Flashcards; custom React state machines for Quiz Learn/Test. | Adds ~50KB gzip JS (code-split to Study Guide route only), delivers genuine Google Docs direct-on-paper editing with zero backend changes. |
| **Approach 2 (Rejected)** — Zero-Dependency Markdown Toolbar + Split Preview | Keep `<textarea>` with Markdown formatting buttons and side-by-side preview; same Flashcards/Quiz redesign. | Zero new packages, but users still see raw `**`, `##`, `$$` syntax when editing — falls short of the Google Docs feel requested. |

---

## 4. Detailed Architecture & Design

### 4.1 Focus Canvas Shell (`frontend/app/dashboard/layout.tsx`)

- Add predicate:
  ```ts
  const isStudioFocusRoute =
      pathname.startsWith("/dashboard/studio/guides/") ||
      pathname.startsWith("/dashboard/studio/decks/") ||
      pathname.startsWith("/dashboard/studio/quizzes/") ||
      pathname.startsWith("/dashboard/studio/review");
  ```
- When `isStudioFocusRoute` is `true`:
  - Hide the desktop left `<aside>` sidebar.
  - Hide the mobile top app header (`<header>`) and mobile bottom navigation bar (`<nav>`).
  - Remove the `pb-24` bottom clearance on `<main>` (`pb-0`) so the study surface owns 100% of viewport width and height.
  - Keep `UpgradeProModal` and auth/billing listeners mounted in `DashboardLayoutInner` so quota modals still function seamlessly.
- When `isStudioFocusRoute` is `false` (including `/dashboard/studio` hub): layout behaves identically to today.

---

### 4.2 Surface A — Study Guide (Google Docs Experience)

**Files:**
- `frontend/app/dashboard/studio/guides/[id]/page.tsx`
- `frontend/components/studio/StudyGuideDocsEditor.tsx` (client-only TipTap v3 editor + toolbar + outline extractor)
- `frontend/components/studio/tiptap-extensions.ts` (custom `SafeCropImage` node + `InlineMath` & `BlockMath` KaTeX nodes with Markdown serializer/parser hooks)

#### Layout Zones (Desktop & Mobile)
1. **Sticky Docs Header (`h-14`, `bg-surface`, `border-b border-border`, `no-print`):**
   - **Left:** `← Study Studio` link button, document icon (`FileText`), inline-editable title `<input>` (`aria-label="Study guide title"`, `maxLength={255}`, transparent border at rest, crisp border on hover/focus; empty title prevented on blur by reverting to last valid title + inline error), and subtle live save status badge (`Saved`, `Saving…`, `Unsaved`, or `Save failed · Retry`).
   - **Right:**
     - `Sources (N)` toggle button (opens/closes right Sources drawer; shown when `guide.citations.length > 0`).
     - `Export .md` button.
     - `Print / PDF` button (`window.print()`).
     - `Delete` icon+label ghost button (disabled while `status === "generating"` or saving).
2. **Sticky Formatting Toolbar (`min-h-[44px]`, `bg-surface`, `border-b border-border`, `no-print`, hidden when `status !== "ready"`):**
   - Centered/scrollable horizontal pill strip (`overflow-x-auto flex-nowrap`) containing:
     - Outline toggle button (`ListTree` icon, toggles left Document Outline panel).
     - `Undo` / `Redo`.
     - Text style selector (`Normal`, `Heading 1`, `Heading 2`, `Heading 3`).
     - `Bold`, `Italic`, `Strikethrough`, `Inline Code`.
     - `Bullet List`, `Numbered List`, `Blockquote`, `Code Block`, `Horizontal Rule`, `Insert Table (3×3)`.
     - `Insert Math` button (inserts inline `$...$` or block `$$...$$` KaTeX node via compact popover input).
     - Right-side view control (desktop `md:`+): Paper Width toggle (`Standard 816px` / `Wide 1024px`) + explicit `Save` button (`Ctrl+S` shortcut hint) when dirty.
3. **3-Region Workspace (`bg-canvas`, fills remaining viewport height):**
   - **Left — Document Outline (`w-[228px]` collapsible column on `lg:`+, slide-over drawer on `<lg`, `no-print`):**
     - Dynamically extracts all `H1`, `H2`, `H3` nodes from the TipTap document state on every update (empty state: `"Add headings to build an outline."`).
     - Indented hierarchy (`H1` 0px, `H2` 12px, `H3` 24px), highlights active heading nearest viewport top, clicking smoothly scrolls the heading into view inside the scroll container.
   - **Center — Paper Sheet Canvas (`flex-1 overflow-y-auto px-3 py-5 sm:px-6 md:py-8`):**
     - Centered white sheet (`mx-auto w-full max-w-[816px]` or `max-w-[1024px]` in wide mode): `bg-surface`, `border border-border`, `rounded-sm sm:rounded-md`, subtle paper shadow `shadow-[0_1px_3px_rgba(17,28,45,0.06)]`, `px-5 py-7 sm:px-12 sm:py-12`, `min-h-[calc(100vh-180px)]`.
     - Renders an editable document H1 banner (bound to title or synced cleanly with topbar title — specifically: topbar title is the single source of truth; paper top shows a clean document title heading or editable title block synced 1:1 with topbar, and prints on PDF!).
     - Below the title rule: `<EditorContent editor={editor} />` styled with refined academic typography (`prose`, clean line height `1.7`, crisp tables, KaTeX display/inline math, and safe cropped figures).
   - **Right — Sources Panel (`w-[280px]` collapsible column on `xl:`+, slide-over drawer on `<xl`, `no-print`):**
     - Lists `guide.citations` as clean cards with source icon (`FileText`/`Presentation`/`ImageIcon`), friendly label (`fileName · Page N` or `Source photo N`), and click handler opening `CitationPreviewModal`.

#### TipTap v3 Technical & Security Contract
- **Initialization:** `useEditor({ immediatelyRender: false, extensions: [...], content: guide.contentMarkdown, contentType: 'markdown' })`.
- **Safe Crop Image Extension (`SafeCropImage`):**
  - Strictly validates `src` against `SAFE_CROP_IMAGE_REGEX = /^\/api\/media\/[0-9a-fA-F-]{36}\/blocks\/[0-9a-fA-F-]{36}\/crop$/`.
  - Any image URL failing the regex is NOT rendered as `<img src=...>` (renders a safe muted fallback chip `"Figure unavailable"`), and is stripped or rejected on paste/drop so the editor cannot introduce external image URLs that backend `PATCH` would reject with `400`.
  - Serializes back to `![alt](/api/media/.../blocks/.../crop)`.
- **KaTeX Math Extensions (`InlineMath` & `BlockMath`):**
  - Parses `$...$` (inline) and `$$...$$` (block) from Markdown and renders them via `katex.renderToString(latex, { throwOnError: false, displayMode })` inside React node views.
  - Clicking a math node opens a lightweight inline popover/input to edit the raw LaTeX string with live preview (pressing `Enter` / `Esc` confirms/closes); serializes losslessly back to `$...$` / `$$...$$` Markdown!
  - Note: Does NOT enable raw HTML parsing (`html: false`) so XSS vectors remain completely blocked.
- **Auto-Save & Concurrency:**
  - Any edit to title or document marks `isDirty = true` and schedules a `1200ms` debounced `PATCH /api/studio/guides/{id}`.
  - `Ctrl+S` / `Cmd+S` triggers immediate save (canceling pending debounce).
  - Serialized save queue: if a `PATCH` is already in flight when another edit occurs, wait for completion and flush the latest snapshot once.
  - `beforeunload` listener warns only when `isDirty || isSaving`.
  - If `PATCH` fails (e.g., network error or `409`), display inline `Save failed` banner with a `Retry` button without discarding local edits.
- **Print / PDF (`frontend/app/globals.css`):**
  - `@media print` hides `.no-print` (Docs topbar, formatting toolbar, left outline, right sources drawer) and strips paper card border/shadow/margins so the paper sheet prints edge-to-edge cleanly across multiple pages.
- **Generating / Failed States:** Preserve existing generating spinner (2s polling) and failed card states cleanly inside the Focus Canvas.

---

### 4.3 Surface B — Flashcards (Quizlet Experience)

**Files:**
- `frontend/components/studio/FlashcardSessionPlayer.tsx`
- `frontend/app/dashboard/studio/decks/[id]/page.tsx`
- `frontend/app/dashboard/studio/review/page.tsx`
- `frontend/lib/sm2-preview.ts` (pure helper matching `FlashcardReviewService.applySm2`)
- `frontend/app/globals.css` (CSS 3D flip utility classes + `prefers-reduced-motion` fallback)

#### Layout Zones
1. **Sticky Top Focus Bar (`h-14`, `bg-surface`, `border-b border-border`):**
   - **Left:** `← Study Studio` back link + deck title (truncated cleanly on mobile).
   - **Center:** Counter `current / total` (`font-mono tabular-nums`, e.g., `3 / 12`) + compact segmented mode pill (`Study due (N)` | `Practice all`) on Deck page (on `/dashboard/studio/review`, displays `Daily Review · SM-2`).
   - **Right:** `Delete` button (on Deck page, disabled while `generating`).
   - **Flush Progress Hairline (`h-[3px]`):** Cobalt Ink progress bar anchored flush along the bottom border of the topbar.
2. **Centered 3D Flip Stage (`mx-auto max-w-3xl px-4 py-6 md:py-10`):**
   - **Practice Mode Live Counters (only in `practice` mode):** Compact row above card showing `Still learning: N` (warning tint pill) on the left and `Know: M` (success tint pill) on the right (`font-mono tabular-nums`), matching Quizlet's live round feedback.
   - **3D Flip Card (`min-h-[320px] sm:min-h-[380px]`, `perspective: 1200px`):**
     - Uses a non-nested accessible structure: outer container `relative` with a dedicated full-surface flip `<button aria-pressed={isFlipped} aria-label="Flip flashcard">` inside each face, while auxiliary actions (`View source` button) sit in a sibling overlay slot positioned at top-right (`z-10`) so there are **zero nested `<button>` elements**.
     - Smooth vertical 3D flip (`rotateX(180deg)`, `420ms cubic-bezier(0.22, 1, 0.36, 1)`, `backface-visibility: hidden`). Under `prefers-reduced-motion: reduce`, switches instantaneously with subtle opacity transition (`150ms`) instead of 3D rotation.
     - **Front Face:** Top-left muted label (`Prompt`), centered generously sized Markdown + KaTeX content (`text-lg sm:text-2xl` centered for concise cards, left-aligned prose for multi-line/list cards; `img: () => null`), bottom subtle cue `"Click card or press Space to flip"`.
     - **Back Face:** Top-left Cobalt Ink label (`Answer`), centered Markdown + KaTeX content (`img: () => null`), bottom metadata (`Card #N` and in SM-2 mode `Reps X · EF Y.YY`).
     - Top-right utility slot (always accessible once flipped, or when citation exists): crisp `View source` pill button opening `CitationPreviewModal`.
3. **Quizlet Bottom Control Dock (directly under the 3D card):**
   - **In `due` (SM-2 Review) mode:**
     - Before flip: centered `Show answer` button (`Space` keycap hint).
     - After flip: 4 crisp rating buttons in a `grid-cols-2 sm:grid-cols-4 gap-2.5` row:
       - `Again` (`1`) + predicted interval (`10m`)
       - `Hard` (`2`) + predicted interval (from `previewSm2Interval`)
       - `Good` (`3`) + predicted interval (from `previewSm2Interval`)
       - `Easy` (`4`) + predicted interval (from `previewSm2Interval`)
   - **In `practice` mode (Full Quizlet Transport Bar — Finite Indexed Pass):**
     - **State Machine (Quizlet Track Progress model):** `orderedCards[]` (original `cardIndex` order, or Fisher-Yates shuffled when `Shuffle` is active; toggling `Shuffle` off restores original order), `currentIndex` (`0 .. orderedCards.length - 1`), and `statuses: Record<cardId, "learning" | "known">`. Live counters derive directly from `statuses` (`Still learning: count("learning")`, `Know: count("known")`), preventing any double-counting.
     - 3-zone horizontal dock (wraps cleanly on 375px mobile):
       - **Left:** `Shuffle` toggle button (active Cobalt Wash when shuffled; resets `currentIndex` to `0` while preserving ratings or starting fresh round) + `Restart` icon button.
       - **Center:** Quizlet transport cluster:
         - `←` Previous card (circular outline icon button; steps `currentIndex - 1`, disabled at `0`; re-grading a previously visited card cleanly overwrites its entry in `statuses`).
         - `✗ Still learning` (sets `statuses[card.id] = "learning"` and advances to `currentIndex + 1`, or opens Session Complete when on the last card; shortcut `1` when flipped).
         - `✓ Know` (sets `statuses[card.id] = "known"` and advances to `currentIndex + 1`, or opens Session Complete when on the last card; shortcut `2` when flipped).
         - `→` Next card (circular outline icon button; steps `currentIndex + 1` to browse forward without forcing a rating; disabled on the last card).
       - **Right:** `Fullscreen` toggle button (`Maximize2`/`Minimize2`, expands stage to `fixed inset-0 z-50 bg-canvas` overlay; `Esc` exits) + `?` Shortcuts popover.
     - *Contrast with `due` (SM-2) mode:* In `due` mode, the session stays a strict SM-2 review queue where rating `Again` calls `POST /review` and re-queues the card to the back of the session until all due cards reach `Hard`/`Good`/`Easy`.
   - **Keyboard Shortcuts (guarded against modals, inputs, and focused buttons):**
     - `Space` / `ArrowUp` / `ArrowDown`: Flip card.
     - `1` / `2` / `3` / `4`: Rate in `due` mode (when flipped); `1` = Still learning, `2` = Know in `practice` mode (when flipped).
     - `ArrowLeft` / `ArrowRight`: Previous / Next card in `practice` mode.
     - `Escape`: Exit fullscreen (if fullscreen active and no modal open).
4. **Session Complete Screen (Quizlet Celebration Card):**
   - Shows clean summary stats (`Reviewed N cards`, plus `Know` vs `Still learning` breakdown in practice mode where `Know + Still learning <= N`), with **`Study missed cards (K)`** (starts a fresh finite practice pass over only the cards marked `Still learning`), `Run again`, `Practice all cards` (from due mode), and `Back to Study Studio`.
5. **"Cards in this set" Reference List (on `decks/[id]/page.tsx` below the player):**
   - Section header: `Cards in this set (N)` + compact filter (`All` | `Due now`).
   - Vertical stack of Pure Sheet rows (`rounded-xl border border-border bg-surface`):
     - Desktop (`sm:`+): 2-column split (`40% Prompt` | `1px vertical hairline divider` | `60% Answer`) + right utility column (`Due` or `Next: Xd` subtle badge + `View source` icon button if citation exists).
     - Mobile (`<sm`): clean stacked Prompt / hairline / Answer card.
   - Clicking a card row's subtle **"Study"** action (or prompt area) switches the top player to `practice` mode (if currently in `due` mode), jumps `currentIndex` to that card, and smoothly scrolls the viewport back up to the 3D flip stage.

#### Exact `previewSm2Interval` Formula (`frontend/lib/sm2-preview.ts`)
Matches `FlashcardReviewService.applySm2` line-for-line:
- `again` (`q = 1`): `"10m"`
- `hard` (`q = 3`): `rep === 0 ? "1d" : rep === 1 ? "6d" : "${Math.max(1, Math.round(interval * ef * 0.8))}d"`
- `good` (`q = 4`): `rep === 0 ? "1d" : rep === 1 ? "6d" : "${Math.max(1, Math.round(interval * ef))}d"`
- `easy` (`q = 5`): `rep === 0 ? "4d" : rep === 1 ? "6d" : "${Math.max(1, Math.round(interval * ef * 1.3))}d"`

---

### 4.4 Surface C — Quizzes (Quizlet Learn & Test Experience)

**Files:**
- `frontend/app/dashboard/studio/quizzes/[id]/page.tsx`
- `frontend/components/studio/QuizLearnPlayer.tsx`
- `frontend/components/studio/QuizTestPlayer.tsx`
- `frontend/components/studio/QuizResultsSummary.tsx`

#### Layout Zones
1. **Sticky Top Focus Bar (`h-14`, `bg-surface`, `border-b border-border`):**
   - **Left:** `← Study Studio` back link + quiz title.
   - **Center:** Segmented mode toggle **`Learn`** (default) | **`Test`** + live progress (`3 / 10` in `font-mono tabular-nums`). Switching mode mid-session resets the active unsaved attempt cleanly (with `confirm` only if user already answered >= 1 question and hasn't finished yet).
   - **Right:** `Delete` button (disabled while `generating`).
   - **Flush Progress Hairline (`h-[3px]`):** Cobalt Ink bar tracking answered questions.
2. **Mode 1 — `Learn` (Default, Quizlet 1-Question Focus):**
   - Centered single-question card (`mx-auto max-w-3xl rounded-2xl border border-border bg-surface p-6 sm:p-8`):
     - **Card Top Row:** `Question X of N` (`font-mono tabular-nums`) on left; live pills `Correct: C` · `Missed: M` on right.
     - **Prompt:** Crisp Markdown + KaTeX (`text-base sm:text-lg font-medium`, `img: () => null`).
     - **2×2 Option Grid (`grid-cols-1 sm:grid-cols-2 gap-3`):**
       - Each option button shows keycap badge (`1`–`4`, also labeled `A`–`D` visually or `1`–`4` consistently — use `1`–`4` keycaps matching Quizlet Learn's keyboard shortcuts `1–4`!).
       - Resting: `border-border bg-canvas hover:border-primary/50 hover:bg-surface-hover`.
       - Answered: correct option turns Forest Ink/Mint Wash (`border-success/50 bg-success-soft text-success`) with check icon; chosen wrong option turns Crimson/Rose Wash (`border-danger/50 bg-danger-soft text-danger-ink`) with X icon; other options dim cleanly.
     - **Instant Feedback Dock (below options once answered):**
       - Semantic status line (`Correct!` or `Not quite — review the explanation below`), Markdown + KaTeX explanation, `View source` button (if `question.citation`), and primary **`Continue →`** (or **`Finish & Save Score →`** on last question).
     - **Keyboard Shortcuts (guarded against modals/inputs):**
       - `1`–`4`: Select option when current question is unanswered.
       - `Enter` (or `Space` when not focused on a button): Advance to next question / finish when current question is answered.
   - **Completion:**
     - On finishing the full round, automatically calls `POST /api/studio/quizzes/{id}/attempts` and renders `QuizResultsSummary` (if submission fails due to network error, stays on summary/error banner with a `Retry saving score` button).
     - If in a client-side **"Retry missed"** drill round (subset of questions), shows local drill summary without calling `POST /attempts` (since backend requires full-quiz answers and `Retry missed` is targeted practice).
3. **Mode 2 — `Test` (Quizlet Exam Simulation):**
   - Centered 2-column desktop layout (`mx-auto max-w-5xl px-4 py-6 md:py-8 grid lg:grid-cols-[200px_1fr] gap-6`):
     - **Left Sticky Question Navigator (`lg:sticky lg:top-20 self-start`):**
       - Pure Sheet card with numbered buttons (`1..N`, `grid-cols-5 gap-1.5`, `font-mono tabular-nums`).
       - Answered questions highlight in Cobalt Wash/Cobalt Ink; unanswered stay neutral hairline. Clicking scrolls smoothly to `#quiz-q-{idx}`.
       - Mobile (`<lg`): compact horizontal scrollable pill strip above the questions.
     - **Right Exam Questions List:**
       - Each question card has `Q{n}` header, prompt (Markdown + KaTeX), and **2×2 option grid** (`grid-cols-1 sm:grid-cols-2 gap-2.5`).
       - Selecting an option highlights it in **Cobalt Wash (`bg-primary-soft border-primary text-primary`)** and can be changed freely before submission — **does NOT reveal correct/incorrect or explanation until submitted!**
     - **Sticky/Bottom Submit Bar:**
       - Shows `answered / total answered` + primary **`Submit test`** button (enabled when `allAnswered`, or clicking while incomplete scrolls smoothly to the first unanswered question and shows a polite inline helper message).
       - Submitting calls `POST /api/studio/quizzes/{id}/attempts` and transitions to `QuizResultsSummary`.
4. **Shared Results Summary (`QuizResultsSummary.tsx`):**
   - **Score Hero Card:**
     - Crisp SVG circular progress ring (`96×96`, animated stroke-dashoffset respecting `prefers-reduced-motion`, Forest Ink `>= 80%`, Cobalt Ink `50–79%`, Warning `< 50%`) showing `%` centered in `font-mono`.
     - Headline (`Great job!`, `Solid progress`, or `Keep practicing`) + tabular score (`8 / 10 correct`) + breakdown pills (`Correct` / `Missed`).
     - Action buttons:
       - **`Retry missed (M)`** (shown when `missedCount > 0`; starts a focused Learn drill on only the missed questions).
       - **`Retake full quiz`** (resets current mode).
       - **`Switch to Test` / `Switch to Learn`**.
   - **Answer Review List:**
     - Filter pills (`All (N)` | `Missed only (M)`).
     - Displays each question with user's choice vs correct answer, explanation, and `View source` button opening `CitationPreviewModal`.
   - **Previous Attempts History:** Compact tabular card of `quiz.attempts` (timestamp + `score / total (%)`).

---

## 5. Responsive, Accessibility & Verification Requirements

1. **Mobile (`375×812`):**
   - Zero horizontal page overflow (`scrollWidth <= innerWidth`) across Study Guide, Flashcard Deck, Daily Review, and Quiz (both Learn & Test).
   - Study Guide formatting toolbar scrolls horizontally inside its own container without pushing page width; Outline & Sources open cleanly as slide-over sheets.
   - Flashcard 3D card scales cleanly (`min-h-[280px]` on mobile), transport controls & SM-2 rating grid fit within `375px` with `>= 44px` tap targets.
   - Quiz options stack 1-column on `<640px` (`grid-cols-1 sm:grid-cols-2`), Results Summary ring & buttons stack cleanly.
   - All `<input>` / `<textarea>` keep `16px` font size on `<768px` (iOS Safari anti-zoom rule).
2. **Accessibility:**
   - Valid semantic HTML (zero nested `<button>` elements anywhere, especially on the 3D flip card).
   - Every icon-only button has explicit `aria-label` and `title`.
   - All keyboard shortcuts guard against `[role="dialog"]`, `input`, `textarea`, `select`, `[contenteditable="true"]`.
   - Full `prefers-reduced-motion: reduce` support for 3D flip and score ring animations.
3. **Verification Gates (after implementation):**
   - `npm --prefix frontend run lint` (0 errors)
   - `npm --prefix frontend run build` (clean Next.js 16 + TypeScript + PWA build)
   - Unit/round-trip verification for `sm2-preview.ts` and TipTap Markdown/KaTeX/SafeCropImage serialization
   - Updated Playwright E2E (`frontend/e2e/ui-layout.spec.ts`) covering Focus Canvas, Google Docs Study Guide (Outline, toolbar, inline title, WYSIWYG edit + PATCH save, Sources drawer), Quizlet Flashcards (3D flip, SM-2 intervals, Practice transport, Cards in this set list), and Quizlet Quiz (Learn 1-by-1 + 2×2 + keyboard `1-4`/`Enter` + Results Summary + Retry missed + Test mode without answer spoiling)
   - Desktop (`1280×800`) and Mobile (`375×812`) screenshot inspection via `read_file` verifying visual craft and zero regressions.

---

## 6. Left to the Builder

- Exact TipTap v3 extension wiring details (e.g., choosing between custom ProseMirror math nodes vs `@tiptap/extension-mathematics` based on exact `@tiptap/markdown` round-trip compatibility in React 19 / Next.js 16, provided `$...$`/`$$...$$` round-trip losslessly and pass tests).
- Exact Tailwind spacing/utility classes and Lucide icon picks within `DESIGN.md` tokens (`1.75px` stroke, `8px/12px/16px` radii).
- Modular sub-component file organization under `frontend/components/studio/`.
