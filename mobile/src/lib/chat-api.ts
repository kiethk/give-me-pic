import { fetch as expoFetch } from 'expo/fetch';
import { Platform } from 'react-native';
import { apiClient, apiFetch } from './api-client';
import { streamChatWithDeps, type ChatStreamCallbacks } from './chat-stream-core';
import type {
  ChatHistoryMessage,
  ChatSession,
  ChatStreamRequest,
} from '../types/api';

export function listChatSessions(): Promise<ChatSession[]> {
  return apiFetch<ChatSession[]>('/api/chat/sessions', { method: 'GET' });
}

export function getChatSessionMessages(sessionId: string): Promise<ChatHistoryMessage[]> {
  return apiFetch<ChatHistoryMessage[]>(
    `/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    { method: 'GET' },
  );
}

export function renameChatSession(sessionId: string, title: string): Promise<void> {
  return apiFetch<void>(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PATCH',
    body: { title },
  });
}

export function streamChatAnswer(
  request: ChatStreamRequest,
  callbacks: ChatStreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const fetchImpl =
    Platform.OS === 'web'
      ? (input: string, init?: RequestInit) => globalThis.fetch(input, init)
      : (input: string, init?: RequestInit) =>
          expoFetch(input, {
            method: init?.method,
            headers: init?.headers,
            body: init?.body,
            credentials: init?.credentials,
            signal: init?.signal,
          });

  return streamChatWithDeps(
    request,
    callbacks,
    {
      resolveUrl: (path) => apiClient.resolveUrl(path),
      getAccessToken: async () => (await apiClient.getStoredTokens()).accessToken,
      refreshAccessTokenSingleFlight: () => apiClient.refreshAccessTokenSingleFlight(),
      fetchImpl,
    },
    signal,
  );
}

export type { ChatStreamCallbacks };
