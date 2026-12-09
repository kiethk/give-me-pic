---
name: Give Me Pic
description: Crisp, flat academic study workspace pairing daylight surfaces, hairline borders, and Cobalt Ink actions.
colors:
  primary: "#0050cb"
  primary-hover: "#0066ff"
  primary-soft: "#e7eeff"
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
  success: "#1e6e28"
  success-soft: "#e8f5e9"
  warning: "#b45309"
  warning-soft: "#fffbeb"
  danger: "#ba1a1a"
  danger-soft: "#ffdad6"
  danger-ink: "#93000a"
typography:
  display:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  body-sm:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0.02em"
  mono:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0em"
    fontFeature: '"tnum"'
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  sheet: "24px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  card: "20px"
  lg: "24px"
  xl: "32px"
  sidebar-collapsed: "64px"
  sidebar-expanded: "248px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "20px"
  input:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  badge-neutral:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-primary:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-pro:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-success:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-warning:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  nav-item-active:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-item-default:
    backgroundColor: "transparent"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  camera-fab:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.full}"
    size: "56px"
  citation-chip:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
---

# Design System: Give Me Pic

## Overview

**Creative North Star: "The Quiet Study Desk"**

Give Me Pic is designed like a clear, well-lit study desk: crisp white sheets resting on a cool daylight surface, structured by fine hairline rules and punctuated only where action or evidence demands attention. Students arrive mid-lecture or deep in exam revision, so the interface stays calm, legible, and fast to scan—letting captured whiteboard photos, mathematical equations, and cited study answers hold the visual center.

The system is built for crisp, focused academic utility rather than display ornament. Depth comes from clean tonal separation between cool background canvas and pure white work surfaces, reinforced by 1px hairline borders and restrained 8–12px corners. Cobalt Ink carries primary actions, active navigation states, and focus cues with high contrast and strict discipline.

Confirmed visual anti-references are explicit: the system rejects heavy ambient drop shadows on stationary cards, neon or gaming-style gradients, and decorative clutter that competes with lecture material.

**Key Characteristics:**
- Cool daylight canvas paired with crisp white sheets and 1px hairline structure
- Single high-conviction Cobalt Ink accent reserved for primary actions, active nav, and focus states
- Vietnamese-ready geometric sans paired with tabular monospace for quotas, timestamps, and VND billing
- Flat-by-default stationary surfaces; drop shadows reserved strictly for floating overlays
- Consistent 1.75px-stroke iconography and instant 150ms color feedback without bouncy gimmicks

## Colors

A cool, paper-bright neutral system anchored by a single Cobalt Ink accent and restrained semantic tints for asynchronous study states.

### Primary
- **Cobalt Ink** (`#0050cb`): Primary action buttons, active navigation labels and icons, the mobile Camera FAB, Pro badges, and focus borders.
- **Bright Cobalt** (`#0066ff`): Hover state for primary buttons and the Camera FAB, providing crisp interactive lift without changing hue family.
- **Cobalt Wash** (`#e7eeff`): Active navigation item fills, primary status pills, icon tile backdrops, and skeleton pulse surfaces.

### Neutral
- **Daylight Paper** (`#f9f9ff`): Primary workspace canvas behind cards, chat views, and page headers, plus subtle resting fill for text inputs and citation chips.
- **Pure Sheet** (`#ffffff`): Elevated work surfaces—cards, desktop sidebar, mobile bottom navigation bar, popovers, and modal sheets.
- **Mist Tint** (`#f0f3ff`): Secondary button fills, user chat bubbles, neutral badges, and secondary plan panels.
- **Hover Wash** (`#eef2ff`): Hover background across navigation items, icon buttons, list rows, and secondary controls.
- **Soft Wash** (`#e7eeff`): Tinted surface highlights and loading skeleton fills.
- **Hairline Rule** (`#e2e8f0`): Default 1px border for cards, sidebar/topbar dividers, section separators, and neutral badges.
- **Defined Stroke** (`#c2c6d8`): Higher-contrast 1px border for text inputs, outline buttons, mobile capture options, and card hover states.
- **Deep Slate Ink** (`#111c2d`): Primary headings, body answers, card titles, and active control text.
- **Graphite Ink** (`#424656`): Secondary copy, inactive navigation labels, descriptions, and metadata prose.
- **Muted Slate** (`#727687`): Timestamps, input placeholders, helper text, and resting icons.

