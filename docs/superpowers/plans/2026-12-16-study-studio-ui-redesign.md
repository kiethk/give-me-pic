# Study Studio UI/UX Redesign (Google Docs & Quizlet) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: Per `AGENTS.md`, NEVER run `git commit` or `git push` automatically; leave all changes uncommitted for explicit user confirmation.

**Goal:** Redesign Study Studio's 3 detail experiences so **Study Guide** feels like Google Docs (TipTap v3 WYSIWYG on an `816px` paper sheet + full-width formatting bar + Document Outline + Sources drawer), **Flashcards** feel like Quizlet (3D `rotateX` flip stage + SM-2 interval previews + Practice transport + "Cards in this set" list), and **Quizzes** feel like Quizlet (`Learn` 1-by-1 2×2 mode + `Test` exam mode + Results Summary), all hosted inside a full-viewport **Focus Canvas** shell.

**Architecture:** Frontend-only redesign under `frontend/` with zero backend API or Flyway schema changes. `dashboard/layout.tsx` enables Focus Canvas mode on detail routes (`/dashboard/studio/{guides,decks,quizzes,review}/*`) while leaving `/dashboard/studio` hub unchanged. Study Guide lazy-loads TipTap v3 via `next/dynamic(..., { ssr: false })` only when `status === "ready"`, isolates the full-width toolbar with `useEditorState`, sanitizes load/paste/save Markdown to match `StudioService.java` validation, and preserves multi-page `@media print` printing. Flashcards use pure CSS 3D Grid-stacked flip cards (zero nested interactive elements) and an indexed finite-pass state machine for Practice mode; Quizzes split cleanly into `QuizLearnPlayer`, `QuizTestPlayer`, and `QuizResultsSummary`.

