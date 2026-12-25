# Give Me Pic — Milestone D: Native Mobile App (`mobile/` — Expo Go)

**Date:** 2026-12-22  
**Status:** Draft (Reconciled after Builder Check + Adversarial Review — pending user approval)  
**Target Platform:** Physical Android & iOS phones tested via **Expo Go** (QR scan via `npx expo start`) inside the existing monorepo (`mobile/`), sharing the Spring Boot REST API (`backend/`).

---

## 1. Intent & Why This Exists

Give Me Pic is used right inside university lecture halls: students snap whiteboards rapidly, upload slides/PDFs, ask AI with verifiable photo citations, and drill flashcards/quizzes on the bus or before exams. While the Next.js PWA works in mobile browsers, a dedicated React Native Expo app delivers:
- Instant native camera capture (`<CameraView>`) & gallery/document picking without iOS Safari quirks.
- Encrypted token storage (`expo-secure-store`) with silent token refresh (`POST /api/auth/refresh`) so sessions survive 3-hour classes.
- 60fps native gestures & 3D flashcard flipping (`react-native-reanimated`), crash-safe persistent offline photo upload queue (`AsyncStorage` + `documentDirectory`), and native Share/Print PDF export (`expo-print`, `expo-sharing`).

**Goal:** Deliver full web functional parity across **3 independently shippable, testable phases (`D1 → D2 → D3`)** — with every intentional mobile trade-off explicitly declared in §4 — strictly honoring `DESIGN.md` ("The Quiet Study Desk") and **100% Expo Go compatibility** (zero custom native prebuild/Android Studio required to test on a phone).

---

## 2. Approaches Considered

| Approach | Tradeoffs | Verdict |
|---|---|---|
| **A. Expo Router + Typed `StyleSheet` Tokens (`DESIGN.md`) + Native Fast-Path & Offline KaTeX WebView + Native Study Guide Read/Edit** | 100% Expo Go compatible out of the box; zero Metro/NativeWind v4 Babel fragility on Windows; instant Fast Refresh; 60fps native rendering for plain text & streaming with local-font KaTeX WebView only when math/tables finish; keyboard-safe native Study Guide editor with `.md`/PDF export. | **Selected** |
| **B. Expo Router + NativeWind v4 + Full WebView TipTap v3 Editor** | Mirrors web Tailwind syntax and web WYSIWYG toolbar, but NativeWind v4 + React 19 frequently breaks Metro on Windows/Expo Go, and full WebView TipTap causes severe virtual-keyboard scroll/cursor bugs on physical iOS/Android phones. | Rejected |
| **C. Custom Native Dev Build (`expo-dev-client` + `@react-native-google-signin`)** | Supports native Google One-Tap SDK directly, but blocks instant QR testing on physical phones without Android Studio SDK / EAS cloud builds. | Deferred to post-Expo-Go EAS build |

---

## 3. Architecture & Technology Contracts

