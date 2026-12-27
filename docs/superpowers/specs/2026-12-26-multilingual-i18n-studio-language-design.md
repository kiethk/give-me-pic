# Give Me Pic — Multilingual UI (`VI`/`EN`, Scalable Catalog) & AI Study Studio Output Language

**Date:** 2026-12-26  
**Status:** Approved  
**Scope:** Monorepo (`backend/` + `frontend/` + `mobile/`)

---

## 1. Intent & Why This Exists

Give Me Pic is used by Vietnamese and international students across Web (`frontend/`) and Native Mobile (`mobile/` — Expo Go). Today, only the public Landing Page (`/`) is bilingual (`VI`/`EN`), while the entire authenticated dashboard (~44 Web `.tsx` files) and Mobile app (~38 `.tsx` files) contain hardcoded English strings. Meanwhile, AI Study Studio (`Study Guides`, `Flashcards`, `Quizzes`) hardcodes *"Write in the same language as the student's study notes"*, so a student reading English lecture slides cannot ask for a Vietnamese study guide (or vice versa).

**Goals:**
1. **Facebook/TikTok-style scalable multi-language UI:** Store all UI copy in canonical JSON catalogs (`en.json`, `vi.json`) driven by a declarative `SUPPORTED_LOCALES` registry so adding `ja`, `ko`, `zh`, `fr`, `de`, or `es` later requires only one JSON file and one registry entry — zero screen code edits.
2. **Complete `VI` + `EN` coverage across Web & Mobile:** Hand-verify Vietnamese and English translations across every screen, modal, empty state, validation error, action sheet, tooltip, and relative timestamp (`Just now` / `Vừa xong`, `5m ago` / `5 phút trước`, `Review in 6d` / `Ôn sau 6 ngày`). Sync seamlessly with the existing Landing Page `VI`/`EN` switcher.
3. **Cross-device account sync:** Persist `preferred_language` on `users` (`Flyway V18`) via `PATCH /api/auth/language` so changing language on Mobile updates Web automatically on next load/sync (with `localStorage` / `AsyncStorage` + OS/browser auto-detect fallback when signed out).
4. **AI Study Studio Output Language Selector:** Add an explicit `outputLanguage` selector (`auto`, `vi`, `en`, `ja`, `ko`, `zh`, `fr`, `de`, `es`) to `GenerateStudioModal` on both Web & Mobile and enforce a strict server-side allowlist in `StudioGenerationService` (zero prompt injection).
5. **Type safety & zero runtime bloat:** Catch missing/misspelled translation keys at compile time (`tsc --noEmit`), enforce exact `en`/`vi` key & `{placeholder}` parity via automated unit tests, and ship **zero new native/runtime dependencies** (100% Expo Go and Next.js 16 SSR compatible).

**Non-Goals:**
- URL-prefixed `/vi/...` or `/en/...` dashboard routes (no SEO value behind authentication).
- Machine-translating 50 unverified languages upfront.
- Translating user-generated content (subject names, captions, chat messages, uploaded filenames, raw OCR text), backend exception stack traces, or refactoring `GlobalExceptionHandler` into localized error codes in this pass (client-side form validation, `402` quota prompts, and generic request failure fallbacks are localized in `en.json`/`vi.json`; raw server `err.message` strings stay English fallback until a future error-code pass).
- Full RTL layout mirroring in this pass (catalog registry stores `dir: 'ltr' | 'rtl'` for future readiness).

**Anti-Goals:**
- Scattering `locale === 'vi' ? ... : ...` ternaries inside components.
- Adding `i18next` / `react-i18next` / `next-intl` runtime complexity for ~300–400 keys when zero-dependency TypeScript + `Intl.PluralRules` handles everything cleanly.
- Allowing free-text `outputLanguage` into LLM prompts (prompt-injection hazard).
- Overwriting `displayName` or `avatarUrl` when updating preferred language.

---

## 2. Approaches Considered

| Approach | Tradeoffs | Verdict |
|---|---|---|
| **A. Pure TypeScript Catalog Engine (`en.json` / `vi.json` + `Intl.PluralRules` + `tsc` key types + parity tests)** | Zero new dependencies (safe on Expo Go, Metro, Next.js 16 SSR, and Vercel); compile-time key/typo checks; ~80-line runtime tested directly under `node --test`; mirrors Facebook/TikTok JSON catalog extensibility. Small upfront helper implementation. | **Selected** |
| **B. `i18next` + `react-i18next` on Web & Mobile** | Mature plugin ecosystem for dozens of lazy-loaded namespaces, but adds runtime packages to both apps, complicates Next.js 16 App Router SSR hydration, and brings unnecessary bundle overhead at this scale. | Rejected |
| **C. `next-intl` (URL-prefixed Web) + `i18next` (Mobile)** | Supports SEO-localized public routes, but splits Web and Mobile onto completely different mechanisms and breaks existing dashboard routes & Playwright E2E selectors for zero SEO gain behind login. | Rejected |

