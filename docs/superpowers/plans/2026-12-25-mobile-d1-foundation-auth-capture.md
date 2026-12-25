# Give Me Pic — Milestone D (Phase D1: Foundation, Auth, Backend Refresh, Subjects & Capture) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Git Safety (`AGENTS.md`):** Never run `git commit` or `git push` automatically during execution — leave verified changes uncommitted in the working tree for user confirmation.

**Goal:** Deliver Phase D1 of the Expo Go native mobile app (`mobile/`) plus its backward-compatible Spring Boot auth/storage additions (`backend/`): refresh-token rotation with replay revocation, Flyway `V17`, Expo SDK 54 scaffold with `DESIGN.md` tokens, Email/Password auth, Subjects & Unsorted management, and native Camera/Gallery/Document capture with a crash-safe persistent offline photo queue.

**Architecture:** Spring Boot adds `POST /api/auth/refresh`, DB revocation on `/api/auth/logout`, IP-keyed refresh rate limiting, Flyway `V17` unique/partial indexes, S3 presigner public-endpoint construction, and consistent proxy URLs on idempotent retries without breaking existing Next.js cookie auth. `mobile/` uses Expo SDK 54 + Expo Router + typed `StyleSheet` tokens (`DESIGN.md`), `expo-secure-store` with a monotonic `authGeneration` counter and single-flight 401 refresh mutex (`credentials: "omit"`), origin-guarded `<Image>` headers, and a `documentDirectory`-backed offline photo upload queue using `expo-file-system/legacy`.

**Tech Stack:** Spring Boot 3 / Java 21 / PostgreSQL / Flyway / Bucket4j (`backend/`); Expo SDK 54 / React Native / Expo Router / TypeScript strict / `expo-secure-store` / `expo-file-system/legacy` / `expo-camera` / `expo-image-picker` / `expo-document-picker` / `expo-sharing` / `expo-network` / `lucide-react-native` (`mobile/`).

