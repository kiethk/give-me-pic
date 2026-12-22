---
title: Landing page uses GSAP Raise-to-Shoot with real Mobile PWA captures
author: Kiethk
date: 2026-12-22
branch: main
id: l-bc51c0bb
scope: repo
status: active
replaces: l-19fb6faa
src: agent
touches:
  - docs/plan.md
  - frontend/app/dashboard/layout.tsx
  - frontend/app/dashboard/profile/page.tsx
  - frontend/app/globals.css
  - frontend/app/page.tsx
  - frontend/package-lock.json
  - frontend/package.json
---

## Decided
- `frontend/app/page.tsx`, `frontend/components/landing/PhoneScrollytellingHero.tsx`, `PhoneScreenViews.tsx`, and `LandingPageClient.tsx` implement an Apple-minimalist Editorial Daylight Raise-to-Shoot scrollytelling landing page using lazily loaded `gsap` + `ScrollTrigger` (`scrub: 0.75`, gated on `!reducedMotion`).
- Phone screens in `PhoneScreenViews.tsx` display real `390x800 @2x` Retina screenshots captured from the live Mobile PWA (`frontend/public/landing/screens/mobile-upload.webp`, `mobile-ask-ai.webp`, `mobile-studio.webp`), paired with a borderless 3-step vertical typographic rail using plain student language (no RAG/BBox/SM-2 jargon), a quiet capability strip, verbatim `BillingPlan.java` Free/Pro pricing, and smooth `inert`-guarded FAQ.
- Keep `VI` default + `VI | EN` `localStorage` toggle, auth-aware CTAs, zero `/api/**` calls on `/`, and `401 -> /login` redirects in `frontend/app/dashboard/layout.tsx` and `frontend/app/dashboard/profile/page.tsx`.

## Tried and ruled out
- Three.js floating 3D paper sheets (`StudyDesk3DCanvas.tsx`): rejected as uncompelling compared to real classroom phone-in-hand capture; `three` uninstalled.
- Hand-coded miniature fake app screens inside the phone & repetitive Bento `#features` text walls: rejected by the user as wordy, hard to scan, and mismatched from the real Mobile PWA layout (which has a raised 56px circular Cobalt Camera FAB in the bottom nav).
- Translating a separate thumb PNG away from an unmasked palm at tap peak: exposed upper-right palm web skin and knuckle notches; fixed by calibrating tap peak to exact `0deg / 0%` in `scrollytelling-math.ts` (`HAND_LAYER_CSS`, `THUMB_POSE`) and trimming protruding upper-right palm skin from `hand-hold-back.png`.

## Watch out
- Keep `--phone-h: clamp(460px, calc((100svh - 64px) * 0.68), 540px)` and `start: "top 64px"` so 100% of the phone, shutter button, and bottom nav never clip on `1280x800` or `1366x768`.
- When updating `frontend/public/landing/hand-*.png`, bump the `?v=` query parameter in `PhoneScrollytellingHero.tsx` to bust browser image cache.