### 3.1 Expo Go Compatible Stack (`mobile/`)
- **Pre-Flight Check (D1 Step 0):** Verify the Expo Go app installed on the tester's phone matches the scaffolded SDK major version (currently **Expo SDK 54**). Install every native package exclusively via `npx expo install` so JS and native binary versions stay locked.
- **Framework & Runtime Wiring:**
  - **Expo Router** (file-based navigation), TypeScript strict mode.
  - Root `app/_layout.tsx` wrapped in `<GestureHandlerRootView style={{ flex: 1 }}>` + `SafeAreaProvider`.
  - `babel.config.js` uses **`babel-preset-expo` ONLY** — install both `react-native-reanimated` and `react-native-worklets` via `npx expo install` and do **NOT** manually add `'react-native-worklets/plugin'` or `'react-native-reanimated/plugin'` (Expo SDK 54's `babel-preset-expo` auto-injects the worklets plugin; a manual entry throws `Duplicate plugin/preset detected`).
  - Camera uses SDK 54 **`<CameraView>`** + `useCameraPermissions()` with camera/photo permission strings declared in `app.json`.
  - Legacy file transfer APIs (`uploadAsync`, `FileSystemUploadType`, `documentDirectory`, `cacheDirectory`) imported strictly from **`expo-file-system/legacy`**.
  - Utility packages: `expo-secure-store`, `@react-native-async-storage/async-storage`, `expo-image-picker`, `expo-document-picker`, `expo-web-browser`, `react-native-webview`, `react-native-reanimated`, `react-native-worklets`, `react-native-gesture-handler`, `lucide-react-native`, `react-native-svg`, `react-native-qrcode-svg`, `expo-print`, `expo-sharing`, `expo-haptics`, `expo-network`, `expo-clipboard`, `@expo-google-fonts/plus-jakarta-sans`, `@expo-google-fonts/jetbrains-mono`, pure-JS `katex`.
- **Design System (`DESIGN.md` verbatim):**
  - `mobile/src/theme/tokens.ts` — exact Daylight Paper palette (`#f9f9ff`, `#ffffff`, `#0050cb`, `#0066ff`, `#e7eeff`, `#111c2d`, `#424656`, `#727687`, `#e2e8f0`, `#c2c6d8`, semantic `success`/`warning`/`danger` pairs).
  - Fonts loaded via `expo-font` + `expo-splash-screen`; icons `lucide-react-native` (`strokeWidth={1.75}`).
  - **Navigation Chrome:**
    - Persistent top header bar on main tabs with **Account Avatar button** (opens Account BottomSheet → Profile, Upgrade Pro, Full Upload screen, Sign Out).
    - Flat `1px` top-bordered bottom tab bar (`Ask AI`, `Studio`, central raised `56px` circular Cobalt **Camera FAB**, `Subjects`) with `react-native-safe-area-context` clearance.
    - Focus Canvas routes (`guides/[id]`, `decks/[id]`, `quizzes/[id]`, `review`) hide the tab bar cleanly.

### 3.2 Networking, Auth Isolation & Security Boundaries (`security-and-hardening`)
- **LAN Auto-Discovery & Prod HTTPS Guard (`mobile/src/lib/api-client.ts`):**
  - If `EXPO_PUBLIC_API_URL` is set, use it — **and throw immediately if `!__DEV__ && !url.startsWith("https://")`** (zero cleartext Bearer tokens in production; `usesCleartextTraffic: false` in prod builds).
  - In `__DEV__` when `EXPO_PUBLIC_API_URL` is unset, extract host from `Constants.expoConfig?.hostUri` **ONLY if it is a valid RFC-1918 LAN IPv4** (`10.x`, `172.16–31.x`, `192.168.x`) → `http://<LAN_IP>:8080`. If `--tunnel` (`*.exp.direct`) or non-LAN host is detected without `EXPO_PUBLIC_API_URL`, show an actionable setup banner instead of silently calling an unreachable port.
  - Physical-phone QA checklist notes opening inbound Windows Defender Firewall TCP `8080` on private Wi-Fi, setting `STORAGE_PUBLIC_AVATAR_BASE_URL` for local avatars, and (if using local MinIO instead of Supabase S3) setting `STORAGE_PUBLIC_ENDPOINT=http://<LAN_IP>:9000` + inbound TCP `9000`.
- **Zero Native Cookie Jar Poisoning (`credentials: "omit"`):**
  - Pass **`credentials: "omit"`** on EVERY mobile `fetch` and `expo/fetch` request so iOS `NSURLSession` / Android `OkHttp` native cookie jars never persist or forward backend `Set-Cookie` headers across logout, password change, or account switch.
- **Token Storage, Single-Flight Refresh & `authGeneration` Guard:**
  - `accessToken` and `refreshToken` stored ONLY in `expo-secure-store` (iOS Keychain / Android Keystore) — NEVER in `AsyncStorage` or logs.
  - Maintain a monotonic `authGeneration` counter in the auth client: increment on `login()`, `logout()`, and `changePassword()`, clear `refreshInFlight`, and refuse to persist refreshed tokens to `SecureStore` if `capturedGeneration !== authGeneration` (eliminates zombie sessions when an in-flight refresh races with logout/password change).
  - Every API request attaches `Authorization: Bearer <accessToken>` and uses a single-flight mutex (`refreshInFlight`) to refresh via `POST /api/auth/refresh` on `401` and retry the failed request once.
  - **Authenticated FileSystem Wrapper:** Route authenticated `FileSystem.downloadAsync` (`/api/media/{id}/file`) and `FileSystem.uploadAsync` (`POST /api/auth/avatar`) through a shared wrapper: on `401`, delete any partial file, await `refreshInFlight` (respecting `authGeneration`), and retry once. Store downloaded docs at `cacheDirectory + "docs/" + media.id + safeExt` (never raw `media.fileName`), pass explicit `mimeType` + iOS `UTI` to `Sharing.shareAsync` after `Sharing.isAvailableAsync()`, and clean up old cached files.
  - **Never auto-retry a timed-out `POST /api/auth/refresh`** (prevents flaky lecture-hall Wi-Fi double-submission from triggering zero-grace replay revocation).
- **Origin-Guarded Binary Image Headers:**
  - Enforce `getAuthImageHeaders(uri, apiBaseUrl, token)` that ONLY attaches `Authorization: Bearer <token>` when `uri` is relative (`/api/...`) or strictly matches `apiBaseUrl` origin — **NEVER** for Supabase S3, MinIO, or `lh3.googleusercontent.com` URLs (prevents JWT exfiltration and S3 `400 InvalidArgument`).
- **Offline-Safe KaTeX WebView & Crop Bridge Security:**
  - Reuse exact `isSafeCropImageUrl` allowlist (`/api/media/<uuid>/blocks/<uuid>/crop` only) and HTML/XSS stripping.
  - Run **`katex.renderToString()` synchronously in Hermes JS** before building static HTML + **locally bundled KaTeX CSS & core `.woff2` font subset** (inlined `data:` URIs — **zero CDN `cdn.jsdelivr.net` dependency** so offline math and `expo-print` PDF exports render deterministically!).
  - Strict WebView CSP: `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-...';`, inert `baseUrl` (`"https://local.givemepic.invalid/"` for reliable Android inline nonce script execution), and `onShouldStartLoadWithRequest` rejecting all non-initial navigations. Re-post WebView height via `ResizeObserver(document.body)` + `document.fonts.ready` + `img.onload` (debounced) so math/figures never clip.
  - Authenticated `/api/media/{id}/blocks/{blockId}/crop` images bridged into Study Guide WebView (and `expo-print` PDF export!) via base64 `data:` URIs capped at **max 10 inline crops, `<= 1.5 MB` each**, with temp-file cleanup on unmount.
- **Binary Upload Contracts:**
  - Media/Documents: `GET /api/media/presigned-url` (returns `{ url, objectKey, contentType }`) → `expo-file-system/legacy` `uploadAsync` with explicit **`httpMethod: "PUT"`**, `FileSystemUploadType.BINARY_CONTENT`, and **`headers: { "Content-Type": presigned.contentType }`** (avoids `403 SignatureDoesNotMatch` from raw picker MIME types and avoids JS heap OOM on 25 MB PDFs) → `POST /api/media/confirm-upload` with stable `clientUploadId` UUID; delete `expo-document-picker` cache copies on upload finish/failure.
  - Avatar (`POST /api/auth/avatar`): authenticated `FileSystem.uploadAsync` wrapper with `httpMethod: "POST"`, `FileSystemUploadType.MULTIPART` (`fieldName: "file"`, `Authorization: Bearer`) + `5 MB` client cap.

### 3.3 Required Minimal Backend Additions (Phase D1, Backward-Compatible)
1. **Flyway `V17__add_unique_index_on_refresh_token_hash.sql` (`supabase-postgres-best-practices`) + 256-bit Tokens:**
   - Defensively delete any legacy duplicate `token_hash` rows via CTE (keeping newest `created_at`) before creating `CREATE UNIQUE INDEX IF NOT EXISTS uq_refresh_tokens_token_hash ON refresh_tokens(token_hash);`.
   - Add partial index `CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active ON refresh_tokens(user_id) WHERE revoked = false;` (keeps `revokeAllActiveByUserId` fast as revoked history grows) and `CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);` + `@Scheduled` **`@Transactional`** daily cleanup pruning rows expired `> 7 days` (`@EnableScheduling` is already enabled on `BackendApplication`).
   - Update `RefreshToken.java` (`unique = true`) and switch `AuthService.buildAuthResponse()` from `UUID.randomUUID().toString()` to existing `generateSecureToken()` (256-bit `SecureRandom`).
2. **`POST /api/auth/refresh` (`permitAll()` in `SecurityConfig.java`):**
   - Accepts `@RequestBody(required = false)` JSON `{ "refreshToken": "..." }` (no `consumes` restriction) OR falls back to `refresh_token` `httpOnly` cookie.
   - Annotated `@Transactional(noRollbackFor = ResponseStatusException.class)` (or `REQUIRES_NEW` revocation) so throwing `401` does NOT roll back `revokeAllActiveByUserId(userId)`.
   - Looks up SHA-256 hash with `@Lock(LockModeType.PESSIMISTIC_WRITE)` (`findByTokenHashForUpdate`):
     - Missing or expired → `401 Unauthorized`.
     - Already `revoked == true` (replay detection) → revokes all active tokens for `userId`, commits, returns `401 Unauthorized`.
     - Verifies `Boolean.TRUE.equals(user.getIsActive())` (`401`/`403` if deactivated).
     - Marks old token `revoked = true`, mints new 256-bit refresh token + fresh JWT access token, persists, returns `AuthResponse` + cookies whose `maxAge` is derived from `jwt.*-expiration-ms`.
3. **Hardened `POST /api/auth/logout`:**
   - Accepts `@RequestBody(required = false)` JSON `{ "refreshToken": "..." }` (no `consumes` restriction so headerless empty-body web logout and existing integration tests stay 100% intact!) OR `refresh_token` cookie; marks matching `RefreshToken` row `revoked = true` before clearing cookies.
4. **Dedicated Rate-Limit Bucket for `/api/auth/refresh`:**
   - Register `/api/auth/refresh` in `WebMvcConfig.java`, add `ActionType.REFRESH` (`30 req/min` per IP) in `RateLimitingService.java` (using a JDK-native bounded LRU cache capped at `10,000` entries — zero new Maven dependencies — so rotating spoofed headers cannot OOM heap), and explicitly include `|| actionType == ActionType.REFRESH` in `RateLimitInterceptor.java`'s IP-keyed branch!
5. **Multi-Client-ID Google Verification (`GoogleTokenVerifierImpl.java`):**
   - Split `app.auth.google.client-id` on `,`, preserving existing blank `""` dev behavior while **failing closed** (`401` / config error) if a non-blank string parses to zero valid client IDs (e.g. `","`).
6. **`AwsS3StorageService.java`, `MediaController.java` & `MediaService.java` Consistency Fixes:**
   - Normalize/validate `publicEndpoint` before creating `S3Presigner` directly with `publicEndpoint` when configured, and remove the dead post-signing `url.startsWith(internalEndpoint)` string-replace (which broke AWS SigV4 `Host` signatures).
   - Include `"contentType", target.contentType()` in `MediaController.getPresignedUrl`'s JSON response (backward-compatible with `frontend/`) so mobile sends the exact SigV4-signed `Content-Type` header.
   - Return `imageProxyUrl(existing.getId())` consistently across all **4** idempotent `clientUploadId` retry sites in `MediaService.java` (`upload` pre-check & catch, `confirmUpload` pre-check & catch — matching `list`/`get`, preventing raw S3 URL leaks to `<Image>`).

---

## 4. Phased Delivery Plan (`D1 → D2 → D3`) & Parity Matrix

### Explicit Mobile Trade-Offs (Intentional Deviations from Web)
| Area | Web Behavior | Mobile (Expo Go) Behavior | Reason |
|---|---|---|---|
| **Google Sign-In** | Google One-Tap / OAuth popup | Email/Password on Expo Go + hint for Google-only accounts (`"Set a password once in Web Profile to sign in on Expo Go"`); native Google Sign-In wired in EAS Dev Build later | Google rejects Expo Go's `exp://` redirect URI (`auth.expo.io` deprecated) |
| **Inline PDF Viewer** | Browser `<iframe>` / `pdfjs` | Photo citations show full image + Cobalt BBox; PDF/DOCX/PPTX citations show `croppedImageUrl` + page/slide metadata + `GET /api/media/{id}/blocks` Markdown/KaTeX snippet + **"Open Full Document"** via native OS viewer (`expo-sharing` / QuickLook) | Android WebView cannot render PDFs inline; `pdf.js` inside strict-CSP `about:blank` WebView contradicts CSP and OOMs on 25 MB PDFs |
| **Study Guide Editor** | TipTap v3 rich WYSIWYG | Clean Read / Edit toggle (full KaTeX + crops + outline in Read; keyboard-safe native title + Markdown editor in Edit with `200,000`-char cap, debounced autosave, unsaved-changes guard) | WebView TipTap breaks virtual keyboard scrolling & cursor selection on iOS/Android |
| **Offline Queue Scope** | Photos queued in IndexedDB; Docs online-only | Photos queued persistently in `documentDirectory + "upload-queue/"`; Docs online-only with clear offline banner | Matches web semantics and avoids multi-hundred-MB local document bloat |

---

### Phase D1 — Foundation, Auth, Backend Token Refresh, Subjects & Universal Capture
- **Backend (`backend/`):** All 6 items in §3.3 + full JUnit 5 / MockMvc integration tests (`./mvnw test`).
- **Mobile Scaffold (`mobile/`):** Expo SDK 54 pre-flight check, Expo Router, `<GestureHandlerRootView>`, `babel-preset-expo` ONLY (no manual worklets plugin), `DESIGN.md` tokens + Google Fonts, UI primitives (`Button`, `Card`, `Badge`, `Input`, `BottomSheet`, `EmptyState`), `SecureStore` auth context + `authGeneration` guard, Header Account sheet, LAN API resolver + prod HTTPS guard, `credentials: "omit"`, single-flight 401 refresh mutex, authenticated `FileSystem` wrapper, `getAuthImageHeaders`.
- **Auth Screens (`app/(auth)/`):**
  - `login.tsx` (Email/Password + Expo Go Google-account hint), `register.tsx`, `forgot-password.tsx`, `reset-password.tsx` (supports both deep-link param AND manual **"Paste reset token or link"** input since emails link to web URL).
- **Subjects & Unsorted (`app/(tabs)/subjects.tsx`, `app/subjects/[id].tsx`, `app/unsorted.tsx`):**
  - Search by name/semester, Create/Edit/Archive Subject (clean text-first cards — no noisy AI dots!), Unsorted inbox link inside Subjects + **Quick-Create Subject** bar on Unsorted.
  - Subject Detail gallery: Type/Status filter chips (`All`, `Photos`, `Docs`, `Processing`, `Failed`, `Pending`), clean status badges (`Pending` / `Processing` / `Failed` + `Retry`, zero `"Completed"` clutter), **Move to Subject** (`PATCH /api/media/{id}/subject`) & **Delete Media** (`DELETE /api/media/{id}`).
  - **Image & Document Detail Modal:** Zoomable photo viewer + extracted blocks; for PDF/DOCX/PPTX: `Content` & `Figures` tabs, `truncated` Upgrade Pro banner, `ocrWarning` banner, slide/page blocks, and **"Open Full Document"** via cached `expo-sharing` / native viewer.
- **Native Capture & Persistent Offline Queue (`app/upload.tsx` + central Camera FAB BottomSheet):**
  - **Take Photo** (`<CameraView>`), **Choose Photos** (`expo-image-picker`), **Upload PDF / DOCX / PPTX** (`expo-document-picker`, enforcing `20 MB` image / `25 MB` doc caps).
  - Destination selector (`Auto-sort by AI` default, existing subjects, `+ New subject`), optional **Caption** input, **`Instant upload`** toggle (supports Staging/Review mode when OFF), and auto-polling **Recent uploads** list.
  - Crash-safe offline photo queue stored in **`documentDirectory + "upload-queue/"`** + `AsyncStorage` metadata: cold-start recovery (`"uploading" -> "failed"`), fresh presigned URL minted per attempt with stable `clientUploadId`, `429 Retry-After` pause handling, file deletion on `done`/dismiss/clear-all, auto-resume on foreground/reconnect (`expo-network` / `AppState`), `402 -> Upgrade Pro` sheet.

### Phase D2 — Grounded Ask AI, Streaming SSE, KaTeX Math & Spatial BBox Viewer
- **Ask AI Screen (`app/(tabs)/chat.tsx`):**
  - Subject-grouped conversation history BottomSheet (Antigravity-style folder tree, per-folder `+` quick new chat, `Show more` when `> 5` sessions, inline rename — matching web, which has no session delete endpoint) + `+ New chat`.
  - Subject scope selector anchored above input (selectable on new chat, read-only after first message) + `"Give Me Pic AI can make mistakes. Check important info."` disclaimer + **Stop Generating** button + **Copy answer** button.
  - **Streaming SSE via `expo/fetch`:** `ReadableStream` (`getReader()`) + **trailing-incomplete-UTF-8-byte carry buffer** before `TextDecoder.decode()` (prevents Vietnamese diacritic `ệ`/`ư`/`đ` & math glyph corruption across TCP chunk boundaries) + `AbortController` + `credentials: "omit"` + pre-stream-only `401 -> refreshInFlight -> retry once` + `402 -> QuotaExceededError`.
  - **Foreground Resync (`AppState`):** If OS drops a backgrounded stream, re-fetch `GET /api/chat/sessions/{sessionId}/messages` (or for brand-new chats where `sessionId == null`, reconcile via `GET /api/chat/sessions`).
  - **Math & Markdown Rendering (`<MathMarkdownView>`):**
    - Stream live tokens natively (`Text`) for zero Android `FlatList` WebView thrashing.
    - After `done`: plain markdown renders natively; math/tables pre-render via Hermes `katex.renderToString()` into a strict-CSP local-font `<WebView>` (`nestedScrollEnabled={false}`) with auto-measured height.
  - **Spatial Citation Viewer (`<CitationPreviewModal>`):**
    - Collapsible `Sources (N)` chip with origin-guarded thumbnails.
    - Photo citations: zoomable original image with exact Cobalt Ink normalized `bbox` (`[x1, y1, x2, y2]`) highlight + graceful null-`bbox` fallback.
    - PDF/DOCX/PPTX citations: `croppedImageUrl` (if available) + page/slide badge + `GET /api/media/{id}/blocks` Markdown/KaTeX snippet + **"Open Full Document"** native viewer button.

### Phase D3 — Full AI Study Studio & PayOS VietQR Billing
- **Study Studio Hub (`app/(tabs)/studio.tsx`):**
  - Due flashcards banner (`N cards to review today → Review today`), Subject filter sheet (`All subjects`, individual subjects, `Unassigned`), tabs (`Study Guides | Flashcards | Quizzes`), `2s` auto-polling for `"generating"` items + `"failed"` error & delete states (matching web).
  - **`+ Generate` Modal:** Choose `Study Guide` / `Flashcards` (`cardCount`) / `Quiz` (`questionCount`), optional custom `title`, material picker filtered to `ocrStatus === "completed"` capped at `MAX_SOURCE_MEDIA = 20`, `402 -> Upgrade Pro`.
- **Study Guide (`app/studio/guides/[id].tsx` — Focus Canvas):**
  - Read / Edit toggle (`Read`: local-font KaTeX + capped sanitized `/crop` data-URI bridge + Document Outline jump sheet; `Edit`: distraction-free native title & Markdown editor with `200,000`-char limit, debounced autosave, `Saved` indicator, and unsaved-changes leave guard).
  - Sources sheet, **Export `.md`** (`expo-sharing`), and **Export / Save PDF** via **`Print.printToFileAsync({ html })`** + **`Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })`** reusing the exact same locally inlined KaTeX CSS/fonts AND capped base64 `data:` URI `/crop` HTML (with temp PDF cleanup).
- **3D Flashcards (`app/studio/decks/[id].tsx` & `app/studio/review.tsx` — Focus Canvas):**
  - Unified **`Smart schedule`** toggle (`ON` = SM-2 due cards + `Done for today` badge; `OFF` = practice all freely), 60fps `react-native-reanimated` 3D flip + `expo-haptics`, strictly **2 buttons** (`Still learning` & `Know · Review in Xd` using shared `sm2-preview` logic), `View source` opening Citation modal, and `Cards in this set` list (`All` / `To review`).
- **Quizzes (`app/studio/quizzes/[id].tsx` — Focus Canvas):**
  - **`Learn`** (instant feedback + explanation + `View source`) and **`Test`** (full-exam submit) modes backed by `POST /api/studio/quizzes/{id}/attempts`, Results Summary screen, and **`Retry missed`** mode.
- **Profile & PayOS VietQR (`app/profile.tsx` + `<UpgradeProModal>`):**
  - Avatar upload (`FileSystemUploadType.MULTIPART`, 5 MB cap), Display name edit, Set/Change Password (changing existing password clears `SecureStore` and redirects to Login with `"Password updated — please sign in again"`), Monthly usage meters (`JetBrains Mono tabular-nums`).
  - Upgrade Pro Monthly (`49,000đ`) / Yearly (`490,000đ`) modal: sharp **`react-native-qrcode-svg`** VietQR code, **Pay in Browser** via **`WebBrowser.openBrowserAsync`** (`expo-web-browser` with native Done/Close returning to app and triggering a throttled order sync), **Copy checkout link / order code / VietQR payload** (`expo-clipboard` matching actual `OrderResponse` fields), and `AppState`-aware status polling (pauses in background, stops on terminal state or 15m expiry).

---

## 5. Testing & Verification Strategy (Per Phase)

- **Backend (Phase D1):** JUnit 5 + MockMvc/DB integration tests for `/api/auth/refresh` (rotation, expired 401, **revoked replay persists `revoked = true` across all user tokens in DB after `401`**, deactivated user rejected, cookie fallback, dedicated IP-keyed `ActionType.REFRESH` rate limit, **headerless empty-body `POST /api/auth/logout` backward compat**, multi-client-id Google verification including malformed `","` fail-closed, `AwsS3StorageService` presigner endpoint override, `MediaService` idempotent retry proxy URL) — full `./mvnw test` green.
- **Mobile Unit & Type Checks (Every Phase):**
  - `npx tsc --noEmit` (zero TypeScript errors).
  - Pure logic unit tests (`node --test` / Jest) for: RFC-1918 LAN resolver + prod HTTPS guard, `getAuthImageHeaders` origin check, single-flight 401 refresh mutex (no retry on timeout), offline `documentDirectory` upload queue state machine + crash recovery + `429 Retry-After`, SSE UTF-8 split-byte carry buffer + parser, SM-2 interval preview, and `isSafeCropImageUrl` sanitizer.
  - `npx expo-doctor` & Metro bundle smoke check (`npx expo export --platform android --output-dir .expo-verify-dist`) verifying zero unresolved imports or Expo Go incompatibilities.
- **Real Phone QA (User Handoff per Phase):** Run `cd backend; .\mvnw.cmd spring-boot:run` and `cd mobile; npx expo start`, then scan QR in Expo Go on a physical Android/iOS phone on the same Wi-Fi.