### Semantic
- **Forest Ink** (`#1e6e28`) on **Mint Wash** (`#e8f5e9`): Completed states, copied confirmation, and positive status pills.
- **Amber Ink** (`#b45309`) on **Warm Cream** (`#fffbeb`): Quota notices, pending warnings, and processing caution banners.
- **Crimson Ink** (`#ba1a1a`) / **Deep Crimson** (`#93000a`) on **Rose Wash** (`#ffdad6`): Destructive actions, OCR failure alerts, and validation error banners.

### Named Rules
**The Cobalt Discipline Rule.** Cobalt Ink (`#0050cb`) is reserved for primary actions, active route markers, focus indicators, and Pro status—never for large decorative backgrounds or competing secondary buttons.

**The Semantic Token Rule.** Every component consumes semantic CSS custom properties from `frontend/app/globals.css` rather than raw hex literals or unmapped gray scales, except for user-chosen subject accent swatches.

**The Subject Swatch Boundary Rule.** User-selected subject colors (`#0050cb`, `#0891b2`, `#059669`, `#7c3aed`, `#db2777`, `#ea580c`, `#ca8a04`, `#374151`) appear only as tight identifiers—a 3px card top bar or 10px circular dot—never as full card backgrounds.

## Typography

**Display Font:** Plus Jakarta Sans (with `sans-serif` fallback; `latin` and `vietnamese` subsets)
**Body Font:** Plus Jakarta Sans (with `sans-serif` fallback)
**Label/Mono Font:** JetBrains Mono (with `monospace` fallback) for numeric telemetry, timestamps, order codes, and VND pricing

**Character:** Plus Jakarta Sans delivers clean geometric clarity with dependable Vietnamese diacritic legibility across both dense mobile captures and long AI explanations; JetBrains Mono with tabular numerals grounds quotas, prices, and relative timestamps with instrument-grade alignment.

### Hierarchy
- **Display** (700, 30px / `1.875rem` on desktop scaling down to 24px on mobile, line-height 1.2, `-0.02em`): Primary workspace page headings (`Subjects`, `Upload`, `Profile`).
- **Headline** (700, 24px / `1.5rem`, line-height 1.25, `-0.015em`): Mobile page headers and major section titles.
- **Title** (600, 16px / `1rem`, line-height 1.4, `-0.01em`): Card titles, modal/sheet headings, and empty-state prompts.
- **Body** (400, 14px / `0.875rem`, line-height 1.55): Primary UI copy, chat answers (markdown + KaTeX math), form inputs, and button labels; keep prose reading widths comfortable inside centered chat columns.
- **Body Small** (400–500, 13px / `0.8125rem`, line-height 1.45): Sidebar navigation links, dense inline notices, and helper metadata.
- **Label** (500–600, 12px / `0.75rem`, line-height 1.33, `+0.02em`; uppercase with wider tracking for `PRO` badges): Status badges, citation toggles, form helper captions, and dropdown actions.
- **Mono** (500–700, 12px–13px, line-height 1.33, `tabular-nums`): Relative timestamps (`5m ago`), monthly quota counters, `#orderCode`, and VND prices (`49,000đ / month`).

### Named Rules
**The 16px Mobile Input Rule.** Below `768px`, all `<input>`, `<select>`, and `<textarea>` elements enforce `16px` font size to prevent iOS Safari auto-zoom disruption during classroom capture.

