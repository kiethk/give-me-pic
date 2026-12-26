import { ApiError, QuotaExceededError } from './api-client-core.ts';
import { createSseEventParser } from './sse-parser.ts';
import { createUtf8CarryDecoder } from './utf8-stream-decoder.ts';
import type {
  ApiErrorPayload,
  ChatStreamMetadataEvent,
  ChatStreamRequest,
} from '../types/api.ts';

export interface ChatStreamCallbacks {
  onMetadata?: (meta: ChatStreamMetadataEvent) => void;
  onDelta?: (text: string) => void;
  onDone?: (fullContent: string) => void;
  onError?: (message: string) => void;
}

export interface ChatStreamDeps {
  resolveUrl: (path: string) => string;
  getAccessToken: () => Promise<string | null>;
  refreshAccessTokenSingleFlight: () => Promise<string>;
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) {
    return true;
  }
  return (err as { name?: string } | null)?.name === 'AbortError';
}

async function parseErrorAndThrow(response: Response): Promise<never> {
  const data = (await response.json().catch(() => null)) as ApiErrorPayload | null;
  if (response.status === 402 || data?.code === 'QUOTA_EXCEEDED') {
    throw new QuotaExceededError(
      data?.message || 'Quota limit reached. Upgrade to Pro to continue.',
      data?.quotaType,
    );
  }

  let retryAfterSeconds: number | undefined;
  if (response.status === 429) {
    const retryHeader = response.headers?.get?.('Retry-After');
    if (retryHeader) {
      const parsed = Number(retryHeader);
      if (Number.isFinite(parsed) && parsed >= 0) {
        retryAfterSeconds = Math.max(1, Math.ceil(parsed));
      }
    }
  }

  throw new ApiError(
    data?.message || `Request failed with status ${response.status}`,
    response.status,
    data?.code,
    retryAfterSeconds,
  );
}

export async function streamChatWithDeps(
  request: ChatStreamRequest,
  callbacks: ChatStreamCallbacks,
  deps: ChatStreamDeps,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) {
    return;
  }

  const url = deps.resolveUrl('/api/chat/stream');
  const serializedBody = JSON.stringify({
    question: request.question,
    sessionId: request.sessionId ?? null,
    subjectId: request.subjectId ?? null,
  });

  function postStream(accessToken: string | null): Promise<Response> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    return deps.fetchImpl(url, {
      method: 'POST',
      headers,
      credentials: 'omit',
      signal,
      body: serializedBody,
    });
  }

  try {
    const initialToken = await deps.getAccessToken();
    if (signal?.aborted) {
      return;
    }

    let response = await postStream(initialToken);

    if (response.status === 401) {
      const refreshedToken = await deps.refreshAccessTokenSingleFlight();
      if (signal?.aborted) {
        return;
      }
      response = await postStream(refreshedToken);
    }

    if (!response.ok) {
      await parseErrorAndThrow(response);
    }

    const utf8Decoder = createUtf8CarryDecoder();
    const sseParser = createSseEventParser((eventName, rawData) => {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawData) as Record<string, unknown>;
      } catch {
        // Malformed JSON in a single event must not break subsequent valid events.
        return;
      }

      if (!parsed || typeof parsed !== 'object') {
        return;
      }

      if (eventName === 'metadata') {
        callbacks.onMetadata?.(parsed as unknown as ChatStreamMetadataEvent);
      } else if (eventName === 'delta') {
        if (typeof parsed.text === 'string') {
          callbacks.onDelta?.(parsed.text);
        }
      } else if (eventName === 'done') {
        if (typeof parsed.fullContent === 'string') {
          callbacks.onDone?.(parsed.fullContent);
        }
      } else if (eventName === 'error') {
        const message =
          typeof parsed.message === 'string' && parsed.message.length > 0
            ? parsed.message
            : 'An error occurred while generating the answer.';
        callbacks.onError?.(message);
      }
    });

    if (!response.body) {
      const fallbackText = await response.text();
      if (fallbackText) {
        sseParser.feed(fallbackText);
      }
      sseParser.flush();
      return;
    }

    const reader = response.body.getReader();
    try {
      while (true) {
        if (signal?.aborted) {
          await reader.cancel().catch(() => {});
          return;
        }

        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        if (value && value.byteLength > 0) {
          const decoded = utf8Decoder.decode(value);
          if (decoded) {
            sseParser.feed(decoded);
          }
        }
      }

      const trailing = utf8Decoder.flush();
      if (trailing) {
        sseParser.feed(trailing);
      }
      sseParser.flush();
    } finally {
      reader.releaseLock();
    }
  } catch (err) {
    if (isAbortError(err, signal)) {
      return;
    }
    throw err;
  }
}
