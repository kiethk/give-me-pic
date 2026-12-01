# Design Specification: Frontend UI & Layout Refactor (Clean Workspace Canvas)

**Date**: 2026-11-28  
**Status**: Pending Builder Check & User Approval  
**Scope**: Frontend only (`frontend/DESIGN.md`, `frontend/app/globals.css`, `frontend/app/layout.tsx`, `frontend/components/ui/*`, `frontend/components/*`, `frontend/app/dashboard/**/*`, `frontend/app/(auth)/**/*`)

---

## 1. Intent & Why

Currently, the Give Me Pic frontend suffers from three visual/structural issues:
1. **Fragmented token usage**: `frontend/DESIGN.md` and `frontend/app/globals.css` define CSS variables (`--primary`, `--surface-low`, etc.), yet **190+ occurrences** across 13 `.tsx` files hardcode hex colors (`#0050cb`, `#f0f3ff`, `#111c2d`) and mix in unrelated Tailwind `slate-*` colors (`#f8fafc`, `#f1f5f9`, `#0f172a`, `#e2e8f0`).
2. **"AI template" aesthetics**: Default `Inter` typography, heavy blue shadows, `rounded-2xl` floating cards, oversized `44×44` colored initial blocks on Subject cards, noisy `"Completed"` pills covering every photo thumbnail, ad-hoc inline `<svg>` icons with mismatched stroke widths (`1.5`–`2.5`), and structural emojis (`📶`, `⏳`, `⚠`).
3. **Unbalanced desktop layouts**: A topbar-only desktop header leaves `Upload` and `Profile` stranded as narrow `max-w-2xl` forms floating in an ocean of `#f0f3ff` whitespace.

**Goal**: Refactor the frontend into a **Clean Workspace Canvas** (Linear/Raycast craft: crisp `1px` hairline borders, flat/layered light surfaces, tighter radii, `Plus Jakarta Sans` + `JetBrains Mono` typography, `lucide-react` icons, and a **single unified collapsible Left Sidebar** on desktop) while **preserving the existing `#0050cb` blue & light palette** and **100% of existing API, upload queue, SSE streaming, and PayOS billing logic**.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Unified Design Token System**: Map every color, surface, border, and font token in `globals.css` (`@theme inline`) and `DESIGN.md`, eliminating all hardcoded hex values (`#[...]`) and `slate-*` mismatches across components (except `SUBJECT_COLORS` swatches, `QRCodeSVG` props, and `Viewport themeColor`).
- **Typography & Consistent Vector Iconography**: Switch to `Plus Jakarta Sans` (`--font-sans`) + `JetBrains Mono` (`--font-mono`) for numeric quotas, order codes, and timestamps; install `lucide-react` and replace all inline `<svg>` icons and structural emojis (`📶`, `⏳`, `⚠`) with consistent `strokeWidth={1.75}` Lucide icons.
- **Reusable UI Primitives**: Introduce lightweight `frontend/components/ui/` primitives (`Button`, `Card`, `Badge`, `Input`) built on Tailwind v4 tokens.
- **Unified Collapsible Left Sidebar (Desktop)**: Replace the desktop topbar with **one** collapsible Left Sidebar (`248px` expanded / `64px` collapsed icon rail) that embeds contextual Chat History + Search Scope directly inside its middle slot when viewing `Ask AI`, avoiding the dual-sidebar squeeze ruled out previously.
- **Balanced Page Layouts**:
  - `Subjects`: Add search input, `max-w-6xl` workspace framing, replace puffy `44×44` initial squares with crisp `3px` color accents / dots.
  - `Subject Detail`: Hide `"Completed"` badges on completed photo thumbnails (show badges only on `pending` / `processing` / `failed`).
  - `Upload` & `Profile`: Use balanced 2-column desktop layouts (`lg:grid-cols-12`) instead of narrow single-column forms.
