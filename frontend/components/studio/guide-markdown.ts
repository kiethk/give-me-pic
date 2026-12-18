import katex from "katex";

export const SAFE_CROP_IMAGE_REGEX =
    /^\/api\/media\/[0-9a-fA-F-]{36}\/blocks\/[0-9a-fA-F-]{36}\/crop$/;

export const MAX_GUIDE_MARKDOWN_LENGTH = 200_000;

const DANGEROUS_HTML_OR_URI_REGEX =
    /(<\s*(img|script|iframe|object|embed|svg)\b|javascript\s*:)/i;
const PAIRED_DANGEROUS_TAG_REGEX =
    /<\s*(script|svg|iframe|object)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const SINGLE_DANGEROUS_TAG_REGEX =
    /<\s*(img|script|iframe|object|embed|svg)\b[^>]*(?:>|$)/gi;
const REF_MD_IMAGE_REGEX = /!\[[^\]]*\]\[[^\]]*\]/g;
const JAVASCRIPT_URI_REGEX = /javascript\s*:/gi;

export interface OutlineHeading {
    id: string;
    level: 1 | 2 | 3;
    text: string;
    pos: number;
}

export function isSafeCropImageUrl(src: unknown): src is string {
    return typeof src === "string" && SAFE_CROP_IMAGE_REGEX.test(src);
}

export function isDangerousGuideText(text: string): boolean {
    return DANGEROUS_HTML_OR_URI_REGEX.test(text);
}

function stripDangerousHtmlAndUri(input: string): string {
    let current = input;
    let prev = "";
    while (current !== prev) {
        prev = current;
        current = current
            .replace(PAIRED_DANGEROUS_TAG_REGEX, "")
            .replace(SINGLE_DANGEROUS_TAG_REGEX, "")
            .replace(JAVASCRIPT_URI_REGEX, "");
    }
    return current;
}

function findClosingParen(text: string, openParenIdx: number): number {
    let depth = 1;
    let j = openParenIdx + 1;
    while (j < text.length && depth > 0) {
        const ch = text[j];
        if (ch === "\\") {
            j += 2;
            continue;
        }
        if (ch === "(") {
            depth += 1;
        } else if (ch === ")") {
            depth -= 1;
            if (depth === 0) {
                return j;
            }
        }
        j += 1;
    }
    return -1;
}

function stripUnsafeMarkdownImagesAndJsLinks(input: string): string {
    let out = "";
    let i = 0;

    while (i < input.length) {
        if (input.startsWith("![", i)) {
            const closeBracket = input.indexOf("]", i + 2);
            if (closeBracket !== -1) {
                const nextChar = input[closeBracket + 1];
                if (nextChar === "[") {
                    const closeRef = input.indexOf("]", closeBracket + 2);
                    if (closeRef !== -1) {
                        i = closeRef + 1;
                        continue;
                    }
                } else if (nextChar === "(") {
                    const closeParen = findClosingParen(input, closeBracket + 1);
                    if (closeParen !== -1) {
                        const alt = input.slice(i + 2, closeBracket);
                        const rawTarget = input.slice(closeBracket + 2, closeParen).trim();
                        const wsIdx = rawTarget.search(/\s/);
                        const urlPart = wsIdx > 0 ? rawTarget.slice(0, wsIdx).trim() : rawTarget;

                        if (isSafeCropImageUrl(urlPart)) {
                            const titlePart = wsIdx > 0 ? rawTarget.slice(wsIdx) : "";
                            if (titlePart && isDangerousGuideText(titlePart)) {
                                out += `![${alt}](${urlPart})`;
                            } else {
                                out += input.slice(i, closeParen + 1);
                            }
                        }
                        i = closeParen + 1;
                        continue;
                    }
                }
            }
        }

        if (input[i] === "[") {
            const closeBracket = input.indexOf("]", i + 1);
            if (closeBracket !== -1 && input[closeBracket + 1] === "(") {
                const closeParen = findClosingParen(input, closeBracket + 1);
                if (closeParen !== -1) {
                    const label = input.slice(i + 1, closeBracket);
                    const rawHref = input.slice(closeBracket + 2, closeParen).trim();
                    const unwrappedHref = rawHref.replace(/^<|>$/g, "").trim();
                    if (/^javascript\s*:/i.test(unwrappedHref)) {
                        out += label;
                        i = closeParen + 1;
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

export function sanitizeGuideMarkdown(markdown: string): string {
    if (!markdown) return "";
    let cleaned = stripUnsafeMarkdownImagesAndJsLinks(markdown);
    cleaned = stripDangerousHtmlAndUri(cleaned);
    cleaned = cleaned.replace(REF_MD_IMAGE_REGEX, "");
    cleaned = stripDangerousHtmlAndUri(cleaned);
    return cleaned.replace(/\n{3,}/g, "\n\n").trim();
}

export function sanitizeGuideTitle(title: string): string {
    if (!title) return "";
    return stripDangerousHtmlAndUri(title).trim().slice(0, 255).trim();
}

export function isCurrencyLikeDollarSpan(inner: string): boolean {
    if (!inner || !inner.trimEnd()) return false;
    if (/[\\^_{}=+*<>|()]/.test(inner)) {
        return false;
    }
    if (/^\d[\d,]*(?:\.\d{1,2})?\s*[-–—/]\s*$/.test(inner)) {
        return true;
    }
    if (/^\d[\d,]*(?:\.\d{1,2})?\s+(?:[a-zA-Z]{2,}\s+)+$/.test(inner)) {
        return true;
    }
    return false;
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function renderSafeKatex(latex: string, displayMode: boolean): string {
    const safeLatex = latex.replace(JAVASCRIPT_URI_REGEX, "");
    try {
        return katex.renderToString(safeLatex, {
            throwOnError: false,
            trust: false,
            maxSize: 10,
            maxExpand: 1000,
            displayMode,
        });
    } catch {
        return escapeHtml(safeLatex);
    }
}

export function slugifyHeading(text: string, index: number): string {
    const normalized = text
        .replace(/[đĐ]/g, "d")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return normalized ? `${normalized}-${index}` : `section-${index}`;
}
