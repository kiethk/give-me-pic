# Multilingual UI & Study Studio Output Language — Phase I3 (Web App Localization, Landing Sync & Output Language Selector) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fully localize all Web authenticated dashboard, auth, and offline pages/components (`frontend/`) in `EN` + `VI` with zero SSR hydration warnings, bi-directional `Landing ↔ App` storage and account sync (`PATCH /api/auth/language`), scalable language switchers (Profile, desktop sidebar `menuitemradio` popover, mobile `<BottomSheet>` profile sheet, Auth pages), and the 9-language Study Studio `outputLanguage` selector in `frontend/components/studio/GenerateStudioModal.tsx`.

**Architecture:** `frontend/components/I18nProvider.tsx` wraps `frontend/app/layout.tsx` using `useSyncExternalStore` backed by an **in-memory locale override** (survives Safari private mode when `localStorage.setItem` throws; cleared on cross-tab `storage` events), with server snapshot `'en'` and client snapshot reading `localStorage['givemepic_locale']` → `localStorage['givemepic_landing_locale']` → `navigator.language` → `'en'`. `I18nProvider` updates `document.documentElement.lang = locale` inside `useEffect` **except when `usePathname() === '/'`** (so `LandingPageClient` exclusively owns `<html lang>` on `/`). Both `I18nProvider` and `LandingPageClient` import the shared `LOCALE_SYNC_EVENT` and `LOCALE_STORAGE_KEY` from `frontend/lib/i18n-sync.ts` (never `@/lib/i18n`), emit `LOCALE_SYNC_EVENT` on explicit writes, and clear `LandingPageClient`'s `inMemoryLocale` on receipt so SPA navigation between `/` and `/dashboard` stays 100% synced. Pure sync logic in `frontend/lib/i18n-sync.ts` imports ONLY `./i18n-engine.ts` (explicit `.ts`).

**Tech Stack:** Next.js 16.3 (`--webpack` App Router) / React 19 / TypeScript 5 / Tailwind v4 / TipTap v3 / Playwright / Node v24 `--experimental-strip-types --test`.

**Spec:** `docs/superpowers/specs/2026-12-26-multilingual-i18n-studio-language-design.md`

## Global Constraints

- Zero new runtime dependencies in `frontend/package.json` and do NOT add `"type": "module"`.
- Keep `frontend/app/page.tsx` zero-API-call SSR (`0` `/api/**` calls), preserve Landing Page guest default `'vi'`, keep `aria-label="Language"` on `LandingPageClient`'s toggle group (preserves `landing.spec.ts`), and keep all existing unit tests (`landing-i18n.test.ts`, `scrollytelling-math.test.ts`, `guide-markdown.test.ts`, `sm2-preview.test.ts`) passing.
- Never persist default/fallback locales to `localStorage` on initial mount; write `givemepic_locale` + `givemepic_landing_locale` ONLY on explicit user switch or when hydrating a valid non-null `profile.preferredLanguage` from the server.
- Pure Node v24 boundary: `frontend/lib/i18n-sync.ts` imports exclusively from `./i18n-engine.ts` (explicit `.ts`, NEVER `./i18n`). `LandingPageClient.tsx` imports `LOCALE_STORAGE_KEY` and `LOCALE_SYNC_EVENT` from `@/lib/i18n-sync` (never `@/lib/i18n`).
- Keep `frontend/locales/{en,vi}.json` 100% key + `*_one`/`*_other` + `{placeholder}` parity with **zero `·` (U+00B7)** characters anywhere in either file (reuse comma-separated `billing.freeLimitsSummary` / `billing.proLimitsSummary` / `billing.limit*` rows and plain upload hint copy). Whenever ANY key in the 4 shared namespaces (`language`, `time`, `billing`, `studioOutputLanguage`) is added/changed, mirror verbatim into `mobile/src/locales/{en,vi}.json` and run `cd mobile; npm test; npm run typecheck`.
- Never put `t` inside data-fetching `useCallback`/`useEffect` dependency arrays or TipTap `useMemo` `extensions` deps (use `tRef.current(...)` inside async catches so language switches never refetch or destroy TipTap undo/selection/draft state).
- Never run `git commit`, `git push`, or edit `docs/plan.md`, `.gitignore`, `.impeccable/config.json`, or `start-dev.bat` without explicit user confirmation. Also leave pre-existing uncommitted `frontend/lib/i18n-engine.ts` and `frontend/lib/i18n.test.ts` Hermes fallback edits untouched unless explicitly asked.

