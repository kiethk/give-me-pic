# Milestone D — Phase D2: Mobile Ask AI, SSE Streaming, Offline KaTeX & Spatial BBox Viewer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the mobile `Ask AI` stub (`mobile/app/(tabs)/chat.tsx`) with a full-parity grounded AI study chat featuring subject-grouped history, `expo/fetch` SSE streaming with UTF-8 split-byte safety, offline KaTeX/Markdown rendering, and a Spatial BBox + Document Citation Preview modal.

**Architecture:** All networking, SSE frame decoding, UTF-8 byte buffering, Markdown/KaTeX rendering, citation deduplication/validation, and subject-folder grouping live in pure, RN/Expo-free TypeScript `*-core.ts` / helper modules under `mobile/src/lib/` so `node --experimental-strip-types --test` exercises them directly without Metro/Expo bindings. UI components follow `DESIGN.md` ("The Quiet Study Desk") using existing `BottomSheet`, `ActionSheet`, `ConfirmSheet`, and `AuthenticatedImage` primitives so every interaction works identically on iOS, Android (Expo Go), and Expo Web (`localhost:8081`).

**Tech Stack:** Expo SDK 58 (`expo/fetch`, `expo-router`, `expo-clipboard`), React Native 0.88 + React 19, TypeScript 6, `katex` (pure JS + locally bundled `.woff2` CSS), `react-native-webview` (native) + escaped offline-CSS KaTeX container (web), `lucide-react-native`, `node --experimental-strip-types --test`.

**Spec:** `docs/superpowers/specs/2026-12-22-mobile-expo-app-design.md` (§3.2, §4 Phase D2, §5)

## Global Constraints

- **Expo Go + Web Parity:** Zero custom native modules; every screen, sheet, and preview works on iOS Expo Go, Android Expo Go, and Expo Web (`http://localhost:8081`). Never call `Alert.alert(...)`; use `ActionSheet`, `ConfirmSheet`, or inline banners.
- **Auth, Negotiation & Cookie Isolation:** Every request (`fetch` and `expo/fetch`) MUST pass `credentials: "omit"` and `Authorization: Bearer <accessToken>`. `POST /api/chat/stream` MUST send `Accept: text/event-stream, application/json` (so Spring MVC returns `402` JSON on `QuotaExceededException` instead of `406 Not Acceptable`). Pre-stream `401` refreshes via `apiClient.refreshAccessTokenSingleFlight()` and retries once **only if `!signal?.aborted`**; `402` throws `QuotaExceededError` (surfaced via `<ConfirmSheet>` in Phase D2, handed off to `<UpgradeProModal>` in Phase D3); `429` parses `Retry-After` into `ApiError.retryAfterSeconds`.
- **Origin-Guarded Images:** All citation thumbnails, original photos, and crop images MUST use `<AuthenticatedImage>` with `getAuthImageHeaders(resolvedUri, apiBaseUrl, accessToken)`.
- **Offline KaTeX, Strict Escaping & CSP:** Escape **all** raw HTML (`&`, `<`, `>`, `"`, `'`) BEFORE Markdown/KaTeX rendering, emitting only allowlisted Markdown/KaTeX tags and `^https?://` links (`rel="noopener noreferrer"`). Run `katex.renderToString(..., { throwOnError: false, trust: false, maxSize: 10, maxExpand: 1000 })` synchronously in JS using locally bundled KaTeX CSS + 9 inline base64 `.woff2` fonts (zero CDN requests, zero dangling `url(fonts/...)`). Native `<WebView>` enforces `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-...';`, inert `baseUrl: "https://local.givemepic.invalid/"`, `nestedScrollEnabled={false}`, and `onShouldStartLoadWithRequest` rejecting non-initial navigations. Memoize CSP `nonce` and `html` on `bodyHtml` to prevent `FlatList` WebView reload flicker.
- **Visual Hygiene:** Follow `DESIGN.md` Daylight Paper tokens (`#f9f9ff`, `#ffffff`, `#0050cb`, `radii.control: 10`, `radii.lg: 12`, `radii.sheet: 24`). Zero middle-dots (`·`), zero colored subject dots, zero nested `<button>` elements.
- **Exact Copy & Behavior:** Subject scope selector sits directly above the chat input (selectable on new chat with `nullOptionSubtitle="Search across all your subjects"`, read-only after first message). Disclaimer below input reads verbatim: `"Give Me Pic AI can make mistakes. Check important info."`
- **Git Safety:** Never run `git commit` or `git push` without explicit user instruction in chat.

## Review Focus

