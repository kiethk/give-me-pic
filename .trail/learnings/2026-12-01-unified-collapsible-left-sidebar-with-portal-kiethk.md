---
title: Unified collapsible left sidebar with portal chat history replaces desktop topbar
author: Kiethk
date: 2026-12-01
branch: main
id: l-1df814e7
scope: repo
status: active
replaces: l-15013e38
src: agent
touches:
  - frontend/DESIGN.md
  - frontend/app/(auth)/login/page.tsx
  - frontend/app/(auth)/register/page.tsx
  - frontend/app/dashboard/chat/page.tsx
  - frontend/app/dashboard/layout.tsx
  - frontend/app/dashboard/page.tsx
  - frontend/app/dashboard/profile/page.tsx
  - "frontend/app/dashboard/subjects/[id]/page.tsx"
  - frontend/app/dashboard/upload/page.tsx
  - frontend/app/globals.css
---

## Decided
- Replaced the desktop topbar with a single collapsible Left Sidebar in DashboardLayout exposing a DOM portal slot via DashboardShellContext so ChatPage mounts its history and scope only when viewing /dashboard/chat.
- Kept mobile navigation as topbar + bottom nav + Camera FAB + BottomSheet.

## Tried and ruled out
- Keeping desktop topbar with stranded narrow single-column Upload/Profile pages and 190+ hardcoded hex colors.
- Side-by-side dual sidebars (nav sidebar + separate chat history sidebar): avoided by embedding chat history inside the unified sidebar portal only on /dashboard/chat.
