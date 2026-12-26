import katex from 'katex';
import { KATEX_OFFLINE_CSS } from './katex-offline-assets.ts';

export const SAFE_CROP_IMAGE_REGEX =
  /^\/api\/media\/[0-9a-fA-F-]{36}\/blocks\/[0-9a-fA-F-]{36}\/crop$/;

const JAVASCRIPT_URI_REGEX = /javascript\s*:/gi;
const SAFE_HTTP_URL_REGEX = /^https?:\/\/[^\s]+$/i;

export const DAYLIGHT_PAPER_MARKDOWN_CSS = `
.gmp-md-body {
  color: #111c2d;
  font-family: "Plus Jakarta Sans", sans-serif;
  font-size: 14px;
  line-height: 1.58;
  word-wrap: break-word;
  overflow-wrap: anywhere;
}
.gmp-md-body.gmp-md-compact {
  font-size: 13px;
  line-height: 1.48;
}
.gmp-md-body > :first-child { margin-top: 0; }
.gmp-md-body > :last-child { margin-bottom: 0; }
.gmp-md-body h1 { font-size: 18px; line-height: 1.35; font-weight: 700; color: #111c2d; margin: 12px 0 6px; }
.gmp-md-body h2 { font-size: 16px; line-height: 1.38; font-weight: 700; color: #111c2d; margin: 10px 0 6px; }
.gmp-md-body h3 { font-size: 14.5px; line-height: 1.4; font-weight: 600; color: #111c2d; margin: 8px 0 4px; }
.gmp-md-body p { margin: 0 0 8px; }
.gmp-md-body ul, .gmp-md-body ol { margin: 4px 0 8px; padding-left: 20px; }
.gmp-md-body li { margin: 2px 0; }
.gmp-md-body strong { font-weight: 700; color: #111c2d; }
.gmp-md-body em { font-style: italic; }
.gmp-md-body a { color: #0050cb; text-decoration: underline; }
.gmp-md-body blockquote {
  margin: 8px 0;
  padding: 8px 12px;
  border: 1px solid #e2e8f0;
  background: #f9f9ff;
  color: #424656;
  border-radius: 8px;
}
.gmp-md-body code {
  font-family: "JetBrains Mono", monospace;
  font-size: 12.5px;
  background: #f9f9ff;
  color: #111c2d;
  border: 1px solid #e2e8f0;
  border-radius: 5px;
  padding: 1px 5px;
}
.gmp-md-body pre {
  margin: 8px 0;
  padding: 10px 12px;
  background: #f9f9ff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
.gmp-md-body pre code {
  background: transparent;
  border: 0;
  padding: 0;
  font-size: 12.5px;
  line-height: 1.5;
  white-space: pre;
}
.gmp-md-body table {
  width: 100%;
  border-collapse: collapse;
  margin: 8px 0;
  font-size: 13px;
  display: block;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
.gmp-md-body th, .gmp-md-body td {
  border: 1px solid #e2e8f0;
  padding: 6px 10px;
  text-align: left;
  vertical-align: top;
}
.gmp-md-body th {
  background: #f9f9ff;
  color: #111c2d;
  font-weight: 600;
}
.gmp-md-body td {
  color: #424656;
}
.gmp-md-body .katex { font-size: 1.04em; color: #111c2d; }
.gmp-md-body .katex-display {
  margin: 8px 0;
  padding: 4px 0;
  overflow-x: auto;
  overflow-y: hidden;
  -webkit-overflow-scrolling: touch;
}
.gmp-md-body.gmp-md-compact .katex-display {
  text-align: left !important;
  margin: 2px 0;
  padding: 1px 0;
}
.gmp-md-body.gmp-md-compact .katex-display > .katex {
  text-align: left !important;
}
.gmp-md-body.gmp-md-compact .katex-display > .katex > .katex-html {
  text-align: left !important;
}
`.trim();

export function isSafeCropImageUrl(src: unknown): src is string {
  return typeof src === 'string' && SAFE_CROP_IMAGE_REGEX.test(src);
}

