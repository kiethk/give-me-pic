---
title: Avoid decorative colored dots and rainbow subject stripes across UI
author: Kiethk
date: 2026-12-14
branch: main
id: l-8beba7c9
scope: repo
status: active
src: agent
touches:
  - frontend/app/dashboard/chat/page.tsx
  - frontend/app/dashboard/upload/page.tsx
  - "frontend/app/dashboard/subjects/[id]/page.tsx"
  - frontend/app/dashboard/unsorted/page.tsx
  - frontend/app/dashboard/page.tsx
---

User explicitly corrected UI style: avoid decorative colored dots and rainbow subject color stripes because they look AI-generated. Prefer plain subject name text, crisp plain-text status badges, and clean monochrome Lucide icons (Folder/FolderOpen/Layers) on monochrome hairline cards. Keep colorHex defaulted to '#0050cb' in Subject CreateSubjectInput/UpdateSubjectInput API payloads for backend compatibility without rendering color dots or swatch pickers.