## Review Focus

1. **`<html lang>` ownership, SPA `Landing ↔ App` sync & Safari private-mode fallback (Task 1):** `I18nProvider` skips `document.documentElement.lang` when `usePathname() === '/'`; both `I18nProvider` and `LandingPageClient` listen to shared `LOCALE_SYNC_EVENT` (clearing `inMemoryLocale` on receipt); `I18nProvider`'s `useSyncExternalStore` maintains an in-memory override so `setLocale()` still updates UI when `localStorage.setItem` throws in Safari private mode.
2. **In-flight `PATCH` race, `billing-updated` snap-back & logout reset (Task 1):** Capture `requestUserId` and monotonic `requestId = ++syncSeqRef.current` BEFORE any async write; track `inFlightSyncCount` + `hasPendingSyncFailure` so concurrent `getProfile()` / `billing-updated` refreshes never revert an in-flight or failed offline toggle; call `syncServerProfile(null)` inside `dashboard/layout.tsx`'s `handleLogout` to prevent cross-account locale leak on shared browsers; store `syncFailed: boolean` (never stale `t(...)`).
3. **Expired-cookie `/` toggle & TipTap v3 node-view localization (Tasks 1 & 4):** `LandingPageClient` fires `PATCH /api/auth/language` ONLY on explicit toggle click when `isAuthenticated === true` (silent fail; Playwright mocks `PATCH /api/auth/language` in authenticated Landing sync tests). In `StudyGuideDocsEditor` + `tiptap-extensions.ts`, localize `SafeCropImageNodeView`, `InlineMathNodeView`, `BlockMathNodeView` via `useI18n()` and update empty-editor placeholder via CSS `data-placeholder` / DOM attribute — never recreate `extensions`.
4. **Structured upload-queue errors, standalone SM-2 phrase & Vietnamese `.md` slug (Tasks 2, 3, 4):** Expose `rateLimitSeconds` and structured `errorCode` (`'interrupted' | 'quota' | 'upload_failed'`) in `use-upload-queue.ts` and map `api-client.ts:uploadMedia` file-size error at the UI layer; render `computeEarliestReviewInLocalized` standalone (NO `"Next "` prefix, NO `" · "`); use `chat.age*` keys in `chat/page.tsx` (leaving shared `time` namespace untouched); normalize Vietnamese diacritics (`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d")`) before slugifying exported `.md` filenames in `guides/[id]/page.tsx`.
5. **ARIA menu semantics, mobile web switcher & Playwright E2E alignment (Tasks 1 & 5):** Implement `<LanguageMenuOption />` as `role="menuitemradio"` buttons (`aria-checked`) in BOTH the desktop sidebar popover AND mobile `<BottomSheet>` profile sheet in `dashboard/layout.tsx` (never a `<select>` inside `role="menu"`); keep `frontend/e2e/app.spec.ts`, `ui-layout.spec.ts`, and `landing.spec.ts` green under pinned `en-US` locale; mark `frontend/app/(auth)/layout.tsx` `"use client"`.

---

### Task 1: Web `I18nProvider`, Pure Sync Logic, API Contracts, Landing Sync, Dashboard Shell & Auth/Offline Pages

