import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createUtf8CarryDecoder } from '../src/lib/utf8-stream-decoder.ts';
import { createSseEventParser } from '../src/lib/sse-parser.ts';

describe('createUtf8CarryDecoder', () => {
  it('decodes 1-byte-at-a-time Vietnamese, math symbols, and 4-byte emoji without replacement chars', () => {
    const sample = 'Kinh tế chính trị Mác – Lênin: ∫ f(x)dx ≥ ∞ 📐';
    const bytes = new TextEncoder().encode(sample);
    const decoder = createUtf8CarryDecoder();

    let result = '';
    for (let i = 0; i < bytes.length; i += 1) {
      result += decoder.decode(bytes.subarray(i, i + 1));
    }
    result += decoder.flush();

    assert.equal(result, sample);
    assert.equal(result.includes('\uFFFD'), false);
  });

  it('handles multi-byte boundaries split across arbitrary chunk sizes', () => {
    const sample = 'Giải tích: ∑_{n=1}^{∞} 1/n² = π²/6 — Đáp án đúng 🎓';
    const bytes = new TextEncoder().encode(sample);

    for (const step of [2, 3, 5, 7]) {
      const decoder = createUtf8CarryDecoder();
      let result = '';
      for (let offset = 0; offset < bytes.length; offset += step) {
        result += decoder.decode(bytes.subarray(offset, offset + step));
      }
      result += decoder.flush();
      assert.equal(result, sample);
      assert.equal(result.includes('\uFFFD'), false);
    }
  });

  it('flushes an incomplete trailing multi-byte sequence on EOF', () => {
    const decoder = createUtf8CarryDecoder();
    // First 2 bytes of 3-byte '∫' (0xE2, 0x88, 0xAB)
    const partial = new Uint8Array([0x41, 0xe2, 0x88]);
    assert.equal(decoder.decode(partial), 'A');
    const flushed = decoder.flush();
    assert.ok(flushed.includes('\uFFFD'));
    assert.equal(decoder.flush(), '');
  });
});

describe('createSseEventParser', () => {
  it('parses Spring no-space event:metadata and data:{...} frames', () => {
    const events: Array<{ name: string; data: string }> = [];
    const parser = createSseEventParser((name, data) => {
      events.push({ name, data });
    });

    parser.feed('event:metadata\ndata:{"sessionId":"s1","messageId":"m1","citations":[]}\n\n');
    parser.flush();

    assert.deepEqual(events, [
      {
        name: 'metadata',
        data: '{"sessionId":"s1","messageId":"m1","citations":[]}',
      },
    ]);
  });

  it('handles CRLF and LF line endings, including CRLF split across feed calls', () => {
    const events: Array<{ name: string; data: string }> = [];
    const parser = createSseEventParser((name, data) => {
      events.push({ name, data });
    });

    parser.feed('event: delta\r');
    parser.feed('\ndata: {"text":"hi"}\r\n\r\n');
    parser.feed('event: done\ndata: {"fullContent":"hi"}\n\n');
    parser.flush();

    assert.deepEqual(events, [
      { name: 'delta', data: '{"text":"hi"}' },
      { name: 'done', data: '{"fullContent":"hi"}' },
    ]);
  });

  it('strips at most one leading space after data: so leading spaces in tokens are preserved', () => {
    const events: Array<{ name: string; data: string }> = [];
    const parser = createSseEventParser((name, data) => {
      events.push({ name, data });
    });

    parser.feed('event: delta\ndata:  preserved-space\n\n');
    parser.flush();

    assert.deepEqual(events, [{ name: 'delta', data: ' preserved-space' }]);
  });

  it('ignores comment lines, concatenates multi-line data with newline, and flushes trailing EOF event', () => {
    const events: Array<{ name: string; data: string }> = [];
    const parser = createSseEventParser((name, data) => {
      events.push({ name, data });
    });

    parser.feed(': keep-alive\n\n');
    parser.feed(': another comment\nevent: delta\ndata: line1\ndata: line2\n\n');
    parser.feed('event: done\ndata: {"fullContent":"final"}');
    parser.flush();

    assert.deepEqual(events, [
      { name: 'delta', data: 'line1\nline2' },
      { name: 'done', data: '{"fullContent":"final"}' },
    ]);
  });
});
