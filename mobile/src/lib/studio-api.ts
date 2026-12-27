import { apiFetch } from './api-client';
import type { StudioOutputLanguageCode } from './i18n-engine';
import type {
  FlashcardDeckDetail,
  FlashcardItem,
  FlashcardRating,
  QuizAttemptItem,
  QuizDetail,
  StudioOverview,
  StudyGuideDetail,
} from '../types/api';

function normalizeGuide(guide: StudyGuideDetail): StudyGuideDetail {
  return {
    ...guide,
    sourceMediaIds: guide.sourceMediaIds ?? [],
    citations: guide.citations ?? [],
  };
}

function normalizeDeck(deck: FlashcardDeckDetail): FlashcardDeckDetail {
  return {
    ...deck,
    sourceMediaIds: deck.sourceMediaIds ?? [],
    cards: deck.cards ?? [],
  };
}

function normalizeQuiz(quiz: QuizDetail): QuizDetail {
  return {
    ...quiz,
    sourceMediaIds: quiz.sourceMediaIds ?? [],
    questions: quiz.questions ?? [],
    attempts: quiz.attempts ?? [],
  };
}

export async function getStudioOverview(subjectId?: string | null): Promise<StudioOverview> {
  const query = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
  const data = await apiFetch<StudioOverview>(`/api/studio/overview${query}`, {
    method: 'GET',
  });
  return {
    dueFlashcardsCount: data?.dueFlashcardsCount ?? 0,
    guides: data?.guides ?? [],
    decks: data?.decks ?? [],
    quizzes: data?.quizzes ?? [],
  };
}

export async function generateStudyGuide(payload: {
  subjectId: string;
  mediaIds?: string[];
  title?: string;
  outputLanguage?: StudioOutputLanguageCode;
}): Promise<StudyGuideDetail> {
  const data = await apiFetch<StudyGuideDetail>('/api/studio/guides/generate', {
    method: 'POST',
    body: payload,
  });
  return normalizeGuide(data);
}

export async function getStudyGuide(id: string): Promise<StudyGuideDetail> {
  const data = await apiFetch<StudyGuideDetail>(`/api/studio/guides/${encodeURIComponent(id)}`, {
    method: 'GET',
  });
  return normalizeGuide(data);
}

export async function updateStudyGuide(
  id: string,
  payload: { title?: string; contentMarkdown?: string },
): Promise<StudyGuideDetail> {
  const data = await apiFetch<StudyGuideDetail>(`/api/studio/guides/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
  return normalizeGuide(data);
}

export function deleteStudyGuide(id: string): Promise<void> {
  return apiFetch<void>(`/api/studio/guides/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function generateFlashcardDeck(payload: {
  subjectId: string;
  mediaIds?: string[];
  title?: string;
  cardCount?: number;
  outputLanguage?: StudioOutputLanguageCode;
}): Promise<FlashcardDeckDetail> {
  const data = await apiFetch<FlashcardDeckDetail>('/api/studio/decks/generate', {
    method: 'POST',
    body: payload,
  });
  return normalizeDeck(data);
}

export async function getFlashcardDeck(id: string): Promise<FlashcardDeckDetail> {
  const data = await apiFetch<FlashcardDeckDetail>(`/api/studio/decks/${encodeURIComponent(id)}`, {
    method: 'GET',
  });
  return normalizeDeck(data);
}

export async function getDueFlashcards(subjectId?: string | null): Promise<FlashcardItem[]> {
  const query = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
  const data = await apiFetch<FlashcardItem[]>(`/api/studio/flashcards/due${query}`, {
    method: 'GET',
  });
  return data ?? [];
}

export function reviewFlashcard(
  cardId: string,
  rating: FlashcardRating,
): Promise<FlashcardItem> {
  return apiFetch<FlashcardItem>(`/api/studio/flashcards/${encodeURIComponent(cardId)}/review`, {
    method: 'POST',
    body: { rating },
  });
}

export function deleteFlashcardDeck(id: string): Promise<void> {
  return apiFetch<void>(`/api/studio/decks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function generateQuiz(payload: {
  subjectId: string;
  mediaIds?: string[];
  title?: string;
  questionCount?: number;
  outputLanguage?: StudioOutputLanguageCode;
}): Promise<QuizDetail> {
  const data = await apiFetch<QuizDetail>('/api/studio/quizzes/generate', {
    method: 'POST',
    body: payload,
  });
  return normalizeQuiz(data);
}

export async function getQuiz(id: string): Promise<QuizDetail> {
  const data = await apiFetch<QuizDetail>(`/api/studio/quizzes/${encodeURIComponent(id)}`, {
    method: 'GET',
  });
  return normalizeQuiz(data);
}

export function submitQuizAttempt(
  quizId: string,
  answers: Array<{ questionId: string; selectedOptionIndex: number }>,
): Promise<QuizAttemptItem> {
  return apiFetch<QuizAttemptItem>(`/api/studio/quizzes/${encodeURIComponent(quizId)}/attempts`, {
    method: 'POST',
    body: { answers },
  });
}

export function deleteQuiz(id: string): Promise<void> {
  return apiFetch<void>(`/api/studio/quizzes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
