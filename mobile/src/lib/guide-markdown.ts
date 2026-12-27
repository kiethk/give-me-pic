import { KATEX_OFFLINE_CSS } from './katex-offline-assets.ts';
import {
  DAYLIGHT_PAPER_MARKDOWN_CSS,
  isSafeCropImageUrl,
  renderMarkdownMathToHtml,
} from './markdown-math.ts';

export const MAX_GUIDE_MARKDOWN_LENGTH = 200_000;
export const MAX_GUIDE_INLINE_CROPS = 10;
export const MAX_GUIDE_CROP_BYTES = 1_572_864;

const MAX_TITLE_LENGTH = 255;

const DANGEROUS_HTML_OR_URI_REGEX =
  /(<\s*(img|script|iframe|object|embed|svg)\b|javascript\s*:)/i;
const DANGEROUS_TAG_BLOCK_REGEX =
  /<\s*(script|svg|iframe|object|embed)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const DANGEROUS_TAG_SINGLE_REGEX =
  /<\s*\/?\s*(img|script|iframe|object|embed|svg)\b[^>]*>?/gi;
const JAVASCRIPT_SCHEME_REGEX = /javascript\s*:/gi;
const REF_MD_IMAGE_REGEX = /!\[[^\]]*]\[[^\]]*]/;
const REF_MD_IMAGE_GLOBAL_REGEX = /!\[[^\]]*]\[[^\]]*]/g;
const INLINE_MD_IMAGE_GLOBAL_REGEX = /!\[[^\]]*]\(([^)]*)\)/g;
const SAFE_BASE64_IMAGE_DATA_URI_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

const HEADING_LINE_REGEX = /^[ \t]{0,3}(#{1,3})[ \t]+(.+?)\s*#*$/;
const BLOCKQUOTE_LINE_REGEX = /^[ \t]{0,3}>/;
const FENCE_OPEN_REGEX = /^[ \t]{0,3}(`{3,})/;

export interface GuideOutlineHeading {
  level: 1 | 2 | 3;
  text: string;
  id: string;
}

export type GuideDraftValidationResult =
  | { ok: true; title: string; contentMarkdown: string }
  | { ok: false; error: string };

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isEscapedAt(text: string, index: number): boolean {
  let backslashes = 0;
  let cursor = index - 1;
  while (cursor >= 0 && text[cursor] === '\\') {
    backslashes += 1;
    cursor -= 1;
  }
  return backslashes % 2 === 1;
}

function findClosingParen(text: string, openParenIdx: number): number {
  let depth = 1;
  let j = openParenIdx + 1;
  while (j < text.length && depth > 0) {
    const ch = text[j];
    if (ch === '\\') {
      j += 2;
      continue;
    }
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return j;
      }
    }
    j += 1;
  }
  return -1;
}

function extractImageUrlPart(rawTarget: string): string {
  const trimmed = rawTarget.trim();
  const spaceIdx = trimmed.indexOf(' ');
  return spaceIdx > 0 ? trimmed.slice(0, spaceIdx).trim() : trimmed;
}

function isClosingFence(line: string, fenceLength: number): boolean {
  const match = line.match(/^[ \t]{0,3}(`{3,})\s*$/);
  return match !== null && match[1].length >= fenceLength;
}

function findClosingBackticks(line: string, startIdx: number, runLength: number): number {
  let i = startIdx;
  while (i < line.length) {
    if (line[i] === '`') {
      let len = 0;
      while (i + len < line.length && line[i + len] === '`') {
        len += 1;
      }
      if (len === runLength) {
        return i;
      }
      i += len;
      continue;
    }
    i += 1;
  }
  return -1;
}

function transformMarkdownOutsideCode(
  markdown: string,
  transformSegment: (segment: string) => string,
): string {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  let activeFenceLength = 0;

  const outLines = lines.map((line) => {
    if (activeFenceLength > 0) {
      if (isClosingFence(line, activeFenceLength)) {
        activeFenceLength = 0;
      }
      return line;
    }

    const fenceOpen = line.match(FENCE_OPEN_REGEX);
    if (fenceOpen) {
      activeFenceLength = fenceOpen[1].length;
      return line;
    }

    let out = '';
    let i = 0;
    let segStart = 0;

    while (i < line.length) {
      if (line[i] === '`' && !isEscapedAt(line, i)) {
        let runLength = 0;
        while (i + runLength < line.length && line[i + runLength] === '`') {
          runLength += 1;
        }
        const closeIdx = findClosingBackticks(line, i + runLength, runLength);
        if (closeIdx !== -1) {
          if (i > segStart) {
            out += transformSegment(line.slice(segStart, i));
          }
          const spanEnd = closeIdx + runLength;
          out += line.slice(i, spanEnd);
          i = spanEnd;
          segStart = spanEnd;
          continue;
        }
        i += runLength;
        continue;
      }
      i += 1;
    }

    if (segStart < line.length) {
      out += transformSegment(line.slice(segStart));
    }

    return out;
  });

  return outLines.join('\n');
}