- **Mobile PWA Parity**: Preserve the Mobile Topbar + Bottom Nav (`Ask AI`, raised center Camera FAB, `Subjects`) + `BottomSheet` ergonomics while aligning tokens, spacing, and Lucide icons.

### Non-Goals
- Changing the `#0050cb` primary blue or switching to a dark mode / warm-paper palette.
- Any backend Java, Flyway, or REST API contract changes.
- Redesigning the `/login` and `/register` frosted-glass composition (only migrate inline SVGs to `lucide-react`, fix the `bg-[#f4f4f5]` divider span to `bg-white`, and bind primary colors to tokens).

### Anti-Goals (Must Never Happen)
- **No dual sidebars side-by-side** (`220px` nav + `256px` chat history) that squeeze the chat conversation width.
- **No regressions to iOS PWA safeguards**: keep `16px` mobile input zoom prevention (`globals.css`), `viewport` lock, and `env(safe-area-inset-bottom)` clearances.
- **No regressions to existing features**: `GoogleSignInButton` invisible overlay (`opacity-[0.001]`), `useUploadQueue` IndexedDB recovery & auto-resume on upgrade, `ChatPage` typewriter queue & `QuotaExceededError` rollback, PayOS VietQR polling & `?payment=` URL notice, and existing Playwright E2E selectors (`frontend/e2e/app.spec.ts`).

---

## 3. Evaluated Approaches & Tradeoffs

| Approach | Pros | Cons | Decision |
|---|---|---|---|
| **Approach A: Unified Token Layer + `ui/` Primitives + `createPortal` Unified Sidebar Slot + Full Page Refactor** | Zero hardcoded hexes; consistent Lucide iconography & `Plus Jakarta Sans` typography; clean 1-sidebar `ChatPage` integration via DOM portal without prop-drilling or stale closures; solves all layout & "AI template" issues. | Touches ~13 `.tsx` files across `frontend/`; requires full E2E + responsive verification. | **Selected** |
| **Approach B: Shell & 2-Column Wrapper Tweaks Only** | Fewer files touched (~5). | Leaves `Inter`, mixed `slate`/`#f0f3ff` colors, inconsistent inline SVGs, and `Completed` thumbnail clutter intact. | Ruled out |
| **Approach C: Full third-party UI library (shadcn/Radix full install)** | Pre-built primitives. | Unnecessary bundle/dependency overhead for ~8 screens when 4 lightweight Tailwind primitives suffice. | Ruled out |

---

## 4. Design System & Token Architecture

### 4.1 Fonts (`frontend/app/layout.tsx`)
Load via `next/font/google` using **non-colliding CSS variable names** (never `--font-sans` directly, which would create a circular reference with `@theme inline`):
- `Plus_Jakarta_Sans` (`subsets: ["latin", "vietnamese"]`, `variable: "--font-jakarta"`)
- `JetBrains_Mono` (`subsets: ["latin"]`, `variable: "--font-jetbrains-mono"`)
- Attach both `${plusJakartaSans.variable} ${jetbrainsMono.variable}` to `<html>` (`className="h-full ..."`).
- In `globals.css` `@theme inline`: map `--font-sans: var(--font-jakarta), sans-serif;` and `--font-mono: var(--font-jetbrains-mono), monospace;`.