**The Tabular Numerics Rule.** Every dynamic number that updates or aligns vertically—storage bytes, question quotas, timestamps, and VND amounts—uses JetBrains Mono with `tabular-nums`.

## Layout

Give Me Pic uses a unified single-shell workspace built around a `4px` base grid, adapting cleanly across the `768px` (`md`) breakpoint from a mobile capture-first PWA into a desktop study workspace.

- **Desktop (`>= 768px`):** A single collapsible left sidebar (`248px` expanded, `64px` collapsed, persisted across sessions) sits beside a full-height scrollable Daylight Paper canvas (`#f9f9ff`). The sidebar holds brand mark and collapse toggle in a `56px` header, primary links (`Ask AI`, `Subjects`, `Upload`), a contextual middle portal slot where `Ask AI` mounts its session history and subject scope without creating a second sidebar, and a bottom footer for plan status and the account menu.
- **Workspace Containers:** Grid and gallery pages (`Subjects`, `Subject Detail`) center within a `1152px` (`max-w-6xl`) container with `16px` mobile padding and `32px` desktop padding, scaling subject grids from 1 column to 2 (`640px`) and 3 (`1024px`) columns with `16px` gutters. Form-heavy pages (`Upload`, `Profile`) use balanced 2-column layouts within `1024px` (`max-w-5xl`).
- **Mobile (`< 768px`):** Full-width scrollable canvas paired with a fixed `72px` Pure Sheet bottom navigation bar (`Ask AI`, a central Camera FAB raised `20px` above the bar, and `Subjects`) honoring `env(safe-area-inset-bottom)` clearance. Secondary menus, account actions, and capture choices open in swipe-dismissible bottom sheets rather than cramped popovers.

## Elevation & Depth

Give Me Pic is flat-by-default. Stationary layout hierarchy is established through surface contrast (Pure Sheet `#ffffff` cards and sidebars over Daylight Paper `#f9f9ff` canvas) and crisp `1px` hairline borders (`#e2e8f0` at rest, `#c2c6d8` on interactive controls and card hover). Drop shadows are withheld from resting cards, banners, and navigation bars so the workspace stays visually weightless.

### Shadow Vocabulary
- **Floating Control / Popover** (`box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`): Raised mobile Camera FAB and inline card option menus.
- **Overlay Menu** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): Upward sidebar account popover menu.
- **Modal / Bottom Sheet** (`box-shadow: 0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)`): Centered desktop dialogs and mobile bottom sheets paired with a translucent ink backdrop (`rgba(17, 28, 45, 0.4)` + subtle backdrop blur).
- **Focus Ring** (`box-shadow: 0 0 0 2px rgba(0, 80, 203, 0.15)` on inputs; `rgba(0, 80, 203, 0.30)` on buttons): Keyboard and active field focus indicator.

### Named Rules
**The Flat-By-Default Rule.** Stationary cards, panels, and chat messages carry zero drop shadow; elevation shadows appear strictly on floating overlays (FAB, popovers, and modal/bottom sheets).

**The Hairline Before Shadow Rule.** When two adjacent regions need separation, reach for tonal contrast (`#f9f9ff` vs `#ffffff`) and a `1px` Hairline Rule (`#e2e8f0`) before introducing elevation.

## Shapes

The form language is crisp, geometric, and restrained—tight corners that feel engineered rather than soft or toy-like.