function filterInlineMarkdownImages(
  segment: string,
  onImage: (fullMatch: string, alt: string, urlPart: string) => string,
): string {
  let out = '';
  let i = 0;

  while (i < segment.length) {
    if (segment.startsWith('![', i) && !isEscapedAt(segment, i)) {
      const closeBracket = segment.indexOf(']', i + 2);
      if (closeBracket !== -1 && segment[closeBracket + 1] === '(') {
        const closeParen = findClosingParen(segment, closeBracket + 1);
        if (closeParen !== -1) {
          const fullMatch = segment.slice(i, closeParen + 1);
          const alt = segment.slice(i + 2, closeBracket);
          const rawTarget = segment.slice(closeBracket + 2, closeParen);
          const urlPart = extractImageUrlPart(rawTarget);
          out += onImage(fullMatch, alt, urlPart);
          i = closeParen + 1;
          continue;
        }
      }
    }
    out += segment[i];
    i += 1;
  }

  return out;
}

function stripJavascriptLinks(segment: string): string {
  let out = '';
  let i = 0;

  while (i < segment.length) {
    if (segment[i] === '[' && (i === 0 || segment[i - 1] !== '!') && !isEscapedAt(segment, i)) {
      const closeBracket = segment.indexOf(']', i + 1);
      if (closeBracket !== -1 && segment[closeBracket + 1] === '(') {
        const closeParen = findClosingParen(segment, closeBracket + 1);
        if (closeParen !== -1) {
          const label = segment.slice(i + 1, closeBracket);
          const target = segment.slice(closeBracket + 2, closeParen);
          if (JAVASCRIPT_SCHEME_REGEX.test(target)) {
            JAVASCRIPT_SCHEME_REGEX.lastIndex = 0;
            out += label;
          } else {
            out += segment.slice(i, closeParen + 1);
          }
          i = closeParen + 1;
          continue;
        }
      }
    }
    out += segment[i];
    i += 1;
  }

  return out;
}

