---
title: Landing page uses phone-in-hand classroom scrollytelling instead of floating 3D sheets
author: Kiethk
date: 2026-12-18
branch: main
id: l-19fb6faa
scope: repo
status: active
src: agent
touches:
  - frontend/app/dashboard/layout.tsx
  - frontend/app/dashboard/profile/page.tsx
  - frontend/app/page.tsx
  - frontend/package-lock.json
  - frontend/package.json
---

## Decided
- Landing page at rontend/app/page.tsx and rontend/components/landing/ uses an Apple-style photorealistic scrollytelling experience: a hand holding a smartphone aimed at a real daylight lecture whiteboard background; scrolling animates the thumb tapping the Cobalt shutter button (camera flash + OCR capture), then the hand recedes while the same smartphone glides smoothly to the right column showing live HTML Give Me Pic Mobile PWA screens beside narrative feature copy on the left.
- Keep VI default + VI | EN toggle, auth-aware CTAs, exact BillingPlan.java Free/Pro pricing, FAQ, Footer, and 401 -> /login dashboard redirects.

## Tried and ruled out
- Abstract floating 3D paper sheets rendered in Three.js (StudyDesk3DCanvas.tsx / scene-textures.ts): rejected by the user as visually uncompelling compared to a grounded real-world classroom capture story with a phone-in-hand transitioning into live product UI. Uninstall 	hree and remove those files when replacing with the phone-in-hand scrollytelling implementation.

## Watch out
- Do not render human hands with raw procedural Three.js geometry (uncanny) or bake app screens into low-res textures; keep the phone screen as crisp live HTML UI aligned cleanly with the lecture backdrop and hand/thumb layers.