**Tech Stack:** Next.js 16.3 (App Router, Webpack), React 19, TypeScript 5, Tailwind CSS v4, TipTap v3 (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/markdown`, `@tiptap/extension-table`, `@tiptap/extension-link`), KaTeX 0.18, DOMPurify 3.5 (already installed), Lucide React, Node 24 native test runner (`node --test`), Playwright E2E.

**Spec:** `docs/superpowers/specs/2026-12-16-study-studio-ui-redesign-design.md`

## Global Constraints

- **Zero backend changes:** Reuse existing `/api/studio/**` endpoints and DTOs in `frontend/lib/api-client.ts` untouched.
- **Give Me Pic visual identity (`DESIGN.md`):** Use semantic CSS tokens (`--color-canvas`, `--color-surface`, `--color-surface-subtle`, `--color-border`, `--color-ink`, `--color-primary` `#0050cb`, semantic `success`/`warning`/`danger`). Follow Flat-By-Default (tonal contrast + `1px` hairline borders on stationary cards/sheets; shadows strictly on floating overlays). Never copy Quizlet purple; never add decorative colored dots or rainbow subject stripes (`.trail/learnings/2026-12-14-avoid-decorative-colored-dots-and-rainbow-kiethk.md`).
- **Strict image, HTML, link & KaTeX security:**
  - Study Guide accepts ONLY `/api/media/{uuid}/blocks/{uuid}/crop` (`SAFE_CROP_IMAGE_REGEX`, allowing optional Markdown `"title"` suffix matching `StudioService.java:496-499`); strips reference-style images (`![alt][ref]`), `<img|script|iframe|object|embed|svg>` tags, and `javascript:` URIs before TipTap load, on paste (`DOMPurify`), and before `PATCH`.
  - Disable TipTap `StarterKit` `underline` (avoids raw `<u>` HTML) and harden `Link` (`openOnClick: false`, `autolink: false`, allowlist `http:`/`https:`/`mailto:`); override MarkedJS `html` tokenizer so raw HTML renders as plain text, never parsed into DOM.
  - Every `katex.renderToString` passes `{ throwOnError: false, trust: false, maxSize: 10, maxExpand: 1000, displayMode }`.
  - Flashcards and Quizzes block all `<img>` (`img: () => null`) and neutralize `<a>` inside interactive card/option surfaces.
- **Accessibility & Mobile PWA:** Zero nested interactive elements (`<button>` / `<a>`), `>= 44px` mobile tap targets (`min-h-[44px] sm:min-h-0` on primary mobile header/action buttons), `16px` minimum input font size below `768px`, `prefers-reduced-motion: reduce` support, single `<h1>` per screen, and zero horizontal overflow (`scrollWidth <= clientWidth`) at `375×812`.
- **No auto-commit (`AGENTS.md`):** Leave all edits uncommitted in working tree until the user confirms.

## Review Focus

1. **Untrusted/external images & raw HTML in Study Guide:** Loading or pasting `![x](https://evil.example/a.png)`, `![x][ref]`, `<img src="https://evil.example/a.png">`, `<script>`, or `javascript:` must never emit an external HTTP request and must be stripped before TipTap load, on paste (`DOMPurify`), and before `PATCH /api/studio/guides/{id}`. (Pinned in Task 2 unit tests & Task 5 Playwright `page.on('request')` assertion.)
2. **KaTeX math round-trip, currency false positives & malformed LaTeX:** Inline `$...$` and block `$$...$$` must round-trip losslessly without misparsing currency (`$50-$100`) or breaking on escaped `\$`, and malformed LaTeX (`\invalid{`) or layout DoS (`\rule{9999em}{9999em}`) must degrade safely with `trust: false, maxSize: 10, maxExpand: 1000`. (Pinned in Task 2 unit tests.)
3. **Study Guide auto-save concurrency, SPA navigation & blank/disallowed title guard:** Rapid edits across title and body while a `PATCH` is in flight must serialize requests and flush the latest snapshot without overwriting newer edits; clearing title mid-typing falls back to last valid title in auto-save and reverts on blur; clicking `← Study Studio` flushes pending edits before navigating; `Delete` cancels pending timers and disables while saving; `generating -> ready` hydrates cleanly via `${guide.id}-${guide.status}` key. (Pinned in Task 3 & Task 5 Playwright tests.)
4. **3D Flashcard backface isolation, modal keyboard guard & Practice `←` re-grading:** Hidden 3D face must carry `aria-hidden`, `tabIndex={-1}`, and `pointer-events-none`; `View source` sits outside `.studio-flip-scene` (zero WebKit Z-clipping); Fullscreen uses `z-40` (below `CitationPreviewModal` `z-50`); any open `[role="dialog"]` blocks card shortcuts while `Escape` still closes the shortcuts popover; stepping back with `←` and changing `Still learning` -> `Know` never double-counts. (Pinned in Task 4 & Task 5 Playwright tests.)
5. **Quiz `Test` non-spoiling, `Enter` focus guard, duplicate submit prevention & `Retry missed` drill isolation:** `Test` mode highlights selections in Cobalt Wash without revealing right/wrong or explanations before submit; `Enter`/`Space` ignore focused `button, a` and open dialogs; `isSubmitting` prevents double `POST /attempts`; `Retry missed` clears `attempt` (`isDrillRound = true`) and never calls `POST /attempts`. (Pinned in Task 5 Playwright tests.)

---

## File Structure

- **Create:**
  - `frontend/lib/sm2-preview.ts` — Pure SM-2 next-interval preview (`previewSm2Interval`) and sub-day relative due formatter (`formatNextReviewBadge`) matching `FlashcardReviewService.applySm2`.
  - `frontend/lib/sm2-preview.test.ts` — Node 24 unit tests for SM-2 interval previews & relative badge formatting.
  - `frontend/components/studio/guide-markdown.ts` — Pure Markdown/security/math helpers: `SAFE_CROP_IMAGE_REGEX`, `isSafeCropImageUrl`, `sanitizeGuideMarkdown`, `sanitizeGuideTitle`, `renderSafeKatex`, `isCurrencyLikeDollarSpan`, `slugifyHeading`, `OutlineHeading`.
  - `frontend/components/studio/guide-markdown.test.ts` — Node 24 unit tests for crop URL security (including optional `"title"`), reference images, dangerous HTML/URI stripping, currency vs math detection, malformed LaTeX resilience, and Vietnamese heading slugs.
  - `frontend/components/studio/tiptap-extensions.ts` — Custom TipTap v3 extensions: `SafeCropImage` (`inline: true`, `markdownTokenName: "image"`, safe `parseHTML`/`renderHTML`), `InlineMath` & `BlockMath` (KaTeX rendering with `trust: false, maxSize: 10, maxExpand: 1000` + click-to-edit LaTeX popover + Markdown hooks).
  - `frontend/components/studio/StudyGuideDocsEditor.tsx` — Client-only TipTap v3 workspace (loaded via `next/dynamic(..., { ssr: false })`) containing full-width `useEditorState`-isolated Formatting Toolbar ABOVE the 3-region workspace (Left Outline slot + Center Paper Sheet + Right Sources slot) + scroll-spy active heading tracking.
  - `frontend/components/studio/QuizResultsSummary.tsx` — Shared Quizlet Results Summary (SVG score ring, local fallback score when `attempt === null`, `Retry missed`, filterable Answer Review, Previous Attempts).
  - `frontend/components/studio/QuizLearnPlayer.tsx` — Quizlet Learn 1-question-per-screen player (2×2 options, `1–4`/`Enter` with button/dialog guards, `isSubmitting` guard, instant feedback + citation).
  - `frontend/components/studio/QuizTestPlayer.tsx` — Quizlet Test exam simulator (left sticky question navigator, `scroll-mt-20`, 2×2 options, non-spoiling selection, scroll-to-unanswered, `Submit test`).
- **Modify:**
  - `frontend/tsconfig.json` — Enable `"allowImportingTsExtensions": true` (already `noEmit: true`, `moduleResolution: "bundler"`) so `next build` strictly type-checks `.test.ts` files while Node 24 `node --test` executes them directly.
  - `frontend/package.json` — Add TipTap v3 packages (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/markdown`, `@tiptap/extension-table`, `@tiptap/extension-link`).
  - `frontend/app/dashboard/layout.tsx` — Add `isStudioFocusRoute` Focus Canvas mode.
  - `frontend/app/globals.css` — Add CSS Grid 3D flip classes, `prefers-reduced-motion` fallback, TipTap ProseMirror paper & `.tableWrapper` horizontal-scroll styles, and complete `@media print` overrides for `.docs-workspace`, `.docs-scroll-canvas`, and `.docs-paper-sheet`.
  - `frontend/app/dashboard/studio/guides/[id]/page.tsx` — Rebuild as Google Docs Focus workspace (responsive Docs header, inline title, serialized auto-save queue + SPA Back flush, window-level `Ctrl+S`, `next/dynamic` `StudyGuideDocsEditor`, Outline & Sources drawers).
  - `frontend/components/studio/FlashcardSessionPlayer.tsx` — Rebuild as Quizlet 3D flip stage + SM-2 interval dock + finite-pass Practice transport + `z-40` Fullscreen overlay.
  - `frontend/app/dashboard/studio/decks/[id]/page.tsx` — Rebuild with Focus Topbar, flush `3px` progress bar, and Quizlet "Cards in this set" list with full-deck jump index.
  - `frontend/app/dashboard/studio/review/page.tsx` — Update to Focus Topbar + keyed `FlashcardSessionPlayer` + empty-state progress safety.
  - `frontend/app/dashboard/studio/quizzes/[id]/page.tsx` — Rebuild with Focus Topbar (`Learn` | `Test` toggle + mid-attempt confirm guard + `Retry missed` drill state) orchestrating `QuizLearnPlayer`, `QuizTestPlayer`, and `QuizResultsSummary`.
  - `frontend/e2e/ui-layout.spec.ts` — Update and expand Studio E2E assertions for desktop `1280×800` and mobile `375×812`.

---

### Task 1: Focus Canvas Shell, `tsconfig` Test Setup, 3D Flip / Print CSS & SM-2 Helper

**Files:**
- Modify: `frontend/tsconfig.json:1-24`
- Create: `frontend/lib/sm2-preview.ts`
- Test: `frontend/lib/sm2-preview.test.ts`
- Modify: `frontend/app/dashboard/layout.tsx:184-205,445-675`
- Modify: `frontend/app/globals.css:63-89`

**Interfaces:**
- Produces (`frontend/lib/sm2-preview.ts`):
  - `export interface Sm2CardState { repetitions: number; intervalDays: number; easeFactor: number; }`
  - `export function previewSm2Interval(card: Sm2CardState, rating: "again" | "hard" | "good" | "easy"): string`
  - `export function formatNextReviewBadge(nextReviewAtIso: string, nowMs: number): string` (returns `"Due"` when `<= nowMs`, `"In Xm"` when `< 1h`, `"In Xh"` when `< 24h`, `"In Xd"` otherwise)
- Produces (`frontend/app/globals.css`):
  - `.studio-flip-scene`, `.studio-flip-card` (CSS Grid overlap `display: grid`), `.studio-flip-card.is-flipped`, `.studio-flip-face` (`grid-area: 1 / 1`), `.studio-flip-back`
  - `.docs-paper-editor .ProseMirror`, `.docs-paper-editor .tableWrapper` (`overflow-x: auto; max-width: 100%`)
  - `@media print` rules resetting `.docs-workspace`, `.docs-scroll-canvas`, and `.docs-paper-sheet`

- [ ] **Step 1: Enable `"allowImportingTsExtensions": true` in `frontend/tsconfig.json`**

Add `"allowImportingTsExtensions": true` inside `compilerOptions` (`noEmit: true` is already set).

- [ ] **Step 2: Write failing unit tests in `frontend/lib/sm2-preview.test.ts`**

```ts
import test from "node:test";
import assert from "node:assert/strict";
import { formatNextReviewBadge, previewSm2Interval } from "./sm2-preview.ts";

test("SM-2 preview matches backend FlashcardReviewService.applySm2 for new cards (rep=0)", () => {
    const fresh = { repetitions: 0, intervalDays: 0, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(fresh, "again"), "10m");
    assert.equal(previewSm2Interval(fresh, "hard"), "1d");
    assert.equal(previewSm2Interval(fresh, "good"), "1d");
    assert.equal(previewSm2Interval(fresh, "easy"), "4d");
});

test("SM-2 preview matches backend for rep=1 and rep>=2", () => {
    const rep1 = { repetitions: 1, intervalDays: 1, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(rep1, "again"), "10m");
    assert.equal(previewSm2Interval(rep1, "hard"), "6d");
    assert.equal(previewSm2Interval(rep1, "good"), "6d");
    assert.equal(previewSm2Interval(rep1, "easy"), "6d");

    const rep2 = { repetitions: 2, intervalDays: 6, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(rep2, "again"), "10m");
    assert.equal(previewSm2Interval(rep2, "hard"), "12d");
    assert.equal(previewSm2Interval(rep2, "good"), "15d");
    assert.equal(previewSm2Interval(rep2, "easy"), "20d");
});

test("SM-2 preview clamps minimum interval to 1d for low easeFactor", () => {
    const low = { repetitions: 3, intervalDays: 1, easeFactor: 1.3 };
    assert.equal(previewSm2Interval(low, "hard"), "1d");
});

test("formatNextReviewBadge formats due, minutes (Again 10m), hours, and days cleanly", () => {
    const now = Date.parse("2026-12-16T12:00:00Z");
    assert.equal(formatNextReviewBadge("2026-12-16T11:55:00Z", now), "Due");
    assert.equal(formatNextReviewBadge("2026-12-16T12:10:00Z", now), "In 10m");
    assert.equal(formatNextReviewBadge("2026-12-16T15:00:00Z", now), "In 3h");
    assert.equal(formatNextReviewBadge("2026-12-20T12:00:00Z", now), "In 4d");
});
```

- [ ] **Step 3: Run unit test to verify it fails**

Run: `node --test frontend/lib/sm2-preview.test.ts`
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 4: Implement `frontend/lib/sm2-preview.ts`**

Implement `Sm2CardState`, `previewSm2Interval(card, rating)` matching `FlashcardReviewService.applySm2`, and `formatNextReviewBadge(nextReviewAtIso, nowMs)`.

- [ ] **Step 5: Run unit test to verify it passes**

Run: `node --test frontend/lib/sm2-preview.test.ts`
Expected: PASS (4/4 tests).

- [ ] **Step 6: Add Focus Canvas mode to `frontend/app/dashboard/layout.tsx`**

Compute:
```ts
const isStudioFocusRoute =
    pathname.startsWith("/dashboard/studio/guides/") ||
    pathname.startsWith("/dashboard/studio/decks/") ||
    pathname.startsWith("/dashboard/studio/quizzes/") ||
    pathname.startsWith("/dashboard/studio/review");
```
When `isStudioFocusRoute` is `true`:
- Do not render desktop `<aside>`, mobile top `<header>`, or mobile bottom `<nav>`.
- Render `<main className="flex-1 min-h-0 overflow-y-auto bg-canvas">{children}</main>` (on Study Guide, the page fills `h-full` cleanly without double scrollbars — set `overflow-hidden` on `<main>` only for `/dashboard/studio/guides/` or let `guides/[id]` use `h-full min-h-0` cleanly inside `main`). Specifically: `className={`flex-1 min-h-0 bg-canvas ${pathname.startsWith("/dashboard/studio/guides/") ? "overflow-hidden" : "overflow-y-auto"}`}` so Study Guide has **1 single vertical scroll container** (`.docs-scroll-canvas`) and zero double scrollbars!
- Keep `UpgradeProModal` and auth/billing listeners mounted.
- Keep `/dashboard/studio` hub rendering the normal dashboard shell unchanged.

- [ ] **Step 7: Add CSS Grid 3D flip utilities, TipTap paper styles & multi-page print rules to `frontend/app/globals.css`**

Add:
- `.studio-flip-scene { perspective: 1200px; }`
- `.studio-flip-card { display: grid; transform-style: preserve-3d; transition: transform 420ms cubic-bezier(0.22, 1, 0.36, 1); }`
- `.studio-flip-card.is-flipped { transform: rotateX(180deg); }`
- `.studio-flip-face { grid-area: 1 / 1; backface-visibility: hidden; -webkit-backface-visibility: hidden; }`
- `.studio-flip-back { transform: rotateX(180deg); }`
- `@media (prefers-reduced-motion: reduce)` swapping faces via opacity (`150ms`) with `transform: none` so reduced-motion users never see 3D rotation.
- `.docs-paper-editor .ProseMirror` (outline none, `min-height: 420px`, crisp hairline table borders, `tableHeader` `bg-surface-subtle`, blockquote border, `is-editor-empty` placeholder) and `.docs-paper-editor .tableWrapper, .docs-paper-editor pre, .docs-math-block { overflow-x: auto; max-width: 100%; }`.
- `@media print`: add `.docs-workspace, .docs-scroll-canvas, .docs-paper-sheet { height: auto !important; max-height: none !important; overflow: visible !important; display: block !important; }` and `.docs-paper-sheet { max-width: none !important; width: 100% !important; border: 0 !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; }`.

- [ ] **Step 8: Verify lint & build**

Run: `npm --prefix frontend run lint` and `npm --prefix frontend run build`
Expected: Both exit 0 cleanly (confirming `tsconfig.json` compiles `.test.ts` cleanly!).

---

### Task 2: TipTap v3 Study Guide Engine (Security, SafeCropImage, KaTeX Math, Full-Width Toolbar)

**Files:**
- Modify: `frontend/package.json`
- Create: `frontend/components/studio/guide-markdown.ts`
- Test: `frontend/components/studio/guide-markdown.test.ts`
- Create: `frontend/components/studio/tiptap-extensions.ts`
- Create: `frontend/components/studio/StudyGuideDocsEditor.tsx`

**Interfaces:**
- Produces (`frontend/components/studio/guide-markdown.ts`):
  - `export const SAFE_CROP_IMAGE_REGEX: RegExp`
  - `export const MAX_GUIDE_MARKDOWN_LENGTH = 200_000`
  - `export function isSafeCropImageUrl(src: unknown): src is string`
  - `export function isDangerousGuideText(text: string): boolean` (matches `StudioService.java` `DANGEROUS_HTML_OR_URI_PATTERN`)
  - `export function sanitizeGuideMarkdown(markdown: string): string` (strips untrusted inline images while preserving optional `"title"` on valid `/crop` URLs, strips reference-style images `![alt][ref]`, strips `<img|script|iframe|object|embed|svg>` tags, strips `javascript:` URIs)
  - `export function isCurrencyLikeDollarSpan(inner: string): boolean`
  - `export function renderSafeKatex(latex: string, displayMode: boolean): string` (uses `katex.renderToString` with `{ throwOnError: false, trust: false, maxSize: 10, maxExpand: 1000, displayMode }`)
  - `export interface OutlineHeading { id: string; level: 1 | 2 | 3; text: string; pos: number; }`
  - `export function slugifyHeading(text: string, index: number): string`
- Produces (`frontend/components/studio/StudyGuideDocsEditor.tsx`):
  - `export interface StudyGuideDocsEditorProps { initialMarkdown: string; readOnly?: boolean; paperWidth: "standard" | "wide"; onTogglePaperWidth: () => void; outlineOpen: boolean; onToggleOutline: () => void; isDirty: boolean; isSaving: boolean; onMarkdownChange: (markdown: string) => void; onRequestSave: () => void; paperHeader: React.ReactNode; citations: ChatCitation[]; sourcesOpen: boolean; onCloseSources: () => void; onPreviewCitation: (citation: ChatCitation) => void; }`
  - `export function StudyGuideDocsEditor(props: StudyGuideDocsEditorProps)` (owns TipTap editor + full-width `useEditorState` Formatting Toolbar + 3-region workspace with Outline rail/drawer, Center Paper Sheet, and Sources rail/drawer so the Formatting Toolbar ALWAYS spans 100% width above the 3 columns!)

- [ ] **Step 1: Install TipTap v3 packages in `frontend/`**

Run:
```powershell
npm --prefix frontend install @tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/markdown @tiptap/extension-table @tiptap/extension-link
```
Verify `@tiptap/react` v3 installed cleanly and check named exports of `@tiptap/extension-table` (`Table`, `TableRow`, `TableCell`, `TableHeader`) and `@tiptap/extensions` (`Placeholder`, bundled by StarterKit or install `@tiptap/extensions` if not hoisted).

- [ ] **Step 2: Write failing unit tests in `frontend/components/studio/guide-markdown.test.ts`**

```ts
import test from "node:test";
import assert from "node:assert/strict";
import {
    isCurrencyLikeDollarSpan,
    isDangerousGuideText,
    isSafeCropImageUrl,
    renderSafeKatex,
    sanitizeGuideMarkdown,
    slugifyHeading,
} from "./guide-markdown.ts";

const VALID_CROP =
    "/api/media/11111111-1111-1111-1111-111111111111/blocks/22222222-2222-2222-2222-222222222222/crop";

test("isSafeCropImageUrl accepts only strict internal /crop URLs", () => {
    assert.equal(isSafeCropImageUrl(VALID_CROP), true);
    assert.equal(isSafeCropImageUrl("https://evil.example/img.png"), false);
    assert.equal(isSafeCropImageUrl("/api/media/bad/blocks/123/crop"), false);
    assert.equal(isSafeCropImageUrl(`${VALID_CROP}?x=1`), false);
    assert.equal(isSafeCropImageUrl("javascript:alert(1)"), false);
});

test("sanitizeGuideMarkdown matches StudioService.java validation while keeping crop images & KaTeX", () => {
    const input = [
        "## Product Rule",
        "",
        "Formula: $(fg)' = f'g + fg'$ and block:",
        "",
        "$$",
        "(f \\circ g)'(x) = f'(g(x)) \\cdot g'(x)",
        "$$",
        "",
        `![Diagram](${VALID_CROP} "Figure 1")`,
        "![Tracker](https://evil.example/track(1).png)",
        "![RefImg][ref1]",
        '<img src="https://evil.example/x.png" />',
        "<script>alert(1)</script><svg onload=alert(1)></svg>",
        "[click](javascript:alert(1))",
    ].join("\n");

    const output = sanitizeGuideMarkdown(input);
    assert.match(output, new RegExp(VALID_CROP.replace(/\//g, "\\/")));
    assert.match(output, /\$\(fg\)' = f'g \+ fg'\$/);
    assert.match(output, /\(f \\circ g\)'\(x\)/);
    assert.doesNotMatch(output, /evil\.example/);
    assert.doesNotMatch(output, /\[ref1\]/);
    assert.doesNotMatch(output, /<img|<script|<svg|javascript:/i);
    assert.equal(isDangerousGuideText(output), false);
});

test("isCurrencyLikeDollarSpan rejects currency pairs while allowing real math", () => {
    assert.equal(isCurrencyLikeDollarSpan("50-"), true);
    assert.equal(isCurrencyLikeDollarSpan("50 / "), true);
    assert.equal(isCurrencyLikeDollarSpan("x^2 + 1"), false);
    assert.equal(isCurrencyLikeDollarSpan("2n"), false);
});

test("renderSafeKatex renders valid math, degrades malformed LaTeX, and blocks unsafe commands", () => {
    const ok = renderSafeKatex("f'(x) = 2x", false);
    assert.match(ok, /katex/);
    const malformed = renderSafeKatex("\\invalidcommand{", false);
    assert.equal(typeof malformed, "string");
    assert.ok(malformed.length > 0);
    const untrusted = renderSafeKatex("\\href{javascript:alert(1)}{click}", false);
    assert.doesNotMatch(untrusted, /javascript:/i);
});

test("slugifyHeading handles Vietnamese diacritics and blank fallback", () => {
    assert.equal(slugifyHeading("Đạo hàm & Tích phân", 0), "dao-ham-tich-phan-0");
    assert.equal(slugifyHeading("   ", 2), "section-2");
});
```

- [ ] **Step 3: Run unit test to verify it fails**

Run: `node --test frontend/components/studio/guide-markdown.test.ts`
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 4: Implement `frontend/components/studio/guide-markdown.ts`**

Implement all exported helpers:
- `SAFE_CROP_IMAGE_REGEX = /^\/api\/media\/[0-9a-fA-F-]{36}\/blocks\/[0-9a-fA-F-]{36}\/crop$/`
- `DANGEROUS_HTML_OR_URI_REGEX = /(<\s*(img|script|iframe|object|embed|svg)\b|javascript\s*:)/i`
- `sanitizeGuideMarkdown(markdown)` removes:
  1. Reference-style images `![alt][ref]`
  2. Inline Markdown images `![alt](...)` (handling balanced parens in URLs and extracting `urlPart` before optional `"title"` suffix) whenever `!isSafeCropImageUrl(urlPart)`
  3. Disallowed HTML tags (`<script>...</script>`, `<svg>...</svg>`, `<iframe>...</iframe>`, `<object>...</object>`, `<embed...>`, `<img...>`) and `javascript:` URI schemes
- `renderSafeKatex(latex, displayMode)` calls `katex.renderToString(latex, { throwOnError: false, trust: false, maxSize: 10, maxExpand: 1000, displayMode })`.

- [ ] **Step 5: Run unit test to verify it passes**

Run: `node --test frontend/components/studio/guide-markdown.test.ts`
Expected: PASS (5/5 tests).

- [ ] **Step 6: Implement custom TipTap v3 extensions in `frontend/components/studio/tiptap-extensions.ts`**

Create three TipTap v3 extensions with `@tiptap/markdown` hooks:
1. **`SafeCropImage` (`inline: true, group: "inline", atom: true, markdownTokenName: "image"`):**
   - `parseHTML`: matches `img[src]`, returning `false` unless `isSafeCropImageUrl(el.getAttribute("src"))`.
   - `renderHTML`: only renders `["img", { src, alt }]` when `isSafeCropImageUrl(src)`, else `["span", { "data-unsafe-figure": "true" }, "Figure unavailable"]`.
   - `parseMarkdown`: parses MarkedJS inline `image` token (`token.href`, `token.text`); if `!isSafeCropImageUrl(token.href)`, drops/replaces with safe placeholder attrs without emitting external `<img>`.
   - `renderMarkdown`: outputs `![${alt}](${src})` when `isSafeCropImageUrl(src)`, else `""`.
   - React `NodeViewWrapper as="span"`: renders centered crisp figure block (`my-4 block overflow-hidden rounded-xl border border-border bg-surface p-2`) with `<img src={src} alt={alt || "Study guide figure"} onError={() => setFailed(true)} className="mx-auto max-h-96 w-auto rounded-lg object-contain" />` (never fetches non-matching URLs).
2. **`InlineMath` (`inline: true, group: "inline", atom: true`):**
   - `markdownTokenizer`: `start` skips `$$` and escaped `\$`; matches single-line `$...$` where opening `$` is not followed by space, closing `$` is not preceded by space, and `!isCurrencyLikeDollarSpan(inner)`.
   - `renderMarkdown`: outputs `$${latex}$`.
   - React `NodeViewWrapper as="span"`: renders `renderSafeKatex(latex, false)`; clicking opens a compact inline popover `<input>` to edit LaTeX with live KaTeX preview (`Enter` commits, `Escape` cancels).
3. **`BlockMath` (`group: "block", atom: true`):**
   - `markdownTokenizer` (`level: "block"`): matches `$$\n...\n$$` or standalone `$$...$$`.
   - `renderMarkdown`: outputs `\n$$\n${latex}\n$$\n`.
   - React `NodeViewWrapper` (`.docs-math-block`): renders `renderSafeKatex(latex, true)`; clicking opens an inline `<textarea>` editor with live preview (`Ctrl+Enter` / `Done` commits, `Escape` cancels).

- [ ] **Step 7: Implement `frontend/components/studio/StudyGuideDocsEditor.tsx`**

Include `import "katex/dist/katex.min.css";` at the top of the file!
Configure TipTap v3 safely:
- `StarterKit.configure({ underline: false, link: false })`
- `Link.configure({ openOnClick: false, autolink: false, HTMLAttributes: { rel: "noopener noreferrer nofollow" }, isAllowedUri: (url) => /^(https?:|mailto:)/i.test(url) })`
- `Table.configure({ resizable: false })`, `TableRow`, `TableHeader`, `TableCell` (named imports from `@tiptap/extension-table`)
- `Placeholder.configure({ placeholder: "Start writing your study guide…" })`
- `SafeCropImage`, `InlineMath`, `BlockMath`
- `Markdown` configured with custom `marked` instance whose `tokenizer.html()` returns `undefined` (or renders raw HTML tokens as literal text, never DOM-parsed HTML!) and `gfm: true`.
- `useEditor({ immediatelyRender: false, editable: !readOnly, content: sanitizeGuideMarkdown(initialMarkdown), contentType: "markdown", editorProps: { transformPastedHTML: (html) => DOMPurify.sanitize(html, { FORBID_TAGS: ["img", "script", "iframe", "object", "embed", "svg", "style"], ALLOWED_URI_REGEXP: /^(https?:|mailto:)/i }), handleDrop: (_view, event) => { if (event.dataTransfer?.files?.length) return true; return false; } } })`.
- **Full-Width Sticky Formatting Toolbar (`DocsFormattingToolbar`, isolated with `useEditorState`):**
  - Spans 100% width ABOVE the 3-region workspace (`no-print`, `overflow-x-auto flex-nowrap`).
  - Controls: Outline toggle (`ListTree`), Undo, Redo | Style dropdown (`Normal`, `Heading 1`, `Heading 2`, `Heading 3`) | Bold, Italic, Strike, Inline Code | Bullet List, Ordered List, Blockquote, Code Block, Horizontal Rule, Insert Table (`3×3`) | Insert Math popover (Inline `$...$` or Block `$$...$$`) | Right-side (`md:`+): Paper Width toggle (`Standard 816px` / `Wide 1024px`) + `Save` button (`Ctrl+S`, enabled when `isDirty && !isSaving`).
- **3-Region Workspace (`docs-workspace flex-1 min-h-0 flex overflow-hidden`):**
  - **Left Document Outline (`no-print`):**
    - Extracts `OutlineHeading[]` from `H1`/`H2`/`H3` nodes (reading `InlineMath` children's `attrs.latex` so math headings never turn blank!).
    - Desktop `lg:`+: collapsible `w-[228px]` rail (visible by default on `lg:` via `outlineOpen`; `<lg` slide-over drawer overlay).
    - Clicking a heading scrolls via `editor.view.nodeDOM(pos)` (`if (dom instanceof HTMLElement) dom.scrollIntoView({ behavior: "smooth", block: "start" })`, headings styled with `scroll-mt-6`).
    - Scroll-spy on `.docs-scroll-canvas` highlights the active heading nearest viewport top.
  - **Center Paper Sheet (`.docs-scroll-canvas flex-1 min-w-0 overflow-y-auto px-3 py-5 sm:px-6 md:py-8`):**
    - `.docs-paper-sheet mx-auto w-full bg-surface border border-border rounded-sm sm:rounded-md px-5 py-7 sm:px-12 sm:py-12 min-h-[calc(100%-16px)]` (`max-w-[816px]` standard / `max-w-[1024px]` wide; flat hairline border per `DESIGN.md`).
    - Renders `{paperHeader}` above `<EditorContent editor={editor} className="docs-paper-editor prose prose-sm sm:prose-base max-w-none text-ink leading-relaxed prose-headings:font-semibold prose-headings:tracking-tight prose-headings:text-ink prose-headings:scroll-mt-6 prose-strong:text-ink prose-code:text-ink prose-a:text-primary prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink" />`.
  - **Right Sources Drawer (`no-print`):**
    - Desktop `xl:`+ collapsible `w-[280px]` rail / `<xl` slide-over drawer listing `citations` with `FileText`/`Presentation`/`ImageIcon` and click -> `onPreviewCitation(citation)`.

- [ ] **Step 8: Verify unit tests, lint & build**

Run:
- `node --test frontend/components/studio/guide-markdown.test.ts`
- `npm --prefix frontend run lint`
- `npm --prefix frontend run build`
Expected: All exit 0 cleanly.

---

### Task 3: Google Docs Study Guide Page (`guides/[id]/page.tsx`)

**Files:**
- Modify: `frontend/app/dashboard/studio/guides/[id]/page.tsx`

**Interfaces:**
- Consumes: `StudyGuideDocsEditor` (loaded via `next/dynamic(() => import("@/components/studio/StudyGuideDocsEditor").then((m) => m.StudyGuideDocsEditor), { ssr: false })`), `sanitizeGuideMarkdown`, `isDangerousGuideText`, `MAX_GUIDE_MARKDOWN_LENGTH` (Task 2), `getStudyGuide`, `updateStudyGuide`, `deleteStudyGuide`, `CitationPreviewModal`.

- [ ] **Step 1: Rebuild `frontend/app/dashboard/studio/guides/[id]/page.tsx` as a Google Docs Focus workspace**

Implement inside `<div className="h-full min-h-0 flex flex-col bg-canvas">`:
1. **Responsive Sticky Docs Header (`no-print`, `bg-surface border-b border-border`):**
   - **Desktop (`sm:`+):** Single `h-14` row: Left (`← Study Studio` button, `FileText` icon, inline-editable title `<input aria-label="Study guide title" maxLength={255}>`, save status pill `Saved` / `Saving…` / `Unsaved` / `Save failed · Retry`); Right (`Sources (N)` toggle, `Export .md`, `Print / PDF`, single `Delete` button).
   - **Mobile (`<sm`, `375px`):** Clean 2-row header with zero horizontal overflow:
     - Row 1 (`flex items-center justify-between gap-2 px-3 py-1.5`): `← Study Studio` (`min-h-[44px]`) on left + single `Delete` button (`min-h-[44px]`) aligned on the same Row 1 (`Math.abs(deleteBox.y - backBox.y) <= 12`).
     - Row 2 (`flex items-center gap-2 px-3 pb-2`): full-width `16px` inline title `<input>` + compact `Sources (N)` / `Export` / `Print` icon/label buttons + save status dot/text (`Saved`/`Saving…`).
   - Use ONE single `Delete` button and ONE single `Study guide title` `<input>` via responsive `order`/flex layout (never duplicate interactive elements in DOM!).
2. **Serialized Auto-Save Queue (`1200ms` debounce) + SPA Back Flush + Window `Ctrl+S`:**
   - Maintain `latestDraftRef` (`{ title, contentMarkdown }`), `lastValidTitleRef`, `inFlightRef`, `needsFlushRef`, `debounceTimerRef`, and `saveState: "saved" | "unsaved" | "saving" | "error"`.
   - Reset all refs/timers whenever `guideId` changes.
   - When auto-save fires: sanitize markdown with `sanitizeGuideMarkdown`, check length `<= MAX_GUIDE_MARKDOWN_LENGTH`, and if trimmed `title` is empty or fails `isDangerousGuideText(title)`, substitute `lastValidTitleRef.current` (so mid-edit clearing never fires `400`).
   - On title `<input>` blur: if trimmed empty or disallowed, revert input to `lastValidTitleRef.current` with inline error; otherwise update `lastValidTitleRef` and flush if dirty.
   - `← Study Studio` uses a `<button type="button" onClick={handleBackToStudio}>` (or `Link` with `onClick` preventDefault when dirty) that cancels debounce, awaits `flushSave()` if dirty, and calls `router.push("/dashboard/studio")`! (Keep accessible role/label matching `Study Studio` — specifically keep `<Link href="/dashboard/studio" onClick={handleBackClick}>` so `getByRole('link', { name: /Study Studio/i })` continues to work cleanly while intercepting dirty clicks!)
   - Register `window` `keydown` listener for `(e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s"` to flush save regardless of focus location.
   - Register `beforeunload` warning when `saveState === "unsaved" || saveState === "saving" || saveState === "error"`.
   - `handleDelete` is disabled when `guide.status === "generating" || isDeleting || saveState === "saving"`, cancels pending debounce timer first, and prevents any subsequent `PATCH`.
   - `handleExportMarkdown` exports from `latestDraftRef.current` (live unsaved edits included!).
3. **Mount `StudyGuideDocsEditor` ONLY when `guide.status === "ready"`:**
   - Key by `${guide.id}-${guide.status}` so `generating -> ready` transition mounts cleanly with real `guide.contentMarkdown` without marking dirty.
   - Pass `paperHeader`: `<div className="border-b border-border pb-4 mb-6"><h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink break-words">{title || lastValidTitleRef.current}</h1></div>` (outside `<header>` so `@media print` prints it cleanly!).
   - Keep `generating` (2s poll) and `failed` states cleanly centered inside the Focus Canvas with a single `<h1>`.

- [ ] **Step 2: Verify lint & build**

Run: `npm --prefix frontend run lint` and `npm --prefix frontend run build`
Expected: Exit 0 with 0 errors.

---

### Task 4: Quizlet Flashcards 3D Stage, Transport Bar & "Cards in this set"

**Files:**
- Modify: `frontend/components/studio/FlashcardSessionPlayer.tsx`
- Modify: `frontend/app/dashboard/studio/decks/[id]/page.tsx`
- Modify: `frontend/app/dashboard/studio/review/page.tsx`

**Interfaces:**
- Consumes: `previewSm2Interval`, `formatNextReviewBadge` (`frontend/lib/sm2-preview.ts` from Task 1), `.studio-flip-*` CSS (`frontend/app/globals.css` from Task 1).
- Produces (`FlashcardSessionPlayerProps`):
  - `title: string`
  - `backHref: string`
  - `cards: FlashcardItem[]`
  - `mode: "due" | "practice"`
  - `initialIndex?: number`
  - `onProgressChange?: (info: { current: number; total: number; percent: number }) => void`
  - `onCardReviewed?: (updatedCard: FlashcardItem, rating: FlashcardRating) => void`
  - `onSwitchToPractice?: () => void`

- [ ] **Step 1: Rebuild `frontend/components/studio/FlashcardSessionPlayer.tsx` as a Quizlet 3D Flip Stage**

Implement:
1. **Two Clean State Machines:**
   - **`due` (SM-2) mode:** Strict SM-2 queue (`queue`, `completedCount`, `requeuedIds`). Rating calls `POST /api/studio/flashcards/{id}/review`; `again` re-queues to back; `hard`/`good`/`easy` pops and increments `completedCount`. Renders 4 rating buttons (`Again 1`, `Hard 2`, `Good 3`, `Easy 4`) showing exact predicted next interval from `previewSm2Interval(currentCard, rating)` (`10m`, `1d`, `6d`, `4d`).
   - **`practice` mode (Quizlet Finite Indexed Pass):**
     - `baseCards` (starts as `cards`; narrows to missed subset when clicking `Study missed cards (K)`; `Run again` restarts `baseCards`; `Practice full deck` resets to `cards`), `orderedCards` (`baseCards` or Fisher-Yates shuffled when `isShuffled`), `currentIndex` (`Math.min(initialIndex ?? 0, Math.max(0, orderedCards.length - 1))`), `statuses: Record<string, "learning" | "known">`, `isRoundComplete`.
     - Toggling `Shuffle` resets `currentIndex` to `0` and `isFlipped` to `false` while preserving `statuses` (and toggling `Shuffle` off restores `baseCards` order, NOT full `cards` during a missed-cards drill!).
     - Derived counts `learningCount` / `knownCount` from `statuses` (stepping back `←` and re-grading overwrites cleanly, never double-counts).
     - Live pill counters row above card: `Still learning: N` (amber tint) on left, `Know: M` (success tint) on right.
     - Bottom 3-zone Quizlet transport dock (`min-h-[44px]` buttons on mobile):
       - Left: `Shuffle` toggle (`aria-pressed={isShuffled}`) + `Restart` button.
       - Center: `←` Previous (`disabled={currentIndex === 0}`), `✗ Still learning` (`1`), `✓ Know` (`2`), `→` Next (`disabled={currentIndex >= orderedCards.length - 1}`).
       - Right: `Fullscreen` toggle (`fixed inset-0 z-40 bg-canvas flex flex-col justify-center overflow-y-auto p-4 sm:p-8` — strictly `z-40` below `CitationPreviewModal`'s `z-50`!) + `?` Shortcuts popover.
2. **Accessible CSS Grid 3D Flip Card (Zero Nested Interactive Elements, Zero WebKit Z-Clipping):**
   - Header utility strip directly ABOVE `.studio-flip-scene` (outside 3D transform space, so zero WebKit Z-fighting!): left shows `Prompt` / `Answer` label + `Re-queued` badge; right shows `View source` `<button>` (when `currentCard.citation` exists) + `Reps X · EF Y.YY` mono pill in `due` mode.
   - `.studio-flip-scene` wraps `.studio-flip-card` (`is-flipped` when `isFlipped`) containing two `.studio-flip-face` panels (`min-h-[280px] sm:min-h-[360px]`, flat Pure Sheet `#ffffff`, `border border-border hover:border-border-strong`, `rounded-2xl`, `p-6 sm:p-10`):
     - Each face is a `<div role="button" aria-pressed={isFlipped} tabIndex={isActiveFace ? 0 : -1} aria-hidden={!isActiveFace} onClick={toggleFlip} onKeyDown={...} className={... ${isActiveFace ? "" : "pointer-events-none"}}>` so block `<ReactMarkdown>` children (`p`, `ul`, `pre`, `table`) are 100% valid HTML5, and override `img: () => null` and `a: ({ children }) => <span>{children}</span>`!
3. **Keyboard Shortcuts (Strict Modal & Popover Guards):**
   - Handle `Escape` FIRST: if `document.querySelector('[role="dialog"]')` is open, let modal handle it; else if `showShortcuts` is open, close `showShortcuts`; else if `isFullscreen`, exit fullscreen.
   - Next, return early if `previewCitation !== null || showShortcuts || isSubmitting || isFinished || document.querySelector('[role="dialog"]') !== null`.
   - Ignore when `target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')`.
   - `Space` / `ArrowUp` / `ArrowDown` (skip `Space` if `target.closest('button, a')`): flip card.
   - `1`–`4` (when flipped): `due` -> `again`/`hard`/`good`/`easy`; `practice` -> `1` Still learning, `2` Know.
   - `ArrowLeft` / `ArrowRight` (in `practice` mode): Previous / Next card.
   - When closing `CitationPreviewModal`, blur active element if it is the `View source` trigger so pressing `Space` immediately flips the card instead of re-opening the modal.
4. **Progress Callback Safety:**
   - Guard `onProgressChange` with a ref (`lastProgressRef`) so it only emits when `current`, `total`, or `percent` actually changes; when `cards.length === 0`, emit `{ current: 0, total: 0, percent: 0 }`.
5. **Session Complete Screen:**
   - Shows reviewed stats (`Know` / `Still learning` pills in practice mode), **`Study missed cards (K)`** (when `learningCount > 0`), `Run again`, `Practice all cards` (in `due` mode), and `Back to Study Studio`.

- [ ] **Step 2: Rebuild `frontend/app/dashboard/studio/decks/[id]/page.tsx` with Focus Topbar + "Cards in this set"**

Implement:
- Sticky Focus Topbar (`min-h-[56px]`, `bg-surface border-b border-border`) + flush `3px` Cobalt Ink progress hairline:
  - Left: `← Study Studio` link + deck title (`<h1>` — do NOT duplicate `<h1>` in `generating`/`failed` cards, use `<h2>` there!).
  - Center: `current / total` mono counter + segmented mode toggle (`Study due (N)` | `Practice all`; keep `Study due` enabled if `dueCards.length > 0 || mode === "due"` so rating `Again` doesn't unexpectedly disable the active button).
  - Right: `Delete` button (`disabled` while `generating` or `isDeleting`).
- Centered `FlashcardSessionPlayer` stage (`ref={stageRef}`).
- **"Cards in this set (N)"** list below the stage (`mx-auto max-w-4xl`):
  - Header with count + compact filter (`All` | `Due now`).
  - 2-column Pure Sheet rows on `sm:`+ (`Prompt` | hairline divider | `Answer` + right utility column: `formatNextReviewBadge(card.nextReviewAt, nowMs)` badge (`Due` / `In 10m` / `In 6d`), `View source` icon button, and `Study` button).
  - Clicking `Study` computes `fullIndex = deck.cards.findIndex((c) => c.id === card.id)` (never the filtered list index!), switches to `practice` mode with `initialPracticeIndex = fullIndex`, bumps `sessionSeed`, and scrolls smoothly to `stageRef`.

- [ ] **Step 3: Update `frontend/app/dashboard/studio/review/page.tsx` to Focus Topbar shell**

- Sticky Focus Topbar (`← Study Studio`, `Daily Review` `<h1>`, `SM-2` badge, live `current / total` counter, flush `3px` progress hairline).
- Reset `isLoading = true` when `subjectId` changes, and key `FlashcardSessionPlayer` by `${subjectId ?? "all"}-${loadSeed}` so queue & counts refresh cleanly.

- [ ] **Step 4: Verify lint & build**

Run: `npm --prefix frontend run lint` and `npm --prefix frontend run build`
Expected: Exit 0 with 0 errors.

---

### Task 5: Quizlet Quizzes (`Learn` + `Test` + `ResultsSummary`) & Full E2E + Visual Verification

**Files:**
- Create: `frontend/components/studio/QuizResultsSummary.tsx`
- Create: `frontend/components/studio/QuizLearnPlayer.tsx`
- Create: `frontend/components/studio/QuizTestPlayer.tsx`
- Modify: `frontend/app/dashboard/studio/quizzes/[id]/page.tsx`
- Modify: `frontend/e2e/ui-layout.spec.ts`

**Interfaces:**
- Produces (`QuizResultsSummary.tsx`):
  - `export interface QuizResultsSummaryProps { questions: QuizQuestionItem[]; selectedAnswers: Record<string, number>; attempt: QuizAttemptItem | null; isDrillRound?: boolean; submitError?: string; isSubmitting?: boolean; onRetrySubmit?: () => void; onRetryMissed?: (missedQuestions: QuizQuestionItem[]) => void; onRetakeFull: () => void; activeMode: "learn" | "test"; onSwitchMode: (mode: "learn" | "test") => void; previousAttempts: QuizAttemptItem[]; onPreviewCitation: (citation: ChatCitation) => void; }`
- Produces (`QuizLearnPlayer.tsx`):
  - `export interface QuizLearnPlayerProps { questions: QuizQuestionItem[]; isDrillRound?: boolean; isSubmitting?: boolean; isModalOpen: boolean; onProgressChange: (info: { current: number; total: number; percent: number }) => void; onComplete: (selectedAnswers: Record<string, number>) => void; onPreviewCitation: (citation: ChatCitation) => void; }`
- Produces (`QuizTestPlayer.tsx`):
  - `export interface QuizTestPlayerProps { questions: QuizQuestionItem[]; isSubmitting: boolean; onProgressChange: (info: { current: number; total: number; percent: number }) => void; onSubmit: (selectedAnswers: Record<string, number>) => void; }`

- [ ] **Step 1: Implement `frontend/components/studio/QuizResultsSummary.tsx`**

Build the shared Quizlet Results Summary view:
- Compute `localCorrect = questions.filter((q) => selectedAnswers[q.id] === q.correctOptionIndex).length`; display `displayScore = attempt && !isDrillRound ? attempt.score : localCorrect` so both `isDrillRound` AND failed `POST /attempts` (`attempt === null`) show an accurate score!
- Score hero card: SVG circular progress ring (`96×96`, respecting `prefers-reduced-motion`, stroke color `success` >= 80%, `primary` 50–79%, `warning` < 50%, centered tabular `%`), headline, `displayScore / questions.length`, `Correct` & `Missed` pills, optional `submitError` banner with `Retry saving score` button (`onRetrySubmit`).
- Action buttons: **`Retry missed (M)`** (when `missedQuestions.length > 0`), **`Retake full quiz`**, and **`Switch to Test` / `Switch to Learn`**.
- **Answer Review** list with `All (N)` | `Missed only (M)` filter pills, user choice vs correct choice, Markdown+KaTeX explanation (`img: () => null`), and `View source` button.
- **Previous Attempts** tabular list (`previousAttempts`).

- [ ] **Step 2: Implement `frontend/components/studio/QuizLearnPlayer.tsx`**

Build the Quizlet Learn 1-question-per-screen player:
- Guard `questions.length === 0` with a clean empty Card (no crash).
- Centered card (`max-w-3xl rounded-2xl border border-border bg-surface p-6 sm:p-8`):
  - Top row: `Question X of N` (`font-mono tabular-nums`) + live `Correct: C` / `Missed: M` pills.
  - Prompt: Markdown + KaTeX (`img: () => null`).
  - **2×2 Option Grid (`grid-cols-1 sm:grid-cols-2 gap-3`):** Keycap badge `1`–`4`, Markdown+KaTeX (`img: () => null`, `a: ({ children }) => <span>{children}</span>`), instant green/red semantic styling on selection.
  - **Instant Feedback Dock:** Status line (`Correct!` / `Not quite — review the explanation`), Markdown+KaTeX explanation, `View source` button, and primary **`Continue →`** (or **`Finish & Save Score →`** / **`Finish drill →`** on last question, `disabled={isSubmitting}` + `loading={isSubmitting}`).
  - **Keyboard Shortcuts** (guarded against `isModalOpen`, `isSubmitting`, `document.querySelector('[role="dialog"]') !== null`, `input/textarea/select`, AND `target.closest('button, a')` for BOTH `Space` AND `Enter`!):
    - `1`–`4` (bounds-checked `< currentQuestion.options.length`): choose option when unanswered.
    - `Enter` / `Space`: advance / finish when answered.
  - Guard `onProgressChange` with `lastProgressRef` equality check.

- [ ] **Step 3: Implement `frontend/components/studio/QuizTestPlayer.tsx`**

Build the Quizlet Test exam simulator:
- Guard `questions.length === 0` with a clean empty Card.
- Desktop 2-column grid (`max-w-5xl lg:grid-cols-[200px_1fr] gap-6`):
  - Left sticky **Question Navigator** (`1..N` numbered buttons, Cobalt Wash when answered, clicking scrolls smoothly to `#quiz-q-{idx}`); mobile horizontal scrollable pill strip on `<lg`.
  - Right exam paper: every question card has `id={`quiz-q-${qIdx}`}` and `scroll-mt-20`, `Q{n}` header, prompt (`img: () => null`), and **2×2 option grid** (`A`–`D`, `img: () => null`, `a: ({ children }) => <span>{children}</span>`). Selecting an option highlights it in **Cobalt Wash / Cobalt Ink (`border-primary bg-primary-soft text-primary`)** and stays changeable — **ZERO `Correct`/`Incorrect` badges or explanations shown before submission**.
  - Bottom Submit bar: `answered / total answered` + **`Submit test`** button (`loading={isSubmitting}`, `disabled={isSubmitting}`). If clicked while incomplete, shows inline helper `"N questions remaining"` and scrolls smoothly to the first unanswered `#quiz-q-{idx}`; when `allAnswered`, calls `onSubmit(selectedAnswers)`.
  - Guard `onProgressChange` with `lastProgressRef` equality check.

- [ ] **Step 4: Rebuild `frontend/app/dashboard/studio/quizzes/[id]/page.tsx`**

Implement:
- Sticky Focus Topbar (`min-h-[56px]`, `bg-surface border-b border-border`) + flush `3px` Cobalt Ink progress hairline:
  - Left: `← Study Studio` + quiz title (`<h1>` — use `<h2>` in `generating`/`failed` cards so only 1 `<h1>` exists).
  - Center: segmented toggle **`Learn`** (default) | **`Test`** + `Retry missed` badge when in drill mode + `current / total` counter. Switching mid-attempt (when progress > 0 and not yet on results) asks `confirm("Switch mode and restart this attempt?")`.
  - Right: `Delete` button.
- Orchestrate:
  - Full `Learn` or `Test` completion -> calls `POST /api/studio/quizzes/{id}/attempts`, sets `latestAttempt`, prepends into `quiz.attempts` (deduplicated by `attempt.id`), transitions to `QuizResultsSummary`.
  - `Retry missed` -> sets `drillQuestions = missedQuestions`, `isDrillRound = true`, `latestAttempt = null`, `mode = "learn"`, resets `selectedAnswers` & shows local `QuizResultsSummary` on finish WITHOUT calling `POST /attempts`.
  - `CitationPreviewModal` wired across `QuizLearnPlayer` and `QuizResultsSummary`.

- [ ] **Step 5: Update Playwright E2E in `frontend/e2e/ui-layout.spec.ts`**

Update the Study Studio desktop (`1280×800`) and mobile (`375×812`) tests to verify:
1. **Focus Canvas:** On `/dashboard/studio/guides/guide-1`, `/decks/deck-1`, `/quizzes/quiz-1`, desktop `<aside>` and mobile bottom `<nav>` are hidden; on `/dashboard/studio` hub, both remain visible.
2. **Google Docs Study Guide:**
   - Document Outline displays `Product & Chain Rules`; full-width formatting toolbar & embedded `/crop` figure are visible and loaded; attach `page.on('request')` + paste untrusted `<img src="https://evil.example/leak.png">` to verify **0 requests** to `evil.example`.
   - Editing inline title (`aria-label="Study guide title"`) and pressing `Ctrl+S` (or clicking Save) triggers `PATCH /api/studio/guides/guide-1` with updated title and displays `Saved`; clearing title and blurring reverts without sending blank `PATCH`.
   - Clicking `Sources (1)` opens Sources drawer, and clicking the source item opens `CitationPreviewModal` with `citation-bbox-highlight`.
3. **Quizlet Flashcards:**
   - Deck renders 3D flip card (only 1 visible/active `[role="button"][aria-pressed]` at a time, `Space` flips), SM-2 buttons display `10m`, `1d`, `4d`, `View source` opens modal without `Space` flipping card behind it, rating `Good` sends `POST /review` once.
   - Switching to `Practice all` shows `Still learning: 0` / `Know: 0`, `Shuffle`, `←`/`→`; marking card 1 `Still learning`, stepping `←`, and changing to `Know` updates counters without double-counting (`Still learning: 0`, `Know: 1`); zero `POST /review` calls in Practice mode.
   - "Cards in this set" renders both cards; clicking `Study` on card 2 switches/jumps to card 2 in Practice mode.
4. **Quizlet Quizzes (`Learn` + `Test` + `ResultsSummary`):**
   - Default `Learn` mode shows `Question 1 of 2` with 2×2 options; pressing key `2` selects correct answer -> instant `Correct` feedback + explanation + `View source` PDF modal; pressing `Enter` advances to `Question 2 of 2`; choosing wrong option on Q2 + clicking `Finish & Save Score` sends `POST /attempts` once and renders `QuizResultsSummary` with `Retry missed (1)`.
   - Clicking `Retry missed (1)` runs a 1-question Learn drill that completes with **0 additional `POST /attempts`** calls.
   - Switching to `Test` mode shows both questions simultaneously; clicking an option highlights it WITHOUT showing `Correct`, `Incorrect`, or `Explanation` until clicking `Submit test`.
5. **Mobile (`375×812`):** Zero horizontal overflow (`scrollWidth <= clientWidth`) across all routes including Study Guide, Flashcard Deck, Daily Review, Quiz Learn, and Quiz Test; single `Delete` button on Study Guide Row 1 aligned with `Study Studio` (`<= 12px`).

- [ ] **Step 6: Run Full Verification Gate & Visual Inspection**

Run all checks after final edit:
1. `node --test frontend/lib/sm2-preview.test.ts frontend/components/studio/guide-markdown.test.ts` — expect all PASS.
2. `npm --prefix frontend run lint` — expect 0 errors.
3. `npm --prefix frontend run build` — expect clean Next.js 16 + TypeScript + PWA build.
4. `Push-Location frontend; npx playwright test e2e/ui-layout.spec.ts; Pop-Location` — expect all Playwright tests PASS.
5. Capture & visually inspect screenshots (`1280×800` and `375×812`) via Playwright + `read_file` for:
   - Study Guide (Google Docs paper + full-width toolbar + Outline + Sources)
   - Flashcard Deck (Quizlet 3D stage + SM-2 intervals + "Cards in this set")
   - Quiz Learn (1-by-1 2×2 + instant feedback)
   - Quiz Test & Quiz Results Summary
6. Run `trail check` — expect 0 conflicts.
7. Check `git status --short` (do NOT commit or push without explicit user instruction).