**Spec:** [docs/superpowers/specs/2026-12-22-mobile-expo-app-design.md](file:///d:/Workspace/give-me-pic/docs/superpowers/specs/2026-12-22-mobile-expo-app-design.md)

## Global Constraints

- **Expo Go SDK 54 only:** Zero custom native prebuild; install every native module strictly via `npx expo install`; `babel.config.js` MUST contain `babel-preset-expo` ONLY (never manually add `'react-native-worklets/plugin'` or `'react-native-reanimated/plugin'`).
- **`expo-file-system/legacy` imports:** Import `uploadAsync`, `downloadAsync`, `FileSystemUploadType`, `documentDirectory`, `cacheDirectory`, `makeDirectoryAsync`, `copyAsync`, `deleteAsync`, `getInfoAsync` exclusively from `expo-file-system/legacy`.
- **Zero native cookie jar leakage:** Every mobile `fetch` / `expo/fetch` call MUST pass `credentials: "omit"`.
- **Origin-guarded image headers:** Attach `Authorization: Bearer` on `<Image>` ONLY when URI is relative (`/api/...`) or strictly matches `apiBaseUrl` origin — never for Supabase S3, MinIO, or `lh3.googleusercontent.com`.
- **Prod HTTPS & LAN safety:** `resolveApiBaseUrl()` MUST throw if `!__DEV__ && !url.startsWith("https://")` and ONLY auto-derive `http://<LAN_IP>:8080` from `hostUri` when `__DEV__` and host is RFC-1918 IPv4 (`10.x`, `172.16-31.x`, `192.168.x`).
- **DESIGN.md ("The Quiet Study Desk"):** Daylight Paper `#f9f9ff`, Pure Sheet `#ffffff`, Cobalt Ink `#0050cb`, Bright Cobalt `#0066ff`, Cobalt Wash `#e7eeff`, Deep Slate `#111c2d`, Graphite `#424656`, Muted Slate `#727687`, Hairline Rule `#e2e8f0`, Defined Stroke `#c2c6d8`; `Plus Jakarta Sans` + `JetBrains Mono`; `lucide-react-native` `strokeWidth={1.75}`; zero decorative colored subject dots; zero `"Completed"` clutter badges.
- **Web backward compatibility:** Existing Next.js headerless empty-body `POST /api/auth/logout`, cookie auth, `GET /api/media/presigned-url`, and all existing `./mvnw test` suites MUST keep passing.

## Review Focus

1. **Refresh-token replay during logout/account switch (`authGeneration` race):** An in-flight `401` refresh resolving after `logout()` must NOT write stale tokens back into `SecureStore` or resurrect a signed-out session. → Pinned in Task 3 unit tests.
2. **Headerless empty-body web `POST /api/auth/logout`:** Calling `/api/auth/logout` with no `Content-Type` header and no body must still return `204` and clear cookies without `415 Unsupported Media Type`. → Pinned in Task 1 integration tests.
3. **Malformed `GOOGLE_CLIENT_ID` (`","` or `" , "`) vs blank `""`:** Non-blank comma-only config must fail closed (`401`) while genuinely blank `""` preserves existing dev test behavior. → Pinned in Task 2 unit tests.
4. **S3 presigned PUT `Content-Type` mismatch (`403 SignatureDoesNotMatch`):** Picker emitting `image/jpg` or `application/octet-stream` must upload using `presigned.contentType` returned by backend and `httpMethod: "PUT"`. → Pinned in Task 2 + Task 6 tests.
5. **App kill mid-upload & expired presigned URL on offline queue retry:** Queued photo stuck in `"uploading"` on cold start must recover to `"failed"`, stay stored in `documentDirectory` (never `cacheDirectory`), and mint a fresh presigned URL on retry while preserving the exact `clientUploadId` UUID. → Pinned in Task 6 unit tests.

---

### Task 1: Backend Refresh Rotation, Replay Revocation, Logout DB Revocation, Rate Limiting & Flyway V17

**Files:**
- Create: `backend/src/main/resources/db/migration/V17__add_unique_index_on_refresh_token_hash.sql`
- Create: `backend/src/main/java/com/givemepic/backend/auth/dto/RefreshTokenRequest.java`
- Create: `backend/src/main/java/com/givemepic/backend/auth/service/RefreshTokenCleanupJob.java`
- Modify: `backend/src/main/java/com/givemepic/backend/auth/entity/RefreshToken.java:24-28`
- Modify: `backend/src/main/java/com/givemepic/backend/auth/repository/RefreshTokenRepository.java:1-16`
- Modify: `backend/src/main/java/com/givemepic/backend/auth/service/AuthService.java:370-411`
- Modify: `backend/src/main/java/com/givemepic/backend/auth/controller/AuthController.java:29-144`
- Modify: `backend/src/main/java/com/givemepic/backend/common/config/SecurityConfig.java:51-66`
- Modify: `backend/src/main/java/com/givemepic/backend/common/config/WebMvcConfig.java:15-26`
- Modify: `backend/src/main/java/com/givemepic/backend/common/ratelimit/RateLimitingService.java:1-55`
- Modify: `backend/src/main/java/com/givemepic/backend/common/ratelimit/RateLimitInterceptor.java:36-65`
- Test: `backend/src/test/java/com/givemepic/backend/auth/controller/AuthControllerIntegrationTests.java`

**Interfaces:**
- Produces:
  - `POST /api/auth/refresh` (`permitAll()`, optional JSON `{ "refreshToken": string }` OR `refresh_token` cookie) -> `200 AuthResponse` + `Set-Cookie` headers, or `401`
  - `POST /api/auth/logout` (`permitAll()`, optional JSON `{ "refreshToken": string }` OR `refresh_token` cookie, accepts headerless empty body) -> `204 No Content` + cleared cookies + DB row `revoked = true`
  - `RateLimitingService.ActionType.REFRESH` (`30 req/min` per IP, bounded LRU cache capped at `10,000` entries)
  - `RefreshTokenCleanupJob.purgeExpiredRefreshTokens()` (`@Scheduled(cron = "0 30 3 * * *")`, `@Transactional`)

- [ ] **Step 1: Write Flyway `V17__add_unique_index_on_refresh_token_hash.sql`**

Include:
1. Defensive CTE deduplication deleting older duplicate `token_hash` rows (keeping newest `created_at, id`).
2. `CREATE UNIQUE INDEX IF NOT EXISTS uq_refresh_tokens_token_hash ON refresh_tokens(token_hash);`
3. `CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active ON refresh_tokens(user_id) WHERE revoked = false;`
4. `CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);`

- [ ] **Step 2: Write failing integration tests in `AuthControllerIntegrationTests.java`**

Add tests asserting:
- `refreshRotatesTokensFromJsonBodyAndRevokesOldToken`: registers user, calls `POST /api/auth/refresh` with `{"refreshToken": r1}`, expects `200`, new `accessToken` + `refreshToken` `r2 != r1`, and `r1` row has `revoked == true` in `RefreshTokenRepository`.
- `refreshFallsBackToCookieWhenBodyOmitted`: calls `POST /api/auth/refresh` with only `refresh_token` cookie and no body/Content-Type, expects `200` + rotated `Set-Cookie`.
- `refreshReplayRevokesAllUserTokensAndCommitsAfter401`: rotates `r1 -> r2`, replays `r1`, expects `401`, and queries `RefreshTokenRepository` directly to assert `r2` is ALSO persisted as `revoked == true` (proving `@Transactional(noRollbackFor = ResponseStatusException.class)` commits the revocation!).
- `refreshRejectsExpiredOrDeactivatedUser`: expired token returns `401`; deactivated user (`isActive = false`) returns `401`.
- `logoutRevokesTokenFromJsonBodyAndStillAcceptsHeaderlessEmptyBody`: headerless empty-body `POST /api/auth/logout` returns `204` (web compat); `POST /api/auth/logout` with `{"refreshToken": r1}` marks `r1` `revoked == true` in DB so subsequent `/api/auth/refresh` returns `401`.
- `refreshRateLimitingReturns429After30RequestsPerIp`: 30 requests with unique IP header return `401`, 31st returns `429`.
- `cleanupJobDeletesTokensExpiredOver7DaysAgo`: inserts a token expired 8 days ago and a token expired 2 days ago, invokes `refreshTokenCleanupJob.purgeExpiredRefreshTokens()`, asserts only the 8-day-old row is deleted.

- [ ] **Step 3: Run targeted tests to verify they fail**

Run: `cd backend; .\mvnw.cmd test -Dtest=AuthControllerIntegrationTests`
Expected: FAIL (`404`/`401` on `/api/auth/refresh`, missing `RefreshTokenCleanupJob`).

- [ ] **Step 4: Implement entity, repository, DTO, service, controller, security & rate-limit changes**

- `RefreshToken.java`: set `unique = true` on `@Column(name = "token_hash", nullable = false, unique = true, length = 255)`.
- `RefreshTokenRepository.java`: add `@Lock(LockModeType.PESSIMISTIC_WRITE) @Query("SELECT rt FROM RefreshToken rt WHERE rt.tokenHash = :tokenHash") Optional<RefreshToken> findByTokenHashForUpdate(@Param("tokenHash") String tokenHash);`, `Optional<RefreshToken> findByTokenHash(String tokenHash);`, and `@Modifying(clearAutomatically = true, flushAutomatically = true) @Query("DELETE FROM RefreshToken rt WHERE rt.expiresAt < :cutoff") int deleteByExpiresAtBefore(@Param("cutoff") Instant cutoff);`.
- `RefreshTokenRequest.java`: `public record RefreshTokenRequest(String refreshToken) {}`.
- `AuthService.java`:
  - In `buildAuthResponse(User user)`: replace `UUID.randomUUID().toString()` with `generateSecureToken()`.
  - Add `@Transactional(noRollbackFor = ResponseStatusException.class) public AuthResponse refresh(String rawRefreshToken)`: require non-blank token (`401`), lock via `findByTokenHashForUpdate(hashToken(rawRefreshToken))` (`401` if missing), if `Boolean.TRUE.equals(rt.getRevoked())` call `refreshTokenRepository.revokeAllActiveByUserId(rt.getUserId())` and throw `401`, if `rt.getExpiresAt().isBefore(Instant.now())` throw `401`, load `User` and check `Boolean.TRUE.equals(user.getIsActive())` (`401` if inactive/missing), mark `rt.setRevoked(true)`, save, return `buildAuthResponse(user)`.
  - Add `@Transactional public void logout(String rawRefreshToken)`: if `StringUtils.hasText(rawRefreshToken)`, look up `findByTokenHash(hashToken(rawRefreshToken))` and mark `revoked = true` if present and not yet revoked.
- `RefreshTokenCleanupJob.java`: `@Component`, `@Scheduled(cron = "0 30 3 * * *")`, `@Transactional` calling `refreshTokenRepository.deleteByExpiresAtBefore(Instant.now().minus(7, ChronoUnit.DAYS))`.
- `AuthController.java`:
  - Inject `@Value("${jwt.access-token-expiration-ms:900000}") long accessTokenExpirationMs` and `@Value("${jwt.refresh-token-expiration-ms:604800000}") long refreshTokenExpirationMs` to compute cookie `maxAge` (`ms / 1000`).
  - Add `@PostMapping("/refresh") public ResponseEntity<AuthResponse> refresh(@RequestBody(required = false) RefreshTokenRequest body, @CookieValue(name = "refresh_token", required = false) String refreshCookie)` (resolve raw token from body first, else cookie).
  - Update `@PostMapping("/logout") public ResponseEntity<Void> logout(@RequestBody(required = false) RefreshTokenRequest body, @CookieValue(name = "refresh_token", required = false) String refreshCookie)` calling `authService.logout(rawToken)` before returning cleared cookies.
- `SecurityConfig.java`: add `"/api/auth/refresh"` to `permitAll()`.
- `WebMvcConfig.java`: add `"/api/auth/refresh"` to `addPathPatterns(...)`.
- `RateLimitingService.java`: add `REFRESH` enum (`30` tokens per `Duration.ofMinutes(1)`), replace unbounded `ConcurrentHashMap` with a synchronized LRU `LinkedHashMap<String, Bucket>(256, 0.75f, true)` capped at `10_000` entries.
- `RateLimitInterceptor.java`: match `uri.equals("/api/auth/refresh") && POST -> ActionType.REFRESH` and update line 53 IP-keyed branch to `actionType == ActionType.LOGIN || actionType == ActionType.REFRESH`.

- [ ] **Step 5: Run `AuthControllerIntegrationTests` to verify pass**

Run: `cd backend; .\mvnw.cmd test -Dtest=AuthControllerIntegrationTests`
Expected: PASS (all existing + new tests green).

---

### Task 2: Backend Multi-Client Google Verification, S3 Presigner Fix, Presigned `contentType` & MediaService Retry Proxy URLs

**Files:**
- Modify: `backend/src/main/java/com/givemepic/backend/auth/service/GoogleTokenVerifierImpl.java:60-72`
- Modify: `backend/src/main/java/com/givemepic/backend/media/storage/AwsS3StorageService.java:46-81, 200-248`
- Modify: `backend/src/main/java/com/givemepic/backend/media/controller/MediaController.java:69-88`
- Modify: `backend/src/main/java/com/givemepic/backend/media/service/MediaService.java:163-173, 212-222, 299-309, 386-396`
- Create: `backend/src/test/java/com/givemepic/backend/media/storage/AwsS3StorageServiceTests.java`
- Modify: `backend/src/test/java/com/givemepic/backend/auth/service/GoogleTokenVerifierTests.java`
- Modify: `backend/src/test/java/com/givemepic/backend/media/service/MediaServiceTests.java` (or matching existing media test file)

**Interfaces:**
- Produces:
  - `GET /api/media/presigned-url` JSON response: `{ "url": string, "objectKey": string, "contentType": string }` (backward-compatible with web)
  - `MediaService.upload` & `MediaService.confirmUpload` idempotent `clientUploadId` retries consistently return `/api/media/{id}/image` proxy URL (never raw S3 presigned download URL)
  - `GoogleTokenVerifierImpl`: accepts comma-separated `app.auth.google.client-id`, preserves blank `""` dev behavior, fails closed (`401`) on non-blank empty-after-split config like `","`
  - `AwsS3StorageService`: constructs `S3Presigner` directly with `publicEndpoint` URI when set, no post-signing string rewrite

- [ ] **Step 1: Write failing unit tests for Google multi-client ID, S3 presigner endpoint, presigned `contentType`, and MediaService idempotent retry URL**

- In `GoogleTokenVerifierTests.java`:
  - `verify_Success_WhenAudienceMatchesSecondConfiguredClientId` (`"web-id, android-id, ios-id"`, `aud = "android-id"` -> succeeds).
  - `verify_Throws401_WhenConfiguredClientIdIsMalformedCommaOnly` (`" , , "` -> throws `401` instead of skipping check).
  - Keep `verify_Success_WhenExpectedClientIdIsBlank` passing (`""` -> succeeds).
- In `AwsS3StorageServiceTests.java`:
  - `createPresignedPutUrl_UsesPublicEndpointDirectlyForSignature`: construct with `endpoint = "http://localhost:9000"`, `publicEndpoint = "http://192.168.1.50:9000"`, call `createPresignedPutUrl("k", "image/jpeg")` (with mocked/stubbed bucketReady or package-private test hook), assert URL starts with `http://192.168.1.50:9000/` and `X-Amz-SignedHeaders` signs the public host without string rewrite.
- In Media tests:
  - Assert `GET /api/media/presigned-url` returns `contentType` matching normalized MIME (e.g., `fileName="board.jpg"&contentType="image/jpg"` -> `"image/jpeg"`).
  - Assert idempotent `clientUploadId` retry in `MediaService.upload` and `MediaService.confirmUpload` returns `"/api/media/" + existingId + "/image"` (never calling `objectStorageService.createDownloadUrl`).

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `cd backend; .\mvnw.cmd test -Dtest=GoogleTokenVerifierTests,AwsS3StorageServiceTests`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the 4 backend fixes**

- `GoogleTokenVerifierImpl.java`: if `StringUtils.hasText(expectedClientId)`, split on `,`, trim, drop blanks; if resulting `Set<String>` is empty throw `401` (`"Google OAuth client ID configuration is invalid"`); else require `allowedClientIds.contains(payload.aud())`.
- `AwsS3StorageService.java`: normalize `publicEndpoint` before building `s3Presigner`; pass `URI presignerEndpoint = normalizedPublicEndpoint != null ? URI.create(normalizedPublicEndpoint) : endpointUri;` into `S3Presigner.builder().endpointOverride(presignerEndpoint)`; delete post-signing `url.startsWith(internalEndpoint)` string-replace from both `createDownloadUrl` and `createPresignedPutUrl`.
- `MediaController.java`: return `Map.of("url", url, "objectKey", target.objectKey(), "contentType", target.contentType())`.
- `MediaService.java`: replace `objectStorageService.createDownloadUrl(existing.get().getStoragePath())` with `imageProxyUrl(existing.get().getId())` in all **4** `clientUploadId` return sites (`upload` pre-check & catch, `confirmUpload` pre-check & catch).

- [ ] **Step 4: Run full backend test suite**

Run: `cd backend; .\mvnw.cmd test`
Expected: PASS (0 failures, 0 errors across the entire backend suite).

---

### Task 3: Mobile Expo SDK 54 Scaffold, `DESIGN.md` Tokens, UI Primitives & Core Auth/API Client

**Files:**
- Create: `mobile/package.json`, `mobile/app.json`, `mobile/babel.config.js`, `mobile/tsconfig.json`
- Create: `mobile/src/theme/tokens.ts`
- Create: `mobile/src/types/api.ts`
- Create: `mobile/src/lib/env.ts`
- Create: `mobile/src/lib/auth-headers.ts`
- Create: `mobile/src/lib/token-store.ts`
- Create: `mobile/src/lib/api-client.ts`
- Create: `mobile/src/lib/fs-auth.ts`
- Create: `mobile/src/components/ui/Button.tsx`, `Card.tsx`, `Badge.tsx`, `Input.tsx`, `BottomSheet.tsx`, `EmptyState.tsx`, `HeaderBar.tsx`, `index.ts`
- Test: `mobile/tests/api-client.test.ts`

**Interfaces:**
- Produces:
  - `resolveApiBaseUrl(opts: { envUrl?: string; hostUri?: string; isDev: boolean }): { url: string | null; warning: string | null }`
  - `getAuthImageHeaders(uri: string, apiBaseUrl: string, accessToken: string | null): Record<string, string> | undefined`
  - `apiClient`: `apiFetch<T>(path, init?)`, `setSessionTokens(access, refresh)`, `clearSessionTokens()`, `bumpAuthGeneration()`, `getAuthGeneration()`, `refreshAccessTokenSingleFlight()`, `QuotaExceededError`, `ApiError`
  - `fsAuth`: `downloadAuthenticatedFile(path, mediaId, ext, mimeType)`, `uploadAuthenticatedMultipart(path, fileUri, fieldName, mimeType)`, `shareCachedFile(localUri, mimeType, uti)`
  - `theme/tokens.ts`: `colors`, `typography`, `spacing`, `radii`, `shadows`

- [ ] **Step 1: Scaffold `mobile/` on Expo SDK 54 & pin native modules**

1. Create `mobile/` via Expo SDK 54 template (`npx create-expo-app@latest mobile --template blank-typescript`) and install all Expo Go packages via `npx expo install` (`expo-router`, `expo-constants`, `expo-linking`, `expo-status-bar`, `expo-secure-store`, `@react-native-async-storage/async-storage`, `expo-file-system`, `expo-camera`, `expo-image-picker`, `expo-document-picker`, `expo-web-browser`, `react-native-webview`, `react-native-reanimated`, `react-native-worklets`, `react-native-gesture-handler`, `lucide-react-native`, `react-native-svg`, `react-native-qrcode-svg`, `expo-print`, `expo-sharing`, `expo-haptics`, `expo-network`, `expo-clipboard`, `@expo-google-fonts/plus-jakarta-sans`, `@expo-google-fonts/jetbrains-mono`, `expo-font`, `expo-splash-screen`, `react-native-safe-area-context`, `expo-crypto`).
2. Configure `mobile/babel.config.js` with `presets: ['babel-preset-expo']` ONLY (zero manual `worklets`/`reanimated` plugins!).
3. Configure `mobile/app.json` with `scheme: "givemepic"`, `plugins: ["expo-router", "expo-secure-store", "expo-font", ["expo-camera", ...], ["expo-image-picker", ...]]`, `tsconfig.json` strict mode + `@/*` path alias.
4. Add `"test": "node --experimental-strip-types --test tests/*.test.ts"` (Node 24 supports TS stripping natively!) and `"typecheck": "tsc --noEmit"` to `mobile/package.json`.

- [ ] **Step 2: Write failing unit tests in `mobile/tests/api-client.test.ts`**

Pin assertions for:
- `resolveApiBaseUrl`:
  - `__DEV__ = true`, `hostUri = "192.168.1.42:8081"` -> `url = "http://192.168.1.42:8080"`, `warning = null`.
  - `__DEV__ = true`, `hostUri = "abc-xyz.exp.direct:80"` (Expo tunnel) -> `url = null`, `warning` explains setting `EXPO_PUBLIC_API_URL`.
  - `__DEV__ = false`, `envUrl = "http://insecure.example.com"` -> throws Error (prod HTTPS guard).
  - `__DEV__ = false`, `envUrl = "https://api.givemepic.app"` -> `url = "https://api.givemepic.app"`.
- `getAuthImageHeaders`:
  - Relative `"/api/media/123/image"` -> `{ Authorization: "Bearer tok" }`.
  - Same origin `"http://192.168.1.42:8080/api/media/123/image"` -> `{ Authorization: "Bearer tok" }`.
  - Third-party `"https://lh3.googleusercontent.com/a/photo"` or `"https://xyz.supabase.co/storage/..."` -> `undefined` (zero JWT leak!).
- `createApiClient` (with injected mock `fetch` + mock `tokenStore`):
  - Every `fetch` call includes `credentials: "omit"`.
  - Concurrent `401` calls share ONE `POST /api/auth/refresh` (single-flight mutex) and both retry with new `accessToken`.
  - **Review Focus #1 (`authGeneration` race):** If `clearSessionTokens()` runs while `POST /api/auth/refresh` is in flight, when refresh resolves it MUST NOT write tokens back to `tokenStore`.
  - If `POST /api/auth/refresh` rejects with timeout/network error, it does NOT auto-retry a second `/refresh`.
  - `402` response body `{ message, quotaType: "photos" }` throws `QuotaExceededError` with `quotaType === "photos"`.

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd mobile; npm test`
Expected: FAIL (modules not created yet).

- [ ] **Step 4: Implement `tokens.ts`, `types/api.ts`, `env.ts`, `auth-headers.ts`, `token-store.ts`, `api-client.ts`, `fs-auth.ts`, and `components/ui/*`**

- Mirror exact `DESIGN.md` colors, typography scale, spacing, radii, and crisp `1px` borders in `tokens.ts` and UI primitives.
- Implement `fs-auth.ts` using `expo-file-system/legacy`: on `401` status, delete partial temp file, await `refreshAccessTokenSingleFlight()` (respecting `authGeneration`), retry once; sanitize download target strictly to `${cacheDirectory}docs/${mediaId}${safeExt}` (never raw `fileName`); check `Sharing.isAvailableAsync()` and pass explicit `mimeType` + iOS `UTI`.

- [ ] **Step 5: Run unit tests & typecheck to verify pass**

Run: `cd mobile; npm test; npm run typecheck`
Expected: PASS (all tests green, 0 TS errors).

---

### Task 4: Auth Context, Auth Screens & Protected Bottom-Tab Shell with Account Sheet

**Files:**
- Create: `mobile/src/lib/auth-api.ts`
- Create: `mobile/src/context/AuthContext.tsx`
- Create: `mobile/app/_layout.tsx`
- Create: `mobile/app/index.tsx`
- Create: `mobile/app/(auth)/_layout.tsx`
- Create: `mobile/app/(auth)/login.tsx`
- Create: `mobile/app/(auth)/register.tsx`
- Create: `mobile/app/(auth)/forgot-password.tsx`
- Create: `mobile/app/(auth)/reset-password.tsx`
- Create: `mobile/app/(tabs)/_layout.tsx`
- Create: `mobile/app/(tabs)/chat.tsx` (Phase D2 clean coming-soon stub)
- Create: `mobile/app/(tabs)/studio.tsx` (Phase D3 clean coming-soon stub)
- Create: `mobile/src/components/AccountSheet.tsx`
- Test: `mobile/tests/reset-token.test.ts`

**Interfaces:**
- Consumes: `apiClient`, `tokenStore`, `resolveApiBaseUrl`, `components/ui/*`
- Produces:
  - `useAuth(): { user: UserProfile | null; isLoading: boolean; apiWarning: string | null; login(email, password): Promise<void>; register(email, password, displayName): Promise<void>; logout(): Promise<void>; refreshProfile(): Promise<void> }`
  - `extractResetToken(rawInput: string): string` (extracts raw token OR `?token=` query param from pasted web reset URL)

- [ ] **Step 1: Write failing unit test in `mobile/tests/reset-token.test.ts`**

Assert `extractResetToken`:
- Raw token `"abc123token"` -> `"abc123token"`.
- Full URL `"https://givemepic.vercel.app/reset-password?token=abc123token&utm=1"` -> `"abc123token"`.
- Whitespace-padded input -> trimmed token.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile; npm test`
Expected: FAIL (`extractResetToken` not found).

- [ ] **Step 3: Implement `auth-api.ts`, `AuthContext.tsx`, root `_layout.tsx`, Auth screens, and `(tabs)/_layout.tsx` + `AccountSheet.tsx`**

- `app/_layout.tsx`: wrap with `<GestureHandlerRootView style={{ flex: 1 }}>` -> `<SafeAreaProvider>` -> `<AuthProvider>` -> `<UploadQueueProvider>` (wired in Task 6); load `Plus Jakarta Sans` & `JetBrains Mono` via `useFonts` before hiding splash screen.
- `login.tsx`: Email/Password form, inline validation, API tunnel/LAN setup banner if `apiWarning != null`, clear helper note for Google-only accounts (`"Signed up with Google? Set a password once in Web Profile to sign in on Expo Go."`), links to Register & Forgot Password.
- `reset-password.tsx`: reads optional `token` route param AND shows `"Paste reset link or token"` input using `extractResetToken()`.
- `(tabs)/_layout.tsx`: persistent top `HeaderBar` with Account Avatar (opens `AccountSheet` -> Full Upload Queue, Profile/Upgrade Pro D3 notice, Sign Out calling `POST /api/auth/logout` with `{ refreshToken }` + `clearSessionTokens()`), and flat `1px` top-bordered bottom tab bar (`Ask AI`, `Studio`, central `56px` circular Cobalt **Camera FAB** opening `CaptureSheet`, `Subjects`).

- [ ] **Step 4: Run unit tests & typecheck**

Run: `cd mobile; npm test; npm run typecheck`
Expected: PASS.

---

### Task 5: Subjects Hub, Unsorted Inbox, Subject Detail & Image/Document Detail Modal

**Files:**
- Create: `mobile/src/lib/subjects-api.ts`
- Create: `mobile/src/lib/media-api.ts`
- Create: `mobile/src/components/SubjectFormModal.tsx`
- Create: `mobile/src/components/MediaDetailModal.tsx`
- Create: `mobile/app/(tabs)/subjects.tsx`
- Create: `mobile/app/subjects/[id].tsx`
- Create: `mobile/app/unsorted.tsx`
- Test: `mobile/tests/media-filters.test.ts`

**Interfaces:**
- Consumes: `apiClient`, `fsAuth`, `getAuthImageHeaders`, `useAuth`, `components/ui/*`
- Produces:
  - `subjectsApi`: `listSubjects()`, `createSubject(input)`, `updateSubject(id, input)`, `archiveSubject(id)`
  - `mediaApi`: `listMedia(subjectId?)`, `listUnassignedMedia()`, `listMediaBlocks(mediaId)`, `updateMediaSubject(mediaId, subjectId)`, `retryMedia(mediaId)`, `deleteMedia(mediaId)`
  - `filterMediaItems(items, filter)` pure helper

- [ ] **Step 1: Write failing unit tests in `mobile/tests/media-filters.test.ts`**

Assert `filterMediaItems` correctly filters `"all"`, `"photos"`, `"docs"`, `"processing"`, `"failed"`, `"pending"` and returns clean status display metadata (`Pending`, `Processing`, `Failed` — returning `null` badge for `"completed"` so zero `"Completed"` clutter renders!).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile; npm test`
Expected: FAIL.

- [ ] **Step 3: Implement `subjects-api.ts`, `media-api.ts`, `SubjectFormModal.tsx`, `MediaDetailModal.tsx`, and the 3 screens**

- `subjects.tsx`: Search bar (name/semester), clean text-first Subject cards (zero colored dots!), `+ New subject` button, Unsorted inbox link card showing unassigned count, pull-to-refresh, archive action.
- `unsorted.tsx`: Quick-Create Subject inline bar at top, unassigned media cards with Subject reassign bottom-sheet picker (`PATCH /api/media/{id}/subject`), Retry failed, Delete.
- `subjects/[id].tsx`: Filter chips (`All`, `Photos`, `Docs`, `Processing`, `Failed`, `Pending`), auto-polling (`3s`) while any item is `pending`/`processing`, clean status badges (`Pending` / `Processing` / `Failed` + `Retry`), Move to Subject & Delete actions.
- `MediaDetailModal.tsx`:
  - Photos: zoomable `<Image source={{ uri, headers: getAuthImageHeaders(...) }} />` + extracted `blocks` list.
  - Documents (`pdf`/`docx`/`pptx`): `Content` & `Figures` tabs (crop thumbnails via `getAuthImageHeaders`), `truncated` Upgrade Pro warning banner, `ocrWarning` banner, page/slide block cards, and **"Open Full Document"** button invoking `fsAuth.downloadAuthenticatedFile(...)` + `fsAuth.shareCachedFile(...)`.

- [ ] **Step 4: Run unit tests & typecheck**

Run: `cd mobile; npm test; npm run typecheck`
Expected: PASS.

---

### Task 6: Native Capture (`<CameraView>`, Gallery, Docs) & Crash-Safe Persistent Offline Photo Queue

**Files:**
- Create: `mobile/src/lib/upload-queue.ts`
- Create: `mobile/src/context/UploadQueueContext.tsx`
- Create: `mobile/src/components/CaptureSheet.tsx`
- Create: `mobile/app/camera.tsx`
- Create: `mobile/app/upload.tsx`
- Modify: `mobile/app/_layout.tsx` (mount `<UploadQueueProvider>`)
- Modify: `mobile/app/(tabs)/_layout.tsx` (connect central Camera FAB to `<CaptureSheet>`)
- Test: `mobile/tests/upload-queue.test.ts`

**Interfaces:**
- Consumes: `apiClient`, `subjectsApi`, `mediaApi`, `expo-file-system/legacy`, `expo-camera`, `expo-image-picker`, `expo-document-picker`, `expo-network`, `expo-crypto`
- Produces:
  - `useUploadQueue(): { items: QueueItem[]; isOnline: boolean; enqueuePhoto(input): Promise<void>; uploadDocumentOnline(input): Promise<MediaItem>; retryItem(id): Promise<void>; dismissItem(id): Promise<void>; clearAll(): Promise<void> }`
  - `createUploadQueueEngine(deps)` pure testable queue engine

- [ ] **Step 1: Write failing unit tests in `mobile/tests/upload-queue.test.ts`**

Pin assertions for Review Focus #4 & #5:
- Enqueueing a photo copies it into `documentDirectory + "upload-queue/"` (NOT `cacheDirectory`) with a stable `clientUploadId` UUID.
- Cold-start hydration resets any item stuck in `"uploading"` to `"failed"` so it can retry cleanly.
- Uploading calls `GET /api/media/presigned-url` fresh on every attempt (never caching presigned URL across retries), passes `httpMethod: "PUT"` and `headers: { "Content-Type": presigned.contentType }` (even if original picker MIME was `"image/jpg"`), then calls `POST /api/media/confirm-upload` with the exact same `clientUploadId`.
- Successful upload (`done`), `dismissItem`, and `clearAll` delete the local `documentDirectory` file.
- `429` with `Retry-After` pauses queue processing for the specified delay without deleting the item.
- `402 QuotaExceededError` marks item `quota_exceeded` and notifies callback so UI opens Upgrade Pro prompt.
- Document upload rejects cleanly with an offline error when `!isOnline` and deletes any temporary picker cache copy on both success and failure.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile; npm test`
Expected: FAIL.

- [ ] **Step 3: Implement `upload-queue.ts`, `UploadQueueContext.tsx`, `CaptureSheet.tsx`, `camera.tsx`, and `upload.tsx`**

- `camera.tsx`: SDK 54 `<CameraView>` + `useCameraPermissions()` + flash toggle + shutter button supporting continuous burst capture directly into `enqueuePhoto` (or staging when `instantUpload = false`).
- `CaptureSheet.tsx`: opened by central Cobalt Camera FAB with 4 clean actions (`Take Photo`, `Choose Photos`, `Upload PDF / DOCX / PPTX`, `Open Upload Queue`).
- `upload.tsx`: Destination selector (`Auto-sort by AI` default, existing subjects, `+ New subject`), optional Caption input, `Instant upload` toggle (Staging/Review queue when OFF), offline photo queue list (status, Retry, Dismiss, Clear all), and auto-polling `Recent uploads` list with quick Subject reassign.
- Enforce `20 MB` image and `25 MB` document size caps before presign; show clean Upgrade Pro sheet on `QuotaExceededError`.

- [ ] **Step 4: Run full Phase D1 verification suite**

Run:
1. `cd backend; .\mvnw.cmd test` -> Expected: PASS (all backend unit + integration tests green).
2. `cd mobile; npm test` -> Expected: PASS (all mobile pure-logic unit tests green).
3. `cd mobile; npm run typecheck` -> Expected: PASS (0 TypeScript errors).
4. `cd mobile; npx expo-doctor` -> Expected: PASS (0 blocking SDK/dependency mismatches).
5. `cd mobile; npx expo export --platform android --output-dir .expo-verify-dist; Remove-Item -Recurse -Force .expo-verify-dist` -> Expected: PASS (clean Metro bundle export with zero duplicate Babel plugin or unresolved import errors).
6. `git status` -> Review modified/created files and wait for user approval before any commit.
