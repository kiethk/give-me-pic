import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError, QuotaExceededError } from '../src/lib/api-client-core.ts';
import { streamChatWithDeps } from '../src/lib/chat-stream-core.ts';
import type { ChatStreamMetadataEvent } from '../src/types/api.ts';

function createByteStreamResponse(chunks: Uint8Array[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('streamChatWithDeps', () => {
  it('sends credentials: omit, Bearer auth, Accept header and streams metadata -> split-UTF-8 delta -> done', async () => {
    const seenRequests: Array<{ url: string; init?: RequestInit }> = [];
    const encoder = new TextEncoder();

    const metaFrame = encoder.encode(
      'event:metadata\ndata:{"sessionId":"s-1","messageId":"m-1","citations":[{"chunkId":"c-1","mediaId":"med-1","fileName":"notes.png","imageUrl":"/api/media/med-1/image","similarityScore":0.2,"sourceType":"image","pageNumber":1,"blockId":null,"bbox":null,"croppedImageUrl":null}]}\n\n',
    );
    const deltaText = 'Kinh tế chính trị: ∫ f(x)dx ≥ ∞ 📐';
    const deltaFrame = encoder.encode(`event: delta\ndata: ${JSON.stringify({ text: deltaText })}\n\n`);
    const doneFrame = encoder.encode(`event: done\ndata: ${JSON.stringify({ fullContent: deltaText })}\n\n`);

    // Split deltaFrame 1 byte at a time to verify UTF-8 carry across SSE stream chunks
    const chunks: Uint8Array[] = [metaFrame];
    for (let i = 0; i < deltaFrame.length; i += 1) {
      chunks.push(deltaFrame.subarray(i, i + 1));
    }
    chunks.push(doneFrame);

    let receivedMeta: ChatStreamMetadataEvent | null = null;
    const deltas: string[] = [];
    let doneContent: string | null = null;
    const errors: string[] = [];

    await streamChatWithDeps(
      { question: 'Giải thích bài này', subjectId: 'sub-1' },
      {
        onMetadata: (meta) => {
          receivedMeta = meta;
        },
        onDelta: (text) => {
          deltas.push(text);
        },
        onDone: (fullContent) => {
          doneContent = fullContent;
        },
        onError: (message) => {
          errors.push(message);
        },
      },
      {
        resolveUrl: (path) => `http://192.168.1.42:8080${path}`,
        getAccessToken: async () => 'access-token-1',
        refreshAccessTokenSingleFlight: async () => 'refreshed-token',
        fetchImpl: async (input, init) => {
          seenRequests.push({ url: input, init });
          return createByteStreamResponse(chunks);
        },
      },
    );

    assert.equal(seenRequests.length, 1);
    assert.equal(seenRequests[0].url, 'http://192.168.1.42:8080/api/chat/stream');
    assert.equal(seenRequests[0].init?.method, 'POST');
    assert.equal(seenRequests[0].init?.credentials, 'omit');

    const headers = new Headers(seenRequests[0].init?.headers);
    assert.equal(headers.get('Authorization'), 'Bearer access-token-1');
    assert.equal(headers.get('Accept'), 'text/event-stream, application/json');
    assert.equal(headers.get('Content-Type'), 'application/json');
    assert.deepEqual(JSON.parse(String(seenRequests[0].init?.body)), {
      question: 'Giải thích bài này',
      sessionId: null,
      subjectId: 'sub-1',
    });

    assert.equal(receivedMeta?.sessionId, 's-1');
    assert.equal(receivedMeta?.messageId, 'm-1');
    assert.equal(receivedMeta?.citations.length, 1);
    assert.deepEqual(deltas, [deltaText]);
    assert.equal(doneContent, deltaText);
    assert.deepEqual(errors, []);
  });

  it('refreshes once on pre-stream 401 and retries the stream with the new token', async () => {
    const authHeaders: string[] = [];
    let refreshCount = 0;
    let doneContent: string | null = null;

    await streamChatWithDeps(
      { question: 'Hello' },
      {
        onDone: (content) => {
          doneContent = content;
        },
      },
      {
        resolveUrl: (path) => `http://192.168.1.42:8080${path}`,
        getAccessToken: async () => 'expired-access',
        refreshAccessTokenSingleFlight: async () => {
          refreshCount += 1;
          return 'fresh-access';
        },
        fetchImpl: async (_input, init) => {
          const auth = new Headers(init?.headers).get('Authorization') ?? '';
          authHeaders.push(auth);
          if (auth === 'Bearer expired-access') {
            return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
          }
          return createByteStreamResponse([
            new TextEncoder().encode('event: done\ndata: {"fullContent":"Retried OK"}\n\n'),
          ]);
        },
      },
    );

    assert.equal(refreshCount, 1);
    assert.deepEqual(authHeaders, ['Bearer expired-access', 'Bearer fresh-access']);
    assert.equal(doneContent, 'Retried OK');
  });

  it('skips retry if aborted while refreshAccessTokenSingleFlight() is in flight', async () => {
    const controller = new AbortController();
    let fetchCalls = 0;
    let resolveRefresh!: (token: string) => void;
    const errors: string[] = [];

    const streamPromise = streamChatWithDeps(
      { question: 'Cancel during refresh' },
      {
        onError: (msg) => errors.push(msg),
      },
      {
        resolveUrl: (path) => `http://192.168.1.42:8080${path}`,
        getAccessToken: async () => 'expired-access',
        refreshAccessTokenSingleFlight: () =>
          new Promise<string>((resolve) => {
            resolveRefresh = resolve;
          }),
        fetchImpl: async () => {
          fetchCalls += 1;
          return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
        },
      },
      controller.signal,
    );

    await new Promise((r) => setTimeout(r, 10));
    controller.abort();
    resolveRefresh('fresh-access');

    await streamPromise;
    assert.equal(fetchCalls, 1);
    assert.deepEqual(errors, []);
  });

  it('throws QuotaExceededError with quotaType questions on pre-stream 402', async () => {
    await assert.rejects(
      () =>
        streamChatWithDeps(
          { question: 'Over quota' },
          {},
          {
            resolveUrl: (path) => `http://192.168.1.42:8080${path}`,
            getAccessToken: async () => 'tok',
            refreshAccessTokenSingleFlight: async () => 'tok',
            fetchImpl: async () =>
              new Response(
                JSON.stringify({
                  code: 'QUOTA_EXCEEDED',
                  message: 'Monthly question limit reached',
                  quotaType: 'questions',
                }),
                { status: 402, headers: { 'Content-Type': 'application/json' } },
              ),
          },
        ),
      (err: unknown) =>
        err instanceof QuotaExceededError &&
        err.quotaType === 'questions' &&
        err.message === 'Monthly question limit reached',
    );
  });

  it('throws ApiError with status 429 and parsed retryAfterSeconds from Retry-After header', async () => {
    await assert.rejects(
      () =>
        streamChatWithDeps(
          { question: 'Too fast' },
          {},
          {
            resolveUrl: (path) => `http://192.168.1.42:8080${path}`,
            getAccessToken: async () => 'tok',
            refreshAccessTokenSingleFlight: async () => 'tok',
            fetchImpl: async () =>
              new Response(JSON.stringify({ message: 'Too many requests' }), {
                status: 429,
                headers: {
                  'Content-Type': 'application/json',
                  'Retry-After': '12',
                },
              }),
          },
        ),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 429 &&
        err.retryAfterSeconds === 12 &&
        err.message === 'Too many requests',
    );
  });

  it('resolves cleanly without calling onError when abort throws generic Error (expo/fetch behavior)', async () => {
    const controller = new AbortController();
    const errors: string[] = [];

    await streamChatWithDeps(
      { question: 'Stop mid-stream' },
      {
        onError: (msg) => errors.push(msg),
      },
      {
        resolveUrl: (path) => `http://192.168.1.42:8080${path}`,
        getAccessToken: async () => 'tok',
        refreshAccessTokenSingleFlight: async () => 'tok',
        fetchImpl: async (_input, init) => {
          controller.abort();
          assert.equal(init?.signal?.aborted, true);
          const genericErr = new Error('Fetch aborted');
          assert.equal(genericErr.name, 'Error');
          throw genericErr;
        },
      },
      controller.signal,
    );

    assert.deepEqual(errors, []);
  });

  it('dispatches event: error to onError and skips malformed JSON without breaking following valid events', async () => {
    const deltas: string[] = [];
    const errors: string[] = [];
    let doneContent: string | null = null;

    const payload = [
      'event: delta\ndata: {not-valid-json\n\n',
      'event: delta\ndata: {"text":"valid chunk"}\n\n',
      'event: error\ndata: {"message":"AI server is busy. Please try again."}\n\n',
      'event: done\ndata: {"fullContent":"valid chunk"}\n\n',
    ].join('');

    await streamChatWithDeps(
      { question: 'Resilience check' },
      {
        onDelta: (text) => deltas.push(text),
        onError: (msg) => errors.push(msg),
        onDone: (full) => {
          doneContent = full;
        },
      },
      {
        resolveUrl: (path) => `http://192.168.1.42:8080${path}`,
        getAccessToken: async () => 'tok',
        refreshAccessTokenSingleFlight: async () => 'tok',
        fetchImpl: async () => createByteStreamResponse([new TextEncoder().encode(payload)]),
      },
    );

    assert.deepEqual(deltas, ['valid chunk']);
    assert.deepEqual(errors, ['AI server is busy. Please try again.']);
    assert.equal(doneContent, 'valid chunk');
  });
});