export function isCurrencyLikeDollarSpan(inner: string): boolean {
  if (!inner || !inner.trimEnd()) {
    return false;
  }
  if (/[\\^_{}=+*<>|()]/.test(inner)) {
    return false;
  }
  if (/^\d[\d,]*(?:\.\d{1,2})?\s*[-–—/,]\s*$/.test(inner)) {
    return true;
  }
  if (/^\d[\d,]*(?:\.\d{1,2})?\s+(?:[\p{L}]{2,}\s+)+$/u.test(inner)) {
    return true;
  }
  return false;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeLatexForKatex(raw: string): string {
  // Repair double-escaped LaTeX commands from JSON/LLM output (e.g. \\frac -> \frac)
  // without touching explicit line breaks (\\ followed by space, newline, or [).
  let normalized = raw.replace(/\\\\([a-zA-Z]+)/g, '\\$1');
  // Escape bare unescaped % signs (e.g. 100% -> 100\%) so KaTeX does not treat them as comments.
  normalized = normalized.replace(/(^|[^\\])%/g, '$1\\%');
  return normalized;
}

function renderSafeKatex(latex: string, displayMode: boolean): string {
  const safeLatex = normalizeLatexForKatex(latex.replace(JAVASCRIPT_URI_REGEX, ''));
  try {
    return katex.renderToString(safeLatex, {
      throwOnError: false,
      strict: false,
      trust: false,
      maxSize: 10,
      maxExpand: 1000,
      displayMode,
    });
  } catch {
    return escapeHtml(safeLatex);
  }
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

export function stripMarkdownImages(input: string): string {
  let out = '';
  let i = 0;

  while (i < input.length) {
    if (input.startsWith('![', i) && !isEscapedAt(input, i)) {
      const closeBracket = input.indexOf(']', i + 2);
      if (closeBracket !== -1) {
        const nextChar = input[closeBracket + 1];
        if (nextChar === '(') {
          const closeParen = findClosingParen(input, closeBracket + 1);
          if (closeParen !== -1) {
            i = closeParen + 1;
            continue;
          }
        } else if (nextChar === '[') {
          const closeRef = input.indexOf(']', closeBracket + 2);
          if (closeRef !== -1) {
            i = closeRef + 1;
            continue;
          }
        }
      }
    }

    out += input[i];
    i += 1;
  }

  return out;
}

function hasInlineDollarMath(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== '$' || isEscapedAt(text, i)) {
      continue;
    }
    if (text[i + 1] === '$' || (i > 0 && text[i - 1] === '$')) {
      continue;
    }
    let j = i + 1;
    while (j < text.length && text[j] !== '\n') {
      if (
        text[j] === '$' &&
        !isEscapedAt(text, j) &&
        text[j + 1] !== '$' &&
        text[j - 1] !== '$'
      ) {
        const inner = text.slice(i + 1, j);
        if (inner.trim().length > 0 && !isCurrencyLikeDollarSpan(inner)) {
          return true;
        }
        break;
      }
      j += 1;
    }
  }
  return false;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) {
    return false;
  }
  if (!trimmed.includes('|')) {
    return false;
  }
  return /^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/.test(trimmed) ||
    /^\|\s*:?-{3,}:?\s*\|$/.test(trimmed);
}

function hasGfmPipeTable(text: string): boolean {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (lines[i].includes('|') && isTableSeparatorLine(lines[i + 1])) {
      return true;
    }
  }
  return false;
}

function hasMarkdownLink(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== '[' || (i > 0 && text[i - 1] === '!')) {
      continue;
    }
    const closeBracket = text.indexOf(']', i + 1);
    if (closeBracket === -1 || closeBracket === i + 1) {
      continue;
    }
    if (text.slice(i + 1, closeBracket).includes('\n')) {
      continue;
    }
    if (text[closeBracket + 1] === '(') {
      const closeParen = findClosingParen(text, closeBracket + 1);
      if (closeParen !== -1 && closeParen > closeBracket + 2) {
        const href = text.slice(closeBracket + 2, closeParen).trim();
        if (href.length > 0 && !href.includes('\n')) {
          return true;
        }
      }
    }
  }
  return false;
}

