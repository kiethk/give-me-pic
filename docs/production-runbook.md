# Give Me Pic — Production Runbook

Operational reference for deploying, verifying, monitoring, and rolling back Give Me Pic.

## 1. Environment Variable Matrix

### Backend (Render Web Service — `SPRING_PROFILES_ACTIVE=prod`)

`ProductionConfigValidator` fails startup before Tomcat binds port if any security-critical variable is missing, blank, or left at a local dev default.

| Variable | Required | Notes |
| --- | --- | --- |
| `SPRING_PROFILES_ACTIVE` | Yes | Set to `prod` (enables validator, disables dev-only endpoints) |
| `PORT` | Auto | Provided by Render; defaults to `8080` |
| `SPRING_DATASOURCE_URL` | Yes | Non-localhost JDBC URL (Supabase Postgres + `pgvector`) |
| `SPRING_DATASOURCE_USERNAME` | Yes | Production DB user |
| `SPRING_DATASOURCE_PASSWORD` | Yes | Non-default strong password |
| `JWT_SECRET` | Yes | Random >= 32 UTF-8 bytes (`openssl rand -base64 48`) |
| `COOKIE_SECURE` | Yes | Must be `true` in production |
| `FRONTEND_ORIGIN` | Yes | Comma-separated `https://` origins (no `*`, no `localhost`, no trailing comma) |
| `STORAGE_ENDPOINT` | Yes | Non-localhost S3-compatible endpoint (e.g. Supabase S3) |
| `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` | Yes | Non-default S3 credentials |
| `STORAGE_BUCKET` | Yes | Target bucket name |
| `GEMINI_API_KEY` | Yes | Gemini API key (pair with `GEMINI_API_BASE_URL` + `GEMINI_PROXY_SECRET` if proxying via Vercel) |
| `GOOGLE_CLIENT_ID` | Recommended | Required for Google Sign-In |
| `INGESTION_SERVICE_URL` / `INGESTION_SERVICE_SECRET` | Recommended | Required for PDF/DOCX/PPTX & DocLayout-YOLO/PaddleOCR pipeline |
| `PAYOS_CLIENT_ID` / `PAYOS_API_KEY` / `PAYOS_CHECKSUM_KEY` | Optional | Required before enabling live VietQR Pro upgrades |
| `MAIL_USERNAME` / `MAIL_PASSWORD` | Recommended | Required for forgot-password emails |
| `SENTRY_DSN` | Optional | Blank disables Sentry completely |
| `SENTRY_ENVIRONMENT` | Optional | Defaults to active Spring profile (`prod`) |
| `SENTRY_TRACES_SAMPLE_RATE` | Optional | Default `0.1` |

### Frontend (Vercel)

| Variable | Required | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Yes | Production backend origin (no trailing slash) |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Recommended | Matches backend `GOOGLE_CLIENT_ID` |
| `GEMINI_PROXY_SECRET` | Optional | Matches backend if using `/ai-proxy/[...path]` |
| `NEXT_PUBLIC_SENTRY_DSN` | Optional | Blank disables Sentry across client/server/edge |
| `SENTRY_ENVIRONMENT` | Optional | e.g. `production` |
| `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN` | Optional | Enables build-time sourcemap upload (`deleteSourcemapsAfterUpload: true`) |

## 2. Health Checks & Observability

- **Liveness probe:** `GET /actuator/health/liveness` — public, skips `JwtAuthFilter` (never hits DB), returns `{"status":"UP"}`. Used by Docker `HEALTHCHECK`.
- **Readiness probe:** `GET /actuator/health/readiness` — public, checks `readinessState` and `db` (`PostgreSQL`), hides details (`show-details: never`).
- **Legacy health endpoint:** `GET /api/health` — public, returns `{"status":"UP"}`.
- **Exposed Actuator surface:** Only `/actuator/health` is exposed; `/actuator/env`, `/actuator/beans`, etc. remain closed.
- **Request tracing:** Every request gets/echoes a validated `X-Request-Id` header (`[A-Za-z0-9_-]{1,64}`), propagated through SLF4J MDC (`[req=...]`), async dispatches, and `ocr`/`mail`/`studio` executors.
- **Sentry privacy posture:** `send-default-pii: false`, `minimum-event-level: off`, query strings/cookies/headers/bodies/user context scrubbed on both backend and frontend.

## 3. Pre-Launch Checklist

- [ ] Render **Auto-Deploy** is set to `Off` (deploys triggered only via GitHub Actions `Deploy` workflow).
- [ ] `SPRING_PROFILES_ACTIVE=prod` and all required secrets set in Render & Vercel.
- [ ] Flyway migrations applied cleanly on startup (`ddl-auto: validate`).
- [ ] `GET /actuator/health/liveness` and `GET /actuator/health/readiness` return `200 {"status":"UP"}`.
- [ ] `GET /actuator/env` returns `401` or `404`.
- [ ] `/terms` and `/privacy` load cleanly unauthenticated in both VI and EN.
- [ ] Smoke test: Register (with consent checkbox), Login, upload image, Ask AI stream, Study Studio, and Profile Delete Account (test user).
- [ ] CI (`Backend`, `Frontend`, `Ingestion Service`) green on `main`.
- [ ] Sentry (if enabled) receives a test event with zero query params, cookies, or PII.

