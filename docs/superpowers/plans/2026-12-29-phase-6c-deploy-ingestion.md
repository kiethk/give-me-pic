# Phase 6C — Deploy `ingestion-service/` Plan

**Date:** 2026-12-29  
**Scope:** `ingestion-service/`, `backend/` (`IngestionServiceClient`), `.github/workflows/`, `docs/production-runbook.md`  
**Cross-model review:** Skipped by user choice (proceeding with 9 reconciled single-model adversarial review findings).

## Reconciled Adversarial Review Findings (9/9)

| # | Finding | Resolution |
|---|---------|------------|
| 1 | `deploy-ingestion` omits `environment: production` & branch/force-push guards | Added `environment: production`, `fetch-depth: 0`, and `BEFORE`/`git cat-file -e` diff guard matching `deploy-backend` |
| 2 | `ENABLE_LOCAL_OCR=false` leaves 4 unguarded `_ocr_reader.read_text` sites + misleading warnings + dead config | Added `_run_local_ocr()` helper, guarded all 4 sites, routed text/title/caption directly into `pending_batch`, updated warnings, failed closed in prod if no local OCR AND no Gemini key/proxy |
| 3 | `Dockerfile` missing `COPY` of split reqs, shipping `pytest` + ML apt libs in slim image | Explicit `COPY requirements-base.txt requirements-ml.txt`, kept `pytest` only in `requirements.txt`, conditional `libgl1`/`libglib2.0-0`/`libgomp1`, copied `scripts/`, updated `.dockerignore` & `.gitignore` with `models/**/*.onnx` |
| 4 | Unbounded `read_bytes()` reads up to 30MB for magic-byte check; default `INGESTION_MAX_WORKERS=4` | Replaced with bounded `fh.read(1024)`/`fh.read(4)`, defaulted `INGESTION_MAX_WORKERS=1` in Dockerfile |
| 5 | CI pip cache key stale after splitting `requirements.txt` | Updated `cache-dependency-path` in `.github/workflows/ci.yml` to include all 3 requirements files |
| 6 | `_LazyPipeline.models_loaded` stays false forever on cold boot | Returns O(1) readiness check (`_instance.models_loaded`, Gemini key/proxy configured, or `YOLO_MODEL_PATH` exists) without loading heavy ML libs |
| 7 | `X-Request-Id` regex newline bug, dropped in background worker logs, missing MDC header propagation | Used `re.fullmatch`, configured logging format, stored `request_id` on `_JobRecord` for worker logs, propagated `RequestIdFilter.REQUEST_ID_HEADER` from MDC in `IngestionServiceClient.java`, documented 30s cold-start timeout |
| 8 | `validate_fail_closed_secret` missing `STORAGE_PUBLIC_ENDPOINT`, scheme-typo check | Validates `allowed_hosts_set` non-empty (covering explicit + endpoint + public endpoint) and rejects `://` or `/` in `STORAGE_ALLOWED_HOSTS` |
| 9 | Missing `.env.example` keys, missing `.gitignore`, runbook scope note | Added all `app/config.py` keys to `ingestion-service/.env.example`, created `ingestion-service/.gitignore`, clarified Render deploy hook vs Cloud Run/Railway in runbook |
