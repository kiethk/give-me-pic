---
name: Give Me Pic
aesthetic: Clean Workspace Canvas
colors:
  canvas: "#f9f9ff"
  surface: "#ffffff"
  surface-subtle: "#f0f3ff"
  surface-tint: "#e7eeff"
  surface-hover: "#eef2ff"
  border: "#e2e8f0"
  border-strong: "#c2c6d8"
  ink: "#111c2d"
  ink-secondary: "#424656"
  ink-muted: "#727687"
  primary: "#0050cb"
  primary-hover: "#0066ff"
  primary-soft: "#e7eeff"
  danger: "#ba1a1a"
  danger-soft: "#ffdad6"
  danger-ink: "#93000a"
  success: "#1e6e28"
  success-soft: "#e8f5e9"
  warning: "#b45309"
  warning-soft: "#fffbeb"
typography:
  sans: "Plus Jakarta Sans (--font-jakarta)"
  mono: "JetBrains Mono (--font-jetbrains-mono)"
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 48px
    fontWeight: "700"
    lineHeight: 56px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: "600"
    lineHeight: 40px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: "600"
    lineHeight: 32px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: "400"
    lineHeight: 24px
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: "400"
    lineHeight: 20px
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: "500"
    lineHeight: 16px
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: "600"
    lineHeight: 14px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  lg: 0.75rem
  xl: 0.75rem
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  container-max: 1280px
  gutter: 20px
  margin-mobile: 16px
---

## Brand & Style

The design system follows a **Clean Workspace Canvas** aesthetic tailored for focused academic study. The brand preserves the `#0050cb` primary blue and cool light surface palette while replacing heavy shadows and bulky blocks with crisp `1px` hairline borders, layered flat surfaces, tight radii, and consistent `lucide-react` iconography (`strokeWidth={1.75}`).

## Colors & Tokens

All color and font tokens are defined in `frontend/app/globals.css` inside `@theme inline`. Components must reference semantic Tailwind tokens (`bg-canvas`, `bg-surface`, `bg-surface-subtle`, `border-border`, `border-border-strong`, `text-ink`, `text-ink-secondary`, `text-ink-muted`, `bg-primary`, etc.) rather than hardcoded hex values or unrelated `slate-*` classes.

- **Canvas (`#f9f9ff`)**: Main workspace background (`bg-canvas`).
- **Surface (`#ffffff`)**: Elevated panels, cards, desktop left sidebar, modals, and chat canvas (`bg-surface`).
- **Subtle / Tint / Hover (`#f0f3ff` / `#e7eeff` / `#eef2ff`)**: User chat bubbles, active navigation items, progress tracks, and hover states.
- **Primary (`#0050cb` / `#0066ff`)**: Primary CTAs, active indicators, and focus accents.
- **Status (`success`, `warning`, `danger`)**: Soft-tinted pills and inline feedback banners.

## Typography

- **Primary Sans**: **Plus Jakarta Sans** (`--font-jakarta` mapped to `--font-sans`) across headings, labels, navigation, and prose.
- **Monospace**: **JetBrains Mono** (`--font-jetbrains-mono` mapped to `--font-mono`) with `tabular-nums` for usage quotas, `#orderCode`, VND amounts, and timestamps.
- **Mobile iOS Safeguard**: Inputs, selects, and textareas enforce `16px` font-size below `768px` to prevent Safari auto-zoom.

## Elevation & Hairline Borders

Depth is achieved via surface layering (`canvas` vs `surface`) and crisp `1px` hairline borders (`border border-border`, `#e2e8f0`), avoiding heavy ambient or colored drop shadows on cards. Interactive inputs and prominent buttons use `border-border-strong` (`#c2c6d8`) and subtle focus rings (`focus:ring-2 focus:ring-primary/15`).

## Layout & Unified App Shell

- **Desktop (`md:` and up)**: A single collapsible **Left Sidebar** (`248px` expanded / `64px` collapsed, persisted in `localStorage` via `gmp_sidebar_collapsed`). The sidebar houses primary navigation (`Ask AI`, `Subjects`, `Upload`), a middle portal slot (`sidebarSlotEl`) where `ChatPage` embeds its `New chat`, `Search scope`, and `History` without dual-sidebar squeeze, and a bottom footer for the Plan trigger and User Profile menu.
- **Page Workspaces**:
  - `Subjects`: `max-w-6xl` container with search toolbar and hairline `Card`s featuring `3px` subject color accents.
  - `Subject Detail`: `max-w-6xl` header and photo grid showing status badges only on `pending`, `processing`, and `failed` thumbnails.
  - `Upload` & `Profile`: Balanced 2-column `max-w-5xl` grids (`lg:grid-cols-12`) on desktop.
- **Mobile (`< md`)**: Slim mobile topbar, full-width scrollable `bg-canvas`, and fixed bottom navigation (`Ask AI`, raised Camera FAB, `Subjects`) with `env(safe-area-inset-bottom)` clearance and `BottomSheet` drawers.

## Components (`frontend/components/ui/`)

- `Button`: `primary`, `secondary`, `outline`, `ghost`, `danger` variants; `sm`, `md`, `lg` sizes; built-in `loading` spinner (`Loader2`).
- `Card`: `rounded-xl border border-border bg-surface` with `CardHeader`, `CardTitle`, `CardDescription`, and `CardContent`.
- `Badge`: Compact status/label pills (`neutral`, `primary`, `pro`, `success`, `warning`, `danger`) with optional indicator dot.
- `Input`, `Textarea`, `Select`: Shared `inputClassName` using `rounded-lg border border-border-strong bg-canvas/50`.
