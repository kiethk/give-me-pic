import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { KATEX_OFFLINE_CSS } from '../src/lib/katex-offline-assets.ts';
import {
  SAFE_CROP_IMAGE_REGEX,
  buildOfflineKatexDocumentHtml,
  hasRichMarkdownOrMath,
  isCurrencyLikeDollarSpan,
  isSafeCropImageUrl,
  renderMarkdownMathToHtml,
  stripMarkdownImages,
} from '../src/lib/markdown-math.ts';

const VALID_CROP =
  '/api/media/11111111-1111-1111-1111-111111111111/blocks/22222222-2222-2222-2222-222222222222/crop';

describe('KATEX_OFFLINE_CSS', () => {
  it('embeds core woff2 fonts as data URIs with zero external or legacy font references', () => {
    assert.ok(KATEX_OFFLINE_CSS.includes('data:font/woff2;base64,'));
    assert.ok(KATEX_OFFLINE_CSS.includes('KaTeX_Main-Italic'));
    assert.ok(KATEX_OFFLINE_CSS.includes('KaTeX_Size4'));
    assert.equal(KATEX_OFFLINE_CSS.includes('url(fonts/'), false);
    assert.equal(KATEX_OFFLINE_CSS.includes('format("woff")'), false);
    assert.equal(KATEX_OFFLINE_CSS.includes('format("truetype")'), false);
    assert.equal(KATEX_OFFLINE_CSS.includes('cdn.jsdelivr.net'), false);
  });
});

describe('isSafeCropImageUrl & isCurrencyLikeDollarSpan', () => {
  it('accepts only strict internal /crop UUID URLs', () => {
    assert.equal(SAFE_CROP_IMAGE_REGEX.test(VALID_CROP), true);
    assert.equal(isSafeCropImageUrl(VALID_CROP), true);
    assert.equal(isSafeCropImageUrl(`${VALID_CROP}?x=1`), false);
    assert.equal(isSafeCropImageUrl('https://evil.example/img.png'), false);
    assert.equal(isSafeCropImageUrl('/api/media/bad/blocks/123/crop'), false);
    assert.equal(isSafeCropImageUrl('javascript:alert(1)'), false);
    assert.equal(isSafeCropImageUrl(null), false);
    assert.equal(isSafeCropImageUrl(123), false);
  });

  it('distinguishes currency dollar spans from math spans', () => {
    assert.equal(isCurrencyLikeDollarSpan('100 - '), true);
    assert.equal(isCurrencyLikeDollarSpan('50 / '), true);
    assert.equal(isCurrencyLikeDollarSpan('50 to '), true);
    assert.equal(isCurrencyLikeDollarSpan('x^2'), false);
    assert.equal(isCurrencyLikeDollarSpan("p' = \\frac{m}{c+v}"), false);
  });
});

describe('hasRichMarkdownOrMath', () => {
  it('returns false for plain prose and currency ranges', () => {
    assert.equal(hasRichMarkdownOrMath(''), false);
    assert.equal(hasRichMarkdownOrMath('Xin chào, đây là ghi chú bài học hôm nay.'), false);
    assert.equal(hasRichMarkdownOrMath('The textbook costs $100 - $200 depending on edition.'), false);
    assert.equal(hasRichMarkdownOrMath('Budget is $50 to $80 per month.'), false);
    assert.equal(hasRichMarkdownOrMath('Simple bullet:\n- First item\n- Second item'), false);
  });

  it('returns true for math delimiters, tables, code, headings, blockquotes, and links', () => {
    assert.equal(hasRichMarkdownOrMath('Solve $x^2$ now'), true);
    assert.equal(hasRichMarkdownOrMath('$$x^2 + y^2 = r^2$$'), true);
    assert.equal(hasRichMarkdownOrMath('Inline \\(a+b\\) formula'), true);
    assert.equal(hasRichMarkdownOrMath('Display \\[c+d\\] formula'), true);
    assert.equal(hasRichMarkdownOrMath('| Col A | Col B |\n| --- | --- |\n| 1 | 2 |'), true);
    assert.equal(hasRichMarkdownOrMath('```ts\nconst x = 1;\n```'), true);
    assert.equal(hasRichMarkdownOrMath('# Main Heading'), true);
    assert.equal(hasRichMarkdownOrMath('## Sub Heading'), true);
    assert.equal(hasRichMarkdownOrMath('### Section'), true);
    assert.equal(hasRichMarkdownOrMath('Run `npm test` locally'), true);
    assert.equal(hasRichMarkdownOrMath('> Quoted insight from slide 2'), true);
    assert.equal(hasRichMarkdownOrMath('See [reference](https://example.com/docs)'), true);
  });
});

