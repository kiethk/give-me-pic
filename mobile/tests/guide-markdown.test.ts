import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_GUIDE_CROP_BYTES,
  MAX_GUIDE_INLINE_CROPS,
  MAX_GUIDE_MARKDOWN_LENGTH,
  buildGuidePrintHtml,
  buildGuideWebViewHtml,
  extractGuideOutlineHeadings,
  extractSafeCropPaths,
  renderGuideHtmlWithCrops,
  sanitizeGuideMarkdown,
  sanitizeGuideTitle,
  slugifyHeading,
  validateGuideDraft,
} from '../src/lib/guide-markdown.ts';

const cropPath = (n: number): string => {
  const seg = String(n).padStart(12, '0');
  return `/api/media/11111111-1111-1111-1111-${seg}/blocks/22222222-2222-2222-2222-${seg}/crop`;
};

const VALID_CROP_1 = cropPath(1);
const VALID_CROP_2 = cropPath(2);
const SAMPLE_PNG_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('guide-markdown constants', () => {
  it('exports strict guide limits', () => {
    assert.equal(MAX_GUIDE_MARKDOWN_LENGTH, 200_000);
    assert.equal(MAX_GUIDE_INLINE_CROPS, 10);
    assert.equal(MAX_GUIDE_CROP_BYTES, 1_572_864);
  });
});

describe('sanitizeGuideTitle & sanitizeGuideMarkdown', () => {
  it('trims, strips dangerous markup, and caps title at 255 chars', () => {
    const clean = sanitizeGuideTitle('  Linear <script>alert(1)</script>Algebra <img src=x onerror=1>  ');
    assert.doesNotMatch(clean, /<\s*(script|img|svg|iframe|object|embed)\b/i);
    assert.ok(clean.includes('Linear'));
    assert.ok(clean.includes('Algebra'));

    const tooLong = sanitizeGuideTitle('A'.repeat(300));
    assert.equal(tooLong.length, 255);
  });

  it('keeps valid internal crop images (with optional title) and strips unsafe markup/images/links', () => {
    const raw = [
      'Intro paragraph.',
      `![Fig 1](${VALID_CROP_1})`,
      `![Fig 2](${VALID_CROP_2} "Figure 2 caption")`,
      '![Evil](https://evil.com/a.png)',
      '![Ref image][ref-1]',
      '<script>alert(1)</script>',
      '<svg onload="alert(1)"><circle /></svg>',
      '<img src="https://evil.com/p.png" onerror="alert(1)" />',
      '[Click me](javascript:alert(1))',
      '```md',
      `![Code example](${VALID_CROP_1})`,
      '```',
    ].join('\n\n');

    const sanitized = sanitizeGuideMarkdown(raw);
    assert.ok(sanitized.includes(`![Fig 1](${VALID_CROP_1})`));
    assert.ok(sanitized.includes(`![Fig 2](${VALID_CROP_2} "Figure 2 caption")`));
    assert.equal(sanitized.includes('evil.com'), false);
    assert.equal(sanitized.includes('![Ref image][ref-1]'), false);
    assert.doesNotMatch(sanitized, /<\s*(script|svg|img|iframe|object|embed)\b/i);
    assert.doesNotMatch(sanitized, /javascript\s*:/i);
    assert.ok(sanitized.includes('Click me'));
    assert.ok(sanitized.includes(`![Code example](${VALID_CROP_1})`));
  });
});

