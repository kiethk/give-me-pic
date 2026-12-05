---
title: Standardize STORAGE and SPRING_DATASOURCE env vars with CI-safe YAML defaults
author: Kiethk
date: 2026-12-05
branch: main
id: l-e0588b6f
scope: repo
status: active
src: agent
touches:
  - ".env.example"
  - backend/src/main/java/com/givemepic/backend/auth/service/AuthService.java
  - backend/src/main/java/com/givemepic/backend/media/service/GeminiLlmProvider.java
  - backend/src/main/java/com/givemepic/backend/media/service/GeminiVisionOcrEngine.java
  - backend/src/main/java/com/givemepic/backend/media/service/MediaService.java
  - backend/src/main/resources/application.yml
  - docker-compose.yml
---

## Decided
- Standardized S3 env vars from MINIO_* to STORAGE_* and DB env vars to SPRING_DATASOURCE_* across application.yml, .env, .env.example, and docker-compose.yml.
- Moved all real Supabase, S3, Gemini, and PayOS secrets to git-ignored .env while keeping safe non-secret defaults in application.yml so GitHub Actions CI passes without S3 secrets.
- Wired AuthService.refreshTokenExpirationMs and publicAvatarBaseUrl as non-final @Value fields (preserving Mockito @InjectMocks compatibility in AuthServiceTests) and removed dead app.base-url from MediaService.

## Tried and ruled out
- Leaving empty defaults on app.storage.* in application.yml: AwsS3StorageService constructor @Value lacks :default and CI does not pass STORAGE_* env vars.
