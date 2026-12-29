# Phase 6D — Mobile Beta APK (EAS Build) Plan

**Date:** 2026-12-29  
**Scope:** `mobile/`, `docs/production-runbook.md`  
**Cross-model review:** Skipped by user choice (proceeding with reconciled single-model adversarial review findings).

## Reconciled Decisions & Fixes

1. **Least-privilege Android permissions & Photo Picker compliance:**
   - Added `android.allowBackup: false` and `android.blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO"]`.
   - Set `expo-camera` options `recordAudioAndroid: false`, `barcodeScannerEnabled: false`.
   - Set `expo-image-picker` option `microphonePermission: false`.
2. **Clean EAS Build profiles (`mobile/eas.json`):**
   - `preview`: `distribution: "internal"`, `android.buildType: "apk"`, `EXPO_PUBLIC_API_URL: "https://give-me-pic.onrender.com"`.
   - `production`: `android.buildType: "app-bundle"`, `EXPO_PUBLIC_API_URL: "https://give-me-pic.onrender.com"`.
   - Omitted broken `development` profile (`expo-dev-client` not installed) and empty `submit.production` (IAP compliance pending).
3. **CLI pinning per `mobile/AGENTS.md`:**
   - Used `npx eas-cli@latest` in `mobile/package.json` scripts and runbook commands with explicit `cd mobile`.
4. **Strict HTTPS URL validation:**
   - Hardened `resolveApiBaseUrl` in `mobile/src/lib/env.ts` for production builds (rejects invalid URLs, `localhost`/`127.0.0.1`, credentials, `?query`, `#hash`).
   - Tightened `UpgradeProModal.tsx` checkout URL validation to `https://` only.
5. **Accurate Beta Google Sign-In copy:**
   - Updated `auth.googleNativeBuildRequired` in `mobile/src/locales/{en,vi}.json` so messaging is truthful in both Expo Go and standalone Beta APKs.
6. **Future-proof tests:**
   - `mobile/tests/eas-config.test.ts` checks property invariants (not exact object equality) so `eas-cli init` adding `owner` / `extra.eas.projectId` will not break tests.