describe('validateGuideDraft', () => {
  it('accepts valid title and markdown with internal crop URLs and optional title suffix', () => {
    const result = validateGuideDraft(
      '  Calculus Notes  ',
      `# Derivatives\n\n![Slope](${VALID_CROP_1} "Figure 1")\n\n$$f'(x) = 2x$$`,
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.title, 'Calculus Notes');
      assert.ok(result.contentMarkdown.includes(VALID_CROP_1));
    }
  });

  it('rejects blank title, title > 255, and dangerous markup in title', () => {
    assert.equal(validateGuideDraft('   ', 'Body').ok, false);
    assert.equal(validateGuideDraft('X'.repeat(256), 'Body').ok, false);
    assert.equal(validateGuideDraft('Bad <script>x</script>', 'Body').ok, false);
    assert.equal(validateGuideDraft('Bad javascript:alert(1)', 'Body').ok, false);
    assert.equal(validateGuideDraft('Bad <svg>', 'Body').ok, false);
  });

  it('rejects markdown > 200,000 chars, dangerous HTML/URI, reference images, and external images', () => {
    assert.equal(validateGuideDraft('Valid', 'a'.repeat(MAX_GUIDE_MARKDOWN_LENGTH + 1)).ok, false);
    assert.equal(validateGuideDraft('Valid', '<script>alert(1)</script>').ok, false);
    assert.equal(validateGuideDraft('Valid', '<img src="x" />').ok, false);
    assert.equal(validateGuideDraft('Valid', '<svg></svg>').ok, false);
    assert.equal(validateGuideDraft('Valid', '[x](javascript:alert(1))').ok, false);
    assert.equal(validateGuideDraft('Valid', '![a][b]').ok, false);
    assert.equal(validateGuideDraft('Valid', '![x](https://evil.com/a.png)').ok, false);
    assert.equal(validateGuideDraft('Valid', `![x](${VALID_CROP_1}?foo=bar)`).ok, false);
  });
});

describe('slugifyHeading & extractGuideOutlineHeadings', () => {
  it('generates Vietnamese-safe slugs including đ/Đ -> d', () => {
    assert.equal(slugifyHeading('Định lý đạo hàm bậc 2', 0), 'dinh-ly-dao-ham-bac-2-0');
    assert.equal(slugifyHeading('độ lệch chuẩn', 1), 'do-lech-chuan-1');
    assert.equal(slugifyHeading('!!!', 2), 'section-2');
  });

  it('ignores headings inside fenced code blocks and blockquote lines', () => {
    const md = [
      '# Overview',
      '```markdown',
      '# Not a heading inside code',
      '## Also ignored',
      '```',
      '> ## Quoted heading ignored',
      '> > ### Deeply quoted ignored',
      '## Core Formula',
      '### Edge Case',
    ].join('\n');

    const headings = extractGuideOutlineHeadings(md);
    assert.deepEqual(
      headings.map((h) => ({ level: h.level, text: h.text })),
      [
        { level: 1, text: 'Overview' },
        { level: 2, text: 'Core Formula' },
        { level: 3, text: 'Edge Case' },
      ],
    );
    assert.equal(new Set(headings.map((h) => h.id)).size, 3);
  });
});

describe('extractSafeCropPaths', () => {
  it('ignores code blocks and inline code, strips optional titles, deduplicates, and caps at 10', () => {
    const paths = Array.from({ length: 12 }, (_, i) => cropPath(i + 1));
    const md = [
      '```md',
      `![Inside fence](${cropPath(99)})`,
      '```',
      `Inline example: \`![Inline](${cropPath(98)})\``,
      `![First](${paths[0]} "Fig 1")`,
      `![Duplicate](${paths[0]})`,
      `![External](https://evil.com/tracker.png)`,
      ...paths.slice(1).map((p, idx) => `![P${idx + 2}](${p})`),
    ].join('\n\n');

    const extracted = extractSafeCropPaths(md);
    assert.equal(extracted.length, MAX_GUIDE_INLINE_CROPS);
    assert.deepEqual(extracted, paths.slice(0, 10));
    assert.equal(extracted.includes(cropPath(99)), false);
    assert.equal(extracted.includes(cropPath(98)), false);
  });
});

