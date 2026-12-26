# Mobile Phase D3 (AI Study Studio & Profile / PayOS VietQR Billing) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver 100% functional parity for AI Study Studio (Hub, Study Guides Read/Edit + `.md`/PDF export, 3D Flashcards + Smart schedule, Learn/Test/Retry-missed Quizzes) and Profile / PayOS VietQR Billing inside `mobile/` with zero new native dependencies and full Expo Go + Expo Web compatibility.

**Architecture:** Pure TypeScript logic modules (`sm2-preview.ts`, `guide-markdown.ts`, `billing-helpers.ts`) with `.ts`-only imports and `import type` for type-only imports carry every domain rule under `node --experimental-strip-types --test`, while API wrappers (`studio-api.ts`, `billing-api.ts`) reuse `apiFetch` (`credentials: "omit"`, single-flight `401` refresh, `authGeneration` guard). Focus Canvas routes (`app/studio/guides/[id].tsx`, `app/studio/decks/[id].tsx`, `app/studio/review.tsx`, `app/studio/quizzes/[id].tsx`) live outside `(tabs)` so the bottom tab bar hides cleanly, and a root `<BillingProvider>` renders one shared PayOS VietQR `<UpgradeProModal>` reachable from Profile, Study Studio, Ask AI, Upload Queue, and truncated documents.

**Tech Stack:** Expo SDK 58 (Expo Router, TypeScript strict), `react-native-reanimated`, `react-native-webview` (offline bundled KaTeX CSS/WOFF2), `react-native-qrcode-svg`, `expo-print`, `expo-sharing`, `expo-web-browser`, `expo-clipboard`, `expo-image-picker`, `expo-haptics`, `expo-file-system/legacy`, `lucide-react-native`, Node v24 `--experimental-strip-types --test`.

**Spec:** `docs/superpowers/specs/2026-12-22-mobile-expo-app-design.md` (§3.1, §3.2, §4 Phase D3, §5)

## Global Constraints