**Files:**
- Create: `frontend/lib/i18n-sync.ts` (imports ONLY `./i18n-engine.ts`; exports `LOCALE_SYNC_EVENT`, `LOCALE_STORAGE_KEY`, `LANDING_LOCALE_STORAGE_KEY`, `readStoredWebLocale`, `decideServerLanguageSync`, `shouldApplySyncResponse`)
- Create: `frontend/lib/i18n-sync.test.ts`
- Create: `frontend/components/I18nProvider.tsx`
- Create: `frontend/components/LanguageSwitcher.tsx` (`<LanguageToggleChip />` driven by `SUPPORTED_LOCALES` for Auth pages, `<LanguageSelect />` for Profile, `<LanguageMenuOption />` `role="menuitemradio"` buttons driven by `SUPPORTED_LOCALES` for Sidebar & mobile `<BottomSheet>`)
- Modify: `frontend/lib/api-client.ts` (`UserProfile.preferredLanguage?: string | null`, `updatePreferredLanguage(language: UiLocale): Promise<UserProfile>`, optional `outputLanguage?: StudioOutputLanguageCode` on `generateStudyGuide`, `generateFlashcardDeck`, `generateQuiz`)
- Modify: `frontend/app/layout.tsx` (wrap `<I18nProvider>`)
- Modify: `frontend/components/landing/LandingPageClient.tsx` (import `LOCALE_STORAGE_KEY` & `LOCALE_SYNC_EVENT` from `@/lib/i18n-sync`, write both storage keys on explicit click, clear `inMemoryLocale` on `LOCALE_SYNC_EVENT`, keep `aria-label="Language"`, fire non-blocking `updatePreferredLanguage(next)` silently only when `isAuthenticated === true` on explicit click)
- Modify: `frontend/app/dashboard/layout.tsx` (sync `profile` into `I18nProvider`, call `syncServerProfile(null)` inside `handleLogout`, localize nav links, mount `<LanguageMenuOption />` in BOTH desktop `role="menu"` popover AND mobile `<BottomSheet>` profile sheet, localize capture/profile sheets)
- Modify: `frontend/app/(auth)/layout.tsx` (add `"use client"` or extract client branding child), `login/page.tsx`, `register/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`
- Modify: `frontend/components/GoogleSignInButton.tsx`, `frontend/components/BottomSheet.tsx`, `frontend/app/offline/page.tsx`
- Modify: `frontend/locales/en.json`, `frontend/locales/vi.json` (mirror any shared-namespace edit verbatim into `mobile/src/locales/{en,vi}.json`)

**Interfaces:**
- Consumes: `frontend/lib/i18n-engine.ts` (for `i18n-sync.ts`) and `frontend/lib/i18n.ts` (for `I18nProvider.tsx` & components)
- Produces:
  - `frontend/lib/i18n-sync.ts`: `LOCALE_SYNC_EVENT = 'givemepic-locale-sync'`, `LOCALE_STORAGE_KEY`, `LANDING_LOCALE_STORAGE_KEY`, `readStoredWebLocale(appRaw, landingRaw, navigatorTag?): UiLocale`, `decideServerLanguageSync({ serverPreferred, serverUserId, lastSyncedUserId, hasPendingSyncFailure, inFlightSyncCount, currentLocale }): { nextLocale: UiLocale | null; shouldPersist: boolean; shouldResetSyncState: boolean }`, `shouldApplySyncResponse({ requestId, latestRequestId, requestUserId, currentUserId }): boolean`
  - `frontend/components/I18nProvider.tsx`: `I18nProvider`, `useI18n()` (`locale`, `bcp47`, `t`, `setLocale`, `syncServerProfile`, `syncError`, `clearSyncError`)
  - `frontend/components/LanguageSwitcher.tsx`: `<LanguageToggleChip />`, `<LanguageSelect />`, `<LanguageMenuOption />`
  - `frontend/lib/api-client.ts`: `updatePreferredLanguage(language: UiLocale): Promise<UserProfile>`

- [ ] **Step 1: Write failing unit tests in `frontend/lib/i18n-sync.test.ts`**

