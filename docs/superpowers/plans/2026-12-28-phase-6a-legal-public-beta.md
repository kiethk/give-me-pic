# Phase 6 — Branch A: Public Free/Beta Legal & Account Deletion Compliance

**Date:** 2026-12-28
**Status:** Implementing (single-model `doubt-driven` review completed; cross-model skipped by user)
**Locked Decision:** Brand-new Google users signing in from `/login` **must explicitly check a consent checkbox** before account creation (`428 Precondition Required` / `code: "CONSENT_REQUIRED"`).

## Scope & Architecture

### 1. Backend (`backend/`)
- **Flyway `V19__add_user_consent_columns.sql`**: idempotent `ADD COLUMN IF NOT EXISTS` for `terms_accepted_at TIMESTAMPTZ` and `terms_version VARCHAR(32)` on `users`.
- **Register Consent (`POST /api/auth/register`)**: `RegisterRequest.termsAccepted` (`@NotNull @AssertTrue`) enforced server-side; records `termsAcceptedAt = Instant.now()` and `termsVersion = "2026-12-28"`.
- **Google OAuth Consent (`POST /api/auth/google`)**: `GoogleAuthRequest` accepts optional `Boolean termsAccepted`. Returning users sign in without friction. Brand-new users without `termsAccepted = true` receive HTTP `428` (`code: "CONSENT_REQUIRED"`) so Web/Mobile display an explicit unchecked consent checkbox before retrying.
- **Validation Error Contract (`GlobalExceptionHandler`)**: `handleValidation` includes top-level `message` (first field error) so Web & Mobile display real `@Valid` error text.
- **Self-Service Account Deletion (`DELETE /api/auth/account`)**:
  - Explicitly declared `.requestMatchers(HttpMethod.DELETE, "/api/auth/account").authenticated()` in `SecurityConfig`.
  - Dedicated `DELETE_ACCOUNT` rate limit (`5` per `15 min`, keyed by authenticated `userId`) registered in `WebMvcConfig` and `RateLimitInterceptor`.
  - Requires `confirmationText` (`"DELETE"`, case-insensitive, `@Size(max = 32)`).
  - Re-authentication required for ALL users: `currentPassword` when `hasPassword`, or fresh verified `googleIdToken` matching `providerId`/`email` for Google-only users.
  - Uses `refreshTokenRepository.revokeAllActiveByUserId(userId)` + `userRepository.deleteById(userId)` + `flush()` (avoids JPA detached entity merge).
  - Async after-commit S3 cleanup with isolated `try/catch` blocks for `users/{userId}/` and `avatars/{userId}/`; `AwsS3StorageService.deleteByPrefix` checks `DeleteObjectsResponse.hasErrors()`.
  - Clears `access_token` (`path("/")`) and `refresh_token` (`path("/api/auth")`) cookies via shared helper reused with `logout()`.
- **Immediate JWT Revocation (`JwtAuthFilter`)**: checks `userRepository.existsById(userId)` before authenticating so deleted users' unexpired access tokens immediately return `401` across all endpoints.
- **In-flight OCR Crop Cleanup (`OcrStateService.persistSuccess`)**: cleans up `croppedStoragePath` objects when `media == null` (deleted mid-job).

### 2. Web (`frontend/`)
- Bilingual `/terms` & `/privacy` pages (`LegalDocumentView.tsx`) using Editorial Daylight styling, `<LanguageToggleChip variant="light" syncRemote={false} />`, zero `/api/**` calls, `?lang=vi|en` handoff from Landing footer, explicit cross-border Google Gemini API processing disclosure.
- `Register` page: unchecked-by-default checkbox + `/terms` & `/privacy` links + gates `GoogleSignInButton` invisible overlay when unchecked.
- `Login` page: catches `ConsentRequiredError` (`428`) from Google Sign-In and shows inline unchecked consent confirmation card before creating the account.
- `Profile` page: Legal links + Danger Zone `<BottomSheet>` requiring `"DELETE"` + password (or Google re-auth token for Google-only users), clears IndexedDB upload queue & pending upload store, resets `I18nProvider` profile, and calls `router.replace("/login")`.

### 3. Mobile (`mobile/`)
- Offline in-app `/legal?doc=terms|privacy` route exempted from unauthenticated redirect guard in `mobile/app/_layout.tsx`.
- `Register` screen: unchecked-by-default checkbox + links to `/legal?doc=terms|privacy` + gates `GoogleSignInButton`.
- `Login` screen: catches `ConsentRequiredError` (`428`) and shows inline unchecked consent confirmation card before creating the account.
- `Profile` screen: Legal rows + Danger Zone `<BottomSheet>` requiring `"DELETE"` + password (or Google re-auth token), purges AsyncStorage + `upload-queue/{userId}/` disk directory **before** calling `DELETE /api/auth/account`, then calls `invalidateLocalSession('auth.accountDeletedNotice')`.

## Doubt-Driven Reconciliation (16/16 Single-Model Findings Addressed)
1. Mobile `/legal` unauthenticated guard exemption (`mobile/app/_layout.tsx`).
2. `WebMvcConfig` path registration + `userId`-keyed `DELETE_ACCOUNT` rate limit.
3. `JwtAuthFilter` `existsById` eliminates 15-minute zombie JWT window.
4. Fresh `googleIdToken` re-auth for passwordless Google-only account deletion.
5. `428 CONSENT_REQUIRED` + GIS overlay gating eliminates Google OAuth consent loophole.
6. `DeleteObjectsResponse.hasErrors()`, async isolated S3 prefix cleanup, and in-flight OCR crop cleanup.
7. Web IndexedDB queue (`clearAllUploads()`) + `pending-upload-store` cleanup & `router.replace("/login")`.
8. Mobile `purgeStorageForUser(userId)` runs before `DELETE /api/auth/account` + `invalidateLocalSession`.
9. Playwright `frontend/e2e/app.spec.ts` updated for register consent checkbox.
10. `REQUIRED_NAMESPACES` updated with `"legal"` in both Web and Mobile `i18n.test.ts`.
11. All 8 backend test classes updated for `RegisterRequest.termsAccepted` + `GoogleAuthRequest(idToken)` 1-arg constructor + `@MockitoBean ObjectStorageService`.
12. `GlobalExceptionHandler.handleValidation` exposes top-level `message`.
13. `userRepository.deleteById(userId)` avoids detached JPA entity after `@Modifying(clearAutomatically = true)`.
14. Shared `clearAuthCookiesResponse()` preserves `refresh_token` `path("/api/auth")`.
15. Light `LanguageToggleChip` with `syncRemote={false}` + `?lang=` handoff on `/terms` & `/privacy`.
16. Idempotent `ADD COLUMN IF NOT EXISTS` in `V19` + explicit `DELETE /api/auth/account` rule in `SecurityConfig`.

## Verification Gates
- `backend`: `.\mvnw.cmd test` (all unit & integration tests pass).
- `frontend`: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`.
- `mobile`: `npm run typecheck`, `npm test`, `@babel/parser` syntax check.
- Zero `\u00B7` characters across all 4 locale JSON files.
