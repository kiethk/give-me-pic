# Frontend UI & Layout Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the Give Me Pic Next.js frontend into a Clean Workspace Canvas with unified Tailwind v4 design tokens, `Plus Jakarta Sans` + `JetBrains Mono` typography, `lucide-react` icons, a single collapsible Desktop Left Sidebar (embedding Chat History via React portal), and balanced 2-column `Upload` / `Profile` layouts without altering backend APIs or brand colors.

**Architecture:** Establish a single-source token layer in `globals.css` (`@theme inline`) and 4 lightweight primitives under `frontend/components/ui/`. Replace the desktop topbar with a collapsible Left Sidebar in `DashboardLayout` exposing a persistent `sidebarSlotEl` DOM portal container via `DashboardShellContext`, allowing `ChatPage` to render its history/scope inside the same sidebar without dual-sidebar squeeze or state duplication.

**Tech Stack:** Next.js 16.3.1 (App Router), React 19.2.8, TypeScript 5, Tailwind CSS v4, `lucide-react`, `qrcode.react`, Playwright (`@playwright/test`).

**Spec:** [docs/superpowers/specs/2026-11-28-ui-refactor-design.md](file:///d:/Workspace/give-me-pic/docs/superpowers/specs/2026-11-28-ui-refactor-design.md)

## Global Constraints
- Frontend-only refactor; zero backend Java, Flyway, or REST API modifications.
- Preserve `#0050cb` primary blue and light surface palette (`#f9f9ff` / `#f0f3ff` / `#e7eeff` / `#ffffff`); zero stray hardcoded brand/slate hex values outside `globals.css`, `DESIGN.md`, `app/layout.tsx` (`themeColor`), `SUBJECT_COLORS`, `GoogleIcon`, and `QRCodeSVG`.
- All UI copy, aria-labels, placeholders, and error strings remain in English.
- Keep `16px` mobile input zoom prevention in `globals.css`, `env(safe-area-inset-bottom)` clearances, `GoogleSignInButton` `opacity-[0.001]` overlay, and all `frontend/e2e/app.spec.ts` selectors intact.
- Never commit without explicit final user confirmation (`AGENTS.md`).

## Review Focus
1. **Tailwind v4 font variable circularity** — `next/font/google` must bind `--font-jakarta` and `--font-jetbrains-mono`, mapped in `@theme inline` to `--font-sans` and `--font-mono`; verified by Playwright asserting computed `fontFamily` on `body` and `.font-mono`.
2. **React 19 `set-state-in-effect` ESLint & SSR hydration on `localStorage` sidebar state** — `DashboardShellContext` must use `useSyncExternalStore` (server snapshot `false`) with zero console hydration errors in Playwright and zero ESLint errors.
3. **`createPortal` unmount/remount on sidebar collapse** — `sidebarSlotEl` stays mounted (toggled via `hidden`), and collapsing on `/dashboard/chat` displays `"Show history"` in the chat header; verified by Playwright toggling collapse/expand on `/dashboard/chat` then navigating to `/dashboard`.
4. **`GoogleSignInButton` & Login/Register E2E preservation** — `data-testid="google-signin-btn"`, `"e.g. Alex Student"` placeholder, and divider contrast remain intact; verified by `frontend/e2e/app.spec.ts` auth specs.
5. **Mobile (`375×812`) overflow & bottom nav clearance** — No horizontal scroll (`scrollWidth <= clientWidth`) and mobile Camera FAB / Bottom Nav / `BottomSheet` remain clickable across `/dashboard`, `/dashboard/chat`, `/dashboard/upload`, and `/dashboard/profile`.

---

### Task 1: Design Tokens, Typography, `lucide-react`, and UI Primitives

**Files:**
- Modify: `frontend/package.json`
- Modify: `frontend/DESIGN.md`
- Modify: `frontend/app/layout.tsx`
- Modify: `frontend/app/globals.css`
- Create: `frontend/components/ui/Button.tsx`
- Create: `frontend/components/ui/Card.tsx`
- Create: `frontend/components/ui/Badge.tsx`
- Create: `frontend/components/ui/Input.tsx`

**Interfaces:**
- Produces `frontend/components/ui/Button.tsx`: `export function Button({ variant = "primary", size = "md", loading = false, className, children, disabled, ...props }: ButtonProps)` (`variant`: `"primary" | "secondary" | "outline" | "ghost" | "danger"`, `size`: `"sm" | "md" | "lg"`).
- Produces `frontend/components/ui/Card.tsx`: `export function Card(...)`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`.
- Produces `frontend/components/ui/Badge.tsx`: `export function Badge({ variant = "neutral", dot = false, className, children, ...props }: BadgeProps)` (`variant`: `"neutral" | "primary" | "pro" | "success" | "warning" | "danger"`).
- Produces `frontend/components/ui/Input.tsx`: `export const inputClassName: string`, `export function Input(...)`, `export function Textarea(...)`, `export function Select(...)`.

- [ ] **Step 1: Install `lucide-react` in `frontend/`**
  Run: `npm --prefix frontend install lucide-react`
  Expected: `lucide-react` added to `frontend/package.json` and `frontend/package-lock.json`.

- [ ] **Step 2: Configure `Plus_Jakarta_Sans` and `JetBrains_Mono` in `frontend/app/layout.tsx`**
  Load `Plus_Jakarta_Sans({ subsets: ["latin", "vietnamese"], variable: "--font-jakarta" })` and `JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono" })`. Apply `${plusJakartaSans.variable} ${jetbrainsMono.variable}` on `<html>` while keeping `metadata`, `viewport` (`themeColor: "#0050cb"`), and `suppressHydrationWarning`.

- [ ] **Step 3: Define Tailwind v4 `@theme inline` tokens in `frontend/app/globals.css` and update `frontend/DESIGN.md`**
  In `globals.css`, replace old surface/font variables with the exact `@theme inline` tokens from spec §4.2 (`--color-canvas: #f9f9ff`, `--color-surface: #ffffff`, `--color-surface-subtle: #f0f3ff`, `--color-surface-tint: #e7eeff`, `--color-surface-hover: #eef2ff`, `--color-border: #e2e8f0`, `--color-border-strong: #c2c6d8`, `--color-ink: #111c2d`, `--color-ink-secondary: #424656`, `--color-ink-muted: #727687`, `--color-primary: #0050cb`, `--color-primary-hover: #0066ff`, `--color-primary-soft: #e7eeff`, `--color-danger: #ba1a1a`, `--color-danger-soft: #ffdad6`, `--color-danger-ink: #93000a`, `--color-success: #1e6e28`, `--color-success-soft: #e8f5e9`, `--color-warning: #b45309`, `--color-warning-soft: #fffbeb`, `--font-sans: var(--font-jakarta), sans-serif`, `--font-mono: var(--font-jetbrains-mono), monospace`). Preserve `html, body` base reset and mobile `16px` input rule. Update `frontend/DESIGN.md` typography & hairline border notes.

- [ ] **Step 4: Create `Button.tsx`, `Card.tsx`, `Badge.tsx`, and `Input.tsx` under `frontend/components/ui/`**
  Use pure Tailwind token classes (`bg-primary`, `border-border`, `text-ink`, etc.), `Loader2` from `lucide-react` inside `Button` when `loading` is true, `cursor-pointer` on clickable controls, and `transition-colors duration-150`.

- [ ] **Step 5: Verify lint and production build**
  Run: `npm --prefix frontend run lint; if ($?) { npm --prefix frontend run build }`
  Expected: 0 ESLint errors, clean Next.js build.

---

### Task 2: Unified Collapsible Left Sidebar Shell, `BottomSheet`, `UpgradeProModal`, and Playwright UI Harness

**Files:**
- Create: `frontend/components/DashboardShellContext.tsx`
- Modify: `frontend/app/dashboard/layout.tsx`
- Modify: `frontend/components/BottomSheet.tsx`
- Modify: `frontend/components/UpgradeProModal.tsx`
- Create: `frontend/e2e/ui-layout.spec.ts`

**Interfaces:**
- Consumes: `Button`, `Badge` from `frontend/components/ui/`.
- Produces `frontend/components/DashboardShellContext.tsx`:
  - `export function DashboardShellProvider({ children }: { children: React.ReactNode })`
  - `export function useDashboardShell(): { sidebarSlotEl: HTMLDivElement | null; setSidebarSlotEl: (el: HTMLDivElement | null) => void; isSidebarCollapsed: boolean; toggleSidebar: () => void; expandSidebar: () => void; }`

- [ ] **Step 1: Write Playwright UI verification harness `frontend/e2e/ui-layout.spec.ts`**
  Mock `/api/auth/me`, `/api/billing/summary`, `/api/subjects`, `/api/chat/sessions`, `/api/media*` via `page.route` and add assertions for:
  1. `Plus Jakarta Sans` computed font on `body`, zero console/hydration errors.
  2. Desktop Left Sidebar (`1280×800`) collapse toggle persists `gmp_sidebar_collapsed` across `page.reload()`.
  3. Clicking `Upgrade Pro` opens `UpgradeProModal` dialog and switches between Monthly/Yearly.
  4. Mobile (`375×812`) renders Bottom Nav + Camera FAB with `scrollWidth <= clientWidth`.

- [ ] **Step 2: Create `frontend/components/DashboardShellContext.tsx`**
  Implement `gmp_sidebar_collapsed` persistence with `useSyncExternalStore` (`subscribe` listening to `"storage"` + custom `"gmp-sidebar-toggle"` event, `getSnapshot` reading `localStorage`, `getServerSnapshot` returning `false`) so SSR hydration and `react-hooks/set-state-in-effect` pass cleanly.

- [ ] **Step 3: Refactor `frontend/app/dashboard/layout.tsx`, `BottomSheet.tsx`, and `UpgradeProModal.tsx`**
  - Replace desktop topbar in `layout.tsx` with the Unified Left Sidebar (`hidden md:flex`, `w-[248px]` expanded / `w-[64px]` collapsed):
    - Top: Brand + `"Give Me Pic"` + `PanelLeftClose` / `PanelLeftOpen` button (`aria-label="Toggle sidebar"`).
    - Nav: `Ask AI` (`/dashboard/chat`, `MessageSquare`), `Subjects` (`/dashboard`, `LayoutGrid`), `Upload` (`/dashboard/upload`, `Upload`).
    - Middle: Always-mounted `<div ref={setSidebarSlotEl} className={isSidebarCollapsed ? "hidden" : "flex-1 min-h-0 flex flex-col overflow-hidden"} />`, plus collapsed `"Show history"` shortcut button (`History` icon) when on `/dashboard/chat` and collapsed.
    - Bottom: `PRO` / `Upgrade Pro` trigger (`Sparkles`) + User Profile popover (`Profile`, `Log out`).
  - Keep Mobile Topbar, Profile `BottomSheet`, Capture `BottomSheet`, and Mobile Bottom Nav (`Ask AI`, Camera FAB, `Subjects`) in `layout.tsx` using Lucide icons and semantic tokens.
  - Refactor `BottomSheet.tsx` and `UpgradeProModal.tsx` to use tokens, `lucide-react` icons, and `font-mono tabular-nums` for `#orderCode` and VND amounts.

- [ ] **Step 4: Run lint, build, and Playwright UI tests**
  Run: `npm --prefix frontend run lint; if ($?) { npm --prefix frontend run build }` and verify `ui-layout.spec.ts` against `next start` (or dev server).
  Expected: Lint + build clean; Task 2 Playwright cases pass.

---

### Task 3: `Subjects` & `Subject Detail` Layout Refactor

**Files:**
- Modify: `frontend/app/dashboard/page.tsx`
- Modify: `frontend/app/dashboard/subjects/[id]/page.tsx`
- Modify: `frontend/e2e/ui-layout.spec.ts` (add Task 3 assertions)

**Interfaces:**
- Consumes: `Button`, `Card`, `Badge`, `Input` from `frontend/components/ui/`; `BottomSheet` from `frontend/components/BottomSheet`.
- Preserves E2E contracts: `/new subject/i` button, `"e.g. Calculus 1"` input, `/create subject/i` & `/save changes/i` dialog buttons, `"Subject options"` trigger, `/^edit/i`, `/^delete/i`, `/edit subject/i` heading.

- [ ] **Step 1: Extend `frontend/e2e/ui-layout.spec.ts` with `Subjects` & `Subject Detail` assertions**
  Assert:
  1. Search input (`placeholder="Search subjects by name or semester…"`) filters visible subject cards.
  2. On `/dashboard/subjects/[id]`, completed photo cards do **not** display `"Completed"` badge text, while `"Processing"` and `"Failed"` photo cards do display their status badges and `"Retry"` action on failed.

- [ ] **Step 2: Refactor `frontend/app/dashboard/page.tsx`**
  - Wrap page in `max-w-6xl mx-auto px-4 py-6 md:px-8 md:py-8`.
  - Add header row + search input (`Search` icon) filtering `subjects` by `name`, `description`, or `semester`.
  - Replace `SubjectIcon` (`44×44` initial block) with sleek hairline `Card` featuring a `3px` left/top color accent bar (using `subject.colorHex`) and crisp `Folder` / color dot indicator, plus `font-mono tabular-nums` relative date in footer.
  - Replace all inline SVGs with `lucide-react` (`Plus`, `MoreHorizontal`, `Pencil`, `Trash2`, `Calendar`, `FolderOpen`, `Search`) and all hex colors with tokens (keeping `SUBJECT_COLORS` swatch array for picker).

- [ ] **Step 3: Refactor `frontend/app/dashboard/subjects/[id]/page.tsx`**
  - Align sticky header inside `max-w-6xl mx-auto` with Lucide breadcrumb (`ChevronLeft`), `Semester` `Badge`, and `Upload photos` `Button`.
  - Update photo grid cards (`rounded-xl border border-border`): **only render status badge overlay when `status === "pending" || status === "processing" || status === "failed"`** (hide `"Completed"` badge).
  - Replace all inline SVGs with `lucide-react` (`Eye`, `Download`, `Trash2`, `MoreVertical`, `X`, `Plus`, `ImageIcon`, `RotateCcw`) and tokens.

- [ ] **Step 4: Run lint, build, and `ui-layout.spec.ts`**
  Run: `npm --prefix frontend run lint; if ($?) { npm --prefix frontend run build }` and run `npx --prefix frontend playwright test e2e/ui-layout.spec.ts`.
  Expected: All assertions pass.

---

### Task 4: `Ask AI` (`chat/page.tsx`) Unified Portal Sidebar & Editorial Chat Canvas

**Files:**
- Modify: `frontend/app/dashboard/chat/page.tsx`
- Modify: `frontend/e2e/ui-layout.spec.ts` (add Task 4 assertions)

**Interfaces:**
- Consumes: `useDashboardShell` from `frontend/components/DashboardShellContext`; `Button`, `Badge` from `frontend/components/ui/`; `QuotaExceededError` from `frontend/lib/api-client`.
- Preserves: `typewriterTimerRef` / `stopTypewriter`, `QuotaExceededError` rollback (`handleSend` removes both temp messages & restores input; `handleRetry` removes only `tempAssistantMessage`), `open-upgrade-modal` dispatch, and mobile `BottomSheet` history drawer.

- [ ] **Step 1: Extend `frontend/e2e/ui-layout.spec.ts` with Chat Portal Sidebar assertions**
  Assert:
  1. On `/dashboard/chat` (`1280×800`), `"New chat"` and session history items render inside the single Desktop Left Sidebar (`aside`).
  2. Collapsing the sidebar reveals `"Show history"` in the chat header; clicking it re-expands the sidebar and displays history.
  3. Navigating back to `/dashboard` unmounts chat history from the sidebar.

- [ ] **Step 2: Refactor `frontend/app/dashboard/chat/page.tsx`**
  - Remove standalone desktop `<aside>` from `ChatPage`; instead render `<ChatSidebarContent />` into `sidebarSlotEl` via `createPortal` from `react-dom` when `sidebarSlotEl && !isSidebarCollapsed`.
  - Add slim Desktop Chat Header (`h-14 border-b border-border bg-surface px-6`) showing active session title, active subject `Badge` (if filtered), and `"Show history"` button when `isSidebarCollapsed`.
  - Tokenize message list (`bg-surface-subtle` user bubble, flat `prose` assistant output, collapsible `Sources` with `ImageIcon` & `ChevronDown`, `Copy`/`Check`), error banner (`AlertTriangle`), docked bottom composer (`rounded-xl border-border-strong`), and mobile header/subject pills (`lucide-react` icons throughout).

- [ ] **Step 3: Run lint, build, and `ui-layout.spec.ts`**
  Run: `npm --prefix frontend run lint; if ($?) { npm --prefix frontend run build }` and run `npx --prefix frontend playwright test e2e/ui-layout.spec.ts`.
  Expected: All assertions pass.

---

### Task 5: 2-Column `Upload` and `Profile` Pages

**Files:**
- Modify: `frontend/app/dashboard/upload/page.tsx`
- Modify: `frontend/app/dashboard/profile/page.tsx`
- Modify: `frontend/e2e/ui-layout.spec.ts` (add Task 5 assertions)

**Interfaces:**
- Consumes: `Button`, `Card`, `Badge`, `Input`, `Select` from `frontend/components/ui/`.
- Preserves E2E contracts: `"Choose from Gallery"` button, `"Selected photos (N)"` label, `"e.g. International Economics"` placeholder, `"Uploading"` queue status visibility, `?payment=` notice handling, and `billing-updated` / `open-upgrade-modal` events.

- [ ] **Step 1: Extend `frontend/e2e/ui-layout.spec.ts` with `Upload` & `Profile` layout assertions**
  Assert:
  1. On `/dashboard/upload` (`1280×800`), dropzone and metadata `Card` sit in a 2-column grid with zero horizontal overflow; on `375×812`, stacks cleanly with zero overflow.
  2. On `/dashboard/profile` (`1280×800`), Account Info and `Billing & Usage` sit in a 2-column grid, usage numbers render with `font-mono`, and `?payment=cancelled` shows amber notice.

- [ ] **Step 2: Refactor `frontend/app/dashboard/upload/page.tsx`**
  - Layout: `max-w-5xl mx-auto px-4 py-6 md:px-8 md:py-8` with `grid gap-6 lg:grid-cols-12 items-start`.
  - Left (`lg:col-span-7`): Offline (`WifiOff`), Rate limit (`Clock`), and Quota (`AlertCircle`) banners (zero emojis!), desktop dropzone (`UploadCloud`), mobile `Take Photo` (`Camera`) + `Choose from Gallery` (`ImagePlus`) buttons, staged strip (`Selected photos (N)`), and `Uploading` / `Failed` queues.
  - Right (`lg:col-span-5`): Sticky `Card` (`lg:sticky lg:top-6`) with `Upload to subject`, AI suggestion status pill (`Sparkles`/`Check`), `New subject name`, `Caption`, and `Upload N photos` `Button`.

- [ ] **Step 3: Refactor `frontend/app/dashboard/profile/page.tsx`**
  - Layout: `max-w-5xl mx-auto px-4 py-6 md:px-8 md:py-8` with `grid gap-6 lg:grid-cols-12 items-start`.
  - Left (`lg:col-span-5`): Profile Photo `Card` + Account Info `Card` + `Save changes` `Button`.
  - Right (`lg:col-span-7`): `Billing & Usage` `Card` with plan `Badge`, expiry/reset note, `Upgrade to Pro` / `Renew / Extend Pro` `Button`, and 3 crisp progress bars using `font-mono tabular-nums` counters.

- [ ] **Step 4: Run lint, build, and `ui-layout.spec.ts`**
  Run: `npm --prefix frontend run lint; if ($?) { npm --prefix frontend run build }` and run `npx --prefix frontend playwright test e2e/ui-layout.spec.ts`.
  Expected: All assertions pass.

---

### Task 6: Auth & Offline Polish, Whole-Repo Hex Audit, and Final Verification

**Files:**
- Modify: `frontend/app/(auth)/login/page.tsx`
- Modify: `frontend/app/(auth)/register/page.tsx`
- Modify: `frontend/components/GoogleSignInButton.tsx`
- Modify: `frontend/app/offline/page.tsx`

**Interfaces:**
- Preserves: `GoogleSignInButton` (`data-testid="google-signin-btn"`, `opacity-[0.001]` overlay, `GoogleIcon` brand colors), `"e.g. Alex Student"` placeholder, and `"or"` divider legibility.

- [ ] **Step 1: Polish `login/page.tsx`, `register/page.tsx`, `GoogleSignInButton.tsx`, and `offline/page.tsx`**
  - Replace inline SVGs with `lucide-react` (`Mail`, `Lock`, `Eye`, `EyeOff`, `User`, `AlertCircle`, `Loader2`, `WifiOff`, `RotateCw`).
  - Replace `bg-[#f4f4f5]` divider background in `login`/`register` with `bg-white`.
  - Replace hardcoded `#0050cb` / `#f0f3ff` / `#111c2d` / `slate-*` where appropriate with semantic tokens (`text-primary`, `focus:border-primary`, `bg-canvas`, `text-ink`).

- [ ] **Step 2: Run hardcoded-hex audit across `frontend/`**
  Run PowerShell check scanning `frontend/app` and `frontend/components` for stray `#0050cb|#f0f3ff|#111c2d|#e2e8f0|#f8fafc|#f1f5f9|#0f172a` outside `globals.css`, `app/layout.tsx` (`themeColor`), `SUBJECT_COLORS` (`dashboard/page.tsx`), `GoogleIcon`, and `QRCodeSVG`.
  Expected: 0 stray matches.

- [ ] **Step 3: Run final lint, production build, and full Playwright verification**
  Run: `npm --prefix frontend run lint; if ($?) { npm --prefix frontend run build }; if ($?) { npx --prefix frontend playwright test e2e/ui-layout.spec.ts }`
  Expected: 0 ESLint errors, clean production build, all Playwright UI tests PASS.
  *(Note: after user review & approval, run `trail note --replaces` for the superseded topbar learning and ask user before committing per `AGENTS.md`.)*
