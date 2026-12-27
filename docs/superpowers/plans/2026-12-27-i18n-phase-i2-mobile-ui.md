# Multilingual UI & Study Studio Output Language — Phase I2 (Mobile App Localization & Output Language Selector) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fully localize all screens and components in `mobile/` (`EN` + `VI`) with zero-flash splash hydration, cross-device `PATCH /api/auth/language` sync, a scalable `<LanguagePickerSheet />` in Profile plus a registry-driven toggle on Auth screens, and the 9-language Study Studio `outputLanguage` selector in `GenerateStudioModal.tsx`.

**Architecture:** `I18nProvider` sits strictly in the chain `GestureHandlerRootView > SafeAreaProvider > AuthProvider > I18nProvider > BillingProvider > UploadQueueProvider > RootNavigator` inside `mobile/app/_layout.tsx` (so `<UpgradeProModal>` rendered inside `BillingProvider` and upload notices inside `UploadQueueProvider` can call `useI18n()`). `I18nProvider` reads `AsyncStorage.getItem(LOCALE_STORAGE_KEY)` in parallel with `AuthProvider`, waits until **both** storage and `!isAuthLoading` settle, reconciles `resolveInitialLocale`, and only then flips `isHydrated = true` to hide the splash screen (zero 1-frame flash). Pure sync/lifecycle logic lives in `mobile/src/lib/i18n-sync.ts`, importing **only** `./i18n-engine.ts` (explicit `.ts`, never `./i18n` which imports JSON without attributes) so Node v24 `--experimental-strip-types --test` executes it directly.

**Tech Stack:** React Native 0.88 / Expo 58 (Expo Go) / TypeScript 6 / `@react-native-async-storage/async-storage` / `lucide-react-native` / Node v24 `--experimental-strip-types --test`.

**Spec:** `docs/superpowers/specs/2026-12-26-multilingual-i18n-studio-language-design.md`

## Global Constraints

- Zero new runtime or native dependencies in `mobile/package.json`.
- Pure Node v24 boundary: `mobile/src/lib/i18n-sync.ts` imports exclusively from `./i18n-engine.ts` (explicit `.ts` extension, zero JSON/RN imports). `I18nContext.tsx` (React/Metro runtime) imports from `../lib/i18n`.
- Never persist fallback/default locales to `AsyncStorage` on initial mount; persist ONLY on explicit user selection (`setLocale`) or when hydrating a valid non-null `user.preferredLanguage`. Wrap `AsyncStorage.getItem` / `setItem` in `try/catch` and `SplashScreen.hideAsync().catch(() => {})`.
- When `user.preferredLanguage` is `null`, preserve the user's local pre-login AsyncStorage choice without firing `PATCH /api/auth/language`.
- Locked Mobile UI rules (preserved across every migrated screen): ZERO `Alert.alert`, ZERO `·` (U+00B7) middle-dots, ZERO colored subject dots, ZERO fluff subtitles on `ActionSheet`, 3-row `SubjectCard` & `StudioArtifactCard` (no left icon on studio card), `Change password` stays collapsed behind `<BottomSheet>`, touch targets `>= 44pt`, compact Vietnamese copy verified at `375×667`.
- **Explicit catalog expansion & parity:** Phase I1 catalogs are missing ~150–200 rendered UI keys (including `subjects.archiveSubject` — NEVER substitute `Delete` for `Archive` — and ~25+ VietQR/limit-table keys in `billing` for `UpgradeProModal`). Keep 100% `en ↔ vi` key + `*_one`/`*_other` + `{placeholder}` parity with zero `·` characters. Whenever ANY task modifies the 4 shared namespaces (`language`, `time`, `billing`, `studioOutputLanguage`), mirror verbatim into `frontend/locales/{en,vi}.json` and run `cd frontend; npm test` at the end of that task.
- Keep pure tested helpers (`format-time.ts`, `sm2-preview.ts`, `billing-helpers.ts`, `media-filters.ts`, `guide-markdown.ts`, `media-picker.ts`, `upload-queue.ts`, `citation-helpers.ts`, `chat-folders.ts`) backward-compatible so all 141 existing unit tests keep passing; map status/plan/validation/error codes to `t(...)` at the UI layer (or pass optional `bcp47`/`locale` where safe).
- Never run `git commit`, `git push`, or edit `docs/plan.md`, `.gitignore`, `.impeccable/config.json`, or `start-dev.bat` without explicit user confirmation.