describe('renderGuideHtmlWithCrops', () => {
  it('unwraps standalone crop figures, preserves code examples, resists __bold__ mangling, and injects only allowlisted base64 data URIs', () => {
    const md = [
      `__Leading bold__ and ![Fig 1](${VALID_CROP_1} "Fig 1")`,
      '',
      `![Fig 1](${VALID_CROP_1})`,
      '',
      `![Skipped missing](${VALID_CROP_2})`,
      '',
      '![Evil](https://evil.com/pixel.png)',
      '',
      '```md',
      `![Literal fence](${VALID_CROP_1})`,
      '```',
      '',
      `Inline: \`![Literal inline](${VALID_CROP_1})\``,
    ].join('\n');

    const html = renderGuideHtmlWithCrops(md, {
      [VALID_CROP_1]: SAMPLE_PNG_DATA_URI,
      [VALID_CROP_2]: 'https://evil.com/not-data-uri.png',
    });

    assert.ok(html.includes('<strong>Leading bold</strong>'));
    assert.ok(html.includes(`<figure class="gmp-crop-figure"><img src="${SAMPLE_PNG_DATA_URI}" alt="Fig 1" /></figure>`));
    assert.equal(html.includes('<p><figure'), false);
    assert.equal(html.includes('evil.com'), false);
    assert.equal(html.includes('not-data-uri.png'), false);
    assert.ok(html.includes(`<pre><code>![Literal fence](${VALID_CROP_1})</code></pre>`));
    assert.ok(html.includes(`<code>![Literal inline](${VALID_CROP_1})</code>`));
    assert.doesNotMatch(html, /<img\b[^>]*src="https?:/i);
    assert.doesNotMatch(html, /\uE000|\uE001/);
  });

  it('injects heading IDs only on top-level h1-h3 matching extractGuideOutlineHeadings 1:1 even with quoted headings', () => {
    const md = [
      '# Top Heading',
      '',
      '> ## Quoted heading inside blockquote',
      '',
      '## Second Top Heading',
      '',
      '### Third Top Heading',
    ].join('\n');

    const outline = extractGuideOutlineHeadings(md);
    const html = renderGuideHtmlWithCrops(md, {});

    assert.equal(outline.length, 3);
    assert.ok(html.includes(`<h1 id="${outline[0].id}">Top Heading</h1>`));
    assert.ok(html.includes('<h2>Quoted heading inside blockquote</h2>'));
    const bqMatch = html.match(/<blockquote>([\s\S]*?)<\/blockquote>/);
    assert.ok(bqMatch);
    assert.doesNotMatch(bqMatch[1], /<h[123]\s+id=/);
    assert.ok(html.includes(`<h2 id="${outline[1].id}">Second Top Heading</h2>`));
    assert.ok(html.includes(`<h3 id="${outline[2].id}">Third Top Heading</h3>`));
  });
});

describe('buildGuideWebViewHtml & buildGuidePrintHtml', () => {
  it('embeds escaped title, metadata, strict CSP, nonce, offline KaTeX CSS, and scroll helper without CDN URLs', () => {
    const nonce = 'nonce_abc_123';
    const doc = buildGuideWebViewHtml(
      'Physics <script>x</script>',
      '2 sources, Updated today',
      `# Kinematics\n\n$v = v_0 + at$\n\n![Graph](${VALID_CROP_1})`,
      { [VALID_CROP_1]: SAMPLE_PNG_DATA_URI },
      nonce,
    );

    assert.ok(
      doc.includes(
        `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-${nonce}';">`,
      ),
    );
    assert.ok(doc.includes(`<script nonce="${nonce}">`));
    assert.ok(doc.includes('window.__gmpScrollToHeading'));
    assert.ok(doc.includes('data:font/woff2;base64,'));
    assert.ok(doc.includes('Physics &lt;script&gt;x&lt;/script&gt;'));
    assert.ok(doc.includes('2 sources, Updated today'));
    assert.ok(doc.includes(SAMPLE_PNG_DATA_URI));
    assert.doesNotMatch(doc, /<(?:script|link|img)\b[^>]*https?:\/\//i);
    assert.equal(doc.includes('cdn.jsdelivr.net'), false);
  });

  it('builds print HTML with @page CSS, offline KaTeX CSS, escaped title, and zero script tags', () => {
    const doc = buildGuidePrintHtml(
      'Notes <b>1</b>',
      `# Section\n\n$$E = mc^2$$\n\n![Plot](${VALID_CROP_1})`,
      { [VALID_CROP_1]: SAMPLE_PNG_DATA_URI },
    );

    assert.ok(doc.includes('@page'));
    assert.ok(doc.includes('data:font/woff2;base64,'));
    assert.ok(doc.includes('Notes &lt;b&gt;1&lt;/b&gt;'));
    assert.ok(doc.includes(SAMPLE_PNG_DATA_URI));
    assert.doesNotMatch(doc, /<script\b/i);
    assert.equal(doc.includes('cdn.jsdelivr.net'), false);
  });
});