export function sanitizeGuideTitle(title: string): string {
  const cleaned = title
    .replace(DANGEROUS_TAG_BLOCK_REGEX, '')
    .replace(DANGEROUS_TAG_SINGLE_REGEX, '')
    .replace(JAVASCRIPT_SCHEME_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.length > MAX_TITLE_LENGTH ? cleaned.slice(0, MAX_TITLE_LENGTH) : cleaned;
}

export function sanitizeGuideMarkdown(md: string): string {
  if (!md) {
    return '';
  }

  return transformMarkdownOutsideCode(md, (segment) => {
    let cleaned = segment
      .replace(DANGEROUS_TAG_BLOCK_REGEX, '')
      .replace(DANGEROUS_TAG_SINGLE_REGEX, '')
      .replace(REF_MD_IMAGE_GLOBAL_REGEX, '');

    cleaned = filterInlineMarkdownImages(cleaned, (fullMatch, _alt, urlPart) =>
      isSafeCropImageUrl(urlPart) ? fullMatch : '',
    );

    cleaned = stripJavascriptLinks(cleaned);
    cleaned = cleaned.replace(JAVASCRIPT_SCHEME_REGEX, '');
    return cleaned;
  });
}

export function validateGuideDraft(
  title: string,
  contentMarkdown: string,
): GuideDraftValidationResult {
  const trimmedTitle = (title ?? '').trim();
  if (!trimmedTitle) {
    return { ok: false, error: 'Title must not be blank.' };
  }
  if (trimmedTitle.length > MAX_TITLE_LENGTH) {
    return { ok: false, error: 'Title must not exceed 255 characters.' };
  }
  if (DANGEROUS_HTML_OR_URI_REGEX.test(trimmedTitle)) {
    return { ok: false, error: 'Title contains disallowed markup.' };
  }

  const md = contentMarkdown ?? '';
  if (md.length > MAX_GUIDE_MARKDOWN_LENGTH) {
    return { ok: false, error: 'Study guide must not exceed 200,000 characters.' };
  }
  if (DANGEROUS_HTML_OR_URI_REGEX.test(md)) {
    return { ok: false, error: 'Study guide contains disallowed HTML or URI scheme.' };
  }
  if (REF_MD_IMAGE_REGEX.test(md)) {
    return { ok: false, error: 'Reference-style Markdown images are not allowed.' };
  }

  INLINE_MD_IMAGE_GLOBAL_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null = INLINE_MD_IMAGE_GLOBAL_REGEX.exec(md);
  while (match !== null) {
    const rawTarget = match[1] ?? '';
    const urlPart = extractImageUrlPart(rawTarget);
    if (!isSafeCropImageUrl(urlPart)) {
      return {
        ok: false,
        error: 'Study guide images must reference valid internal cropped figure URLs.',
      };
    }
    match = INLINE_MD_IMAGE_GLOBAL_REGEX.exec(md);
  }

  return { ok: true, title: trimmedTitle, contentMarkdown: md };
}

function stripInlineHeadingMarkup(raw: string): string {
  return raw
    .replace(/!\[[^\]]*]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyHeading(text: string, index: number): string {
  const base = text
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${base || 'section'}-${index}`;
}

export function extractGuideOutlineHeadings(markdown: string): GuideOutlineHeading[] {
  if (!markdown) {
    return [];
  }
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const headings: GuideOutlineHeading[] = [];
  let activeFenceLength = 0;

  for (const line of lines) {
    if (activeFenceLength > 0) {
      if (isClosingFence(line, activeFenceLength)) {
        activeFenceLength = 0;
      }
      continue;
    }

    const fenceOpen = line.match(FENCE_OPEN_REGEX);
    if (fenceOpen) {
      activeFenceLength = fenceOpen[1].length;
      continue;
    }

    if (BLOCKQUOTE_LINE_REGEX.test(line)) {
      continue;
    }

    const headingMatch = line.match(HEADING_LINE_REGEX);
    if (!headingMatch) {
      continue;
    }

    const level = headingMatch[1].length as 1 | 2 | 3;
    const text = stripInlineHeadingMarkup(headingMatch[2].trim());
    headings.push({
      level,
      text,
      id: slugifyHeading(text, headings.length),
    });
  }

  return headings;
}

export function extractSafeCropPaths(
  markdown: string,
  maxCrops: number = MAX_GUIDE_INLINE_CROPS,
): string[] {
  if (!markdown || maxCrops <= 0) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  transformMarkdownOutsideCode(markdown, (segment) => {
    filterInlineMarkdownImages(segment, (fullMatch, _alt, urlPart) => {
      if (result.length < maxCrops && isSafeCropImageUrl(urlPart) && !seen.has(urlPart)) {
        seen.add(urlPart);
        result.push(urlPart);
      }
      return fullMatch;
    });
    return segment;
  });

  return result;
}

function buildCropFigureHtml(path: string, alt: string, cropDataUris: Record<string, string>): string {
  const candidate = cropDataUris[path];
  if (typeof candidate !== 'string' || !SAFE_BASE64_IMAGE_DATA_URI_REGEX.test(candidate)) {
    return '';
  }
  return `<figure class="gmp-crop-figure"><img src="${candidate}" alt="${escapeHtml(alt)}" /></figure>`;
}

function injectTopLevelHeadingIds(html: string, headings: GuideOutlineHeading[]): string {
  if (headings.length === 0) {
    return html;
  }

  let headingIdx = 0;
  let blockquoteDepth = 0;
  const tagRegex = /<pre\b[^>]*>[\s\S]*?<\/pre>|<\/?blockquote\b[^>]*>|<h([123])>/g;

  return html.replace(tagRegex, (match, levelStr?: string) => {
    if (match.startsWith('<pre')) {
      return match;
    }
    if (match.startsWith('<blockquote')) {
      blockquoteDepth += 1;
      return match;
    }
    if (match.startsWith('</blockquote')) {
      blockquoteDepth = Math.max(0, blockquoteDepth - 1);
      return match;
    }
    if (blockquoteDepth === 0 && levelStr && headingIdx < headings.length) {
      const id = escapeHtml(headings[headingIdx].id);
      headingIdx += 1;
      return `<h${levelStr} id="${id}">`;
    }
    return match;
  });
}

export function renderGuideHtmlWithCrops(
  markdown: string,
  cropDataUris: Record<string, string>,
): string {
  if (!markdown || !markdown.trim()) {
    return '';
  }

  const normalized = markdown.replace(/\r\n?/g, '\n');
  let tokenKey = 'GMPCR';
  while (normalized.includes(tokenKey)) {
    tokenKey += 'X';
  }

  const crops: Array<{ path: string; alt: string }> = [];

  const withSentinels = transformMarkdownOutsideCode(normalized, (segment) =>
    filterInlineMarkdownImages(segment, (fullMatch, alt, urlPart) => {
      if (!isSafeCropImageUrl(urlPart)) {
        return fullMatch;
      }
      const id = crops.length;
      crops.push({ path: urlPart, alt });
      return `\uE000${tokenKey}C${id}\uE001`;
    }),
  );

  let rendered = renderMarkdownMathToHtml(withSentinels);

  if (crops.length > 0) {
    const sentinelPattern = `\\uE000${tokenKey}C(\\d+)\\uE001`;
    const sentinelGlobalRegex = new RegExp(sentinelPattern, 'g');
    const standaloneParaRegex = new RegExp(`<p>\\s*${sentinelPattern}\\s*<\\/p>`, 'g');

    // First unwrap standalone <p>SENTINEL</p> so figures are never wrapped inside <p>.
    rendered = rendered.replace(standaloneParaRegex, (_match, idStr: string) => {
      const entry = crops[Number(idStr)];
      if (!entry) {
        return '';
      }
      return buildCropFigureHtml(entry.path, entry.alt, cropDataUris);
    });

    // If any sentinel remains inside a paragraph alongside text, split the <p> around the <figure>.
    rendered = rendered.replace(/<p>([\s\S]*?)<\/p>/g, (fullPara, inner: string) => {
      sentinelGlobalRegex.lastIndex = 0;
      if (!sentinelGlobalRegex.test(inner)) {
        return fullPara;
      }

      sentinelGlobalRegex.lastIndex = 0;
      const parts: string[] = [];
      let lastIdx = 0;
      let match: RegExpExecArray | null = sentinelGlobalRegex.exec(inner);

      while (match !== null) {
        const before = inner.slice(lastIdx, match.index).replace(/^(?:<br\s*\/?>)+|(?:<br\s*\/?>)+$/g, '');
        if (before.trim()) {
          parts.push(`<p>${before}</p>`);
        }
        const entry = crops[Number(match[1])];
        if (entry) {
          const figure = buildCropFigureHtml(entry.path, entry.alt, cropDataUris);
          if (figure) {
            parts.push(figure);
          }
        }
        lastIdx = match.index + match[0].length;
        match = sentinelGlobalRegex.exec(inner);
      }

      const after = inner.slice(lastIdx).replace(/^(?:<br\s*\/?>)+|(?:<br\s*\/?>)+$/g, '');
      if (after.trim()) {
        parts.push(`<p>${after}</p>`);
      }

      return parts.join('\n');
    });

    // Safety sweep in case any sentinel appeared in a non-<p> inline context (e.g. list item/blockquote).
    sentinelGlobalRegex.lastIndex = 0;
    rendered = rendered.replace(sentinelGlobalRegex, (_match, idStr: string) => {
      const entry = crops[Number(idStr)];
      if (!entry) {
        return '';
      }
      return buildCropFigureHtml(entry.path, entry.alt, cropDataUris);
    });
  }

  const headings = extractGuideOutlineHeadings(normalized);
  return injectTopLevelHeadingIds(rendered, headings);
}

const GUIDE_SHARED_CSS = `
.gmp-guide-page {
  max-width: 720px;
  margin: 0 auto;
  padding: 20px 18px 48px;
  background: #f9f9ff;
  color: #111c2d;
  font-family: "Plus Jakarta Sans", sans-serif;
}
.gmp-guide-header {
  padding-bottom: 14px;
  margin-bottom: 18px;
  border-bottom: 1px solid #e2e8f0;
}
.gmp-guide-title {
  margin: 0 0 6px;
  font-size: 24px;
  line-height: 1.28;
  font-weight: 700;
  color: #111c2d;
  letter-spacing: -0.02em;
}
.gmp-guide-meta {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.4;
  color: #64748b;
}
.gmp-guide-body.gmp-md-body {
  font-size: 15px;
  line-height: 1.66;
}
.gmp-guide-body.gmp-md-body h1 {
  font-size: 21px;
  margin: 22px 0 8px;
  scroll-margin-top: 16px;
}
.gmp-guide-body.gmp-md-body h2 {
  font-size: 18px;
  margin: 18px 0 7px;
  scroll-margin-top: 16px;
}
.gmp-guide-body.gmp-md-body h3 {
  font-size: 15.5px;
  margin: 14px 0 5px;
  scroll-margin-top: 16px;
}
.gmp-crop-figure {
  margin: 14px 0;
  padding: 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  text-align: center;
}
.gmp-crop-figure img {
  max-width: 100%;
  height: auto;
  border-radius: 8px;
  display: block;
  margin: 0 auto;
}
`.trim();

function normalizeHtmlLang(lang?: string): string {
  const trimmed = (lang ?? '').trim();
  return /^[a-z]{2}(?:[-_][a-zA-Z0-9]{2,8})?$/.test(trimmed)
    ? trimmed.replace('_', '-')
    : 'en';
}

export function buildGuideWebViewHtml(
  title: string,
  metaLine: string,
  markdown: string,
  cropDataUris: Record<string, string>,
  nonce: string,
  lang: string = 'en',
): string {
  const safeNonce = nonce.replace(/[^A-Za-z0-9_-]/g, '') || 'gmpnonce';
  const safeLang = normalizeHtmlLang(lang);
  const safeTitle = escapeHtml(title);
  const safeMeta = escapeHtml(metaLine);
  const bodyHtml = renderGuideHtmlWithCrops(markdown, cropDataUris);

  return `<!DOCTYPE html>
<html lang="${safeLang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-${safeNonce}';">
<title>${safeTitle}</title>
<style>
${KATEX_OFFLINE_CSS}
html, body {
  margin: 0;
  padding: 0;
  background: #f9f9ff;
  color: #111c2d;
  -webkit-text-size-adjust: 100%;
}
${DAYLIGHT_PAPER_MARKDOWN_CSS}
${GUIDE_SHARED_CSS}
</style>
</head>
<body>
<main class="gmp-guide-page">
  <header class="gmp-guide-header">
    <h1 class="gmp-guide-title">${safeTitle}</h1>
    ${safeMeta ? `<p class="gmp-guide-meta">${safeMeta}</p>` : ''}
  </header>
  <article id="gmp-root" class="gmp-guide-body gmp-md-body">${bodyHtml}</article>
</main>
<script nonce="${safeNonce}">
window.__gmpScrollToHeading = function (id) {
  var el = document.getElementById(id);
  if (el && el.scrollIntoView) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};
</script>
</body>
</html>`;
}

export function buildGuidePrintHtml(
  title: string,
  markdown: string,
  cropDataUris: Record<string, string>,
  lang: string = 'en',
): string {
  const safeLang = normalizeHtmlLang(lang);
  const safeTitle = escapeHtml(title);
  const bodyHtml = renderGuideHtmlWithCrops(markdown, cropDataUris);

  return `<!DOCTYPE html>
<html lang="${safeLang}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;">
<title>${safeTitle}</title>
<style>
@page {
  margin: 16mm 14mm;
}
${KATEX_OFFLINE_CSS}
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #111c2d;
}
${DAYLIGHT_PAPER_MARKDOWN_CSS}
${GUIDE_SHARED_CSS}
.gmp-guide-page {
  max-width: none;
  padding: 0;
  background: #ffffff;
}
.gmp-guide-body.gmp-md-body h1,
.gmp-guide-body.gmp-md-body h2,
.gmp-guide-body.gmp-md-body h3 {
  break-after: avoid;
  page-break-after: avoid;
}
.gmp-crop-figure,
.gmp-guide-body.gmp-md-body pre,
.gmp-guide-body.gmp-md-body blockquote,
.gmp-guide-body.gmp-md-body table {
  break-inside: avoid;
  page-break-inside: avoid;
}
</style>
</head>
<body>
<main class="gmp-guide-page">
  <header class="gmp-guide-header">
    <h1 class="gmp-guide-title">${safeTitle}</h1>
  </header>
  <article class="gmp-guide-body gmp-md-body">${bodyHtml}</article>
</main>
</body>
</html>`;
}