### 4.2 Tailwind v4 `@theme inline` Tokens (`frontend/app/globals.css`)
Preserve exact brand hex values while replacing `slate-*` drift with clean neutral-blue workspace tokens:
- `--color-canvas`: `#f9f9ff` (main workspace page background)
- `--color-surface`: `#ffffff` (cards, sidebar, chat canvas, modals)
- `--color-surface-subtle`: `#f0f3ff` (user chat bubbles, progress track, muted pills)
- `--color-surface-tint`: `#e7eeff` (active nav item, skeletons, soft primary badges)
- `--color-surface-hover`: `#eef2ff` (row/button hover tint)
- `--color-border`: `#e2e8f0` (1px hairline structural dividers & card borders)
- `--color-border-strong`: `#c2c6d8` (input & interactive control borders)
- `--color-ink`: `#111c2d` (primary headings & body text)
- `--color-ink-secondary`: `#424656` (labels, secondary text)
- `--color-ink-muted`: `#727687` (hints, timestamps, inactive icons)
- `--color-primary`: `#0050cb`
- `--color-primary-hover`: `#0066ff`
- `--color-primary-soft`: `#e7eeff`
- `--color-danger`: `#ba1a1a`
- `--color-danger-soft`: `#ffdad6`
- `--color-danger-ink`: `#93000a`
- `--color-success`: `#1e6e28`
- `--color-success-soft`: `#e8f5e9`
- `--color-warning`: `#b45309`
- `--color-warning-soft`: `#fffbeb`

Update `frontend/DESIGN.md` to document `Plus Jakarta Sans` + `JetBrains Mono`, hairline border rules (`border border-border`, no heavy shadows on cards), and the unified sidebar layout.

### 4.3 Lightweight Primitives (`frontend/components/ui/`)
1. `Button.tsx`: `variant` (`primary | secondary | outline | ghost | danger`), `size` (`sm | md | lg`), `loading?: boolean` (renders `Loader2` spin icon), `cursor-pointer` + `transition-colors duration-150`.
2. `Card.tsx`: `Card` (`rounded-xl border border-border bg-surface`), `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`.
3. `Badge.tsx`: `variant` (`neutral | primary | pro | success | warning | danger`), uppercase/compact pill with optional leading dot.
4. `Input.tsx`: Consistent `Input` & `Select` & `Textarea` class helpers (`rounded-lg border border-border-strong bg-canvas/50 focus:border-primary focus:ring-2 focus:ring-primary/15`).

---

## 5. Unified App Shell & Sidebar Architecture

### 5.1 `DashboardShellContext` (`frontend/components/DashboardShellContext.tsx`)
To embed `ChatPage` history/scope inside the single Desktop Left Sidebar **without** duplicating state or creating dual sidebars:
- `DashboardShellContext` exposes `{ sidebarSlotEl: HTMLDivElement | null, isSidebarCollapsed: boolean, expandSidebar: () => void }`.
- `DashboardLayout` keeps `<div ref={setSidebarSlotEl} className={isSidebarCollapsed ? "hidden" : "flex-1 min-h-0 flex flex-col overflow-hidden"} />` mounted inside the middle section of the Desktop Left Sidebar (toggled with `hidden` rather than unmounting the portal container).
- `ChatPage` keeps all chat session state (`sessions`, `currentSessionId`, `subjectFilter`, `editingSessionId`) locally and portals its Desktop sidebar content via `createPortal(<ChatSidebarContent ... />, sidebarSlotEl)` when `sidebarSlotEl && !isSidebarCollapsed`! Leaving `/dashboard/chat` unmounts the portal cleanly.

### 5.2 Desktop Left Sidebar (`hidden md:flex` in `frontend/app/dashboard/layout.tsx`)
- **Widths**: `w-[248px]` expanded, `w-[64px]` collapsed (`transition-[width] duration-200 border-r border-border bg-surface shrink-0 flex flex-col`).
- **Collapse State**: Persisted in `localStorage` under `"gmp_sidebar_collapsed"`. Read safely via `useSyncExternalStore` (server snapshot `false`) so SSR hydration never flickers and React 19's `react-hooks/set-state-in-effect` ESLint rule passes cleanly without suppressions.
- **Top Header (`h-14 px-3 border-b border-border flex items-center justify-between`)**:
  - Expanded: Brand logo + `"Give Me Pic"` + collapse icon button (`PanelLeftClose`).
  - Collapsed: Expand icon button (`PanelLeftOpen`) or logo button that expands.
