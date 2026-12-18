import test from "node:test";
import assert from "node:assert/strict";
import {
    isCurrencyLikeDollarSpan,
    isDangerousGuideText,
    isSafeCropImageUrl,
    renderSafeKatex,
    sanitizeGuideMarkdown,
    slugifyHeading,
} from "./guide-markdown.ts";

const VALID_CROP =
    "/api/media/11111111-1111-1111-1111-111111111111/blocks/22222222-2222-2222-2222-222222222222/crop";

test("isSafeCropImageUrl accepts only strict internal /crop URLs", () => {
    assert.equal(isSafeCropImageUrl(VALID_CROP), true);
    assert.equal(isSafeCropImageUrl("https://evil.example/img.png"), false);
    assert.equal(isSafeCropImageUrl("/api/media/bad/blocks/123/crop"), false);
    assert.equal(isSafeCropImageUrl(`${VALID_CROP}?x=1`), false);
    assert.equal(isSafeCropImageUrl("javascript:alert(1)"), false);
});

test("sanitizeGuideMarkdown matches StudioService.java validation while keeping crop images & KaTeX", () => {
    const input = [
        "## Product Rule",
        "",
        "Formula: $(fg)' = f'g + fg'$ and block:",
        "",
        "$$",
        "(f \\circ g)'(x) = f'(g(x)) \\cdot g'(x)",
        "$$",
        "",
        `![Diagram](${VALID_CROP} "Figure 1")`,
        "![Tracker](https://evil.example/track(1).png)",
        "![RefImg][ref1]",
        '<img src="https://evil.example/x.png" />',
        "<script>alert(1)</script><svg onload=alert(1)></svg>",
        "[click](javascript:alert(1))",
    ].join("\n");

    const output = sanitizeGuideMarkdown(input);
    assert.match(output, new RegExp(VALID_CROP.replace(/\//g, "\\/")));
    assert.match(output, /\$\(fg\)' = f'g \+ fg'\$/);
    assert.match(output, /\(f \\circ g\)'\(x\)/);
    assert.doesNotMatch(output, /evil\.example/);
    assert.doesNotMatch(output, /\[ref1\]/);
    assert.doesNotMatch(output, /<img|<script|<svg|javascript:/i);
    assert.equal(isDangerousGuideText(output), false);
});

test("isCurrencyLikeDollarSpan rejects currency pairs while allowing real math", () => {
    assert.equal(isCurrencyLikeDollarSpan("50-"), true);
    assert.equal(isCurrencyLikeDollarSpan("50 / "), true);
    assert.equal(isCurrencyLikeDollarSpan("x^2 + 1"), false);
    assert.equal(isCurrencyLikeDollarSpan("2n"), false);
});

test("renderSafeKatex renders valid math, degrades malformed LaTeX, and blocks unsafe commands", () => {
    const ok = renderSafeKatex("f'(x) = 2x", false);
    assert.match(ok, /katex/);
    const malformed = renderSafeKatex("\\invalidcommand{", false);
    assert.equal(typeof malformed, "string");
    assert.ok(malformed.length > 0);
    const untrusted = renderSafeKatex("\\href{javascript:alert(1)}{click}", false);
    assert.doesNotMatch(untrusted, /javascript:/i);
});

test("slugifyHeading handles Vietnamese diacritics and blank fallback", () => {
    assert.equal(slugifyHeading("Đạo hàm & Tích phân", 0), "dao-ham-tich-phan-0");
    assert.equal(slugifyHeading("   ", 2), "section-2");
});