describe('renderMarkdownMathToHtml — zero-trust XSS sanitization', () => {
  it('escapes raw HTML tags, event handlers, dangerous href protocols, and strips all markdown images', () => {
    const hostile = [
      '<script>alert(1)</script>',
      '<details open ontoggle="alert(1)"><summary>x</summary></details>',
      '<input autofocus onfocus="alert(1)">',
      '<video><source onerror="alert(1)"></video>',
      '<style>body { display: none; }</style>',
      '<img src="x" onerror="alert(1)" />',
      '[js link](javascript:alert(1))',
      '[upper js](  JaVaScRiPt:alert(2))',
      '[data link](data:text/html,<script>alert(3)</script>)',
      `![Crop diagram](${VALID_CROP})`,
      '![External tracker](https://evil.example/pixel.png)',
      '![Ref image][ref-id]',
      'Math untrusted: $\\href{javascript:alert(1)}{click}$',
    ].join('\n\n');

    const html = renderMarkdownMathToHtml(hostile);

    assert.doesNotMatch(
      html,
      /<(?:script|details|input|video|source|style|img|iframe|object|embed|svg)\b/i,
    );
    assert.doesNotMatch(html, /<[^>]*\son[a-z]+\s*=/i);
    assert.doesNotMatch(html, /href\s*=\s*["']?\s*(?:javascript|data|vbscript):/i);
    assert.doesNotMatch(html, /<img\b/i);
    assert.equal(html.includes(VALID_CROP), false);
    assert.equal(html.includes('evil.example/pixel.png'), false);
    // Label text from rejected links stays safe plain text
    assert.ok(html.includes('js link'));
    assert.ok(html.includes('data link'));
  });

  it('rejects href breakout via inline math/code placeholders or control characters', () => {
    const mathHrefHtml = renderMarkdownMathToHtml('[x](https://example.com/$a$)');
    const codeHrefHtml = renderMarkdownMathToHtml('[x](https://example.com/`code`)');
    const ctrlHrefHtml = renderMarkdownMathToHtml('[x](https://example.com/\u0007bad)');

    assert.doesNotMatch(mathHrefHtml, /<a\b/i);
    assert.doesNotMatch(codeHrefHtml, /<a\b/i);
    assert.doesNotMatch(ctrlHrefHtml, /<a\b/i);
    assert.equal(mathHrefHtml.includes('href="'), false);
    assert.equal(codeHrefHtml.includes('href="'), false);
    assert.equal(ctrlHrefHtml.includes('href="'), false);
    assert.ok(mathHrefHtml.includes('x'));
    assert.ok(codeHrefHtml.includes('x'));
  });

  it('stripMarkdownImages removes inline and reference markdown images for plain-text fast path', () => {
    const cleaned = stripMarkdownImages(
      `Before ![Diagram](${VALID_CROP}) middle ![Evil](https://evil.example/a(1).png) and ![Ref][r1] after`,
    );
    assert.equal(cleaned, 'Before  middle  and  after');
  });
});

describe('renderMarkdownMathToHtml — KaTeX & GFM fidelity', () => {
  it('renders inline/display KaTeX math while keeping currency spans as plain text', () => {
    const md = [
      "Rate of surplus value: $p' = \\frac{m}{c+v} \\cdot 100\\%$",
      '',
      '$$x^2+y^2=r^2$$',
      '',
      'Energy equivalence: \\(E=mc^2\\)',
      '',
      '\\[\\int_0^1 x\\,dx\\]',
      '',
      'Tuition fee is $100 - $200 per term.',
    ].join('\n');

    const html = renderMarkdownMathToHtml(md);

    const katexMatches = html.match(/katex-html/g) ?? [];
    assert.equal(katexMatches.length, 4);
    assert.ok(html.includes('katex-display'));
    assert.ok(html.includes('$100 - $200'));
  });

  it('renders headings, tables, lists, blockquotes, bold, italic, code blocks, and safe https links', () => {
    const md = [
      '# Title',
      '## Subtitle',
      '### Section',
      '',
      'A paragraph with **bold**, *italic*, `const a = 1 < 2`, and [OpenAI](https://example.com/a?x=1&y=2).',
      '',
      '> Key takeaway from lecture',
      '',
      '- Alpha',
      '- Beta',
      '',
      '1. Step one',
      '2. Step two',
      '',
      '| Term | Meaning |',
      '| --- | --- |',
      '| $c$ | Constant capital |',
      '| $v$ | Variable capital |',
      '',
      '```ts',
      'const html = "<script>nope</script>";',
      '```',
    ].join('\n');

    const html = renderMarkdownMathToHtml(md);

    assert.ok(html.includes('<h1>Title</h1>'));
    assert.ok(html.includes('<h2>Subtitle</h2>'));
    assert.ok(html.includes('<h3>Section</h3>'));
    assert.ok(html.includes('<strong>bold</strong>'));
    assert.ok(html.includes('<em>italic</em>'));
    assert.ok(html.includes('<code>const a = 1 &lt; 2</code>'));
    assert.ok(
      html.includes(
        '<a href="https://example.com/a?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">OpenAI</a>',
      ),
    );
    assert.ok(html.includes('<blockquote>'));
    assert.ok(html.includes('<ul>'));
    assert.ok(html.includes('<li>Alpha</li>'));
    assert.ok(html.includes('<ol>'));
    assert.ok(html.includes('<li>Step one</li>'));
    assert.ok(html.includes('<table>'));
    assert.ok(html.includes('<thead>'));
    assert.ok(html.includes('<th>Term</th>'));
    assert.ok(html.includes('<tbody>'));
    assert.ok(html.includes('<td>Constant capital</td>'));
    assert.ok(html.includes('<pre><code>const html = &quot;&lt;script&gt;nope&lt;/script&gt;&quot;;</code></pre>'));
    assert.doesNotMatch(html, /<script>/i);
  });

  it('preserves ordered-list numbering when separated by nested bullet items', () => {
    const md = [
      '1. First formula:',
      '- $a = b + c$',
      '2. Second formula:',
      '- $p = c + v + m$',
      '3. Third formula:',
    ].join('\n');
    const html = renderMarkdownMathToHtml(md);
    assert.ok(html.includes('<ol><li>First formula:</li></ol>'));
    assert.ok(html.includes('<ol start="2"><li>Second formula:</li></ol>'));
    assert.ok(html.includes('<ol start="3"><li>Third formula:</li></ol>'));
  });

  it('repairs double-escaped LaTeX commands and bare percent signs from LLM output', () => {
    const html = renderMarkdownMathToHtml("$$p' = \\\\frac{m}{c+v} \\\\cdot 100%$$");
    assert.ok(html.includes('katex-display'));
    assert.ok(html.includes('100%'));
    assert.doesNotMatch(html, />\s*fracm/i);
  });
});

describe('buildOfflineKatexDocumentHtml', () => {
  it('embeds exact strict CSP meta with nonce, offline CSS, and zero external CDN links', () => {
    const nonce = 'testnonce123abc';
    const plainDoc = buildOfflineKatexDocumentHtml('<p>Hello</p>', nonce);
    assert.equal(plainDoc.includes('http://'), false);
    assert.equal(plainDoc.includes('https://'), false);

    const bodyHtml = renderMarkdownMathToHtml('Formula: $x^2 + 1$');
    const doc = buildOfflineKatexDocumentHtml(bodyHtml, nonce);

    assert.ok(
      doc.includes(
        `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-${nonce}';">`,
      ),
    );
    assert.ok(doc.includes(`<script nonce="${nonce}">`));
    assert.ok(doc.includes('ResizeObserver'));
    assert.ok(doc.includes('ReactNativeWebView'));
    assert.ok(doc.includes('data:font/woff2;base64,'));
    assert.equal(doc.includes('cdn.jsdelivr.net'), false);
    assert.doesNotMatch(doc, /<(?:script|link|img)\b[^>]*https?:\/\//i);
    assert.doesNotMatch(doc, /url\(\s*['"]?https?:\/\//i);

    const compactDoc = buildOfflineKatexDocumentHtml('<p>Compact</p>', nonce, { compact: true });
    assert.ok(compactDoc.includes('<div id="gmp-root" class="gmp-md-body gmp-md-compact">'));
  });
});