---

## 3. Architecture & Technology Contracts

### 3.1 Minimal Backend Additions (`backend/`)

1. **Flyway Migration `V18__add_preferred_language_to_users.sql`:**
   ```sql
   ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(16);
   ```
   Nullable intentionally: `NULL` means *"user has not explicitly chosen a language yet — follow browser/device default"*. Zero table rewrite lock in PostgreSQL.

2. **Auth Module (`backend/src/main/java/com/givemepic/backend/auth/`):**
   - `User.java`: add `@Column(name = "preferred_language", length = 16) private String preferredLanguage;`.
   - `UserProfileResponse.java`: append `String preferredLanguage` (nullable; backward-compatible for existing clients).
   - `UpdateLanguageRequest.java` (new record): `@NotBlank @Size(max = 16) String language`.
   - `UiLocale` allowlist enum (`en`, `vi`): rejects unsupported/malformed values with `400 Bad Request`.
   - `AuthController.java` + `AuthService.java`: add **`PATCH /api/auth/language`** (authenticated) updating **only** `user.setPreferredLanguage(normalized)` and returning `UserProfileResponse`. Never mutates `displayName` or `avatarUrl`.
   - Existing `PATCH /api/auth/me` remains unchanged.

3. **Study Studio Module (`backend/src/main/java/com/givemepic/backend/studio/`):**
   - `StudioOutputLanguage.java` (new enum in `studio/dto/` or `studio/service/`): strict server-side allowlist mapping code → canonical English prompt instruction name:
     - `AUTO("auto", null)` *(default when omitted/null/blank)*
     - `VI("vi", "Vietnamese")`
     - `EN("en", "English")`
     - `JA("ja", "Japanese")`
     - `KO("ko", "Korean")`
     - `ZH("zh", "Simplified Chinese")`
     - `FR("fr", "French")`
     - `DE("de", "German")`
     - `ES("es", "Spanish")`
     Any non-blank value outside this allowlist throws `400 Bad Request` (`"Unsupported output language"`).
   - `GenerateGuideRequest`, `GenerateDeckRequest`, `GenerateQuizRequest`: add optional `@Size(max = 16) String outputLanguage`.
   - `StudioService`: normalize via `StudioOutputLanguage.fromCode(request.outputLanguage()).code()` before publishing `StudioGenerationRequestedEvent`.
   - `StudioGenerationRequestedEvent`: append `String outputLanguage`.
   - `StudioGenerationService`: replace the hardcoded language line in `buildGuidePrompt`, `buildDeckPrompt`, and `buildQuizPrompt` with `buildOutputLanguageRule(outputLanguage)`:
     - `"auto"` → `"Write in the same language as the student's study notes (for example, Vietnamese if the notes are in Vietnamese, English if in English)."`
     - Specific language (e.g. `"vi"`) → `"Write ALL generated content (title, headings, body text, flashcards, quiz questions, options, and explanations) in Vietnamese, even if the source study notes are in another language. Keep mathematical symbols, LaTeX formulas, code identifiers, and technical proper nouns accurate."`
   - For the rare empty quiz explanation fallback inside `StudioGenerationService.java`, emit Vietnamese (`"Xem lại tài liệu nguồn để biết thêm chi tiết."`) when `outputLanguage == "vi"` and English otherwise (`"Review the referenced study note for details."`).
   - Existing `GlobalExceptionHandler` error strings and `StudioService` placeholder titles remain English in this pass (keeps backend diff minimal and low-risk).
   - No database migration is required on `study_guides`, `flashcard_decks`, or `quizzes`.

### 3.2 Scalable Catalog & Pure TypeScript Runtime

- **Mirrored canonical JSON catalogs** (kept inside each app root so Next.js/Vercel and Metro/Expo Go never break importing outside their project root):
  - Web: `frontend/locales/en.json`, `frontend/locales/vi.json`, `frontend/lib/i18n.ts`, `frontend/lib/i18n-format.ts`, `frontend/components/I18nProvider.tsx`
  - Mobile: `mobile/src/locales/en.json`, `mobile/src/locales/vi.json`, `mobile/src/lib/i18n.ts`, `mobile/src/lib/i18n-format.ts`, `mobile/src/context/I18nContext.tsx`
- **Catalog structure:** Nested namespace objects matching product areas:
  `common`, `nav`, `auth`, `subjects`, `media`, `upload`, `chat`, `studio`, `guide`, `flashcards`, `quiz`, `profile`, `billing`, `time`, `language`.