## Review Focus

1. **Zero-flash hydration, late-storage guard & mount-write safety (Task 1):** Wait for BOTH `AsyncStorage.getItem` AND `!isAuthLoading` before flipping `isHydrated = true` (zero 1-frame flash for returning `'vi'` users on `'en'` devices); never write default/fallback locales on mount; guard late `AsyncStorage.getItem` resolution with `didUserSetRef`; never hang splash if storage rejects.
2. **Offline PATCH failure, stale races, `refreshProfile()` snap-back & cross-account isolation (Task 1):** Store `syncFailed: boolean` (never capture stale `t('language.syncFailed')` inside `setLocale`), derive `syncError = syncFailed ? t('language.syncFailed') : null` on render, clear `syncFailed` on every `setLocale` and `user?.userId` change, wrap `AsyncStorage.setItem` in `try/catch` so restricted Web storage never aborts `PATCH`, capture `requestUserId` alongside monotonic `syncSeqRef` (ignoring stale or wrong-user responses), and track `lastSyncedUserIdRef` + `hasPendingSyncFailureRef` so subsequent `refreshProfile()` calls for the same user never revert an unsynced local language choice.
3. **Single-button `ConfirmSheet`, iOS nested `<Modal>` freeze & TS6 template literals (Tasks 1 & 4):** Replace only `"Cancel"` inside `ActionSheet` and default only `ConfirmSheet`'s `confirmLabel ?? t('common.ok')` (leave `cancelLabel` strictly optional so single-button alert sheets stay single-button); implement `GenerateStudioModal` output-language selector as an **inline collapsible list** (`outputLanguageListOpen`) inside the existing `<BottomSheet>` (mutually closing `subjectListOpen`, resetting both on open/close — ZERO nested `<Modal>` on iOS); call `` t(`studioOutputLanguage.${opt.code}`) `` (template literal, never `+` concatenation).
4. **SM-2 grammar & helper boundaries without English slicing (Tasks 2, 3, 4, 5):** In `decks/[id].tsx`, use `computeEarliestReviewInLocalized` / `formatReviewInLocalized` so parentheticals render `"(Review in 6d)"` / `"(Ôn sau 6 ngày)"` (zero `"Next review In 6d"` concatenation); in `FlashcardSessionPlayer.tsx`, use `t('flashcards.knowReviewIn', { interval: formatSm2IntervalLocalized(currentCard, 'good', t) })`; localize `billing-helpers` plan/expiry labels, `media-filters` status badges (keeping `badge.label === 'Failed'` control flow intact), `guide-markdown` validation errors + `<html lang>`, `QuizResultsSummary` attempt timestamps (`bcp47`), `authNotice` as `TranslationKey`, and `media-picker`/`upload-queue` client validation messages.
5. **375px layout hygiene, module constants & registry-driven switcher (Tasks 1–5):** Move module-level label maps (`TAB_TITLES`, `FILTER_CHIPS` + `No ${filter} items`, `STARTER_PROMPTS` + `'(Generation stopped)'`, `QUEUE_STATUS_BADGES`, `'Unassigned'`) inside `useI18n()` components; keep compact localized age in `ChatHistorySheet` + map all 3 `folder.isAllSubjects` sites to `t('chat.scopeAll')`; suppress duplicate `"English"` subtitle in `LanguagePickerSheet` when `englishLabel === nativeLabel`; drive `LanguageToggleChip` from `SUPPORTED_LOCALES`; enforce `0 Alert.alert` and `0 ·` (U+00B7).

---

### Task 1: Mobile `I18nProvider`, Pure Sync Logic, API Contracts, Splash Gate & Auth/Tabs Shell