export function hasRichMarkdownOrMath(markdown: string): boolean {
  if (!markdown) {
    return false;
  }
  const normalized = markdown.replace(/\r\n?/g, '\n');

  if (/\$\$[\s\S]+?\$\$/.test(normalized)) {
    return true;
  }
  if (/\\\[[\s\S]+?\\\]/.test(normalized)) {
    return true;
  }
  if (/\\\([^\n]+?\\\)/.test(normalized)) {
    return true;
  }
  if (hasInlineDollarMath(normalized)) {
    return true;
  }
  if (/^[ \t]{0,3}```/m.test(normalized)) {
    return true;
  }
  if (/`[^`\n]+`/.test(normalized)) {
    return true;
  }
  if (/^[ \t]{0,3}#{1,3}[ \t]+\S/m.test(normalized)) {
    return true;
  }
  if (/^[ \t]{0,3}>[ \t]+\S/m.test(normalized)) {
    return true;
  }
  if (hasGfmPipeTable(normalized)) {
    return true;
  }
  if (hasMarkdownLink(normalized)) {
    return true;
  }

  return false;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|')) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.split('|').map((cell) => cell.trim());
}

export function renderMarkdownMathToHtml(markdown: string): string {
  if (!markdown || !markdown.trim()) {
    return '';
  }

  const normalized = markdown.replace(/\r\n?/g, '\n');

  let tokenKey = 'GMPPH';
  while (normalized.includes(tokenKey)) {
    tokenKey += 'X';
  }

  const blockPlaceholders: string[] = [];
  const inlinePlaceholders: string[] = [];

  const pushBlockPlaceholder = (html: string): string => {
    const id = blockPlaceholders.length;
    blockPlaceholders.push(html);
    return `\uE000${tokenKey}B${id}\uE001`;
  };

  const pushInlinePlaceholder = (html: string): string => {
    const id = inlinePlaceholders.length;
    inlinePlaceholders.push(html);
    return `\uE000${tokenKey}I${id}\uE001`;
  };

  // 1. Extract fenced code blocks before any math/markdown/HTML processing
  const linesAfterFences: string[] = [];
  const rawLines = normalized.split('\n');
  let lineIdx = 0;
  while (lineIdx < rawLines.length) {
    const fenceOpen = rawLines[lineIdx].match(/^[ \t]{0,3}```/);
    if (fenceOpen) {
      const codeLines: string[] = [];
      lineIdx += 1;
      while (lineIdx < rawLines.length && !/^[ \t]{0,3}```\s*$/.test(rawLines[lineIdx])) {
        codeLines.push(rawLines[lineIdx]);
        lineIdx += 1;
      }
      if (lineIdx < rawLines.length) {
        lineIdx += 1; // skip closing fence
      }
      const codeHtml = `<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`;
      linesAfterFences.push(pushBlockPlaceholder(codeHtml));
      continue;
    }
    linesAfterFences.push(rawLines[lineIdx]);
    lineIdx += 1;
  }

  let working = linesAfterFences.join('\n');

  // 2. Extract inline code spans before image stripping & math extraction
  working = working.replace(/`([^`\n]+)`/g, (_match, code: string) =>
    pushInlinePlaceholder(`<code>${escapeHtml(code)}</code>`),
  );

  // 3. Strip ALL raw markdown images ![alt](url) and ![alt][ref]
  working = stripMarkdownImages(working);

  // 4. Extract display math ($$...$$ and \[...\])
  {
    let out = '';
    let i = 0;
    while (i < working.length) {
      if (working[i] === '$' && working[i + 1] === '$' && !isEscapedAt(working, i)) {
        let closing = -1;
        let j = i + 2;
        while (j < working.length - 1) {
          if (working[j] === '$' && working[j + 1] === '$' && !isEscapedAt(working, j)) {
            closing = j;
            break;
          }
          j += 1;
        }
        if (closing !== -1) {
          const trimmed = working.slice(i + 2, closing).trim();
          if (trimmed.length > 0) {
            out += pushInlinePlaceholder(renderSafeKatex(trimmed, true));
            i = closing + 2;
            continue;
          }
        }
      }
      out += working[i];
      i += 1;
    }
    working = out;
  }

  working = working.replace(/\\\[([\s\S]+?)\\\]/g, (_match, latex: string) => {
    const trimmed = latex.trim();
    if (!trimmed) {
      return '';
    }
    return pushInlinePlaceholder(renderSafeKatex(trimmed, true));
  });

  // 5. Extract inline math (\(...\) and $...$ gated by !isCurrencyLikeDollarSpan)
  working = working.replace(/\\\(([^\n]+?)\\\)/g, (_match, latex: string) => {
    const trimmed = latex.trim();
    if (!trimmed) {
      return '';
    }
    return pushInlinePlaceholder(renderSafeKatex(trimmed, false));
  });

  {
    let out = '';
    let i = 0;
    while (i < working.length) {
      if (
        working[i] === '$' &&
        !isEscapedAt(working, i) &&
        working[i + 1] !== '$' &&
        (i === 0 || working[i - 1] !== '$')
      ) {
        let closing = -1;
        let j = i + 1;
        while (j < working.length && working[j] !== '\n') {
          if (
            working[j] === '$' &&
            !isEscapedAt(working, j) &&
            working[j + 1] !== '$' &&
            working[j - 1] !== '$'
          ) {
            closing = j;
            break;
          }
          j += 1;
        }
        if (closing !== -1) {
          const inner = working.slice(i + 1, closing);
          if (inner.trim().length > 0 && !isCurrencyLikeDollarSpan(inner)) {
            out += pushInlinePlaceholder(renderSafeKatex(inner.trim(), false));
            i = closing + 1;
            continue;
          }
        }
      }
      out += working[i];
      i += 1;
    }
    working = out;
  }

  // 6. Zero-trust HTML escaping of ALL remaining untrusted text BEFORE markdown rendering
  const escaped = escapeHtml(working);

  const renderInlineEmphasis = (text: string): string => {
    let html = text;
    // Bold **...** and __...__
    html = html.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, '$1<strong>$2</strong>');
    // Italic *...* and _..._
    html = html.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
    html = html.replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, '$1<em>$2</em>');
    return html;
  };

  const renderInline = (escapedLine: string): string => {
    let out = '';
    let i = 0;
    while (i < escapedLine.length) {
      if (escapedLine[i] === '[') {
        const closeBracket = escapedLine.indexOf(']', i + 1);
        if (closeBracket !== -1 && escapedLine[closeBracket + 1] === '(') {
          const closeParen = findClosingParen(escapedLine, closeBracket + 1);
          if (closeParen !== -1) {
            const label = escapedLine.slice(i + 1, closeBracket);
            let rawHref = escapedLine.slice(closeBracket + 2, closeParen).trim();
            if (rawHref.startsWith('&lt;') && rawHref.endsWith('&gt;')) {
              rawHref = rawHref.slice(4, -4).trim();
            }
            const isSafeHttpLink =
              SAFE_HTTP_URL_REGEX.test(rawHref) &&
              !rawHref.includes('\uE000') &&
              !rawHref.includes('\uE001') &&
              !/[\u0000-\u001F\u007F]/.test(rawHref) &&
              !rawHref.includes('&quot;') &&
              !rawHref.includes('&#39;') &&
              !rawHref.includes('&lt;') &&
              !rawHref.includes('&gt;');

            if (isSafeHttpLink) {
              const linkHtml = `<a href="${rawHref}" target="_blank" rel="noopener noreferrer">${renderInlineEmphasis(label)}</a>`;
              out += pushInlinePlaceholder(linkHtml);
            } else {
              out += renderInlineEmphasis(label);
            }
            i = closeParen + 1;
            continue;
          }
        }
      }
      out += escapedLine[i];
      i += 1;
    }

    return renderInlineEmphasis(out);
  };

  const blockPlaceholderLineRegex = new RegExp(`^\\s*\\uE000${tokenKey}B(\\d+)\\uE001\\s*$`);
  const blockquoteLineRegex = /^[ \t]{0,3}&gt;(?:[ \t]?(.*))?$/;
  const headingLineRegex = /^[ \t]{0,3}(#{1,3})[ \t]+(.+?)\s*#*$/;
  const ulLineRegex = /^[ \t]*[-*+][ \t]+(.+)$/;
  const olLineRegex = /^[ \t]*(\d+)\.[ \t]+(.+)$/;

  const renderBlocks = (lines: string[]): string[] => {
    const blocks: string[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (!line.trim()) {
        i += 1;
        continue;
      }

      const blockMatch = line.match(blockPlaceholderLineRegex);
      if (blockMatch) {
        blocks.push(blockPlaceholders[Number(blockMatch[1])]);
        i += 1;
        continue;
      }

      const headingMatch = line.match(headingLineRegex);
      if (headingMatch) {
        const level = headingMatch[1].length;
        blocks.push(`<h${level}>${renderInline(headingMatch[2].trim())}</h${level}>`);
        i += 1;
        continue;
      }

      if (blockquoteLineRegex.test(line)) {
        const quoteLines: string[] = [];
        while (i < lines.length && blockquoteLineRegex.test(lines[i])) {
          const m = lines[i].match(blockquoteLineRegex);
          quoteLines.push(m?.[1] ?? '');
          i += 1;
        }
        const innerBlocks = renderBlocks(quoteLines);
        blocks.push(`<blockquote>${innerBlocks.join('\n')}</blockquote>`);
        continue;
      }

      if (line.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
        const headers = splitTableRow(line);
        i += 2; // skip header and separator
        const bodyRows: string[][] = [];
        while (
          i < lines.length &&
          lines[i].trim() &&
          lines[i].includes('|') &&
          !blockPlaceholderLineRegex.test(lines[i]) &&
          !headingLineRegex.test(lines[i])
        ) {
          bodyRows.push(splitTableRow(lines[i]));
          i += 1;
        }
        const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
        const tbody =
          bodyRows.length > 0
            ? `<tbody>${bodyRows
                .map(
                  (row) =>
                    `<tr>${headers
                      .map((_, colIdx) => `<td>${renderInline(row[colIdx] ?? '')}</td>`)
                      .join('')}</tr>`,
                )
                .join('')}</tbody>`
            : '<tbody></tbody>';
        blocks.push(`<table>${thead}${tbody}</table>`);
        continue;
      }

      if (ulLineRegex.test(line)) {
        const items: string[] = [];
        while (i < lines.length && ulLineRegex.test(lines[i])) {
          const m = lines[i].match(ulLineRegex);
          items.push(`<li>${renderInline(m?.[1] ?? '')}</li>`);
          i += 1;
        }
        blocks.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      if (olLineRegex.test(line)) {
        const items: string[] = [];
        const firstMatch = line.match(olLineRegex);
        const startNum = firstMatch ? Number(firstMatch[1]) : 1;
        while (i < lines.length && olLineRegex.test(lines[i])) {
          const m = lines[i].match(olLineRegex);
          items.push(`<li>${renderInline(m?.[2] ?? '')}</li>`);
          i += 1;
        }
        const startAttr =
          Number.isFinite(startNum) && startNum > 1 ? ` start="${startNum}"` : '';
        blocks.push(`<ol${startAttr}>${items.join('')}</ol>`);
        continue;
      }

      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !blockPlaceholderLineRegex.test(lines[i]) &&
        !headingLineRegex.test(lines[i]) &&
        !blockquoteLineRegex.test(lines[i]) &&
        !ulLineRegex.test(lines[i]) &&
        !olLineRegex.test(lines[i]) &&
        !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        paraLines.push(renderInline(lines[i]));
        i += 1;
      }
      blocks.push(`<p>${paraLines.join('<br />')}</p>`);
    }

    return blocks;
  };

  let rendered = renderBlocks(escaped.split('\n')).join('\n');

  // 7. Substitute inline placeholders (KaTeX HTML, escaped inline code, allowlisted https links)
  // Run up to 2 passes in case a link label contained an inline code or KaTeX placeholder.
  const inlinePlaceholderRegex = new RegExp(`\\uE000${tokenKey}I(\\d+)\\uE001`, 'g');
  for (let pass = 0; pass < 2; pass += 1) {
    if (!inlinePlaceholderRegex.test(rendered)) {
      break;
    }
    inlinePlaceholderRegex.lastIndex = 0;
    rendered = rendered.replace(inlinePlaceholderRegex, (_match, idStr: string) => {
      return inlinePlaceholders[Number(idStr)] ?? '';
    });
  }

  return rendered;
}

export function buildOfflineKatexDocumentHtml(
  bodyHtml: string,
  nonce: string,
  options?: { compact?: boolean },
): string {
  const safeNonce = nonce.replace(/[^A-Za-z0-9_-]/g, '') || 'gmpnonce';
  const rootClassName = options?.compact ? 'gmp-md-body gmp-md-compact' : 'gmp-md-body';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-${safeNonce}';">
<style>
${KATEX_OFFLINE_CSS}
html, body {
  margin: 0;
  padding: 0;
  background: transparent;
  overflow-x: hidden;
  -webkit-text-size-adjust: 100%;
}
${DAYLIGHT_PAPER_MARKDOWN_CSS}
</style>
</head>
<body>
<div id="gmp-root" class="${rootClassName}">${bodyHtml}</div>
<script nonce="${safeNonce}">
(function () {
  var root = document.getElementById('gmp-root');
  var lastHeight = 0;
  var timer = null;

  function postHeight() {
    if (!root || !window.ReactNativeWebView || !window.ReactNativeWebView.postMessage) return;
    var rect = root.getBoundingClientRect();
    var h = Math.ceil(Math.max(root.scrollHeight, rect ? rect.height : 0));
    if (h > 0 && Math.abs(h - lastHeight) >= 1) {
      lastHeight = h;
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'height', height: h }));
    }
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(postHeight, 32);
  }

  if (typeof ResizeObserver !== 'undefined' && document.body) {
    var ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    if (root) ro.observe(root);
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(schedule);
  }

  var imgs = document.getElementsByTagName('img');
  for (var i = 0; i < imgs.length; i++) {
    imgs[i].addEventListener('load', schedule);
    imgs[i].addEventListener('error', schedule);
  }

  window.addEventListener('load', schedule);
  postHeight();
})();
</script>
</body>
</html>`;
}
