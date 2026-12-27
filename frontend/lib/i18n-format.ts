import type { TranslationParams } from './i18n-engine.ts';

export type RelativeTimeKey =
  | 'time.justNow'
  | 'time.minutesAgo'
  | 'time.hoursAgo'
  | 'time.daysAgo';

export type Sm2FormatKey =
  | 'time.due'
  | 'time.inMinutes'
  | 'time.inHours'
  | 'time.inDays'
  | 'time.minutesShort'
  | 'time.daysShort'
  | 'time.reviewInMinutes'
  | 'time.reviewInHours'
  | 'time.reviewInDays';

type Sm2Rating = 'again' | 'hard' | 'good' | 'easy';

const QUALITY_BY_RATING: Record<Sm2Rating, number> = {
  again: 1,
  hard: 3,
  good: 4,
  easy: 5,
};

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

type NextReviewBucket =
  | { unit: 'due' }
  | { unit: 'minutes' | 'hours' | 'days'; count: number };

function resolveNextReviewBucket(nextReviewAtIso: string, nowMs: number): NextReviewBucket {
  const targetMs = Date.parse(nextReviewAtIso);
  if (!Number.isFinite(targetMs)) {
    return { unit: 'due' };
  }

  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return { unit: 'due' };
  }

  if (diffMs < MS_PER_HOUR) {
    const mins = Math.max(1, Math.round(diffMs / MS_PER_MINUTE));
    if (mins < 60) {
      return { unit: 'minutes', count: mins };
    }
  }

  if (diffMs < MS_PER_DAY) {
    const hours = Math.max(1, Math.round(diffMs / MS_PER_HOUR));
    if (hours < 24) {
      return { unit: 'hours', count: hours };
    }
  }

  const days = Math.max(1, Math.round(diffMs / MS_PER_DAY));
  return { unit: 'days', count: days };
}

function formatLocaleDate(timestamp: number, bcp47: string): string {
  try {
    return new Date(timestamp).toLocaleDateString(bcp47);
  } catch {
    return new Date(timestamp).toLocaleDateString();
  }
}

export function formatRelativeTimeLocalized(
  isoDate: string,
  t: (key: RelativeTimeKey, params?: TranslationParams) => string,
  bcp47: string,
  nowMs: number = Date.now(),
): string {
  const timestamp = Date.parse(isoDate);
  if (!Number.isFinite(timestamp)) return '';

  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSec < 60) return t('time.justNow');
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t('time.minutesAgo', { count: diffMin });
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t('time.hoursAgo', { count: diffHr });
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return t('time.daysAgo', { count: diffDay });

  return formatLocaleDate(timestamp, bcp47);
}

export function formatSm2IntervalLocalized(
  card: { repetitions: number; intervalDays: number; easeFactor: number },
  rating: Sm2Rating,
  t: (key: Sm2FormatKey, params?: TranslationParams) => string,
): string {
  const q = QUALITY_BY_RATING[rating];
  if (q < 3) {
    return t('time.minutesShort', { count: 10 });
  }

  const ef = Number.isFinite(card.easeFactor) ? card.easeFactor : 2.5;
  const rep = Number.isFinite(card.repetitions) ? card.repetitions : 0;
  const interval = Number.isFinite(card.intervalDays) ? card.intervalDays : 0;

  let nextIntervalDays: number;
  if (rep === 0) {
    nextIntervalDays = q === 5 ? 4 : 1;
  } else if (rep === 1) {
    nextIntervalDays = 6;
  } else {
    const modifier = q === 3 ? 0.8 : q === 5 ? 1.3 : 1.0;
    nextIntervalDays = Math.max(1, Math.round(interval * ef * modifier));
  }

  return t('time.daysShort', { count: nextIntervalDays });
}

export function formatNextReviewLocalized(
  nextReviewAtIso: string,
  t: (key: Sm2FormatKey, params?: TranslationParams) => string,
  nowMs: number = Date.now(),
): string {
  const bucket = resolveNextReviewBucket(nextReviewAtIso, nowMs);
  switch (bucket.unit) {
    case 'due':
      return t('time.due');
    case 'minutes':
      return t('time.inMinutes', { count: bucket.count });
    case 'hours':
      return t('time.inHours', { count: bucket.count });
    case 'days':
      return t('time.inDays', { count: bucket.count });
  }
}

export function formatReviewInLocalized(
  nextReviewAtIso: string,
  t: (key: Sm2FormatKey, params?: TranslationParams) => string,
  nowMs: number = Date.now(),
): string {
  const bucket = resolveNextReviewBucket(nextReviewAtIso, nowMs);
  switch (bucket.unit) {
    case 'due':
      return t('time.due');
    case 'minutes':
      return t('time.reviewInMinutes', { count: bucket.count });
    case 'hours':
      return t('time.reviewInHours', { count: bucket.count });
    case 'days':
      return t('time.reviewInDays', { count: bucket.count });
  }
}

export function computeEarliestNextReviewLocalized(
  cards: ReadonlyArray<{ nextReviewAt: string }>,
  t: (key: Sm2FormatKey, params?: TranslationParams) => string,
  nowMs: number = Date.now(),
): string | null {
  if (cards.length === 0) {
    return null;
  }

  let earliestIso: string | null = null;
  let earliestMs = Number.POSITIVE_INFINITY;

  for (const card of cards) {
    const targetMs = Date.parse(card.nextReviewAt);
    if (!card.nextReviewAt || !Number.isFinite(targetMs) || targetMs <= nowMs) {
      return null;
    }
    if (targetMs < earliestMs) {
      earliestMs = targetMs;
      earliestIso = card.nextReviewAt;
    }
  }

  return earliestIso ? formatNextReviewLocalized(earliestIso, t, nowMs) : null;
}

export function computeEarliestReviewInLocalized(
  cards: ReadonlyArray<{ nextReviewAt: string }>,
  t: (key: Sm2FormatKey, params?: TranslationParams) => string,
  nowMs: number = Date.now(),
): string | null {
  if (cards.length === 0) {
    return null;
  }

  let earliestIso: string | null = null;
  let earliestMs = Number.POSITIVE_INFINITY;

  for (const card of cards) {
    const targetMs = Date.parse(card.nextReviewAt);
    if (!card.nextReviewAt || !Number.isFinite(targetMs) || targetMs <= nowMs) {
      return null;
    }
    if (targetMs < earliestMs) {
      earliestMs = targetMs;
      earliestIso = card.nextReviewAt;
    }
  }

  return earliestIso ? formatReviewInLocalized(earliestIso, t, nowMs) : null;
}