1. **Multi-byte UTF-8 split & Spring SSE no-space framing:** A 3-byte Vietnamese glyph (`ệ`, `ư`, `đ`) or 4-byte emoji split mid-sequence across chunks must never emit U+FFFD, and Spring's `event:metadata\ndata:{...}` (zero spaces after `:`) + `data:  leading` (strip at most 1 leading space) must parse verbatim — pinned in Task 1 (`utf8-stream-decoder.test.ts`).
2. **Pre-stream `401` / `402` (`Accept` header) / `429` / `expo/fetch` `FetchError` abort:** `POST /api/chat/stream` must send `Accept: text/event-stream, application/json`, detect aborts via `signal?.aborted` (handling `expo/fetch`'s `FetchError` whose `name === 'Error'`), never fire a post-`401` retry if aborted during refresh, and parse `402` + `429 Retry-After` — pinned in Task 1 (`chat-stream.test.ts`).
3. **Zero-trust HTML escaping & currency `$` safety in `<MathMarkdownView>`:** Payloads like `<details open ontoggle=...>`, `<input autofocus onfocus=...>`, `<video><source onerror=...>`, `<style>`, `javascript:`/`data:` links, and raw markdown images must never execute or produce broken `<img>` tags on Web or native WebView; currency spans like `$100 - $200` must stay plain text; `\(...\)` and `\[...\]` must trigger KaTeX rendering — pinned in Task 2 (`markdown-math.test.ts`).
4. **Spatial BBox alignment via `<AuthenticatedImage onImageDimensions>` & truncated-doc safety:** Photo dimensions must come from `<AuthenticatedImage>` (never unauthenticated `Image.getSize`), `matchCitedBlock` must return `null` when a specified `pageNumber` is absent (truncated PDF), and `deduplicateCitations` must normalize null `similarityScore` to `Infinity` — pinned in Task 3 (`citation-helpers.test.ts`).
5. **Foreground resync without clock skew or premature overwrite + session-switch stream race:** Snapshot `knownSessionIds` before sending (never compare phone `Date.now()` to Postgres `NOW()`), poll boundedly (up to 6 × 2.5s) while the latest DB message is still `role === 'user'`, and gate all stream callbacks with a monotonic `activeRequestIdRef` + abort on session switch / `+ New` — pinned in Task 4 (`chat-folders.test.ts`) & Task 5.

---

### Task 1: Chat Types, UTF-8 Carry Decoder, SSE Parser & Pure Streaming Core

**Files:**
- Modify: `mobile/src/types/api.ts`
- Create: `mobile/src/lib/utf8-stream-decoder.ts`
- Create: `mobile/src/lib/sse-parser.ts`
- Create: `mobile/src/lib/chat-stream-core.ts` (pure TS, zero RN/Expo imports — directly tested by `node --test`)
- Create: `mobile/src/lib/chat-api.ts` (thin runtime wrapper wiring `apiClient` + `expo/fetch` on native / `fetch` on web)
- Test: `mobile/tests/utf8-stream-decoder.test.ts`
- Test: `mobile/tests/chat-stream.test.ts`

**Interfaces:**
- Consumes: `ApiClient`, `ApiError`, `QuotaExceededError` from `mobile/src/lib/api-client-core.ts`; `apiClient`, `apiFetch` from `mobile/src/lib/api-client.ts`; `MediaSourceType` from `mobile/src/types/api.ts`.
- Produces:
  - Types in `mobile/src/types/api.ts`: `ChatCitation`, `ChatSession`, `ChatHistoryMessage`, `ChatStreamRequest`, `ChatStreamMetadataEvent`.
  - `createUtf8CarryDecoder(): { decode(chunk: Uint8Array): string; flush(): string }` in `mobile/src/lib/utf8-stream-decoder.ts`.
  - `createSseEventParser(onEvent: (eventName: string, data: string) => void): { feed(text: string): void; flush(): void }` in `mobile/src/lib/sse-parser.ts`.
  - `streamChatWithDeps(request: ChatStreamRequest, callbacks: ChatStreamCallbacks, deps: ChatStreamDeps): Promise<void>` in `mobile/src/lib/chat-stream-core.ts`.
  - `listChatSessions(): Promise<ChatSession[]>`, `getChatSessionMessages(sessionId: string): Promise<ChatHistoryMessage[]>`, `renameChatSession(sessionId: string, title: string): Promise<void>`, `streamChatAnswer(request: ChatStreamRequest, callbacks: ChatStreamCallbacks, signal?: AbortSignal): Promise<void>` in `mobile/src/lib/chat-api.ts`.

- [ ] **Step 1: Write failing tests for `Utf8CarryDecoder` and `SseEventParser` (including Spring no-space `event:metadata\ndata:{...}`)**

Create `mobile/tests/utf8-stream-decoder.test.ts`:
```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createUtf8CarryDecoder } from '../src/lib/utf8-stream-decoder.ts';
import { createSseEventParser } from '../src/lib/sse-parser.ts';

test('decodes Vietnamese diacritics, math symbols, and 4-byte emoji fed 1 byte at a time', () => {
  const input = 'Kinh tế chính trị Mác – Lênin: ∫ f(x)dx ≥ ∞ 📐';
  const bytes = new TextEncoder().encode(input);
  const decoder = createUtf8CarryDecoder();
  let output = '';
  for (let i = 0; i < bytes.length; i += 1) {
    output += decoder.decode(bytes.subarray(i, i + 1));
  }
  output += decoder.flush();
  assert.equal(output, input);
  assert.equal(output.includes('\uFFFD'), false);
});

test('parses Spring no-space frames, CRLF/LF, single-space stripping, comments, and EOF flush', () => {
  const events: Array<{ event: string; data: string }> = [];
  const parser = createSseEventParser((event, data) => events.push({ event, data }));
  parser.feed(': keepalive\r\nevent:metadata\r\ndata:{"sessionId":"s1"}\r\n\r\n');
  parser.feed('event: delta\ndata: {"text":"Xin "}\n\n');
  parser.feed('event:delta\ndata:  preserved-space\n\n');
  parser.feed('event:done\ndata:{"fullContent":"Xin chào"}');
  parser.flush();
  assert.deepEqual(events, [
    { event: 'metadata', data: '{"sessionId":"s1"}' },
    { event: 'delta', data: '{"text":"Xin "}' },
    { event: 'delta', data: ' preserved-space' },
    { event: 'done', data: '{"fullContent":"Xin chào"}' },
  ]);
});
```

- [ ] **Step 2: Write failing tests in `mobile/tests/chat-stream.test.ts` importing `streamChatWithDeps` from `../src/lib/chat-stream-core.ts`**

Test cases:
1. Sends `POST /api/chat/stream` with `credentials: "omit"`, `Authorization: Bearer <token>`, `Accept: text/event-stream, application/json`, and parses `metadata` → `delta` (with split UTF-8 bytes) → `done`.
2. On pre-stream `401`, invokes `refreshAccessTokenSingleFlight()` once and retries with the refreshed Bearer token.
3. If `signal` is aborted while `refreshAccessTokenSingleFlight()` is pending, returns cleanly WITHOUT firing the retry `POST /api/chat/stream`.
4. On pre-stream `402` JSON `{ code: "QUOTA_EXCEEDED", quotaType: "questions" }`, throws `QuotaExceededError`.
5. On pre-stream `429` with `Retry-After: 12`, throws `ApiError` with `status === 429` and `retryAfterSeconds === 12`.
6. When `AbortController.abort()` triggers a generic `Error` (simulating `expo/fetch`'s `FetchError` where `err.name === 'Error'`), resolves cleanly without calling `onError`.
7. On `event: error`, invokes `onError` with the server's message; malformed JSON in one event does not crash subsequent events.

- [ ] **Step 3: Run tests to confirm failure**

Run: `cd mobile; npm test`
Expected: FAIL (`Cannot find module '../src/lib/utf8-stream-decoder.ts'`).

- [ ] **Step 4: Add chat DTO types to `mobile/src/types/api.ts`**

Add `ChatCitation` (matching backend `CitationResponse`: `chunkId`, `mediaId`, `fileName`, `imageUrl`, `similarityScore: number | null`, `sourceType?: MediaSourceType | null`, `pageNumber: number | null`, `blockId: string | null`, `bbox: [number, number, number, number] | null`, `croppedImageUrl: string | null`), `ChatSession` (`sessionId`, `subjectId`, `title`, `createdAt`, `updatedAt`), `ChatHistoryMessage` (`messageId`, `role: 'user' | 'assistant'`, `content`, `createdAt`, `citations: ChatCitation[]`), `ChatStreamRequest`, and `ChatStreamMetadataEvent`.

- [ ] **Step 5: Implement `createUtf8CarryDecoder` in `mobile/src/lib/utf8-stream-decoder.ts`**

Inspect trailing 1–3 bytes of `merged` (`carry` + `chunk`) using UTF-8 lead-byte length rules (`0x00–0x7F` = 1, `0xC2–0xDF` = 2, `0xE0–0xEF` = 3, `0xF0–0xF4` = 4; continuation bytes `0x80–0xBF`). Hold incomplete trailing sequence in `carry`, decode only complete prefix via `TextDecoder('utf-8')`, and decode any leftover on `flush()`.

- [ ] **Step 6: Implement `createSseEventParser` in `mobile/src/lib/sse-parser.ts`**

Buffer partial lines across `feed()`, ignore `:` comment lines, strip at most ONE leading U+0020 space after `:` for `data:` (never `.trim()` `data:`), trim `event:` name, concatenate multi-line `data:` with `\n`, dispatch on blank line, and flush remaining non-empty event on `flush()`.

- [ ] **Step 7: Implement `mobile/src/lib/chat-stream-core.ts` and thin wrapper `mobile/src/lib/chat-api.ts`**

- `chat-stream-core.ts`: imports ONLY `.ts` modules (`./api-client-core.ts`, `./sse-parser.ts`, `./utf8-stream-decoder.ts`, `../types/api.ts`). Sends `Accept: text/event-stream, application/json`, `credentials: 'omit'`, handles pre-stream `401` refresh + post-refresh `if (signal?.aborted) return`, handles `402` → `QuotaExceededError`, `429` → `ApiError` with `retryAfterSeconds`, checks `signal?.aborted || err?.name === 'AbortError'` on catch, and reads `response.body.getReader()` through `createUtf8CarryDecoder()` + `createSseEventParser()`.
- `chat-api.ts`: wires `listChatSessions()`, `getChatSessionMessages(sessionId)`, `renameChatSession(sessionId, title)` via `apiFetch`, and `streamChatAnswer(...)` using `expo/fetch` on native (`Platform.OS !== 'web'`) and `globalThis.fetch` on web, delegating to `streamChatWithDeps`.

- [ ] **Step 8: Run tests & typecheck**

Run: `cd mobile; npm run typecheck; npm test`
Expected: PASS (all existing 36 + new Task 1 tests green, `tsc --noEmit` exit 0).

---

### Task 2: Offline KaTeX Assets, Zero-Trust Sanitizer & `<MathMarkdownView>` Component

**Files:**
- Modify: `mobile/package.json` (`katex`, `@types/katex`)
- Create: `mobile/scripts/build-katex-assets.mjs` (reproducible offline CSS/font bundler script)
- Create: `mobile/src/lib/katex-offline-assets.ts` (generated offline `KATEX_OFFLINE_CSS` with 9 embedded `.woff2` base64 data URIs — zero external `url(fonts/...)` and zero broken `src:` declarations)
- Create: `mobile/src/lib/markdown-math.ts` (pure zero-trust HTML-escaped Markdown + KaTeX → safe HTML builder, currency `$` guard, `isSafeCropImageUrl` helper for Phase D3 reuse, `hasRichMarkdownOrMath(text)` fast-path detector)
- Create: `mobile/src/components/MathMarkdownView.tsx` (native fast-path `Text` for plain prose & live streaming; memoized-nonce strict-CSP offline `<WebView>` on iOS/Android and escaped offline-CSS KaTeX container on Web when `done` and rich content exists)
- Test: `mobile/tests/markdown-math.test.ts`

**Interfaces:**
- Consumes: `katex`, `colors`/`fontFamilies` from `mobile/src/theme/tokens.ts`.
- Produces:
  - `KATEX_OFFLINE_CSS: string` in `mobile/src/lib/katex-offline-assets.ts`
  - `hasRichMarkdownOrMath(markdown: string): boolean`
  - `isSafeCropImageUrl(src: unknown): src is string`
  - `isCurrencyLikeDollarSpan(inner: string): boolean`
  - `renderMarkdownMathToHtml(markdown: string): string`
  - `buildOfflineKatexDocumentHtml(bodyHtml: string, nonce: string): string`
  - `<MathMarkdownView content: string; streaming?: boolean; compact?: boolean />`

- [ ] **Step 1: Install pure-JS `katex` and `@types/katex` in `mobile/`**

Run: `cd mobile; npm install katex; npm install -D @types/katex`
Expected: `katex` added to `mobile/package.json` dependencies (zero native binaries).

- [ ] **Step 2: Write `mobile/scripts/build-katex-assets.mjs` and generate `mobile/src/lib/katex-offline-assets.ts`**

Parse `@font-face{...}` blocks in `node_modules/katex/dist/katex.min.css`:
- For the 9 core fonts (`KaTeX_Main-Regular`, `KaTeX_Main-Bold`, `KaTeX_Main-Italic`, `KaTeX_Math-Italic`, `KaTeX_Size1-Regular`, `KaTeX_Size2-Regular`, `KaTeX_Size3-Regular`, `KaTeX_Size4-Regular`, `KaTeX_AMS-Regular`), rewrite the entire `src:...;` declaration inside that `@font-face` block to a single clean `src:url(data:font/woff2;base64,<b64>) format("woff2");`.
- Drop every other `@font-face{...}` block completely so zero external `url(fonts/...)` or dangling `,format("woff")` fragments remain.
- Write `mobile/src/lib/katex-offline-assets.ts` exporting `export const KATEX_OFFLINE_CSS = ...;`.

- [ ] **Step 3: Write failing tests in `mobile/tests/markdown-math.test.ts`**

Test cases:
1. `hasRichMarkdownOrMath`: returns `false` for plain text paragraphs and currency spans (`$100 - $200`); returns `true` for `$x^2$`, `$$...$$`, `\(a+b\)`, `\[c+d\]`, GFM tables, fenced code blocks, headings (`## Title`), inline code, blockquotes, and markdown links.
2. Zero-trust XSS escaping: `<script>alert(1)</script>`, `<details open ontoggle=alert(1)>`, `<input autofocus onfocus=alert(1)>`, `<video><source onerror=alert(1)>`, `<style>body{display:none}</style>`, `[click](javascript:alert(1))`, `[click](data:text/html,foo)`, and `![x](https://evil.test/x.png)` / `![x](/api/media/00000000-0000-0000-0000-000000000001/blocks/00000000-0000-0000-0000-000000000002/crop)` produce zero executable HTML tags, zero `on*=` attributes, zero `javascript:`/`data:` hrefs, and zero broken `<img>` tags in chat HTML output.
3. KaTeX + GFM fidelity: renders `$p' = \frac{m}{c+v} \cdot 100\%$`, `$$x^2 + y^2 = r^2$$`, `\(E=mc^2\)`, `\[\int_0^1 x\,dx\]` via `katex-html`, preserves `$100 - $200` as plain text, and renders GFM tables, headings, lists, bold/italic, inline code, fenced code, and `https://` links (`rel="noopener noreferrer"`).
4. `buildOfflineKatexDocumentHtml`: includes exact CSP meta (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-<nonce>';`) and zero `http://` or `https://` CDN URLs.
5. `KATEX_OFFLINE_CSS`: contains `data:font/woff2;base64,`, includes `KaTeX_Main-Italic` and `KaTeX_Size4`, and contains zero `url(fonts/`, zero `format("woff")`, and zero `cdn.jsdelivr.net`.

- [ ] **Step 4: Run tests to verify failure**

Run: `cd mobile; npm test`
Expected: FAIL (`Cannot find module '../src/lib/markdown-math.ts'`).

- [ ] **Step 5: Implement `mobile/src/lib/markdown-math.ts`**

- First strip raw markdown image syntax `![alt](url)` (chat citations render figures via `<AuthenticatedImage>` in `<CitationPreviewModal>`; export `isSafeCropImageUrl` for Phase D3 Study Guide reuse).
- Extract display math (`$$...$$`, `\[...\]`), inline math (`$...$` gated by `!isCurrencyLikeDollarSpan`, `\(...\)`), and fenced/inline code into opaque placeholders BEFORE escaping all remaining raw text via `escapeHtml` (`&`, `<`, `>`, `"`, `'`), then emit only allowlisted HTML tags (`h1`–`h3`, `p`, `ul`, `ol`, `li`, `blockquote`, `pre`, `code`, `table`, `thead`, `tbody`, `tr`, `th`, `td`, `strong`, `em`, `a` restricted to `^https?://` with `target="_blank" rel="noopener noreferrer"`), and substitute `katex.renderToString(..., { throwOnError: false, trust: false, maxSize: 10, maxExpand: 1000 })` / escaped code placeholders back in.
- `buildOfflineKatexDocumentHtml(bodyHtml, nonce)`: injects `KATEX_OFFLINE_CSS`, Daylight Paper typography styles, CSP meta with `nonce`, and a single `<script nonce="...">` running debounced `ResizeObserver(document.body)` + `document.fonts.ready` + `img.onload` posting `{ type: 'height', height }` to `window.ReactNativeWebView.postMessage`.

- [ ] **Step 6: Implement `mobile/src/components/MathMarkdownView.tsx`**

- When `streaming` is `true` OR `!hasRichMarkdownOrMath(content)`: render selectable native `<Text>` (with subtle inline bold/bullet cleanup, zero WebView thrash during streaming).
- When `!streaming && hasRichMarkdownOrMath(content)`:
  - Memoize `bodyHtml`, deterministic/stable per-`bodyHtml` CSP `nonce`, and full `documentHtml` with `useMemo(..., [content])` so parent re-renders (e.g. typing in composer) NEVER reload `<WebView>` bubbles!
  - On `Platform.OS !== 'web'`: `<WebView>` with `originWhitelist={['*']}`, `source={{ html: documentHtml, baseUrl: 'https://local.givemepic.invalid/' }}`, `nestedScrollEnabled={false}`, `scrollEnabled={false}`, `javaScriptEnabled`, `onShouldStartLoadWithRequest` allowing only `about:blank` or `https://local.givemepic.invalid/`, and dynamic `height` state.
  - On `Platform.OS === 'web'`: inject `KATEX_OFFLINE_CSS` once into `document.head` (id `"gmp-katex-offline-css"`) and render the strictly HTML-escaped `bodyHtml` inside a styled web container (`dangerouslySetInnerHTML` on a web-only `div`, zero external requests, zero iframe height clipping).

- [ ] **Step 7: Run tests & typecheck**

Run: `cd mobile; npm run typecheck; npm test`
Expected: PASS.

---

### Task 3: `<AuthenticatedImage>` Dimensions Hook, Citation Helpers & Spatial BBox `<CitationPreviewModal>`

**Files:**
- Modify: `mobile/src/components/ui/AuthenticatedImage.tsx` (add `onImageDimensions?: (size: { width: number; height: number }) => void`)
- Create: `mobile/src/lib/citation-helpers.ts`
- Create: `mobile/src/components/CitationPreviewModal.tsx`
- Test: `mobile/tests/citation-helpers.test.ts`

**Interfaces:**
- Consumes: `ChatCitation`, `MediaBlock`, `MediaSourceType` from `mobile/src/types/api.ts`; `listMediaBlocks` from `mobile/src/lib/media-api.ts`; `downloadAuthenticatedFile`, `openAuthenticatedFileOnWeb`, `getMimeAndUtiForSourceType`, `shareCachedFile`, `cleanupOldCachedDocs` from `mobile/src/lib/fs-auth.ts`; `AuthenticatedImage`, `Badge`, `Button`, `Card` from `mobile/src/components/ui`; `MathMarkdownView` from `mobile/src/components/MathMarkdownView.tsx`.
- Produces:
  - `AuthenticatedImageProps.onImageDimensions?: (size: { width: number; height: number }) => void`
  - `inferCitationSourceType(citation: Pick<ChatCitation, 'sourceType' | 'fileName'>): MediaSourceType`
  - `isValidBbox(bbox: unknown): bbox is [number, number, number, number]`
  - `computeContainedImageFrame(container: { width: number; height: number }, natural: { width: number; height: number }): { width: number; height: number }`
  - `computeBboxOverlayRect(bbox: [number, number, number, number], imageFrame: { width: number; height: number }): { left: number; top: number; width: number; height: number }`
  - `deduplicateCitations(citations: ChatCitation[]): ChatCitation[]`
  - `matchCitedBlock(blocks: MediaBlock[], citation: Pick<ChatCitation, 'blockId' | 'pageNumber'>): MediaBlock | null`
  - `<CitationPreviewModal visible: boolean; citation: ChatCitation | null; onClose: () => void />`

- [ ] **Step 1: Write failing tests in `mobile/tests/citation-helpers.test.ts`**

Test cases:
1. `inferCitationSourceType` uses explicit `sourceType` when valid and falls back to `fileName` extension (`.pdf`, `.docx`, `.pptx` → doc types; otherwise `'image'`).
2. `isValidBbox` accepts `[0.1, 0.2, 0.8, 0.9]` and `[0, 0, 1.0005, 1]`; rejects `null`, `[0.8, 0.2, 0.1, 0.9]`, `[-0.1, 0, 0.5, 0.5]`, `[0, 0, 1.5, 1]`, `[NaN, 0, 1, 1]`.
3. `computeContainedImageFrame` preserves exact aspect ratio for wide (`1600×900`) and tall (`900×1600`) photos inside dynamic container bounds.
4. `computeBboxOverlayRect` clamps coordinates to `[0, 1]` and maps `[0.25, 0.5, 0.75, 1.0]` on a `400×200` frame to `{ left: 100, top: 100, width: 200, height: 100 }`.
5. `deduplicateCitations` deduplicates repeated citations with the same `(mediaId, blockId, pageNumber)` keeping the lowest `similarityScore`, normalizing `null`/`undefined` scores to `Number.POSITIVE_INFINITY` (never `null < 0.25`).
6. `matchCitedBlock` matches exact `blockId` first; when `pageNumber != null` matches that `pageNumber` or returns `null` (never falls back to wrong page on truncated docs); only falls back to `blocks[0]` when both `blockId` and `pageNumber` are `null`.

- [ ] **Step 2: Run tests to verify failure**

Run: `cd mobile; npm test`
Expected: FAIL.

- [ ] **Step 3: Extend `mobile/src/components/ui/AuthenticatedImage.tsx` with `onImageDimensions`**

Inside `<Image onLoad={(event) => ...}>`, extract dimensions from native `event.nativeEvent?.source` (`width`, `height`) OR web `(event.nativeEvent as unknown as { target?: { naturalWidth?: number; naturalHeight?: number } })?.target` (and if needed on web fallback to probing `resolvedUri` blob URL once via `new window.Image()`), invoking `onImageDimensions({ width, height })` whenever both are positive finite numbers.

- [ ] **Step 4: Implement `mobile/src/lib/citation-helpers.ts`**

Pure functions matching the exact signatures above.

- [ ] **Step 5: Implement `mobile/src/components/CitationPreviewModal.tsx`**

- Header: file/photo icon, `fileName` (or `"Source photo"`), type `Badge` (`PHOTO` / `PDF` / `DOCX` / `PPTX` via `inferCitationSourceType`), optional `Page N` / `Slide N` `Badge`, close `X` button.
- **Photo citations (`sourceType === 'image'`):**
  - Measure container width dynamically via `onLayout` (no hardcoded width).
  - Render `<AuthenticatedImage>` with `onImageDimensions={setNaturalSize}` inside an inner wrapper sized to `computeContainedImageFrame({ width: containerWidth, height: 320 }, naturalSize)` (scaled `2x` when zoomed inside horizontal `<ScrollView>` on dark `#0f172a` canvas).
  - When `isValidBbox(citation.bbox)` AND `naturalSize` is loaded, render the Cobalt Ink (`#0050cb`, 2px border + `rgba(0, 80, 203, 0.16)` fill) overlay using `computeBboxOverlayRect(...)` locked to the exact image frame! Gracefully omit overlay when `bbox` is null/invalid.
- **Document citations (`pdf` / `docx` / `pptx`):**
  - Render `croppedImageUrl` preview card (if present) via `<AuthenticatedImage>` + `getAuthImageHeaders`.
  - Fetch `listMediaBlocks(citation.mediaId)` and render `matchCitedBlock(blocks, citation)` via `<MathMarkdownView>` inside a clean `Referenced excerpt` card (falling back to `"Referenced from <fileName> (Page N)"` when `null`).
  - **"Open Full Document"** button constructing `/api/media/${citation.mediaId}/file?download=false` on Web (`openAuthenticatedFileOnWeb`, opens inline PDF tab) and `/api/media/${citation.mediaId}/file?download=true` on iOS/Android (`downloadAuthenticatedFile` + `shareCachedFile` + `cleanupOldCachedDocs`).

- [ ] **Step 6: Run tests & typecheck**

Run: `cd mobile; npm run typecheck; npm test`
Expected: PASS.

---

### Task 4: Subject-Grouped `<ChatHistorySheet>` & Inline Session Rename

**Files:**
- Create: `mobile/src/lib/chat-folders.ts` (pure subject folder grouping, active folder resolution, compact relative age formatter, clock-skew-free session recovery helper)
- Create: `mobile/src/components/ChatHistorySheet.tsx`
- Test: `mobile/tests/chat-folders.test.ts`

**Interfaces:**
- Consumes: `ChatSession`, `Subject` from `mobile/src/types/api.ts`; `BottomSheet`, `Button`, `Input` from `mobile/src/components/ui`.
- Produces:
  - `ALL_SUBJECTS_FOLDER_KEY = '__all__'`, `MAX_VISIBLE_FOLDER_SESSIONS = 5`
  - `buildChatFolders(subjects: Subject[], sessions: ChatSession[]): ChatFolderGroup[]`
  - `resolveActiveFolderKey(subjects: Subject[], sessions: ChatSession[], currentSessionId: string | null, selectedSubjectId: string | null): string`
  - `formatCompactAge(iso: string, nowMs?: number): string`
  - `findRecoveredSession(sessions: ChatSession[], knownSessionIds: ReadonlySet<string>, subjectId: string | null): ChatSession | null`
  - `<ChatHistorySheet visible subjects sessions currentSessionId selectedSubjectId onClose onStartNewChat onSelectSession onRenameSession />`

- [ ] **Step 1: Write failing tests in `mobile/tests/chat-folders.test.ts`**

Test cases:
1. `buildChatFolders` places sessions under matching subject folders sorted newest-first by `updatedAt`, and puts null-subject or archived-subject sessions under `"All subjects"` at the end.
2. `resolveActiveFolderKey` resolves the current session's folder first, then `selectedSubjectId`, then `ALL_SUBJECTS_FOLDER_KEY`.
3. `findRecoveredSession` ignores all `knownSessionIds` (preventing false match to a chat created 2s earlier in the same subject!) and returns the newest unseen session matching `subjectId` (zero client/DB clock-skew dependence).
4. `formatCompactAge` formats `now`, `5m`, `2h`, `3d`, `2w`.

- [ ] **Step 2: Run tests to verify failure**

Run: `cd mobile; npm test`
Expected: FAIL.

- [ ] **Step 3: Implement `mobile/src/lib/chat-folders.ts`**

Pure functions matching the exact signatures above.

- [ ] **Step 4: Implement `mobile/src/components/ChatHistorySheet.tsx`**

- Uses `<BottomSheet scrollable title="Conversations">`.
- Top `+ New chat` action pill.
- Collapsible Subject folder rows (Antigravity-style: `Folder`/`FolderOpen`/`Layers` icons, zero colored dots!), each with a sibling `+` quick-new-chat icon button targeting that folder's `subjectId`.
- Nested session rows (max 5 visible per folder with `Show more` / `Show less` toggle), active highlight (`colors.primarySoft`), compact relative age (`JetBrains Mono`), and a sibling `Pencil` button (never nested inside a `<Pressable>`!) that opens an inline rename row (`Input` + `Save` / `Cancel`) calling `onRenameSession(sessionId, newTitle)`.

- [ ] **Step 5: Run tests & typecheck**

Run: `cd mobile; npm run typecheck; npm test`
Expected: PASS.

---

### Task 5: Full Ask AI Screen (`mobile/app/(tabs)/chat.tsx`) + End-to-End Verification

**Files:**
- Modify: `mobile/app/(tabs)/chat.tsx`

**Interfaces:**
- Consumes: `useAuth`, `useFocusEffect`, `useSafeAreaInsets`, `listSubjects`, `listChatSessions`, `getChatSessionMessages`, `renameChatSession`, `streamChatAnswer`, `ApiError`, `QuotaExceededError`, `deduplicateCitations`, `findRecoveredSession`, `MathMarkdownView`, `CitationPreviewModal`, `ChatHistorySheet`, `SubjectPickerSheet`, `ConfirmSheet`, `AuthenticatedImage`, `Badge`, `Button`.
- Produces: Complete grounded Ask AI tab screen at `/(tabs)/chat`.

- [ ] **Step 1: Implement full `mobile/app/(tabs)/chat.tsx`**

Include every spec & review requirement cleanly:
1. **Focus Refresh (`useFocusEffect`):** Reload `listSubjects()` and `listChatSessions()` on tab focus (guarded by `if (!user) return`) so newly created/edited subjects appear immediately without remounting `<Tabs>`.
2. **Top Conversation Sub-Bar:**
   - Left: Pressable `History` pill showing current session title (`New conversation` when unsaved) + `ChevronDown` → opens `<ChatHistorySheet>`.
   - Right: `Pencil` rename trigger (visible when `currentSessionId` is active; opens clean inline rename modal/bar) + `+ New` Cobalt pill button.
3. **Empty State:**
   - Clean quiet-study icon + `"Ask anything about your notes"` + 3 tappable starter prompt chips (`Summarize key formulas from my notes`, `Explain the main concepts step by step`, `Create 5 quick exam review questions`).
4. **Message Stream (`FlatList` inside `flex: 1, minHeight: 0` container):**
   - User messages: right-aligned Cobalt bubble (`colors.primary`, white text, `radii.lg`).
   - Assistant messages: left-aligned crisp white card (`colors.surface`, `1px` `colors.border`, `radii.lg`) with:
     - `<MathMarkdownView content={msg.content} streaming={isStreamingThisMsg} />` (shows subtle typing indicator while empty + streaming; if stopped before first token, displays `"(Generation stopped)"`).
     - If a message ended in error (`errorText`), renders an inline error note + **Retry** button re-submitting that question cleanly.
     - Action footer once non-empty & not streaming: **`Copy`** button (`expo-clipboard` with `Check` `"Copied"` feedback) and collapsible **`Sources (N)`** chip (using `deduplicateCitations(msg.citations)`).
     - Expanded sources list: crisp tappable cards showing origin-guarded `<AuthenticatedImage>` thumbnail (or `FileText` doc badge), `fileName`, optional `Page N` badge → tapping opens `<CitationPreviewModal>`.
5. **Docked Composer (`KeyboardAvoidingView` with `keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 54 : 0}`):**
   - **Subject scope bar** directly above the input:
     - On a new chat (`messages.length === 0 && !currentSessionId`): pressable bar showing `All subjects` or selected subject name + `ChevronDown` → opens `<SubjectPickerSheet allowNullOption nullOptionLabel="All subjects" nullOptionSubtitle="Search across all your subjects" />`.
     - After first message is sent: read-only scope pill (locked to the conversation's subject).
   - Multiline `TextInput` (`maxHeight: 110`, `"Ask a question about your notes..."`) + right circular button:
     - While streaming: red **`Square` Stop Generating** button (`abortControllerRef.current?.abort()`).
     - Idle: Cobalt **`ArrowUp` Send** button (disabled when blank or loading).
   - Disclaimer directly beneath composer verbatim: `"Give Me Pic AI can make mistakes. Check important info."`
6. **Concurrency Safety, `402` Rollback & Bounded `AppState` Foreground Resync:**
   - Maintain monotonic `activeRequestIdRef`. Switching sessions, tapping `+ New`, or unmounting immediately increments `activeRequestIdRef`, calls `abortControllerRef.current?.abort()`, and cancels any resync poll timer so late stream events from Chat A can never overwrite Chat B.
   - On `QuotaExceededError` (`402`), remove **both** the optimistic user message and assistant placeholder, restore the user's draft text into the composer, and open `<ConfirmSheet>` (`"Question limit reached"`, displaying `err.message` and Pro upgrade notice).
   - Before starting `streamChatAnswer`, snapshot `knownSessionIds = new Set(sessions.map((s) => s.sessionId))`.
   - Listen to `AppState.addEventListener('change', ...)`: if the stream errors while app is not `'active'`, flag `droppedInBackground = true`; upon returning to `'active'`, run a cancellable bounded resync loop (up to 6 attempts × 2.5s):
     - If `sessionId` is still `null`, call `listChatSessions()` and locate the new session via `findRecoveredSession(fresh, knownSessionIds, subjectId)`.
     - Once `sessionId` is known, fetch `getChatSessionMessages(sessionId)`; if the last persisted message is still `role === 'user'` (Gemini still finishing), keep polling until `role === 'assistant'` arrives or attempts exhaust, then update messages & session list without duplicates.

- [ ] **Step 2: Run full static, unit test, Expo Doctor & Android bundle verification**

Run:
```powershell
cd mobile
npm run typecheck
npm test
npx expo-doctor
npx expo export --platform android --output-dir .expo-verify-dist
Remove-Item -Recurse -Force .expo-verify-dist
```
Expected:
- `tsc --noEmit`: 0 errors
- `npm test`: all tests pass (36 existing + all new Phase D2 tests)
- `npx expo-doctor`: 20/20 checks pass
- `npx expo export --platform android`: succeeds with zero unresolved imports

- [ ] **Step 3: Live end-to-end verification on `http://localhost:8081` (`390×844`)**

Verify live against running backend (`localhost:8080`):
1. Open `Ask AI` tab: empty state, starter prompts, subject scope picker (`All subjects` with `"Search across all your subjects"` subtitle ↔ specific subject), disclaimer verbatim.
2. Open `ChatHistorySheet`: verify subject-grouped folders, `+` per folder, existing sessions, and inline rename (`PATCH /api/chat/sessions/{id}`).
3. Send a real question about uploaded notes (`Kinh tế chính trị Mác - Lênin` or `registration.pdf`), verify live SSE streaming tokens + Stop Generating button + rendered KaTeX/Markdown (zero raw HTML/XSS, zero broken images) + `Copy` button + collapsible `Sources (N)` + `<CitationPreviewModal>` with Cobalt BBox / document excerpt & `Open Full Document`.
4. Verify zero React/JS console errors, zero `Alert.alert`, zero `·` middle-dots, zero unrecovered `>= 400` responses.