- **Expo Go compatible, zero new native packages:** Use only packages already in `mobile/package.json`; never run `expo prebuild` or edit `babel.config.js` plugins.
- **Zero `Alert.alert` and zero middle-dots (`·`):** Every confirmation/action menu uses `<ConfirmSheet>` or `<ActionSheet>` (concise labels only, zero fluff subtitles); use commas, parentheses, or spaced badges instead of `·` everywhere in `mobile/app` and `mobile/src`.
- **Zero colored subject dots:** Display plain text subject names/badges matching `DESIGN.md` ("The Quiet Study Desk" — Daylight Paper `#f9f9ff`, `#ffffff`, Cobalt `#0050cb`, `Plus Jakarta Sans`, `JetBrains Mono` `tabular-nums`, `lucide-react-native` `strokeWidth={1.75}`).
- **Auth & Network Security:** All requests go through `apiFetch` / `fs-auth` (`credentials: "omit"`, single-flight `401` refresh, `authGeneration` guard, origin-guarded `getAuthImageHeaders`). Never log tokens or store them in `AsyncStorage`.
- **Offline KaTeX & Strict WebView CSP:** Study Guide Read view and `expo-print` PDF export reuse bundled `KATEX_OFFLINE_CSS` (zero CDN URLs), `strict: false`, `trust: false`, strict CSP (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-...';`), inert `baseUrl: 'https://local.givemepic.invalid/'`, and allowlisted crop images ONLY (`/api/media/<uuid>/blocks/<uuid>/crop`, max `10` inline crops, `<= 1.5 MB` each).
- **Modal Coordination (iOS UIKit / Android):** Never present `<UpgradeProModal>` (`<BottomSheet>` / `<Modal>`) while another `<Modal>` (`MediaDetailModal`, `GenerateStudioModal`, `CaptureSheet`) is still mounted; always close the calling modal first and defer opening by `~200ms` on `Platform.OS === 'ios'` (matching `ActionSheet.tsx`). Pass `scrollable` on tall `<BottomSheet>` forms (`GenerateStudioModal`, `UpgradeProModal`).
- **Node v24 Test Boundary:** Pure modules tested by `cd mobile; npm test` must use explicit `.ts` relative imports, **`import type`** for all TypeScript-only type imports, and zero `react-native`/`expo` runtime imports.
- **Web Preview Safety:** Guard native-only modules (`react-native-webview`, `expo-print`, `expo-sharing`, `expo-haptics`, `expo-file-system/legacy` uploads) on `Platform.OS === 'web'` so `http://localhost:8081` never crashes.
- **Human-in-the-loop Git:** Do not run `git commit` or `git push` automatically; leave changes verified in the working tree until explicitly approved.

## Review Focus

1. **Password change revokes mobile refresh tokens without losing login notice:** `POST /api/auth/password` revokes all active refresh tokens in DB when `user.hasPassword === true` and sets rotated cookies (ignored by mobile `credentials: "omit"`). Mobile must distinguish `hasPassword === true` (call `AuthContext.invalidateLocalSession('Password updated — please sign in again')` so `RootNavigator` redirects cleanly to `/(auth)/login` with `authNotice` preserved instead of overwritten URL params) vs `hasPassword === false` (stay signed in and call `refreshProfile()`). Pinned in Task 1 (`billing-helpers.test.ts`) + Task 6 (`AuthContext.tsx`, `profile.tsx`, `login.tsx`).
2. **Malicious, code-escaped, or oversized Study Guide inline crops & heading-ID parity:** Markdown containing external `![x](https://evil.com/p.png)`, `javascript:` links, raw `<script>`/`<img>`/`<svg>`, reference images, fenced code examples of `![alt](/api/media/.../crop)`, optional `"title"` image attributes, or `> 10` / `> 1.5 MB` crops must never leak external requests, corrupt code blocks, shift Outline heading anchors (e.g. headings inside `<blockquote>`), or OOM `<WebView>` / `expo-print`. Pinned in Task 1 (`guide-markdown.test.ts`) + Task 3 (`guide-crops.ts`, `guides/[id].tsx`).
3. **PayOS VietQR polling, `AppState` resume, expiry, & logout resets:** Polling must reactively pause/resume via `AppState.addEventListener('change', ...)`, trigger a throttled (`>= 1500ms`) sync on return from `WebBrowser.openBrowserAsync` or banking app, run one final server check before declaring local expiry, render expired UI on `order.status === 'expired' || localExpired`, call `onUpgraded()` at most once per order, and force-close/reset on logout or reopen. Pinned in Task 1 (`billing-helpers.test.ts`) + Task 6 (`UpgradeProModal.tsx`, `BillingContext.tsx`).
4. **Flashcard `Smart schedule` vs `Practice` state integrity & touch safety:** SM-2 `previewSm2Interval` must match backend `FlashcardReviewService.applySm2` verbatim; `Still learning` (`again`) must re-queue the `updated` card returned by `reviewFlashcard`, always reset flip state to front (even for 1-card queues), and lock buttons while submitting; Practice mode must never double-count or POST `/review`; `<MathMarkdownView>` inside touchable cards/MCQ options must never swallow taps or bleed through 3D flip on Android. Pinned in Task 1 (`sm2-preview.test.ts`) + Task 4 + Task 5.
5. **Study Guide autosave races, navigation guards, and `PATCH /api/auth/me` avatar safety:** `validateGuideDraft` must mirror `StudioService` backend rules (title 1..255 + no dangerous HTML/URI; markdown `<= 200,000` + no dangerous HTML/ref-images/unsafe image URLs), Study Guide must intercept header back, Android hardware back, and iOS swipe-back via `beforeRemove` + `<ActionSheet>` (`Save & leave` / `Discard changes` / `Cancel`), and `PATCH /api/auth/me` must always echo `avatarUrl: user.avatarUrl ?? null` so saving display name never wipes the user's avatar. Pinned in Task 1 (`guide-markdown.test.ts`) + Task 3 + Task 6.

---

### Task 1: Studio & Billing API Clients, Types, and Pure Logic Modules

**Files:**
- Modify: `mobile/src/types/api.ts`
- Create: `mobile/src/lib/sm2-preview.ts`
- Create: `mobile/src/lib/guide-markdown.ts`
- Create: `mobile/src/lib/billing-helpers.ts`
- Create: `mobile/src/lib/studio-api.ts`
- Create: `mobile/src/lib/billing-api.ts`
- Test: `mobile/tests/sm2-preview.test.ts`
- Test: `mobile/tests/guide-markdown.test.ts`
- Test: `mobile/tests/billing-helpers.test.ts`

**Interfaces:**
- Consumes: `apiFetch`, `apiClient` from `mobile/src/lib/api-client.ts`; `uploadAuthenticatedMultipart` from `mobile/src/lib/fs-auth.ts`; `KATEX_OFFLINE_CSS` from `mobile/src/lib/katex-offline-assets.ts`; `DAYLIGHT_PAPER_MARKDOWN_CSS`, `SAFE_CROP_IMAGE_REGEX`, `isSafeCropImageUrl`, `renderMarkdownMathToHtml` from `mobile/src/lib/markdown-math.ts`.
- Produces:
  - `mobile/src/types/api.ts`: update `ChatCitation.chunkId` to `string | null` (matching `StudioCitationHydrator.java`), and add `StudioArtifactStatus`, `StudioArtifactType`, `StudyGuideSummary`, `StudyGuideDetail`, `FlashcardDeckSummary`, `FlashcardRating`, `FlashcardItem`, `FlashcardDeckDetail`, `QuizSummary`, `QuizQuestionItem`, `QuizAttemptItem`, `QuizDetail`, `StudioOverview`, `UpdateProfileInput` (`{ displayName: string; avatarUrl: string | null }`), `SetPasswordInput`, `MAX_SOURCE_MEDIA = 20`, `MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024`, `MAX_DISPLAY_NAME_LENGTH = 100`, `MAX_PASSWORD_LENGTH = 128`.
  - `mobile/src/lib/sm2-preview.ts`: `previewSm2Interval(card, rating): string`, `formatNextReviewBadge(nextReviewAtIso, nowMs?): string`, `isFlashcardDue(nextReviewAtIso, nowMs?): boolean`, `computeEarliestNextReviewLabel(cards, nowMs?): string | null`.
  - `mobile/src/lib/guide-markdown.ts`: `MAX_GUIDE_MARKDOWN_LENGTH = 200_000`, `MAX_GUIDE_INLINE_CROPS = 10`, `MAX_GUIDE_CROP_BYTES = 1_572_864`, `GuideOutlineHeading`, `sanitizeGuideMarkdown(md): string`, `sanitizeGuideTitle(title): string`, `validateGuideDraft(title, contentMarkdown): { ok: true; title: string; contentMarkdown: string } | { ok: false; error: string }`, `slugifyHeading(text, index): string`, `extractGuideOutlineHeadings(markdown): GuideOutlineHeading[]`, `extractSafeCropPaths(markdown, maxCrops?): string[]`, `renderGuideHtmlWithCrops(markdown, cropDataUris): string`, `buildGuideWebViewHtml(title, metaLine, markdown, cropDataUris, nonce): string`, `buildGuidePrintHtml(title, markdown, cropDataUris): string`.
  - `mobile/src/lib/billing-helpers.ts`: `BILLING_PLAN_OPTIONS`, `FREE_TIER_LIMITS`, `PRO_TIER_LIMITS`, `formatVnd(amount): string` (deterministic `'49,000đ'` format with regex comma grouping, zero locale variance), `formatPlanLabel(summary): string`, `formatExpiryDate(iso): string | null`, `formatStorageBytes(bytes): string`, `calcUsagePercent(used, limit): number`, `getUsageTone(rawPercent): 'primary' | 'warning' | 'danger'`, `isTerminalOrderStatus(status): boolean`, `isOrderExpired(expiresAtIso, nowMs?): boolean`, `shouldAllowManualOrderSync(lastSyncMs, nowMs, minGapMs?): boolean`, `shouldForceReLoginAfterPasswordUpdate(hadExistingPassword): boolean`, `normalizeUuidParam(raw): string | undefined`.
  - `mobile/src/lib/studio-api.ts`: `getStudioOverview(subjectId?)`, `generateStudyGuide(payload)`, `getStudyGuide(id)`, `updateStudyGuide(id, payload)`, `deleteStudyGuide(id)`, `generateFlashcardDeck(payload)`, `getFlashcardDeck(id)`, `getDueFlashcards(subjectId?)`, `reviewFlashcard(cardId, rating)`, `deleteFlashcardDeck(id)`, `generateQuiz(payload)`, `getQuiz(id)`, `submitQuizAttempt(quizId, answers)`, `deleteQuiz(id)`.
  - `mobile/src/lib/billing-api.ts`: `getBillingSummary()`, `createBillingOrder(plan)`, `getBillingOrderStatus(orderCode)`, `updateProfileRequest(payload: UpdateProfileInput)`, `uploadAvatarRequest(file: { uri: string; name: string; mimeType: string; sizeBytes?: number | null })`, `setOrChangePasswordRequest(payload: SetPasswordInput)`.

- [ ] **Step 1: Write failing unit tests for `sm2-preview`, `guide-markdown`, and `billing-helpers`**

Create `mobile/tests/sm2-preview.test.ts`, `mobile/tests/guide-markdown.test.ts`, and `mobile/tests/billing-helpers.test.ts` (using `import type` for any type-only imports!) testing:
- `sm2-preview.test.ts`: `previewSm2Interval` for `again` (`10m`), `rep=0` (`good -> 1d`, `easy -> 4d`, `hard -> 1d`), `rep=1` (`6d`), `rep=2` (`interval=6, ef=2.5` → `good: 15d`, `hard: 12d`, `easy: 20d`), NaN/non-finite fallbacks; `formatNextReviewBadge` (`Due`, `In 15m`, `In 5h`, `In 3d`, invalid ISO → `Due`); `isFlashcardDue` boundary; `computeEarliestNextReviewLabel` returning `null` when any card is due and earliest future label otherwise.
- `guide-markdown.test.ts`:
  - `sanitizeGuideMarkdown` keeps valid `/api/media/<uuid>/blocks/<uuid>/crop` images (including optional `"Figure 1"` title suffix) and strips external `![x](https://evil.com/a.png)`, reference images, `<script>`, `<svg>`, `<img>`, and `javascript:` links.
  - `sanitizeGuideTitle` trims/caps 255 chars and strips dangerous HTML.
  - `validateGuideDraft` mirrors `StudioService`: rejects blank title, title `> 255`, dangerous HTML/URI in title or markdown, reference images `![a][b]`, external image URLs, and markdown `> 200_000` chars; accepts valid crop URLs with optional title.
  - `extractGuideOutlineHeadings` ignores headings inside fenced code blocks AND inside `> blockquote` lines, and generates Vietnamese-safe slugs (`đ`/`Đ` → `d`).
  - `extractSafeCropPaths` ignores crops inside fenced/inline code blocks, handles optional `"title"` suffixes, deduplicates, and caps at `MAX_GUIDE_INLINE_CROPS` (`10`).
  - `renderGuideHtmlWithCrops` uses private-use sentinels unaffected by `__...__` bold parsing, unwraps `<p>SENTINEL</p>` to `<figure class="gmp-crop-figure"><img ... /></figure>` (never `<p><figure>`), leaves fenced/inline code crop examples untouched as code, injects `id="..."` ONLY onto top-level `<h1>`/`<h2>`/`<h3>` tags (matching `extractGuideOutlineHeadings` 1:1 even when a `<blockquote>` contains `> ## Quoted`), substitutes ONLY allowlisted `data:image/(png|jpeg|jpg|webp|gif);base64,...` URIs, and never emits external `http(s)` `<img src>`.
  - `buildGuideWebViewHtml` embeds escaped title + metadata header, strict CSP + nonce + offline KaTeX CSS (zero `http` CDN links) + `window.__gmpScrollToHeading(id)`.
  - `buildGuidePrintHtml` embeds `@page` print CSS + offline KaTeX CSS + escaped title + zero `<script>` tags.
- `billing-helpers.test.ts`: `formatVnd(49000)` → `'49,000đ'` and `formatVnd(490000)` → `'490,000đ'`, `formatPlanLabel` (`Pro Monthly`, `Pro Yearly`, `Pro`, `Free`), `formatStorageBytes` (`0 MB`, `2.5 MB`, `500 MB`, `10 GB`), `calcUsagePercent` (`limit=0 -> 0`), `getUsageTone` (`<80 -> 'primary'`, `80..99 -> 'warning'`, `>=100 -> 'danger'`), `isTerminalOrderStatus` (`active`, `cancelled`, `expired` → `true`; `pending` → `false`), `isOrderExpired`, `shouldAllowManualOrderSync` (`1500ms` throttle), `shouldForceReLoginAfterPasswordUpdate(true) === true` / `(false) === false`, and `normalizeUuidParam` (valid UUID → lowercased UUID; `string[]` → first valid UUID; `'unassigned'` or invalid → `undefined`).

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `cd mobile; node --experimental-strip-types --test tests/sm2-preview.test.ts tests/guide-markdown.test.ts tests/billing-helpers.test.ts`
Expected: FAIL with module-not-found errors.

- [ ] **Step 3: Update `mobile/src/types/api.ts` and implement pure modules (`sm2-preview.ts`, `guide-markdown.ts`, `billing-helpers.ts`)**

- In `mobile/src/types/api.ts`: change `ChatCitation.chunkId` to `string | null`, add all Studio/Profile/Billing types and constants. Check existing `ChatCitation` callers (`chat.tsx`, `CitationPreviewModal.tsx`) so `chunkId: string | null` compiles with zero errors.
- In `mobile/src/lib/guide-markdown.ts`:
  - Import `KATEX_OFFLINE_CSS` from `./katex-offline-assets.ts` and `DAYLIGHT_PAPER_MARKDOWN_CSS`, `isSafeCropImageUrl`, `renderMarkdownMathToHtml` from `./markdown-math.ts`.
  - When extracting/replacing crop images in `extractSafeCropPaths` & `renderGuideHtmlWithCrops`, scan line-by-line tracking fenced code blocks (` ``` `) and inline `` `...` `` spans so literal code examples are never rewritten. Parse optional title suffixes (`![alt](/api/media/<uuid>/blocks/<uuid>/crop "optional title")`) by splitting URL on first whitespace before `isSafeCropImageUrl(urlPart)`.
  - Use a collision-free private-use sentinel `\uE000${tokenKey}C${idx}\uE001` (zero underscores/asterisks) before calling `renderMarkdownMathToHtml`, unwrap `<p>\s*SENTINEL\s*</p>` into `<figure class="gmp-crop-figure"><img src="${safeDataUri}" alt="${escapedAlt}" /></figure>` when `cropDataUris[path]` matches `/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/` (and remove placeholder cleanly if crop was skipped).
  - For heading IDs: walk top-level HTML outside `<blockquote>...</blockquote>` so ONLY top-level `<h1>`–`<h3>` get `id="${slug}"`, matching `extractGuideOutlineHeadings` 1:1.
  - `buildGuideWebViewHtml`: renders a scrollable full-document HTML layout (title `<h1>`, subtle metadata line, divider, guide body HTML) with offline KaTeX CSS, strict CSP, and `window.__gmpScrollToHeading = function(id) { var el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };` (NO `ResizeObserver` height resizing needed because native Study Guide Read renders inside an internally scrollable `flex: 1` `<WebView>`).

- [ ] **Step 4: Implement `mobile/src/lib/studio-api.ts` and `mobile/src/lib/billing-api.ts`**

- `studio-api.ts`: implement all 14 `/api/studio/**` functions matching `StudioController.java`. **Keep `ChatCitation.imageUrl` and `ChatCitation.croppedImageUrl` as raw server-returned paths** (do NOT call `apiClient.resolveUrl(...)` on them — matching `chat-api.ts`, because `CitationPreviewModal` validates `isSafeCropImageUrl` on the relative `/api/media/.../crop` path first before resolving URLs!). Ensure arrays (`citations`, `cards`, `questions`, `attempts`) default to `[]`.
- `billing-api.ts`: implement `getBillingSummary`, `createBillingOrder`, `getBillingOrderStatus`, `updateProfileRequest` (`PATCH /api/auth/me` sending `{ displayName, avatarUrl }` so `avatarUrl` is never accidentally nulled), `setOrChangePasswordRequest` (`POST /api/auth/password`), and `uploadAvatarRequest`:
  - Enforce `MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024`.
  - On native: if `file.sizeBytes == null`, resolve via `getInfoAsync(file.uri)` before uploading; call `uploadAuthenticatedMultipart('/api/auth/avatar', file.uri, 'file', file.mimeType)` and `JSON.parse` into `UserProfile`.
  - On `Platform.OS === 'web'`: fetch blob from `file.uri`, check `blob.size <= MAX_AVATAR_SIZE_BYTES`, build `FormData` (`formData.append('file', blob, file.name)`), and call `apiFetch<UserProfile>('/api/auth/avatar', { method: 'POST', body: formData })` (reusing `api-client-core.ts`'s `credentials: 'omit'`, single-flight `401` refresh, and `authGeneration` guards!).

- [ ] **Step 5: Run typecheck and full test suite to verify Task 1 passes**

Run: `cd mobile; npm run typecheck; npm test`
Expected: `tsc --noEmit` exits `0`; all existing 83 tests + new Task 1 tests pass (`0` failures).

---

### Task 2: Study Studio Hub (`(tabs)/studio.tsx`), `<GenerateStudioModal>` & Focus Canvas Stack Registration

**Files:**
- Create: `mobile/src/components/GenerateStudioModal.tsx`
- Modify: `mobile/app/(tabs)/studio.tsx`
- Modify: `mobile/app/_layout.tsx`

**Interfaces:**
- Consumes: `getStudioOverview`, `generateStudyGuide`, `generateFlashcardDeck`, `generateQuiz`, `deleteStudyGuide`, `deleteFlashcardDeck`, `deleteQuiz` from `mobile/src/lib/studio-api.ts`; `listSubjects` from `mobile/src/lib/subjects-api.ts`; `listMedia` from `mobile/src/lib/media-api.ts`; `QuotaExceededError` from `mobile/src/lib/api-client.ts`; `useAuth` from `mobile/src/context/AuthContext.tsx`; `MAX_SOURCE_MEDIA`, `StudioArtifactType`, `StudioOverview`, `Subject`, `MediaItem` from `mobile/src/types/api.ts`; `Badge`, `BottomSheet`, `Button`, `Card`, `ConfirmSheet`, `EmptyState`, `Input` from `mobile/src/components/ui`.
- Produces:
  - `<GenerateStudioModal visible subjects defaultSubjectId defaultType onClose onGenerated onQuotaExceeded />`
  - Full Study Studio Hub at `mobile/app/(tabs)/studio.tsx` navigating to `/studio/guides/[id]`, `/studio/decks/[id]`, `/studio/review`, and `/studio/quizzes/[id]`.
  - Root stack route entries in `mobile/app/_layout.tsx` for `studio/guides/[id]`, `studio/decks/[id]`, `studio/review`, `studio/quizzes/[id]`.

- [ ] **Step 1: Register the 4 Focus Canvas routes in `mobile/app/_layout.tsx`**

Add `<Stack.Screen name="studio/guides/[id]" />`, `<Stack.Screen name="studio/decks/[id]" />`, `<Stack.Screen name="studio/review" />`, and `<Stack.Screen name="studio/quizzes/[id]" />` inside `RootNavigator`'s `<Stack>`.

- [ ] **Step 2: Build `mobile/src/components/GenerateStudioModal.tsx`**

Implement inside `<BottomSheet scrollable title="Generate in Study Studio">`:
- Sanitize `defaultSubjectId`: filter `subjects` to active (`!s.archived`), pick `defaultSubjectId` ONLY if it matches an active subject ID (ignoring `'all'`, `'unassigned'`, or archived IDs), else fallback to `activeSubjects[0]?.id ?? ''`.
- 3-way type selector (`Study Guide` / `Flashcards` / `Quiz` with `BookOpen`, `Layers`, `HelpCircle` icons).
- Subject selector opening an inline list of active subjects (empty-state hint if none).
- Optional title `<Input maxLength={120} placeholder="Auto-generated from your notes" />`.
- When `deck`: card count chips (`8`, `12`, `16`, `20`, default `12`). When `quiz`: question count chips (`5`, `10`, `15`, `20`, default `10`).
- Source notes checklist fetched via `listMedia(subjectId)` guarded by a monotonic `mediaRequestIdRef` (so rapid subject switching never lets stale Subject A responses overwrite Subject B!), filtered strictly to `ocrStatus === 'completed'`, capped at `MAX_SOURCE_MEDIA = 20` selections (`X / 20 selected` mono counter), showing caption or `Lecture photo N` for images (never raw photo filenames) and `fileName` for documents. Disable Generate CTA when `!subjectId || isLoadingMedia || completedMedia.length === 0`.
- Submit calls the matching `generate*` endpoint; on `QuotaExceededError` (`402`), calls `onClose()` first, then invokes `onQuotaExceeded(err.message)` after `Platform.OS === 'ios' ? 200 : 0` ms delay so `<UpgradeProModal>` never collides with `<GenerateStudioModal>`'s dismissal animation on iOS UIKit.

- [ ] **Step 3: Replace `mobile/app/(tabs)/studio.tsx` stub with the full Study Studio Hub**

Implement with:
- `useFocusEffect` auth/cancelled guard loading `Promise.all([getStudioOverview(), listSubjects()])`, plus `RefreshControl` pull-to-refresh.
- Top action bar: Subject filter button (`All subjects` / selected subject / `Unassigned` opening a scrollable `<BottomSheet scrollable>` filter list with counts) + primary `+ Generate` button.
- Today's Review banner (shown when `dueCountForFilter > 0`): Cobalt icon tile + `N cards to review today` (mono tabular-nums) + `Review today` CTA navigating to `/studio/review` (with `?subjectId=...` ONLY when `selectedFilter` is an active subject UUID).
- Segmented tab strip (`Study Guides (N)`, `Flashcards (N)`, `Quizzes (N)`).
- Artifact cards for each tab:
  - Ready items navigate on tap to `/studio/guides/${id}`, `/studio/decks/${id}`, `/studio/quizzes/${id}`.
  - Generating items show `Generating` badge + spinner and disable delete; hub polls `getStudioOverview()` every `2000ms` ONLY while `generatingCount > 0`, screen is focused, and reactive `AppState` is `'active'`.
  - Failed items show `Failed` badge + `errorMessage` + delete button.
  - Card tap target and Delete icon button are sibling `<Pressable>` elements (zero nested `<Pressable>` / `<button>` on Web!). Delete opens `<ConfirmSheet destructive title="Delete ..." />`.

- [ ] **Step 4: Run typecheck and unit tests**

Run: `cd mobile; npm run typecheck; npm test`
Expected: `tsc --noEmit` exits `0`; all unit tests pass.

---

### Task 3: Study Guide Focus Canvas (`app/studio/guides/[id].tsx`) — Read/Edit, Capped Crop Bridge, Outline, Sources, `.md` & PDF Export

**Files:**
- Modify: `mobile/src/lib/fs-auth.ts` (re-export `readAsStringAsync`, `writeAsStringAsync`, `EncodingType`)
- Create: `mobile/src/lib/guide-crops.ts`
- Create: `mobile/src/lib/guide-export.ts`
- Create: `mobile/app/studio/guides/[id].tsx`

**Interfaces:**
- Consumes: `getStudyGuide`, `updateStudyGuide`, `deleteStudyGuide` from `mobile/src/lib/studio-api.ts`; `extractGuideOutlineHeadings`, `extractSafeCropPaths`, `buildGuideWebViewHtml`, `buildGuidePrintHtml`, `MAX_GUIDE_MARKDOWN_LENGTH`, `MAX_GUIDE_INLINE_CROPS`, `MAX_GUIDE_CROP_BYTES`, `sanitizeGuideMarkdown`, `validateGuideDraft` from `mobile/src/lib/guide-markdown.ts`; `downloadAuthenticatedImageCached`, `getInfoAsync`, `makeDirectoryAsync`, `readAsStringAsync`, `writeAsStringAsync`, `EncodingType`, `cacheDirectory`, `deleteAsync`, `shareCachedFile` from `mobile/src/lib/fs-auth.ts`; `CitationPreviewModal` from `mobile/src/components/CitationPreviewModal.tsx`.
- Produces:
  - `mobile/src/lib/guide-crops.ts`: `loadGuideCropDataUris(markdown, signal?): Promise<{ dataUris: Record<string, string>; skippedCount: number }>`
  - `mobile/src/lib/guide-export.ts`: `exportGuideAsMarkdown(title, markdown): Promise<void>` and `exportGuideAsPdf(title, markdown, cropDataUris): Promise<void>`
  - `mobile/app/studio/guides/[id].tsx`: complete Focus Canvas screen.

- [ ] **Step 1: Re-export `readAsStringAsync`, `writeAsStringAsync`, `EncodingType` in `mobile/src/lib/fs-auth.ts` and implement `guide-crops.ts` & `guide-export.ts`**

- In `guide-crops.ts`: call `extractSafeCropPaths(markdown, MAX_GUIDE_INLINE_CROPS)`. For each path (max 10):
  - Native: download via `downloadAuthenticatedImageCached(path)`, verify `getInfoAsync(localUri)` has `exists && !isDirectory && (size ?? 0) <= MAX_GUIDE_CROP_BYTES`, read via `readAsStringAsync(localUri, { encoding: EncodingType.Base64 })`, **strip all whitespace (`raw.replace(/\s+/g, '')`)** so Android `\r\n` line breaks never fail the strict data-URI regex, infer MIME from magic prefix (`iVBOR` → `image/png`, `/9j/` → `image/jpeg`, `UklGR` → `image/webp`, `R0lGOD` → `image/gif`, default `image/png`), store `data:${mime};base64,${cleanB64}`. Skip oversized/failed crops gracefully and track `skippedCount`.
  - Web: fetch via authenticated `fetch` (`credentials: 'omit'`, single `401` retry through `apiClient.refreshAccessTokenSingleFlight()` respecting `authGeneration`), reject if `blob.size > MAX_GUIDE_CROP_BYTES` or `!blob.type.startsWith('image/')`, convert via `FileReader.readAsDataURL` and strip whitespace from the base64 payload.
- In `guide-export.ts`:
  - `exportGuideAsMarkdown`: sanitize filename (`slug + '.md'`); on native, call **`await makeDirectoryAsync(`${cacheDirectory}exports/`, { intermediates: true })`**, write to `${cacheDirectory}exports/${safeName}.md`, share via `shareCachedFile(uri, 'text/markdown', 'net.daringfireball.markdown')`, delete temp file in `finally`. On web, trigger a `Blob(['text/markdown'])` download link and revoke object URL after 60s.
  - `exportGuideAsPdf`: build HTML via `buildGuidePrintHtml(title, markdown, cropDataUris)`. On native, call `Print.printToFileAsync({ html })` → `shareCachedFile(uri, 'application/pdf', 'com.adobe.pdf')` → `deleteAsync(uri, { idempotent: true })` in `finally`. On web, mount a hidden `<iframe>` with `srcdoc = html`, wait for `iframe.onload`, call `iframe.contentWindow?.focus(); iframe.contentWindow?.print()`, and remove the iframe on `afterprint` / fallback timer (avoids `window.open(..., 'noopener')` returning `null` and popup blockers).

- [ ] **Step 2: Build `mobile/app/studio/guides/[id].tsx`**

Implement Focus Canvas layout (safe-area header, no tab bar):
- **Header & Navigation Exit Guard:**
  - Back button, `Read` / `Edit` segmented toggle, `Outline` button (visible in Read mode when `headings.length > 0`), `Sources` button (badge count when `citations.length > 0`), and `⋯` button opening `<ActionSheet>` with concise labels ONLY (`Export Markdown`, `Export PDF`, `Delete guide` — zero subtitles).
  - Intercept ALL exit paths (header Back, Android hardware Back, iOS swipe-back) via `navigation.addListener('beforeRemove', ...)` (and `navigation.setOptions({ gestureEnabled: !isDirty })`). When `isDirtyRef.current` is true and `!bypassGuardRef.current`, prevent default removal and open a 3-option `<ActionSheet>` (`Save & leave`, destructive `Discard changes`, built-in `Cancel`): `Save & leave` awaits `flushSave()` then dispatches the saved navigation action; `Discard changes` clears debounce timer, sets `bypassGuardRef.current = true`, and dispatches the saved navigation action.
- **Generating / Failed states:** `2000ms` polling while `guide.status === 'generating'` (reactive `AppState` aware); clean failed card with delete action.
- **Read Mode:**
  - Native: renders a **single `flex: 1` internally scrollable `<WebView scrollEnabled={true} nestedScrollEnabled={false}>`** displaying `buildGuideWebViewHtml(guide.title, metaLine, sanitizedMd, cropDataUris, nonce)` (`allowFileAccess={false}`, `allowUniversalAccessFromFileURLs={false}`, `mixedContentMode="never"`, `setSupportMultipleWindows={false}`, strict `onShouldStartLoadWithRequest`). No outer `<ScrollView>` and no `ResizeObserver` height sizing — guarantees Outline `scrollIntoView` actually scrolls AND prevents Android OpenGL max-texture blanking on 200k-char guides!
  - Web: `<ScrollView>` containing rendered HTML div with bundled offline KaTeX CSS injected.
  - Tapping a heading in the `Outline` `<BottomSheet scrollable>` closes the sheet and jumps via `webViewRef.current?.injectJavaScript(`window.__gmpScrollToHeading && window.__gmpScrollToHeading(${JSON.stringify(heading.id)}); true;`)` on native (or `document.getElementById(heading.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })` on web).
- **Edit Mode:**
  - Keyboard-safe `KeyboardAvoidingView` + `ScrollView` with native `<TextInput>` for `title` (`maxLength={255}`) and multiline `<TextInput>` for `contentMarkdown` (`maxLength={200_000}` + live mono counter when `> 180_000`).
  - `1200ms` debounced autosave with `inFlightRef` / `needsFlushRef` / `deletedRef` serialization + `validateGuideDraft` validation error banner (never sends invalid `400` drafts repeatedly).
  - Compact status pill (`Saved`, `Saving…`, `Unsaved`, `Save failed — Retry`).
- **Sources `<BottomSheet scrollable>`:** Lists deduplicated `guide.citations` keyed on `${c.mediaId}-${c.blockId ?? 'nb'}-${c.pageNumber ?? 'np'}`; tapping a citation closes the sheet (with `~200ms` iOS delay) and opens `<CitationPreviewModal>`.
- **Delete:** `<ConfirmSheet destructive>` cancels pending debounce, marks `deletedRef.current = true`, sets `bypassGuardRef.current = true`, calls `deleteStudyGuide(id)`, and navigates back.

- [ ] **Step 3: Run typecheck and unit tests**

Run: `cd mobile; npm run typecheck; npm test`
Expected: `tsc --noEmit` exits `0`; all unit tests pass.

---

### Task 4: 3D Flashcards Focus Canvas (`app/studio/decks/[id].tsx`, `app/studio/review.tsx`) & `<FlashcardSessionPlayer>`

**Files:**
- Create: `mobile/src/components/FlashcardSessionPlayer.tsx`
- Create: `mobile/app/studio/decks/[id].tsx`
- Create: `mobile/app/studio/review.tsx`

**Interfaces:**
- Consumes: `getFlashcardDeck`, `getDueFlashcards`, `reviewFlashcard`, `deleteFlashcardDeck` from `mobile/src/lib/studio-api.ts`; `previewSm2Interval`, `formatNextReviewBadge`, `isFlashcardDue`, `computeEarliestNextReviewLabel` from `mobile/src/lib/sm2-preview.ts`; `normalizeUuidParam` from `mobile/src/lib/billing-helpers.ts`; `MathMarkdownView` from `mobile/src/components/MathMarkdownView.tsx`; `CitationPreviewModal` from `mobile/src/components/CitationPreviewModal.tsx`; `Badge`, `Button`, `Card`, `ConfirmSheet`, `EmptyState` from `mobile/src/components/ui`.
- Produces:
  - `FlashcardSessionPlayerProps` & `<FlashcardSessionPlayer />`: reusable 60fps `react-native-reanimated` 3D flip player supporting both `mode="due"` (Smart schedule SM-2) and `mode="practice"` (Quizlet free practice).
  - Deck detail screen at `mobile/app/studio/decks/[id].tsx`.
  - Cross-deck Today's Review screen at `mobile/app/studio/review.tsx`.

- [ ] **Step 1: Build `mobile/src/components/FlashcardSessionPlayer.tsx`**

Implement with `react-native-reanimated` (`useSharedValue`, `useAnimatedStyle`, `withTiming`, `interpolate`):
- **60fps 3D Flip Card (Android Fabric + Web Safe):**
  - Place `{ perspective: 1000 }` **FIRST** in `transform`: Front face `[ { perspective: 1000 }, { rotateY: `${rotate}deg` } ]`, Back face `[ { perspective: 1000 }, { rotateY: `${rotate + 180}deg` } ]`.
  - Step `opacity` cleanly at midpoint `0.5` (`frontOpacity = progress < 0.5 ? 1 : 0`, `backOpacity = progress >= 0.5 ? 1 : 0`) AND toggle `pointerEvents={isFlipped ? 'none' : 'auto'}` vs `isFlipped ? 'auto' : 'none'` so Android `<WebView>` layers never bleed through `backfaceVisibility: 'hidden'` and hidden faces never intercept touches (and Web never mirrors back text).
  - Wrap `<MathMarkdownView>` inside `<View pointerEvents="none">` inside the tappable card face (and offer an explicit `Flip card` button in the footer strip when content overflows) so formulas inside `<NativeWebView>` never swallow flip taps!
  - Tapping flips smoothly (`300ms`) with light `Haptics.impactAsync(Light)` on native.
- **Utility row above card:** Status pill (`Review again` / `Marked: Still learning` / `Marked: Know`) and sibling `View source` button when `currentCard.citation` exists (opens `<CitationPreviewModal>`).
- **Strictly 2 Action Buttons (shown after flip):**
  - `mode="due"` (Smart schedule):
    - Disable BOTH buttons while `isSubmitting` is true (prevents double-tap SM-2 double-application).
    - **`Still learning`** (warning soft/outline) → calls `const updated = await reviewFlashcard(card.id, 'again')`, calls `onCardReviewed?.(updated, 'again')`, **re-queues the `updated` card object** (`[...prev.slice(1), updated]`) so `previewSm2Interval` reflects the reset `repetitions = 0` (`1d`), **always resets `isFlipped = false` and flip animation to `0`** (even when `dueQueue.length === 1`!), triggers `Haptics.notificationAsync(Warning)`.
    - **`Know (Review in ${previewSm2Interval(card, 'good')})`** (primary Cobalt — zero `·` middle dot!) → calls `const updated = await reviewFlashcard(card.id, 'good')`, advances queue, calls `onCardReviewed?.(updated, 'good')`, resets `isFlipped = false` and flip animation to `0`, triggers `Haptics.notificationAsync(Success)`.
  - `mode="practice"`:
    - Live pills above card: `Still learning: X` and `Know: Y` derived from `statuses` map (stepping back & re-grading never double-counts!).
    - Action buttons: `Still learning` and `Know` (never calls `/review`), plus bottom bar: `Prev`, `Shuffle` toggle, `Restart`, `Next`.
- **Session Complete & Empty States:** Summary card with `Study missed cards (N)` (practice), `Run again`, `Practice all cards` (when `mode="due"` finishes or is empty), and `Back to Study Studio`.

- [ ] **Step 2: Build `mobile/app/studio/decks/[id].tsx` and `mobile/app/studio/review.tsx`**

- `decks/[id].tsx`:
  - Focus Canvas header: Back button, deck title (`numberOfLines={1}`), `current / total` mono progress + thin `3px` Cobalt progress bar, and Delete icon button (`<ConfirmSheet destructive>`).
  - `2000ms` reactive-`AppState` polling while `deck.status === 'generating'`.
  - Initialize `mode` (`due` if `hasDue` else `practice`) **once when `deck.status === 'ready'` first resolves** (never lock into `'practice'` prematurely while `status === 'generating'`!).
  - **Unified `Smart schedule` toggle card:** Native `<Switch>` toggling `mode: 'due' | 'practice'`. When `dueCards.length === 0`, shows a calm `Done for today` badge (plus earliest next review time via `computeEarliestNextReviewLabel`, e.g. `Next review in 6h`).
  - `<FlashcardSessionPlayer>` keyed by `sessionSeed`.
  - **`Cards in this set` section below player:** Filter chips (`All (N)`, `To review (M)`), clean card rows with sibling tap-to-practice & `View source` icon (zero nested `<Pressable>`), next-review badge (`Due` / `In Xd`).
- `review.tsx`:
  - Reads optional `subjectId` via `useLocalSearchParams<{ subjectId?: string | string[] }>()` and normalizes with `normalizeUuidParam(params.subjectId)` (prevents `400` on invalid/array params).
  - Fetches `getDueFlashcards(safeSubjectId)`, renders Focus Canvas header (`Today's Review` + live progress bar) + `<FlashcardSessionPlayer mode="due" />`, and `All caught up` empty state.

- [ ] **Step 3: Run typecheck and unit tests**

Run: `cd mobile; npm run typecheck; npm test`
Expected: `tsc --noEmit` exits `0`; all unit tests pass.

---

### Task 5: Quizzes Focus Canvas (`app/studio/quizzes/[id].tsx`) — Learn, Test, Results Summary & Retry Missed

**Files:**
- Create: `mobile/src/components/QuizLearnPlayer.tsx`
- Create: `mobile/src/components/QuizTestPlayer.tsx`
- Create: `mobile/src/components/QuizResultsSummary.tsx`
- Create: `mobile/app/studio/quizzes/[id].tsx`

**Interfaces:**
- Consumes: `getQuiz`, `submitQuizAttempt`, `deleteQuiz` from `mobile/src/lib/studio-api.ts`; `MathMarkdownView` from `mobile/src/components/MathMarkdownView.tsx`; `CitationPreviewModal` from `mobile/src/components/CitationPreviewModal.tsx`; `Badge`, `Button`, `Card`, `ConfirmSheet`, `EmptyState` from `mobile/src/components/ui`.
- Produces:
  - `<QuizLearnPlayer questions isDrillRound isSubmitting onProgressChange onComplete onPreviewCitation />`
  - `<QuizTestPlayer questions isSubmitting onProgressChange onSubmit />`
  - `<QuizResultsSummary questions selectedAnswers latestAttempt attempts isDrillRound submitError isSubmitting onRetrySubmit onRetryMissed onRetakeFull onPreviewCitation onBack />`
  - Quiz Focus Canvas screen at `mobile/app/studio/quizzes/[id].tsx`.

- [ ] **Step 1: Build `QuizLearnPlayer.tsx`, `QuizTestPlayer.tsx`, and `QuizResultsSummary.tsx`**

- `QuizLearnPlayer.tsx`:
  - Guard `questions.length === 0` with clean `<EmptyState title="No questions available" />`.
  - Top row: `Question X of Y` (mono), optional `Retry missed` badge, live `Correct: C` & `Missed: M` pills.
  - Question body rendered via `<MathMarkdownView>`.
  - 4 option buttons (`1..4` mono keycaps, `minHeight: 48`, full-width touch targets) wrapping `<MathMarkdownView compact />` inside **`<View pointerEvents="none">`** so LaTeX WebView options never swallow taps!
  - Instant lock-in on tap: highlights correct option green (`success`), wrong chosen option red (`danger`), triggers `Haptics.notificationAsync(Success | Error)` on native, and reveals the **Feedback Dock** (`Correct!` / `Not quite — review the explanation`, `<MathMarkdownView>` explanation, optional `View source` button → `onPreviewCitation`, and `Continue` / `Finish & Save Score` / `Finish drill` button with `completingRef` double-submit guard).
- `QuizTestPlayer.tsx`:
  - Guard `questions.length === 0` with `<EmptyState title="No questions available" />`.
  - Horizontal scrollable question-number jump strip (`1..N`, highlighted Cobalt when answered). Render each question card as a direct child of the vertical `<ScrollView>` (or add measured `cardsContainerY + cardY`) so `scrollViewRef.current?.scrollTo({ y, animated: true })` lands accurately on the target question!
  - Question cards (`Q1..QN`) with non-spoiling `A/B/C/D` options wrapping `<MathMarkdownView compact />` inside `<View pointerEvents="none">`.
  - Bottom `Submit test` bar (`answered / total answered`): if any question is unanswered, displays `N questions remaining` warning and scrolls to the first unanswered question; otherwise calls `onSubmit(selectedAnswers)`.
- `QuizResultsSummary.tsx`:
  - Score banner (`score / total` + percentage in `JetBrains Mono tabular-nums`), server-saved badge (or error banner + `Retry save` button if `submitError`), and action buttons: **`Retry missed (N)`** (when `missedQuestions.length > 0`), `Retake full quiz`, and `Back to Study Studio`.
  - Question-by-question breakdown showing chosen answer vs correct answer, explanation (`<MathMarkdownView compact />`), and `View source` button.
  - Recent Attempts section (when `!isDrillRound && attempts.length > 0`).

- [ ] **Step 2: Build `mobile/app/studio/quizzes/[id].tsx`**

- Focus Canvas header: Back button, quiz title, `Learn` / `Test` segmented toggle (guarded by `<ConfirmSheet title="Switch mode?" message="Restart this attempt in the new mode?" />` when user has answered at least 1 question), progress bar, and Delete button (`<ConfirmSheet destructive>`).
- `2000ms` reactive-`AppState` polling while `quiz.status === 'generating'`.
- Full rounds submit to `POST /api/studio/quizzes/{id}/attempts` and prepend the returned `QuizAttemptItem` to `quiz.attempts`; `Retry missed` drill rounds skip server submission so partial drills never corrupt full-quiz attempt scores.
- Mounts `<CitationPreviewModal>` for `View source` from both `QuizLearnPlayer` and `QuizResultsSummary`.

- [ ] **Step 3: Run typecheck and unit tests**

Run: `cd mobile; npm run typecheck; npm test`
Expected: `tsc --noEmit` exits `0`; all unit tests pass.

---

### Task 6: Profile Management (`(tabs)/profile.tsx`), `<UpgradeProModal>` (PayOS VietQR) & Global `BillingContext` Wiring

**Files:**
- Create: `mobile/src/components/UpgradeProModal.tsx`
- Create: `mobile/src/context/BillingContext.tsx`
- Modify: `mobile/src/context/AuthContext.tsx`
- Modify: `mobile/app/_layout.tsx`
- Modify: `mobile/app/(tabs)/profile.tsx`
- Modify: `mobile/app/(auth)/login.tsx`
- Modify: `mobile/app/(tabs)/studio.tsx`
- Modify: `mobile/app/(tabs)/chat.tsx`
- Modify: `mobile/src/context/UploadQueueContext.tsx`
- Modify: `mobile/src/components/CaptureSheet.tsx`
- Modify: `mobile/src/components/MediaDetailModal.tsx`

**Interfaces:**
- Consumes: `getBillingSummary`, `createBillingOrder`, `getBillingOrderStatus`, `updateProfileRequest`, `uploadAvatarRequest`, `setOrChangePasswordRequest` from `mobile/src/lib/billing-api.ts`; `BILLING_PLAN_OPTIONS`, `formatVnd`, `formatPlanLabel`, `formatExpiryDate`, `formatStorageBytes`, `calcUsagePercent`, `getUsageTone`, `isTerminalOrderStatus`, `isOrderExpired`, `shouldAllowManualOrderSync`, `shouldForceReLoginAfterPasswordUpdate` from `mobile/src/lib/billing-helpers.ts`; `useAuth` from `mobile/src/context/AuthContext.tsx`; `clearSessionTokens` from `mobile/src/lib/api-client.ts`; `clearCachedAuthenticatedImages` from `mobile/src/lib/fs-auth.ts`.
- Produces:
  - `<UpgradeProModal visible summary initialNotice onClose onUpgraded />`
  - `BillingProvider` & `useBilling(): { summary: BillingSummary | null; isLoading: boolean; refreshBilling: () => Promise<void>; openUpgradeModal: (initialNotice?: string | null) => void }`.
  - `AuthContext` additions: `authNotice: string | null`, `clearAuthNotice: () => void`, `invalidateLocalSession: (notice?: string) => Promise<void>`.
  - Complete Profile + Password + Usage + Upgrade screen at `mobile/app/(tabs)/profile.tsx`.

- [ ] **Step 1: Build `mobile/src/components/UpgradeProModal.tsx`**

Implement inside `<BottomSheet scrollable title="Upgrade to Pro">` with 3 steps (`select` → `qr` → `success`):
- Reset `step`, `order`, `errorMessage`, `qrRenderFailed`, `localExpired`, and `upgradedNotifiedRef` cleanly whenever `visible` transitions `false -> true` (so reopening after a prior upgrade never lands on stale `'success'`).
- **`select` step:**
  - Optional warning banner for `initialNotice`.
  - If already Pro, active Pro banner showing `Valid until <date>`.
  - 2-column plan toggle: `Monthly` (`49,000đ / month`, `pro_monthly`) and `Yearly` (`490,000đ / year`, `pro_yearly`, `Save 17%` badge).
  - Clean Free vs Pro limit comparison cards matching `BillingPlan.java` verbatim (zero `·` middle dots).
  - Primary CTA: `Pay with VietQR` → `createBillingOrder(selectedPlan)`.
- **`qr` step:**
  - Crisp `QRCode` (`react-native-qrcode-svg`, `size={200}`, `color="#111c2d"`, `backgroundColor="#ffffff"`, **`onError={() => setQrRenderFailed(true)}`**) rendered from `order.qrCode` inside a bordered white card (graceful fallback message if `qrCode` blank or `qrRenderFailed`).
  - Amount (`formatVnd(order.amountVnd)` in `JetBrains Mono`), Order code (`#${order.orderCode}`), 15-minute expiry hint, and `Waiting for payment confirmation…` pill.
  - **`Pay in Browser`** button: calls `WebBrowser.openBrowserAsync(order.checkoutUrl)` (or `window.open` on web); on return, runs throttled `syncOrderStatus()` (`shouldAllowManualOrderSync`, `>= 1500ms`).
  - **Copy actions (`expo-clipboard`):** compact copy buttons for `Order code`, `Checkout link` (if `checkoutUrl`), and `VietQR payload` (if `qrCode`) with brief `Copied` feedback.
  - **Reactive `AppState`-aware `3000ms` polling:**
    - Subscribe via `AppState.addEventListener('change', ...)` to track `isAppActive` reactively; when transitioning to `'active'` while on `'qr'`, immediately run one throttled `syncOrderStatus()` (catches users returning from VietQR banking apps!).
    - Poll every `3000ms` ONLY while `visible && step === 'qr' && isAppActive && !isTerminalOrderStatus(order.status) && !localExpired`.
    - When `isOrderExpired(order.expiresAt)` flips true on a tick, run **one final server `getBillingOrderStatus`** check before setting `localExpired = true` (prevents missing a last-second payment under client clock skew).
    - Render expired/cancelled retry UI (`Generate new VietQR` + `Change plan`) whenever `order.status === 'cancelled' || order.status === 'expired' || localExpired`.
    - Single-shot `upgradedNotifiedRef`: call `onUpgraded()` at most once per order on `status === 'active'`.
- **`success` step:** Green check icon, `Pro unlocked!` confirmation, and `Done` button.

- [ ] **Step 2: Build `mobile/src/context/BillingContext.tsx` and mount it in `mobile/app/_layout.tsx`**

- `BillingProvider` wraps `UploadQueueProvider` inside `AuthProvider` in `mobile/app/_layout.tsx`.
- Loads `getBillingSummary()` when `user` is present; when `user` becomes `null` (logout or session invalidation), clears `summary` AND **force-closes `UpgradeProModal` (`setUpgradeOpen(false)`, `setUpgradeNotice(null)`)**.
- Memoize `openUpgradeModal` cleanly with `useCallback(..., [])` so consumers never re-trigger effects when `summary` refreshes.
- Renders one shared `<UpgradeProModal>` whose `onUpgraded` runs `Promise.all([refreshProfile(), refreshBilling()])`.

- [ ] **Step 3: Add `invalidateLocalSession` / `authNotice` to `AuthContext.tsx`, upgrade `mobile/app/(tabs)/profile.tsx` and `mobile/app/(auth)/login.tsx`**

- `AuthContext.tsx`: add `authNotice: string | null`, `clearAuthNotice()`, and `invalidateLocalSession(notice?: string)` which calls `await clearSessionTokens()`, `void clearCachedAuthenticatedImages()`, sets `authNotice`, and clears `user` + `accessToken` (without calling `/api/auth/logout`, since backend already revoked tokens on password change). Clear `authNotice` on `login`, `loginWithGoogle`, and `register`.
- `profile.tsx`:
  - `useFocusEffect` calls `refreshBilling()`.
  - Sync `displayName` input state whenever `user?.displayName` changes (when not actively editing/dirty).
  - **Account Info card:** Tappable 64px avatar with camera badge → request `ImagePicker.requestMediaLibraryPermissionsAsync()` first (on native; clean error if denied), open `ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 })`, validate size `<= 5 MB` (resolving via `getInfoAsync` when `asset.fileSize == null`), upload via `uploadAvatarRequest(...)`, call `await refreshProfile()`. Display Name `<Input maxLength={100} />` + disabled Email `<Input />` + `Save changes` calling `updateProfileRequest({ displayName: trimmed, avatarUrl: user.avatarUrl ?? null })` (always echoing `avatarUrl`!).
  - **Billing & Usage card:** Plan badge (`Free` / `Pro Monthly` / `Pro Yearly`), expiry or monthly reset copy, `Upgrade to Pro` / `Renew / Extend Pro` button calling `openUpgradeModal()`, and 5 `JetBrains Mono tabular-nums` progress meters (`Photos this month`, `Documents this month`, `AI questions this month`, `Study Studio this month`, `Storage`) color-coded by `getUsageTone`.
  - **Security (Set / Change Password) card:**
    - Enforce `maxLength={128}` on password fields, `newPassword.length >= 8`, `newPassword === confirmPassword`, and when `user.hasPassword`: `newPassword !== currentPassword`.
    - When `shouldForceReLoginAfterPasswordUpdate(user.hasPassword)` is `true`: call `await invalidateLocalSession('Password updated — please sign in again')` so `RootNavigator` redirects cleanly to `/(auth)/login` with `authNotice` displayed.
    - When `false` (Google-only account setting first password): call `await refreshProfile()`, clear inputs, and show `"Password set! You can now sign in with email and password."`.
  - **Sign Out button:** Keeps existing `<ConfirmSheet destructive>`.
- `login.tsx`:
  - Read `authNotice` and `clearAuthNotice` from `useAuth()` and display `authNotice` in a calm info/success banner; clear it when signing in.

- [ ] **Step 4: Wire `openUpgradeModal` safely (zero `<Modal>` collision) into Study Studio, Ask AI, Upload Queue, `CaptureSheet`, and `MediaDetailModal`**

- `mobile/app/(tabs)/studio.tsx`: pass `onQuotaExceeded={(msg) => openUpgradeModal(msg)}` into `<GenerateStudioModal>` (already closes modal + delays 200ms on iOS before calling `onQuotaExceeded`), and call `void refreshBilling()` when a generating artifact finishes.
- `mobile/app/(tabs)/chat.tsx`: replace the `402` placeholder `<ConfirmSheet>` with `openUpgradeModal(err.message)` and call `void refreshBilling()` after a completed answer.
- `mobile/src/context/UploadQueueContext.tsx` & `mobile/src/components/CaptureSheet.tsx`:
  - Store `openUpgradeModal` in a `ref` inside `UploadQueueContext` so `UploadQueueEngine`'s `useEffect` dependency array never changes when `BillingContext` state updates!
  - On `onQuotaExceeded`, defer `openUpgradeModalRef.current(err.message)` by `Platform.OS === 'ios' ? 250 : 50` ms (after `CaptureSheet` closes on `402` catch) so `<CaptureSheet>`'s `<Modal>` finishes dismissing before `<UpgradeProModal>` opens!
  - Remove the old placeholder quota `<BottomSheet>` from `UploadQueueContext.tsx`.
- `mobile/src/components/MediaDetailModal.tsx`: add a clean `Upgrade to Pro` button inside the `truncated` document banner that calls `onClose()` first, then opens `openUpgradeModal(...)` after `Platform.OS === 'ios' ? 220 : 0` ms delay.

- [ ] **Step 5: Run full Phase D3 verification gate**

Run:
1. `cd mobile; npm run typecheck` (Expected: exit `0`)
2. `cd mobile; npm test` (Expected: 100% pass, `0` failures)
3. `cd mobile; npx expo-doctor` (Expected: `20/20` checks passed)
4. `cd mobile; npx expo export --platform android --output-dir .expo-verify-dist` (Expected: bundle succeeds with zero unresolved imports; delete `.expo-verify-dist` afterward)
5. Static hygiene checks: verify `0` `Alert.alert` calls and `0` middle-dots (`·`) across `mobile/app` and `mobile/src`.
6. Live E2E verification on Expo Web preview (`http://localhost:8081` at `390×844` mobile viewport) covering Study Studio Hub, Generate modal, Study Guide Read/Edit, 3D Flashcards, Quizzes Learn/Test, Profile meters, and PayOS VietQR modal with zero console errors.