- **Adding a future language (e.g. `ja`):**
  1. Add `locales/ja.json` (copy from `en.json` and translate values).
  2. Add one entry to `SUPPORTED_LOCALES`: `{ code: 'ja', nativeLabel: '日本語', englishLabel: 'Japanese', bcp47: 'ja-JP', dir: 'ltr' }`.
  3. Register `ja` in the `CATALOGS` map. Zero screen or component changes required.
- **TypeScript safety & runtime rules:**
  - `TranslationKey` type derived automatically from `typeof en` (flattened dot-paths, e.g. `'studio.generate.title'`).
  - `t(key, params?)`:
    - When `params` includes numeric `count`, automatically checks `${key}_one` / `${key}_other` via `new Intl.PluralRules(bcp47).select(count)` (falling back to `${key}_other`, then `key`).
    - Replaces `{paramName}` placeholders cleanly (leaves missing placeholders visible rather than crashing).
    - Falls back to `en` catalog if a future locale misses a key.
- **Automated parity unit tests** (run via `node --experimental-strip-types --test` in both apps; add `"test"` script to `frontend/package.json` matching `mobile/package.json`):
  1. **Intra-app strict parity:** Every key in `en.json` exists in `vi.json` and vice versa (no orphaned or missing keys) within `frontend/` and within `mobile/`.
  2. **Placeholder parity:** Every `{placeholder}` set in `en.json[k]` matches `vi.json[k]` identically.
  3. **Cross-app shared namespaces parity:** Exact key & value parity across `frontend` ↔ `mobile` for the 4 truly shared namespaces: **`language`**, **`time`**, **`billing`**, and **`studioOutputLanguage`** (platform-specific namespaces like Web drag-drop/Ctrl+V vs Mobile camera/offline queue stay independent inside each app so neither carries dead keys).
  4. Pluralization (`count: 0, 1, 2, 12`) and interpolation (`{name}`, `{count}`) return expected output in both `en` and `vi`.
  5. Relative time (`Just now` / `Vừa xong`, `5m ago` / `5 phút trước`, `2h ago` / `2 giờ trước`, `3d ago` / `3 ngày trước`) and SM-2 labels (`Review in 6d` / `Ôn sau 6 ngày`, `Due` / `Đến hạn`, `10m` / `10 phút`) format cleanly in both locales.

### 3.3 Locale Resolution Precedence & Sync (Facebook/TikTok Model)

1. **Authenticated `user.preferredLanguage`** (if non-null and in `SUPPORTED_LOCALES`).
2. **Local device storage:**
   - Web: `localStorage['givemepic_locale']` (mirrored bi-directionally with existing `givemepic_landing_locale` so Landing Page and App never drift!).
   - Mobile: `AsyncStorage['givemepic_locale']`.
3. **Browser / OS locale:**
   - Web: `navigator.language` (`vi*` → `'vi'`, else `'en'`).
   - Mobile: `Intl.DateTimeFormat().resolvedOptions().locale` (`vi*` → `'vi'`, else `'en'`).
4. **Final fallback:** `'en'` for authenticated workspace (Landing Page guest SSR default remains `'vi'`).