**Files:**
- Create: `mobile/src/lib/i18n-sync.ts` (imports ONLY `./i18n-engine.ts`)
- Create: `mobile/tests/i18n-sync.test.ts`
- Create: `mobile/src/context/I18nContext.tsx`
- Create: `mobile/src/components/LanguagePickerSheet.tsx`
- Modify: `mobile/src/types/api.ts` (`UserProfile.preferredLanguage?: string | null`)
- Modify: `mobile/src/lib/auth-api.ts` (`updateLanguageRequest(language: UiLocale)`)
- Modify: `mobile/src/lib/studio-api.ts` (optional `outputLanguage?: StudioOutputLanguageCode` on `generateStudyGuide`, `generateFlashcardDeck`, `generateQuiz`)
- Modify: `mobile/src/context/AuthContext.tsx` (`preferredLanguage: null` in fallback `setUser` objects, expose `updateUserPreferredLanguage(language: string | null)`, type `authNotice` as `TranslationKey | null` or code mapped in `login.tsx`)
- Modify: `mobile/app/_layout.tsx` (exact nesting: `GestureHandlerRootView > SafeAreaProvider > AuthProvider > I18nProvider > BillingProvider > UploadQueueProvider > RootNavigator`; gate `isReady` on `isI18nHydrated` + wrap `SplashScreen.hideAsync().catch(() => {})`)
- Modify: `mobile/app/(tabs)/_layout.tsx` (move `TAB_TITLES` inside component via `useI18n()`)
- Modify: `mobile/app/(auth)/login.tsx`, `mobile/app/(auth)/register.tsx`, `mobile/app/(auth)/forgot-password.tsx`, `mobile/app/(auth)/reset-password.tsx`
- Modify: `mobile/src/components/AuthBackdropShell.tsx`, `mobile/src/components/GoogleSignInButton.tsx`
- Modify: `mobile/src/components/ui/ActionSheet.tsx` (default `ActionSheet` `"Cancel"` and `ConfirmSheet` `confirmLabel ?? t('common.ok')` ONLY; leave `cancelLabel` strictly optional!)
- Modify: `mobile/src/components/ui/HeaderBar.tsx` (`"Open profile"`), `mobile/src/components/ui/BottomSheet.tsx` (`"Close sheet"`, `"Close"`)
- Modify: `mobile/src/locales/en.json`, `mobile/src/locales/vi.json` (+ mirror shared namespaces to `frontend/locales/{en,vi}.json` if touched)

**Interfaces:**
- Consumes: `mobile/src/lib/i18n-engine.ts` (for `i18n-sync.ts`) and `mobile/src/lib/i18n.ts` (for `I18nContext.tsx` & UI components)
- Produces:
  - `mobile/src/lib/i18n-sync.ts`:
    - `decideInitialHydration(storedRaw: string | null | undefined, deviceTag?: string | null): { locale: UiLocale; shouldPersist: boolean }` (`shouldPersist` always `false`)
    - `decideServerLanguageSync(params: { serverPreferred: string | null | undefined; serverUserId: string | null; lastSyncedUserId: string | null; hasPendingSyncFailure: boolean; currentLocale: UiLocale }): { nextLocale: UiLocale | null; shouldPersist: boolean; shouldResetSyncState: boolean }`
    - `shouldApplySyncResponse(params: { requestId: number; latestRequestId: number; requestUserId: string | null; currentUserId: string | null }): boolean`
  - `mobile/src/context/I18nContext.tsx`:
    - `I18nContextValue { locale: UiLocale; bcp47: string; isHydrated: boolean; syncError: string | null; clearSyncError: () => void; t: TranslateFn; setLocale: (next: UiLocale) => Promise<void> }`
    - `I18nProvider` & `useI18n()`
  - `mobile/src/components/LanguagePickerSheet.tsx`:
    - `<LanguagePickerSheet visible onClose />` (scrollable `<BottomSheet>` radio list from `SUPPORTED_LOCALES`; hides `englishLabel` subtitle when `item.englishLabel === item.nativeLabel`; `>= 44pt` rows)
    - `<LanguageToggleChip />` (driven from `SUPPORTED_LOCALES`: cycles between 2 locales or opens `<LanguagePickerSheet />` when `SUPPORTED_LOCALES.length > 2`; positioned cleanly with safe-area alignment in `AuthBackdropShell` / auth card top-right, `>= 44pt` hit target)
  - `auth-api.ts`: `updateLanguageRequest(language: UiLocale): Promise<UserProfile>`
  - `studio-api.ts`: optional `outputLanguage?: StudioOutputLanguageCode` on `generateStudyGuide`, `generateFlashcardDeck`, `generateQuiz`