Cover `readStoredWebLocale` (`givemepic_locale` > `givemepic_landing_locale` > `navigatorTag` > `'en'`, invalid strings ignored), `decideServerLanguageSync` (null server keeps local, non-null overrides, `inFlightSyncCount > 0` blocks snap-back, `hasPendingSyncFailure` blocks same-user snap-back, user switch / `null` logout resets state), and `shouldApplySyncResponse` (stale ID & wrong user rejected).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend; node --experimental-strip-types --test lib/i18n-sync.test.ts`
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `i18n-sync.ts`, API updates, `I18nProvider.tsx`, `LanguageSwitcher.tsx`, Landing sync, Dashboard shell, Auth & Offline pages**

- [ ] **Step 4: Run verification**

Run: `cd frontend; npm test; npx tsc --noEmit; npm run lint` (+ `cd mobile; npm test; npm run typecheck` if shared namespaces changed)
Expected: ALL pass, exit `0`.

---

### Task 2: Web Subjects, Media Previewers, Upload Queue & Unsorted Localization

**Files:**
- Modify: `frontend/lib/use-upload-queue.ts` (expose structured `rateLimitSeconds: number | null` and `errorCode?: 'interrupted' | 'quota' | 'upload_failed'` alongside backward-compatible `errorMessage` strings; keep `lib/upload-queue.ts` untouched)
- Modify: `frontend/app/dashboard/page.tsx`, `frontend/app/dashboard/subjects/[id]/page.tsx`, `frontend/app/dashboard/unsorted/page.tsx`, `frontend/app/dashboard/upload/page.tsx`
- Modify: `frontend/components/DocumentDetailModal.tsx`
- Modify: `frontend/components/preview/DocxPreview.tsx`, `ImageZoomViewer.tsx`, `PdfCanvasViewer.tsx`, `PdfThumbnail.tsx`, `PptxSlideDeck.tsx`
- Modify: `frontend/locales/en.json`, `frontend/locales/vi.json` (mirror any shared-namespace edit verbatim into `mobile/src/locales/{en,vi}.json`)

- [ ] **Step 1: Localize all 11 files**

Map `use-upload-queue.ts` structured codes (`rateLimitSeconds`, `errorCode`) and `api-client.ts:uploadMedia` file-size error cleanly at UI layer; replace raw English relative times with `formatRelativeTimeLocalized`; use `tRef` in async fetches.

- [ ] **Step 2: Run verification**

Run: `cd frontend; npm test; npx tsc --noEmit; npm run lint`
Expected: ALL pass, exit `0`.

---

### Task 3: Web Ask AI Chat & Citations Localization

**Files:**
- Modify: `frontend/app/dashboard/chat/page.tsx`, `frontend/components/CitationPreviewModal.tsx`
- Modify: `frontend/locales/en.json`, `frontend/locales/vi.json`

- [ ] **Step 1: Localize both chat files**

Move module-level prompt/label constants inside components via `useI18n()`; use `tRef` in async fetches; replace `formatCompactRelativeAge` using dedicated `chat.age*` keys (keeps shared `time` namespace untouched and preserves compact sidebar row widths); localize streaming, stop/retry/copy, scope, folders, citations, and empty states.

- [ ] **Step 2: Run verification**

Run: `cd frontend; npm test; npx tsc --noEmit; npm run lint`
Expected: ALL pass, exit `0`.

---

### Task 4: Web Study Studio Hub, Output Language Selector, Guides, TipTap Node Views, Flashcards & Quizzes Localization

**Files:**
- Modify: `frontend/components/studio/GenerateStudioModal.tsx` (add `<Select>` for **Output language** right below Title/Count controls powered by `STUDIO_OUTPUT_LANGUAGES`, default `'auto'`, reset to `'auto'` on open, use template literal `` t(`studioOutputLanguage.${opt.code}`) ``, pass `outputLanguage` into `generateStudyGuide`, `generateFlashcardDeck`, `generateQuiz`; add missing `studio.*` keys `typeGuideDesc`, `typeDeckDesc`, `typeQuizDesc`, count labels, `loadingSources`, `autoIncludeHint`, `noActiveSubjects`, singular photo badge; keep source selection **optional** on Web)
- Modify: `frontend/components/studio/tiptap-extensions.ts` (call `useI18n()` inside `SafeCropImageNodeView`, `InlineMathNodeView`, and `BlockMathNodeView` — localizes all ~10 figure/LaTeX strings without recreating extensions)
- Modify: `frontend/components/studio/StudyGuideDocsEditor.tsx` (do NOT put `t` in `useMemo(..., [safeMarked])` `extensions` deps — localize empty-editor placeholder via CSS `data-placeholder` / DOM attribute)
- Modify: `frontend/app/dashboard/studio/page.tsx`, `guides/[id]/page.tsx` (normalize Vietnamese diacritics `.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d")` before `.md` export slugifying), `decks/[id]/page.tsx` (render `computeEarliestReviewInLocalized` standalone with NO `"Next "` prefix and NO `" · "`), `review/page.tsx`, `quizzes/[id]/page.tsx`
- Modify: `frontend/components/studio/FlashcardSessionPlayer.tsx`, `QuizLearnPlayer.tsx`, `QuizResultsSummary.tsx`, `QuizTestPlayer.tsx`
- Modify: `frontend/locales/en.json`, `frontend/locales/vi.json`

- [ ] **Step 1: Add the 9-language Output language selector & localize all Studio + TipTap files**

Replace every `badge.toLowerCase()`, `previewSm2Interval`, `formatNextReviewBadge`, and hardcoded English date formatting with `frontend/lib/i18n-format.ts`. Keep `lib/sm2-preview.ts` and `components/studio/guide-markdown.ts` exports backward-compatible. Use `tRef` in all data fetches so TipTap drafts and source selections are never clobbered.