- **Primary Navigation (`p-2.5 space-y-1`)**:
  - 3 links preserving exact `href` routes for E2E tests (`a[href*="/dashboard/chat"]`, `a[href="/dashboard"]`, `a[href*="/dashboard/upload"]`):
    1. `Ask AI` (`MessageSquare`)
    2. `Subjects` (`LayoutGrid`)
    3. `Upload` (`Upload`)
  - Active style: `bg-primary-soft text-primary font-semibold`.
  - Collapsed style: centered icon with `title={label}` & `aria-label={label}`.
- **Middle Contextual Slot (`flex-1 min-h-0 flex flex-col`)**:
  - When expanded on `/dashboard/chat`: shows `border-t border-border` divider + `New chat` button + `Search scope` `<select>` + scrollable `History` session list with hover `Rename` button.
  - When collapsed on `/dashboard/chat`: shows a compact `History` icon button (`History`) that calls `expandSidebar()`.
  - On all other routes: stays cleanly empty (`flex-1`) so the footer stays anchored at the bottom.
- **Bottom Footer (`border-t border-border p-2.5 space-y-2`)**:
  - **Plan Card / Trigger**:
    - If `billingSummary?.tier === "pro"`: compact pill showing `PRO` badge + `"Active"` (or expiry date) — clicking opens `UpgradeProModal`.
    - If Free: clean subtle bordered button (`Sparkles` icon + `"Upgrade Pro"`) — clicking opens `UpgradeProModal`.
    - When collapsed: centered `Sparkles` / `Crown` icon button.
  - **User Profile Row**: Avatar + Display Name + Email + upward popover menu (`Profile` -> `/dashboard/profile`, `Log out`).

### 5.3 Mobile PWA Shell (`md:hidden` in `frontend/app/dashboard/layout.tsx`)
- Keeps the proven ergonomic structure:
  - Mobile Topbar (`h-14 border-b border-border bg-surface px-4`): Brand + Avatar trigger for Profile `BottomSheet` (which includes `Profile`, `Upgrade Pro` / `Pro Plan`, `Log out`).
  - Main scrollable `<main className="flex-1 min-h-0 overflow-y-auto bg-canvas">`.
  - Mobile Bottom Nav (`h-[72px] border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]`): `Ask AI` | raised center Camera button (`Camera` icon) | `Subjects`.

---

## 6. Per-Page Layout Refactor Specifications

### 6.1 `Subjects` (`frontend/app/dashboard/page.tsx`)
- Container: `max-w-6xl mx-auto px-4 py-6 md:px-8 md:py-8`.
- **Header + Search Toolbar**:
  - Top row: Title `Subjects` + subtitle (`"Organize lecture photos and study spaces"`) on left; `New subject` primary button on right (retains `aria-label="New subject"` and visible `"New subject"` text on desktop).
  - Search row (shown when `subjects.length > 0`): clean search input (`Search` icon, placeholder `"Search subjects by name or semester…"`) filtering `subjects` client-side by `name`, `description`, or `semester`.
- **Subject Cards (`grid gap-4 sm:grid-cols-2 lg:grid-cols-3`)**:
  - `rounded-xl border border-border bg-surface p-5 transition-colors hover:border-border-strong` (no drop-shadow bloat; subtle top or left `3px` color indicator bar or `h-2.5 w-2.5 rounded-full` color dot beside `Folder` icon instead of the bulky `44×44` initial square).
  - Card footer: `semester` badge/text + `font-mono tabular-nums text-xs text-ink-muted` relative timestamp.
  - Three-dot menu (`aria-label="Subject options"`) retains `Edit` and `Delete` actions cleanly.

### 6.2 `Subject Detail` (`frontend/app/dashboard/subjects/[id]/page.tsx`)
- Sticky header (`border-b border-border bg-surface px-4 py-3 md:px-8 md:py-4`) inside `max-w-6xl mx-auto`:
  - Desktop: Breadcrumb `Subjects / <Name>` + optional `Semester` badge + `Upload photos` primary button.
  - Mobile: Back chevron + centered title + `+` icon button.