- [ ] **Step 1: Write failing unit tests in `mobile/tests/i18n-sync.test.ts`**

Cover:
- `decideInitialHydration`: empty/corrupt storage uses `detectDeviceLocale(deviceTag)` or `'en'` with `shouldPersist: false`; valid `'vi'` returns `{ locale: 'vi', shouldPersist: false }`.
- `decideServerLanguageSync`: `serverPreferred: null` keeps local `'vi'` (`nextLocale: null, shouldPersist: false`); `serverPreferred: 'en'` overrides local `'vi'` (`nextLocale: 'en', shouldPersist: true`); `' VI '` normalizes to `'vi'`; corrupt `'fr'` leaves local unchanged; same-user `refreshProfile()` when `hasPendingSyncFailure: true` does NOT snap back (`nextLocale: null`); different-user login sets `shouldResetSyncState: true` and applies new user's `serverPreferred`.
- `shouldApplySyncResponse`: drops stale request IDs (`1 < 3 -> false`) AND drops wrong-user responses (`'userA' !== 'userB' -> false`).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile; node --experimental-strip-types --test tests/i18n-sync.test.ts`
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `i18n-sync.ts`, API/Auth updates, `I18nContext.tsx`, `LanguagePickerSheet.tsx`, splash gate & Auth/Tabs/UI shell**

Note: drop no-op `EmptyState.tsx`. Keep `didUserSetRef`, `syncSeqRef`, `currentUserIdRef`, `lastSyncedUserIdRef`, `hasPendingSyncFailureRef`, and `syncFailed: boolean` inside `I18nProvider`. Wrap `AsyncStorage.getItem`/`setItem` in `try/catch` and wait for both storage read AND `!isAuthLoading` before setting `isHydrated = true`.

- [ ] **Step 4: Run tests and typecheck**

Run: `cd mobile; npm test; npm run typecheck` (plus `cd frontend; npm test` if any shared namespace changed)
Expected: ALL tests pass (`141` existing + new `i18n-sync.test.ts`) and `tsc --noEmit` exits `0`.

---

### Task 2: Subjects, Media Gallery, Camera, Upload Queue & Unsorted Localization

**Files:**
- Modify: `mobile/app/(tabs)/subjects.tsx` (use `subjects.archiveSubject`, NOT `deleteSubject`)
- Modify: `mobile/app/subjects/[id].tsx` (move `FILTER_CHIPS` inside component; replace `` `No ${filter} items` `` with per-filter keys)
- Modify: `mobile/app/unsorted.tsx`, `mobile/app/upload.tsx` (move `QUEUE_STATUS_BADGES` inside component), `mobile/app/camera.tsx`
- Modify: `mobile/src/context/UploadQueueContext.tsx` (localize the 3 user-facing strings at lines 134, 146, 229, including `rateLimitNotice` and 402 notice passed to `UpgradeProModal`)
- Modify: `mobile/src/components/SubjectFormModal.tsx`, `mobile/src/components/SubjectPickerSheet.tsx`, `mobile/src/components/CaptureSheet.tsx`, `mobile/src/components/MediaDetailModal.tsx`, `mobile/src/components/MediaRowCard.tsx`, `mobile/src/components/PhotoGrid.tsx`
- Modify: `mobile/src/locales/en.json`, `mobile/src/locales/vi.json` (add all missing UI keys cleanly, including `subjects.archiveSubject`; mirror any shared-namespace change to `frontend/locales/{en,vi}.json`)

**Interfaces:**
- Consumes: `useI18n()`, `formatRelativeTimeLocalized` from `mobile/src/lib/i18n-format.ts`
- Helper contract: Keep `media-filters.ts`, `media-picker.ts`, and `upload-queue.ts` backward-compatible for existing unit tests. Map `getMediaStatusBadge` label (`'Pending' | 'Processing' | 'Failed'`) to localized keys at UI render (preserving `badge.label === 'Failed'` control-flow checks), and map client-side error/permission/offline strings from `media-picker.ts` / `upload-queue.ts` to localized catalog keys at the UI layer.

- [ ] **Step 1: Localize all 12 files + add missing catalog keys**

Preserve locked UI rules: 3-row `SubjectCard` (no colored dots, no `·`), image-only gallery tiles, full-screen image viewer without extracted text pane, clean `ActionSheet`, `>= 44pt` touch targets, `0 Alert.alert`.

- [ ] **Step 2: Run tests and typecheck**

Run: `cd mobile; npm test; npm run typecheck` (plus `cd frontend; npm test` if any shared namespace changed)
Expected: ALL tests pass and `tsc --noEmit` exits `0`.

---

### Task 3: Ask AI Chat, History Sheet, Citations & MathMarkdownView Localization

**Files:**
- Modify: `mobile/app/(tabs)/chat.tsx` (move `STARTER_PROMPTS` inside component; localize `'(Generation stopped)'`)
- Modify: `mobile/src/components/ChatHistorySheet.tsx` (keep compact localized age so indented single-line rows stay readable at `375px`; replace all 3 `folder.name` sites when `folder.isAllSubjects` is true with `t('chat.scopeAll')`)
- Modify: `mobile/src/components/CitationPreviewModal.tsx`, `mobile/src/components/MathMarkdownView.tsx`
- Modify: `mobile/src/locales/en.json`, `mobile/src/locales/vi.json` (mirror any shared-namespace change to `frontend/locales/{en,vi}.json`)

**Interfaces:**
- Consumes: `useI18n()`, `formatRelativeTimeLocalized` (or compact localized age helper)
- Keeps `mobile/src/lib/citation-helpers.ts` and `mobile/src/lib/chat-folders.ts` exports backward-compatible with existing unit tests.

- [ ] **Step 1: Localize all 4 chat files + add missing catalog keys**

Preserve `0 Alert.alert` and `0 ·`.

- [ ] **Step 2: Run tests and typecheck**

Run: `cd mobile; npm test; npm run typecheck` (plus `cd frontend; npm test` if any shared namespace changed)
Expected: ALL tests pass and `tsc --noEmit` exits `0`.

---

### Task 4: Study Studio Hub, Inline Output Language Selector, Guides, Flashcards & Quizzes Localization

**Files:**
- Modify: `mobile/src/lib/i18n-format.ts` (add `computeEarliestReviewInLocalized` calling `formatReviewInLocalized`, keeping all existing exports intact; mirror in `frontend/lib/i18n-format.ts` if kept byte-identical)
- Modify: `mobile/src/components/GenerateStudioModal.tsx`
- Modify: `mobile/app/(tabs)/studio.tsx` (localize `getSubjectLabel` `'Unassigned'` fallback passed into `StudioArtifactCard`)
- Modify: `mobile/app/studio/guides/[id].tsx` (map `validateGuideDraft` English messages to localized keys + pass `locale` into `buildGuideWebViewHtml`/`buildGuidePrintHtml` `<html lang>` while keeping `guide-markdown.ts` exports backward-compatible)
- Modify: `mobile/app/studio/decks/[id].tsx` (use `computeEarliestReviewInLocalized` / `formatReviewInLocalized` — zero `"Next review In 6d"` concatenation or `.replace(/^In /, ...)` slicing)
- Modify: `mobile/app/studio/review.tsx`, `mobile/app/studio/quizzes/[id].tsx`
- Modify: `mobile/src/components/FlashcardSessionPlayer.tsx` (`t('flashcards.knowReviewIn', { interval: formatSm2IntervalLocalized(currentCard, 'good', t) })`)
- Modify: `mobile/src/components/QuizLearnPlayer.tsx`, `mobile/src/components/QuizResultsSummary.tsx` (localize `formatAttemptTimestamp` using `bcp47`), `mobile/src/components/QuizTestPlayer.tsx`
- Modify: `mobile/src/locales/en.json`, `mobile/src/locales/vi.json` (add `flashcards.knowReviewIn` and missing Studio keys; mirror any shared-namespace change to `frontend/locales/{en,vi}.json`)
- Modify: `mobile/tests/i18n.test.ts` (add assertion for `computeEarliestReviewInLocalized`)

**Interfaces:**
- Consumes: `useI18n()`, `STUDIO_OUTPUT_LANGUAGES`, `StudioOutputLanguageCode`, `formatSm2IntervalLocalized`, `formatNextReviewLocalized`, `formatReviewInLocalized`, `computeEarliestReviewInLocalized`, `formatRelativeTimeLocalized`

- [ ] **Step 1: Add the inline collapsible 9-language Output language selector to `GenerateStudioModal.tsx`**

Right below Title / Count controls, add an inline collapsible selector (`outputLanguageListOpen`) inside the existing scrollable `<BottomSheet>` — **NO nested `<Modal>`** (which freezes iOS / Expo Go). Mutually close `subjectListOpen` and `outputLanguageListOpen`; reset `outputLanguage = 'auto'` and `outputLanguageListOpen = false` on every open/close; render native labels via template literal `` t(`studioOutputLanguage.${opt.code}`) ``; pass `outputLanguage` into `generateStudyGuide`, `generateFlashcardDeck`, and `generateQuiz`.

- [ ] **Step 2: Add `computeEarliestReviewInLocalized` & localize all Studio Hub, Guide, Flashcard & Quiz screens**

Preserve 3-row `StudioArtifactCard` (no left icon), internally scrollable Study Guide WebView, `usePreventRemove` unsaved-changes guard, Reanimated 3D flashcard flip, `0 Alert.alert`, and `0 ·`.

- [ ] **Step 3: Run tests and typecheck**

Run: `cd mobile; npm test; npm run typecheck` (plus `cd frontend; npm test` if any shared namespace changed)
Expected: ALL tests pass and `tsc --noEmit` exits `0`.

---

### Task 5: Profile Language Picker Row, UpgradeProModal Localization, Static Scans & Live Visual Audit

**Files:**
- Modify: `mobile/app/(tabs)/profile.tsx` (compact Language row opening `<LanguagePickerSheet />`, inline non-blocking `syncError`, localized `formatPlanLabel` & `bcp47` expiry date, `invalidateLocalSession('auth.passwordChangedNotice')` key, collapsed `Change password` sheet)
- Modify: `mobile/src/components/UpgradeProModal.tsx` (localize all VietQR & limit-table strings using shared `billing` namespace; drop no-op `BillingContext.tsx`)
- Modify: `mobile/src/locales/en.json`, `mobile/src/locales/vi.json`
- Mirror verbatim into `frontend/locales/en.json`, `frontend/locales/vi.json` for ANY changes in `language`, `time`, `billing`, `studioOutputLanguage`.

**Interfaces:**
- Consumes: `useI18n()`, `<LanguagePickerSheet />`, `SUPPORTED_LOCALES`

- [ ] **Step 1: Add Language picker row in `profile.tsx` and localize `UpgradeProModal.tsx` + sync shared namespaces to `frontend/locales/`**

- [ ] **Step 2: Run full Phase I2 automated verification gate**

1. `cd mobile; npm test; npm run typecheck; npx expo-doctor`
2. `cd mobile; npx expo export --platform android --output-dir .expo-export-check` (confirm exit `0`, then delete `.expo-export-check`)
3. `cd frontend; npm test; npx tsc --noEmit` (confirm cross-app parity on `language`, `time`, `billing`, `studioOutputLanguage` still passes!)
4. Static scan across `mobile/app/`, `mobile/src/components/`, and `mobile/src/locales/`: confirm `0` occurrences of `Alert.alert` and `0` occurrences of `·` (U+00B7).

- [ ] **Step 3: Live Expo Web preview visual audit (`390×844` and `375×667`)**

Using the `browser` subagent on `http://localhost:8081` (only if Expo Web server is running; otherwise report exact startup command), verify toggling `EN ↔ VI` on Auth, Subjects, Chat (`ChatHistorySheet` row widths at `375px`), Studio (`GenerateStudioModal` inline Output language selector), and Profile (`LanguagePickerSheet` — no duplicate `"English"` subtitle): zero clipped/overflowing Vietnamese text, zero console errors, zero `·` middle-dots.