## 4. Rollback Procedures

1. **Frontend (Vercel):** Vercel Dashboard → Deployments → select previous healthy deployment → **Instant Rollback** (< 1 minute).
2. **Backend (Render):** Render Dashboard → Events/Deploys → **Rollback** to previous healthy deploy (< 5 minutes), or `git revert <sha> && git push origin main`.
3. **Database (Flyway):** Migrations are forward-only. Never edit or delete an already-applied migration (`V1..V19`). If a schema change breaks production, ship a new corrective migration (`V20__...`) or restore from Supabase Point-in-Time / daily backup.
4. **Incident verification:** Confirm `/actuator/health/readiness` returns `200`, check `X-Request-Id` logs for 5xx spike drop, and verify Sentry error rate returns to baseline.

## 5. `ingestion-service` Deployment Guide

### Deployment Profiles

| Profile | Target RAM | Build Arg | Runtime Env | Trade-off |
| --- | --- | --- | --- | --- |
| **A — Slim Cloud-Vision** (recommended for beta) | 512MB–1GB | `INSTALL_LOCAL_ML=false` (default) | `ENABLE_LOCAL_OCR=false`, `INGESTION_MAX_WORKERS=1` | No `paddlepaddle`/`onnxruntime`/`libgl` bloat; native PDF/DOCX/PPTX parsing + Gemini Vision OCR |
| **B — Full Hybrid ML** | 2GB+ | `INSTALL_LOCAL_ML=true` | `ENABLE_LOCAL_OCR=true`, `YOLO_MODEL_PATH=/app/models/doclayout_yolo_docstructbench_imgsz1024.onnx` | Local `DocLayout-YOLO` + `PaddleOCR` reduces Gemini Vision calls; mount persistent volume or pre-bake `.onnx` & PaddleOCR cache |

### Render Setup (matches `.github/workflows/deploy.yml`)

1. Create a **Docker Web Service** with **Root Directory:** `ingestion-service`, **Auto-Deploy:** `Off`, **Health Check Path:** `/health`.
2. Add environment variables from [ingestion-service/.env.example](../ingestion-service/.env.example) (`ENV=prod`, `INGESTION_SERVICE_SECRET`, `STORAGE_*`, `GEMINI_*`, `ENABLE_LOCAL_OCR`, `INGESTION_MAX_WORKERS=1`).
3. Put the Render Deploy Hook URL in GitHub **Environments → `production` → Secrets → `INGESTION_DEPLOY_HOOK_URL`**.
4. Wire the Spring Boot backend with `INGESTION_SERVICE_URL` (service origin, no trailing slash) and the exact same `INGESTION_SERVICE_SECRET`.
5. **Cold-start note:** `IngestionServiceClient` uses a `30s` HTTP read timeout. If running on a sleeping free tier, wake the service first or upgrade to an always-on tier. (Cloud Run / Railway can deploy the same Dockerfile with `--build-arg INSTALL_LOCAL_ML=false|true`, using their native deploy triggers instead of the Render hook.)

### Optional `DocLayout-YOLO` Weights (Profile B)

```bash
python ingestion-service/scripts/download_yolo_model.py
# Optional checksum verification:
python ingestion-service/scripts/download_yolo_model.py --sha256 <expected-sha256>
```

Large `.onnx` weights are excluded by `ingestion-service/.gitignore` and `.dockerignore` — never commit binary weights to Git.

## 6. Mobile Beta APK (EAS Build)

Build standalone Android `.apk` files for beta testing without Expo Go (requires a free Expo account at `https://expo.dev`). Run all commands from `mobile/`.

1. **One-time setup:**
   ```bash
   cd mobile
   npx eas-cli@latest login
   npx eas-cli@latest init
   ```
2. **Build Beta APK (~10–15 min on Expo cloud free tier):**
   ```bash
   cd mobile
   npm run build:android:preview
   ```
3. **Install on Android:** Open the returned EAS build URL or QR code on the phone → download `.apk` → enable **Install unknown apps** → install.
4. **Versioning & notes:**
   - Bump `android.versionCode` in [mobile/app.json](../mobile/app.json) before each new release.
   - `preview` and `production` bake `EXPO_PUBLIC_API_URL=https://give-me-pic.onrender.com` at build time ([mobile/eas.json](../mobile/eas.json)).
   - Beta APK uses Email/Password sign-in until native Google Sign-In and Android keystore SHA-1 fingerprints are configured.