- **Switching & syncing language:**
  - Always updates UI state + local storage **immediately** (optimistic, zero lag).
  - Never write default fallback locales back into `localStorage` / `AsyncStorage` on initial mount (only persist on **explicit** user choice or when hydrating a non-null `user.preferredLanguage` from the server — prevents silent drift between Landing's `'vi'` guest default and the workspace's OS/`'en'` fallback).
  - When an authenticated profile hydrates with a **non-null** `user.preferredLanguage`, it becomes authoritative and updates local storage keys (`givemepic_locale` + `givemepic_landing_locale` on Web; `givemepic_locale` on Mobile).
  - If `user.preferredLanguage` is `NULL`, local guest choices remain device-local until the user explicitly switches language while signed in (no surprise server mutation on shared devices).
  - On **Web (`LandingPageClient.tsx`)**, switching `VI`/`EN` writes **both** `givemepic_landing_locale` and `givemepic_locale`, and when `isAuthenticated === true` also fires a non-blocking `PATCH /api/auth/language` (failing silently on `/`), keeping `frontend/app/page.tsx` zero-API-call SSR.
  - On authenticated workspace pages, `PATCH /api/auth/language` fires in the background; if it fails, keep the local selection and show a subtle non-blocking inline error.
  - On **Web (`frontend/app/layout.tsx`)**, SSR renders safely without hydration mismatches using `useSyncExternalStore` (matching `LandingPageClient.tsx`'s proven pattern) and updates `document.documentElement.lang = locale` inside `useEffect`.
  - On **Mobile (`mobile/app/_layout.tsx`)**, hydrate `AsyncStorage['givemepic_locale']` before hiding the splash screen so the very first frame renders in the user's chosen language with zero flash.

### 3.4 UI Placement (Clean & Native to Each Platform)

- **Language Switcher:**
  - **Mobile (`profile.tsx`):** One compact row (`Globe` icon + `Language` + current native label e.g. `Tiếng Việt` + `ChevronRight`) opening a clean scrollable `<BottomSheet>` radio list showing `nativeLabel` + `englishLabel` + checkmark (scales cleanly from 2 to 20+ languages). Plus a compact `VI / EN` toggle on `login.tsx` and `register.tsx`.
  - **Web (`profile/page.tsx` + Dashboard Sidebar user menu + Auth pages):** Scalable `<select>` / popover menu in Profile (`Language`), compact item in the sidebar user menu, and compact `VI | EN` toggle on `/login`, `/register`, `/forgot-password`, `/reset-password` (existing Landing Page nav switcher stays intact and shares the same storage key).
- **AI Study Studio Output Language Selector:**
  - Both Web (`frontend/components/studio/GenerateStudioModal.tsx`) and Mobile (`mobile/src/components/GenerateStudioModal.tsx`): add an **Output language** selector right below the Title/Count controls.
  - Options: `Auto (match notes)` (`auto`, default), `Tiếng Việt` (`vi`), `English` (`en`), `日本語` (`ja`), `한국어` (`ko`), `中文` (`zh`), `Français` (`fr`), `Deutsch` (`de`), `Español` (`es`). Labels show native script so users always recognize their target language immediately.

---

## 4. Phased Delivery Strategy (`I1 → I2 → I3`)

1. **Phase I1 — Backend Contracts + Core i18n Engine & Catalogs:**
   - Flyway `V18`, `User.preferredLanguage`, `UserProfileResponse.preferredLanguage`, `PATCH /api/auth/language` + JUnit/MockMvc tests.
   - `StudioOutputLanguage` allowlist, DTO fields (`outputLanguage`), `StudioGenerationRequestedEvent`, `StudioGenerationService` prompt rule + unit tests.
   - Pure TS i18n engine + complete `en.json` & `vi.json` catalogs + parity/plural/format tests in both `frontend/` and `mobile/`.
2. **Phase I2 — Mobile (`mobile/`) Full Localization + Studio Output Language Selector:**
   - `I18nProvider` hydrated before splash hide in `app/_layout.tsx`.
   - Language picker `<BottomSheet>` in `profile.tsx` + `VI / EN` toggle on Auth screens.
   - Output language selector in `GenerateStudioModal.tsx` (passing `outputLanguage` to all 3 `generate*` APIs).
   - Migrate all ~38 Mobile `.tsx` files + `format-time.ts` + `sm2-preview.ts` to `useI18n()` / `t(...)` while preserving all locked Mobile UI rules (zero `Alert.alert`, zero `·` middle-dots, zero fluff subtitles, 3-row cards).
3. **Phase I3 — Web (`frontend/`) Full Localization + Studio Output Language Selector + Landing Sync:**
   - `I18nProvider` in `app/layout.tsx` synced with `landing-i18n.ts` storage key.
   - Language switcher in Profile, Dashboard sidebar menu, and Auth pages.
   - Output language selector in Web `GenerateStudioModal.tsx`.
   - Migrate all ~44 Web `.tsx` files + `sm2-preview.ts` to `useI18n()` / `t(...)`, keeping `frontend/app/page.tsx` zero-API-call SSR intact.

---

## 5. Testing & Verification Strategy

- **Backend (`backend/`):** `./mvnw test` covering `PATCH /api/auth/language` (valid `en`/`vi`, invalid `400`, preserves `displayName`/`avatarUrl`, unauthenticated `401`), `UserProfileResponse.preferredLanguage`, and `StudioOutputLanguage` (`auto`/omitted, explicit `vi`/`ja`, unknown code `400`, prompt rule text assertions).
- **Mobile (`mobile/`):** `npm run typecheck`, `npm test` (catalog parity + pluralization + interpolation + relative time + SM-2 locale labels + all 120 existing tests), `npx expo-doctor`, Android `expo export`, static scan (`0` `Alert.alert`, `0` `·`), and live browser audit at `390×844` verifying switching `EN ↔ VI` + Studio `Output language` selector.
- **Web (`frontend/`):** `npm run lint`, `npm run build` (full Next.js production + TypeScript check), unit tests (catalog parity + pluralization + landing i18n tests), and Playwright E2E verifying `EN ↔ VI` switching, Landing ↔ App sync, reload persistence, and zero hydration warnings.

---

## 6. Decisions Left to the Builder

- Exact key naming within each namespace (provided `en.json` and `vi.json` pass the automated key/placeholder parity test).
- Whether `frontend` and `mobile` organize `t()` calls via flat dot-keys or nested JSON objects (default: nested JSON flattened in TypeScript for readability and diffability).
- Handling Vietnamese diacritics truncation & line heights on `375px` mobile buttons/tabs (`VI` labels are often ~15–25% longer than `EN` — shorten copy naturally rather than truncating with ellipsis).