- **Controls & Inputs (`8px` radius):** Buttons, text fields, sidebar nav rows, and source citation chips share an `8px` corner radius for visual unity across toolbars and forms.
- **Cards & Containers (`12px` radius):** Subject cards, dropdown menus, citation photo thumbnails, empty-state boxes, and mobile capture options step up to `12px` so nested `8px` controls sit harmoniously inside them.
- **Dialogs & Chat Bubbles (`16px`–`24px` radius):** Desktop modal dialogs and user chat bubbles (with a sharpened `4px` top-right tail corner) use `16px`; mobile bottom sheets use a `24px` top radius with a centered `40px × 4px` drag pill.
- **Pills & Circular Anchors (`9999px` radius):** Status badges, user avatars, subject color dots, close buttons, and the `56px` mobile Camera FAB use full rounding to separate small status/action markers from rectangular containers.
- **Stroke & Icon Unity:** Borders are consistently `1px`; subject cards carry a signature flush `3px` top color strip; icons use `lucide-react` at a uniform `1.75px` stroke weight (`2px` only on compact `14px` dismiss icons).

## Components

Components feel crisp and restrained—thin `1px` strokes, tight `8–12px` radii, instant `150ms` color shifts, and zero bouncy gimmicks.

### Buttons
Crisp single-row actions with centered icon+label alignment (`8px` gap) and built-in spinner loading states.
- **Shape:** Tight rounded rectangle (`8px` radius); heights `32px` (small, `12px` horizontal padding), `36px` (medium, `16px` horizontal padding), and `40px` (large, `20px` horizontal padding).
- **Primary:** Cobalt Ink fill (`#0050cb`), Pure Sheet text (`#ffffff`), shifting to Bright Cobalt (`#0066ff`) on hover.
- **Secondary:** Mist Tint fill (`#f0f3ff`), Deep Slate Ink text (`#111c2d`), `1px` Hairline Rule border (`#e2e8f0`), shifting to Hover Wash (`#eef2ff`).
- **Outline:** Pure Sheet fill (`#ffffff`), Deep Slate Ink text (`#111c2d`), `1px` Defined Stroke border (`#c2c6d8`), shifting to Hover Wash (`#eef2ff`).
- **Ghost:** Transparent fill, Graphite Ink text (`#424656`), shifting to Hover Wash (`#eef2ff`) and Deep Slate Ink text (`#111c2d`).
- **Danger:** Crimson Ink fill (`#ba1a1a`), Pure Sheet text (`#ffffff`), darkening to Deep Crimson (`#93000a`) on hover.
- **Focus / Disabled:** `2px` Cobalt Ink focus ring (`rgba(0, 80, 203, 0.30)`); disabled lowers opacity to `50%`.

### Chips & Badges
Compact pill indicators (`9999px` radius, `2px 10px` padding, `12px` medium type) with an optional `6px` leading status dot.
- **Neutral:** Mist Tint fill (`#f0f3ff`), Graphite Ink text (`#424656`), `1px` Hairline Rule border (`#e2e8f0`)—used for semester tags and resting metadata.
- **Primary / Pro:** Primary uses Cobalt Wash (`#e7eeff`) with Cobalt Ink text (`#0050cb`); `PRO` uses solid Cobalt Ink (`#0050cb`) with uppercase white text (`#ffffff`) and wider tracking.
- **Semantic:** Soft tinted backgrounds paired with high-contrast semantic inks (`success`, `warning`, `danger`); on photo grids, status badges appear only on `pending`, `processing`, and `failed` states so completed photos stay uncluttered.

### Cards / Containers
Flat Pure Sheet containers (`#ffffff`) framed by a `1px` Hairline Rule (`#e2e8f0`) and `12px` corners, with `20px` internal padding.
- **Subject Card:** Adds a signature `3px` flush top accent bar in the subject's chosen color, a `10px` matching dot beside the `15px` semibold title, a clamped 2-line description, and a `1px` top-bordered footer holding the semester pill and tabular monospace timestamp. Hover shifts the border to Defined Stroke (`#c2c6d8`) with zero shadow lift.