- Filter chips (`All`, `Processing`, `Failed`, `Pending`) using consistent `Badge`/pill tokens.
- **Photo Grid (`grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5`)**:
  - **Visual noise cleanup**: Do **NOT** render any status pill on `completed` thumbnails! Only render top-left status badges when `status` is `pending`, `processing`, or `failed`.
  - Keep hover dark gradient, caption footer, failed inline Retry bar, desktop 3-dot dropdown (`View fullscreen`, `Download image`, `Delete photo`), fullscreen preview modal, and mobile `BottomSheet`.

### 6.3 `Ask AI` (`frontend/app/dashboard/chat/page.tsx`)
- Uses `createPortal` to render Desktop `New chat`, `Search scope`, and `History` into the Left Sidebar slot (`DashboardShellContext`).
- Keeps Mobile header (History sheet trigger, title, `+` new chat, compact subject filter pills) untouched structurally, refined with tokens + Lucide icons.
- **Main Chat Canvas (`bg-surface flex-1 flex flex-col min-h-0`)**:
  - Desktop slim header (`h-14 border-b border-border px-6 flex items-center justify-between`): active session title + subtle `Badge` showing current `subjectFilter` name (when filtered) + quick `"Show history"` button when `isSidebarCollapsed` is `true` (calls `expandSidebar()`).
  - Messages container (`max-w-3xl mx-auto w-full px-4 md:px-6 py-6 space-y-6`):
    - User message: compact right-aligned bubble `bg-surface-subtle text-ink rounded-2xl rounded-tr-sm px-4 py-2.5`.
    - Assistant message: flat editorial prose (`prose-slate`), collapsible `Sources (N)` button with `ImageIcon` + `ChevronDown`, copy button (`Copy` / `Check`).
    - Empty state: clean centered prompt card (`Sparkles` / `MessageSquareText` icon, concise subtitle).
  - Docked bottom input bar (`max-w-3xl mx-auto w-full`): `rounded-xl border border-border-strong bg-canvas/60 focus-within:border-primary focus-within:bg-surface` with `Stop` (`Square`) and `Send` (`ArrowUp` / `SendHorizontal`) buttons.
  - Preserves `QuotaExceededError` rollback (`handleSend` removes both temp messages & restores input; `handleRetry` removes only `tempAssistantMessage`) + `open-upgrade-modal` dispatch.

### 6.4 `Upload` (`frontend/app/dashboard/upload/page.tsx`)
- Container: `max-w-5xl mx-auto px-4 py-6 md:px-8 md:py-8`.
- **Alert Banners**: Replace `📶` and `⏳` emojis with `WifiOff`, `Clock`, and `AlertCircle` Lucide icons; preserve `quotaExceededMessage` banner + `Upgrade Pro` trigger.
- **Desktop 2-Column Layout (`grid gap-6 lg:grid-cols-12 items-start`)**:
  - **Left Column (`lg:col-span-7 space-y-5`)**:
    - Dropzone (desktop) / `Take Photo` + `Choose from Gallery` buttons (mobile) — preserves exact `"Choose from Gallery"` button label for Playwright E2E.
    - Staged photos preview strip (`Selected photos (N)` — preserves exact text for E2E).
    - Active `Uploading` & `Failed` queue lists.
  - **Right Column (`lg:col-span-5`)**:
    - Sticky `Card` (`lg:sticky lg:top-6 p-5 space-y-4`) housing: `Upload to subject` select + AI suggestion indicator + `New subject name` input (preserves `"e.g. International Economics"` placeholder) + `Caption (optional)` input + `Upload N photos` primary button.

