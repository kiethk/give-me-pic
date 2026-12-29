# Phase 6B — Observability & Production Hardening Plan

**Date:** 2026-12-29  
**Scope:** `backend/`, `frontend/`, `mobile/` (privacy disclosure parity), `docs/`, `.env.example`  
**Cross-model review:** Skipped by user choice (proceeding with 12 reconciled single-model adversarial review findings).

## Architecture & Security Invariants

1. **Zero-leak health probes:**
   - Expose only `/actuator/health` (`show-details: never`, `probes.enabled: true`, `management.health.mail.enabled: false`).
   - Readiness group explicitly includes `readinessState,db`.
   - `JwtAuthFilter.shouldNotFilter` skips `/actuator/health`, `/actuator/health/**`, and `/api/health` so probes never touch `userRepository.existsById`.
2. **Correlation ID (`X-Request-Id`):**
   - `RequestIdFilter` runs at `Ordered.HIGHEST_PRECEDENCE`, validates incoming `[A-Za-z0-9_-]{1,64}` else generates UUID, stores in request attribute + SLF4J MDC, returns header on response, and runs on `ASYNC`/`ERROR` dispatches.
   - `AsyncConfig` attaches an MDC-copying `TaskDecorator` to `ocrTaskExecutor`, `mailTaskExecutor`, and `studioTaskExecutor`.
   - `SecurityConfig` both **allows** and **exposes** `X-Request-Id` in CORS.
3. **Strict Sentry no-op & PII/secret scrubbing:**
   - Blank `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` is strictly no-op; `backend/src/test/resources/application.yml` hardcodes `sentry.dsn: ""`.
   - Backend `SentryScrubbingConfig` strips query strings, cookies, headers, request bodies, user context, server name, and redacts external AI payload dumps / `token=` / `key=` query substrings.
   - Backend sets `sentry.logging.minimum-event-level: off` and `sentry.exception-resolver-order: 2147483647` to eliminate duplicate events and 4xx noise.
   - Frontend `sentry-scrub.ts` strips `?query` / `#hash` (e.g. `/reset-password?token=...`), headers, cookies, breadcrumb URLs, and user context in both `beforeSend` and `beforeSendTransaction`.
4. **Safe `GlobalExceptionHandler`:**
   - Extends `ResponseEntityExceptionHandler` so all standard Spring MVC 4xx errors (`400`, `404`, `405`, `413`, `415`) stay 4xx and never hit Sentry.
   - Guards `ClientAbortException` / committed responses so disconnected SSE streams never cause `HttpMessageNotWritableException`.
   - Returns clean `500` JSON with `HashMap` (omitting `requestId` when null in standalone MockMvc tests).
5. **Fail-closed production config & container hardening:**
   - `ProductionConfigValidator` (`@Profile({"prod", "production"})`, `@PostConstruct`) fails startup before Tomcat binds if JWT secret, `cookie-secure`, `frontend-origin`, S3 keys/endpoint, or DB URL/password use blank or dev defaults.
   - `backend/Dockerfile` uses `curl` + non-root `appuser`, dynamic `${PORT:-8080}` liveness `HEALTHCHECK`, `exec java -XX:MaxRAMPercentage=60.0 ${JAVA_OPTS:-} -jar app.jar` (PID 1 `SIGTERM` handling + headroom in Render 512MB container).
6. **Frontend headers, Sentry hooks & error boundaries:**
   - `buildSecurityHeaders(isVercelProd)` adds `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, and gates `Strict-Transport-Security` strictly on `VERCEL_ENV === "production"`.
   - Header matcher excludes `/api/`, `/ai-proxy/`, and `/sw.js`.
   - `withSentryConfig` sets `deleteSourcemapsAfterUpload: true` and disables sourcemaps when `SENTRY_AUTH_TOKEN` is unset.
   - Next.js 16 hooks exported (`onRouterTransitionStart`, `onRequestError`).
   - `app/error.tsx` (i18n + Editorial Daylight) and `app/global-error.tsx` (standalone HTML/CSS) capture exceptions in `useEffect`.
7. **Privacy Policy parity:**
   - Disclose optional anonymized Sentry error monitoring in `legal.privacySection5Body` across all 4 locale JSONs (`frontend/locales/{en,vi}.json`, `mobile/src/locales/{en,vi}.json`).

## Reconciled Adversarial Review Findings (12/12)

| # | Finding | Resolution |
|---|---------|------------|
| 1 | `GlobalExceptionHandler` catch-all turns MVC 4xx into 500 + SSE disconnect errors + null MDC | Extend `ResponseEntityExceptionHandler`, guard `ClientAbort`/committed response, `HashMap` omits null `requestId` |
| 2 | Live `?token=` / query params / AI payloads leak to Sentry + Privacy Policy omission | Backend & frontend scrubbers, `minimum-event-level: off`, updated `legal.privacySection5Body` in all 4 locales |
| 3 | Dockerfile `${JAVA_OPTS:-}` / lost `SIGTERM` / 75% RAM OOM / hardcoded port 8080 | `sh -c "exec java -XX:MaxRAMPercentage=60.0 ${JAVA_OPTS:-} -jar app.jar"`, `${PORT:-8080}`, `appuser`, `curl` healthcheck |
| 4 | `ProductionConfigValidator` bypassable/late/missing checks | `@Profile({"prod","production"})`, `@PostConstruct`, validates JWT, cookie, origin, S3 keys/endpoint, DB URL/password |
| 5 | CORS preflight blocks `X-Request-Id` | Added `X-Request-Id` to both `allowedHeaders` and `exposedHeaders` |
| 6 | Readiness misses DB; `JwtAuthFilter` hits DB on health probes | `group.readiness.include: readinessState,db` + `JwtAuthFilter.shouldNotFilter` |
| 7 | HSTS poisons local `next start`; headers hit `/api/` & `/sw.js` | Gate HSTS on `VERCEL_ENV === "production"`, exclude `/api/`, `/ai-proxy/`, `/sw.js` |
| 8 | `withSentryConfig` missing org/project/authToken/deleteSourcemaps | Passed explicitly + `deleteSourcemapsAfterUpload: true` |
| 9 | MDC lost on async/error dispatches & task executors | `shouldNotFilterAsyncDispatch`/`ErrorDispatch` = `false` + request attribute + `TaskDecorator` in `AsyncConfig` |
| 10 | Test `application.yml` inheriting shell `SENTRY_DSN` | Hardcoded `sentry.dsn: ""` |
| 11 | Missing Next.js 16 Sentry hooks, `useEffect` guard, `global-error.tsx` styling | Exported `onRouterTransitionStart` & `onRequestError`, `useEffect` capture, inline Editorial Daylight styles |
| 12 | `sentry.exception-resolver-order` & `minimum-event-level` | Set explicitly in `application.yml` |