### Inputs / Fields
Structured single-line inputs, textareas, and selects that stay visually recessed at rest and brighten to Pure Sheet when active.
- **Style:** `8px` radius, `1px` Defined Stroke border (`#c2c6d8`), subtle Daylight Paper fill (`rgba(249, 249, 255, 0.5)`), `8px 12px` padding, Deep Slate Ink text (`#111c2d`), Muted Slate placeholders (`#727687`).
- **Focus:** Background snaps to Pure Sheet (`#ffffff`), border shifts to Cobalt Ink (`#0050cb`), and a subtle `2px` focus halo (`rgba(0, 80, 203, 0.15)`) appears over `150ms`.
- **Mobile & Disabled:** Enforces `16px` font size under `768px`; disabled state uses `50%` opacity.

### Navigation
- **Desktop Sidebar:** `1px` right-bordered Pure Sheet rail (`248px` expanded / `64px` collapsed over `200ms`). Active route links use Cobalt Wash (`#e7eeff`) with Cobalt Ink (`#0050cb`) semibold text (`13px`); inactive links use Graphite Ink (`#424656`) with Hover Wash (`#eef2ff`) hover fills.
- **Mobile Bottom Bar:** `72px` Pure Sheet bar with `1px` top border, `10px` icon labels (`#0050cb` active, `#727687` resting), and a centered `56px` circular Cobalt Ink Camera FAB elevated `20px` above the top edge with a subtle floating shadow and `0.95` active press scale.

### Bottom Sheet & Modal
Adaptive overlay that slides up as a swipe-dismissible drawer (`24px` top corners, `350ms cubic-bezier(0.32, 0.72, 0, 1)`) on mobile and scales in (`0.96 → 1`, `200ms cubic-bezier(0.16, 1, 0.3, 1)`) as a centered `max-w-lg` dialog (`16px` corners) on desktop, backed by a `40%` Deep Slate Ink blurred scrim.

### Source Citation Chip
Signature `Ask AI` evidence control positioned directly beneath cited answers.
- **Toggle:** `8px`-radius Daylight Paper button (`#f9f9ff`) with `1px` Hairline Rule border (`#e2e8f0`), `4px 10px` padding, `14px` image icon, `Sources (N)` label (`12px` medium), and rotating chevron (`200ms`).
- **Expanded Tray:** Reveals `80px × 80px` `12px`-radius source photo thumbnails (`1px` border shifting to Cobalt Ink `#0050cb` on hover) that open the full verifiable source photo modal on click.

## Do's and Don'ts

### Do:
- **Do** build every new screen from semantic tokens (`--color-canvas`, `--color-surface`, `--color-border`, `--color-ink`, `--color-primary`) so Daylight Paper and Pure Sheet layering stays consistent.
- **Do** pair `1px` hairline borders (`#e2e8f0` / `#c2c6d8`) with subtle surface contrast instead of card drop shadows.
- **Do** use JetBrains Mono with `tabular-nums` for quotas, timestamps, order codes, and VND pricing.
- **Do** keep `lucide-react` icons at `1.75px` stroke width and controls at `8px` radius inside `12px`-radius cards.
- **Do** surface asynchronous study states (`pending`, `processing`, `failed`, offline queue, quota notices) with soft semantic pills or banners—and hide status clutter once OCR completes.
- **Do** preserve `16px` minimum input text below `768px` and `env(safe-area-inset-bottom)` clearance on mobile navigation and sheets.

### Don't:
- **Don't** add ambient or colored drop shadows to stationary cards, panels, or chat bubbles—reserve shadows strictly for floating overlays (Camera FAB, popovers, and modal/bottom sheets).
- **Don't** introduce neon gradients, decorative glassmorphism, or bouncy spring animations that distract from lecture photos and study answers.
- **Don't** flood screens with Cobalt Ink (`#0050cb`) backgrounds or fill whole cards with user-selected subject colors; keep subject colors confined to `3px` accent strips and `10px` dots.
- **Don't** hardcode raw Tailwind grays (`slate-*`, `gray-*`) or arbitrary hex values where semantic tokens already exist.
- **Don't** spawn a second desktop sidebar on sub-views—mount contextual tools (like chat history and subject scope) into the unified sidebar slot.