- [ ] **Step 2: Run verification**

Run: `cd frontend; npm test; npx tsc --noEmit; npm run lint`
Expected: ALL pass, exit `0`.

---

### Task 5: Web Profile Language Selector, `UpgradeProModal` Localization, Cross-App Sync, Build & Playwright E2E

**Files:**
- Modify: `frontend/app/dashboard/profile/page.tsx` (add `<LanguageSelect />` row using `SUPPORTED_LOCALES` + inline non-blocking `syncError`, localize Account/Security/Usage/Sign out, replace `·` upload hint with comma phrasing)
- Modify: `frontend/components/UpgradeProModal.tsx` (consume comma-separated `billing.freeLimitsSummary` / `billing.proLimitsSummary` / `billing.limit*` keys with zero `·`; mirror any shared-namespace additions verbatim into `mobile/src/locales/{en,vi}.json`)
- Modify (if selectors drift against localized copy): `frontend/e2e/app.spec.ts`, `frontend/e2e/ui-layout.spec.ts`, `frontend/e2e/landing.spec.ts` (mock `PATCH /api/auth/language` in authenticated Landing sync test so Chromium emits zero 401 console errors)

- [ ] **Step 1: Localize Profile & `UpgradeProModal` + sync any shared-namespace changes to `mobile/src/locales/`**

- [ ] **Step 2: Run full Phase I3 verification gate**

1. `cd frontend; npm test; npx tsc --noEmit; npm run lint; npm run build`
2. `cd mobile; npm test; npm run typecheck` (confirm cross-app parity!)
3. Static scan across `frontend/locales/{en,vi}.json`: confirm `0` `·` (U+00B7) characters.
4. Playwright E2E verification (`en-US` pinned for existing tests + `EN ↔ VI` switching, `Landing ↔ App` storage sync `givemepic_landing_locale` + `givemepic_locale`, reload persistence, zero hydration warnings, `PATCH /api/auth/language` mocked on expired/mock cookie test).

---

## Doubt-Driven Reconciliation (Cycle 1 — Single-Model Only; Cross-Model Skipped by User)

- **Applied (13 Valid + actionable):**
  1. Shared `LOCALE_SYNC_EVENT` + skip `<html lang>` in `I18nProvider` on `/` (`#1`, `#13`).
  2. In-memory override for Safari private mode + `inFlightSyncCount` race guard + `syncServerProfile(null)` on logout (`#2`).
  3. Explicit-click-only `PATCH` on `/` + mock in Playwright + keep `aria-label="Language"` & update `app.spec.ts` selectors (`#3`, `#6`).
  4. Added `tiptap-extensions.ts` (`useI18n()` in node views) + CSS `data-placeholder` (never recreate TipTap `extensions`) (`#4`).
  5. Added `use-upload-queue.ts` structured `rateLimitSeconds` & `errorCode` + `uploadMedia` file-size error mapping (`#5`).
  6. `role="menuitemradio"` `<LanguageMenuOption />` in BOTH desktop popover and mobile `<BottomSheet>` (`#7`).
  7. Missing `GenerateStudioModal` `studio.*` keys + keep source selection optional on Web (`#8`).
  8. `chat.age*` compact keys leaving shared `time` namespace untouched (`#9`).
  9. Standalone `computeEarliestReviewInLocalized` (no `"Next "` prefix) + Vietnamese NFD `.md` export slug (`#10`).
  10. `"use client"` on `(auth)/layout.tsx` + zero `·` in `UpgradeProModal` & `profile/page.tsx` (`#11`, `#12`).

## Self-Review Check (Completed)

1. **Spec coverage:** Complete Phase I3 scope (`I18nProvider`, zero-API-call SSR Landing sync, scalable switchers in Profile/Sidebar/Mobile-sheet/Auth, 9-language Study Studio `outputLanguage` selector, full Web localization incl. TipTap node views & upload queue).
2. **Step scan:** Exact paths, exact storage/event constants, exact ARIA & TipTap constraints, unambiguous verification commands.
3. **Type consistency:** Matches Phase I1 `i18n-engine.ts` / `i18n-format.ts` / `i18n.ts` and Phase I2 `i18n-sync.ts` patterns.
4. **Review Focus:** All 5 failure modes pinned to concrete tests/gates.
5. **Proportion:** Concise contracts and verification steps; zero full-file dumps.