### 6.5 `Profile` (`frontend/app/dashboard/profile/page.tsx`)
- Container: `max-w-5xl mx-auto px-4 py-6 md:px-8 md:py-8`.
- **Desktop 2-Column Layout (`grid gap-6 lg:grid-cols-12 items-start`)**:
  - **Left Column (`lg:col-span-5 space-y-5`)**:
    - Avatar & Identity `Card` + Account Info form (`Display Name`, `Email Address`, `Save changes`).
  - **Right Column (`lg:col-span-7`)**:
    - `Billing & Usage` `Card`: Plan badge (`PRO` / `FREE`), expiry/reset subtitle, `Upgrade to Pro` / `Renew / Extend Pro` button, and 3 crisp progress bars with `font-mono tabular-nums` usage values (`X / limit`).
  - Preserves `?payment=` query string handling and `billing-updated` event listener.

### 6.6 `UpgradeProModal`, `BottomSheet`, `Login`, `Register`, `Offline`
- `UpgradeProModal.tsx` & `BottomSheet.tsx`: Migrate hardcoded colors/inline SVGs to semantic tokens + Lucide icons (`Check`, `ExternalLink`, `AlertCircle`, `Sparkles`, `X`), format `#orderCode` and VND amounts with `font-mono tabular-nums`.
- `(auth)/login/page.tsx`, `(auth)/register/page.tsx`, `offline/page.tsx`: Keep frosted-glass layout & `GoogleSignInButton` (`data-testid="google-signin-btn"`, `"e.g. Alex Student"` placeholder, `opacity-[0.001]` overlay, and Google brand SVG colors) intact; swap inline SVGs for Lucide icons (`Mail`, `Lock`, `Eye`, `EyeOff`, `User`, `AlertCircle`, `WifiOff`, `Loader2`), replace `bg-[#f4f4f5]` divider span with `bg-white`, and use `border-primary` / `bg-primary` / `text-primary` tokens (also in `GoogleSignInButton.tsx` spinner).

---

## 7. E2E Selector Compatibility Contract

The following selectors used by `frontend/e2e/app.spec.ts` MUST remain intact across the refactor:
- `input[type="email"]`, `input[type="password"]`, placeholder `"e.g. Alex Student"`, `data-testid="google-signin-btn"`
- Links: `a[href*="/dashboard/upload"]`, `a[href*="/dashboard/chat"]`
- `Subjects`: button matching `/new subject/i`, dialog placeholder `"e.g. Calculus 1"`, dialog button `/create subject/i`, button `"Subject options"`, menu buttons `/^edit/i`, `/^delete/i`, heading `/edit subject/i`, dialog button `/save changes/i`
- `Upload`: button `/choose from gallery/i`, text matching `/Selected photos \(\d+\)/i`, placeholder `"e.g. International Economics"`

---

## 8. Left to Builder
- Exact micro-spacing adjustments (`p-4` vs `p-5`) within the `4px`/`8px` grid.
- Exact `lucide-react` icon choices where multiple valid synonyms exist (e.g., `LayoutGrid` vs `FolderKanban`, `Sparkles` vs `Crown`).
- Updating `.trail/learnings/` via `trail note --replaces` once implementation is verified and before final commit (note that the Unified Left Sidebar supersedes the previous dual-sidebar avoidance note).

---

## 9. Verification Plan
1. `npm --prefix frontend run lint` — 0 ESLint errors or warnings.
2. `npm --prefix frontend run build` — clean Next.js TypeScript & PWA build.
3. Grep check verifying zero stray hardcoded brand/slate hex colors (`#0050cb`, `#f0f3ff`, `#111c2d`, `#e2e8f0`, `#f8fafc`, `#f1f5f9`, `#0f172a`) remain outside `globals.css`, `DESIGN.md`, `layout.tsx` (`themeColor`), `SUBJECT_COLORS`, and `QRCodeSVG`.
4. Playwright E2E (`npx playwright test`) & responsive visual inspection at `1280×800` (sidebar expanded + collapsed across all routes) and `375×812` (mobile bottom nav + sheets + modal).