---

## Doubt-Driven Reconciliation (Cycle 1 — Single-Model Only; Cross-Model Skipped by User)

- **Applied (12 Valid + actionable):**
  1. Pure Node v24 boundary: `i18n-sync.ts` imports `./i18n-engine.ts` only (`#1`).
  2. Exact provider chain `AuthProvider > I18nProvider > BillingProvider > UploadQueueProvider > RootNavigator`; added `UploadQueueContext.tsx`, `HeaderBar.tsx`, `BottomSheet.tsx`; dropped no-op `EmptyState.tsx`, `BillingContext.tsx` (`#2`).
  3. Zero-flash dual-settlement hydration (`AsyncStorage` + `!isAuthLoading`), `didUserSetRef`, `hasPendingSyncFailureRef` against `refreshProfile()` snap-back, `requestUserId` cross-account isolation, `SplashScreen.hideAsync().catch(() => {})` (`#3`).
  4. `ConfirmSheet`: keep `cancelLabel` strictly optional (never default to Cancel) (`#4`).
  5. `GenerateStudioModal`: inline collapsible `outputLanguageListOpen` (no nested `<Modal>` on iOS) + template literal `` t(`studioOutputLanguage.${opt.code}`) `` (`#5`).
  6. Store `syncFailed: boolean` (not stale `t(...)`) + `try/catch` around `AsyncStorage.setItem` (`#6`).
  7. `computeEarliestReviewInLocalized` / `formatReviewInLocalized` for `decks/[id].tsx` + `flashcards.knowReviewIn` for `FlashcardSessionPlayer.tsx` (`#7`).
  8. Keep pure helpers backward-compatible while mapping `billing-helpers`, `media-filters`, `guide-markdown` (`<html lang>` + draft errors), `QuizResultsSummary`, `authNotice` key, `media-picker`, `upload-queue` (`#8`).
  9. Explicit catalog expansion across Tasks 1–5 (`subjects.archiveSubject`, VietQR `billing` keys) + `cd frontend; npm test` after any shared-namespace edit (`#9`).
  10. Compact localized age & 3 `folder.isAllSubjects` sites in `ChatHistorySheet.tsx` (`#10`).
  11. Move module-level label maps (`TAB_TITLES`, `FILTER_CHIPS`, `STARTER_PROMPTS`, `QUEUE_STATUS_BADGES`, `'Unassigned'`) inside `useI18n()` components (`#11`).
  12. Suppress duplicate `"English"` subtitle in `LanguagePickerSheet` + registry-driven `LanguageToggleChip` with safe-area alignment (`#12`).

## Self-Review Check (Completed)

1. **Spec coverage:** Complete Phase I2 coverage (zero-flash splash hydration, cross-device `PATCH /api/auth/language` sync, scalable `<LanguagePickerSheet />`, Auth toggle, inline 9-language Study Studio `outputLanguage` selector, full ~38-screen localization, locked UI rules).
2. **Step scan:** Exact paths, exact provider tree, exact Node/TS/iOS constraints, unambiguous verification commands.
3. **Type consistency:** `UiLocale`, `StudioOutputLanguageCode`, `I18nContextValue`, `decideInitialHydration`, `decideServerLanguageSync`, `shouldApplySyncResponse`, `computeEarliestReviewInLocalized` consistent across Tasks 1–5.
4. **Review Focus:** All 5 failure modes pinned to concrete tests/gates.
5. **Proportion:** Concise contracts and verification gates; zero full-file dumps.
