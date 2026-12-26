import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeEarliestNextReviewLabel,
  formatNextReviewBadge,
  isFlashcardDue,
  previewSm2Interval,
} from '../src/lib/sm2-preview.ts';

describe('previewSm2Interval', () => {
  it('always returns 10m for again rating regardless of card state', () => {
    assert.equal(previewSm2Interval({ repetitions: 0, intervalDays: 0, easeFactor: 2.5 }, 'again'), '10m');
    assert.equal(previewSm2Interval({ repetitions: 5, intervalDays: 30, easeFactor: 2.8 }, 'again'), '10m');
  });

  it('matches backend SM-2 first repetition (rep=0)', () => {
    const fresh = { repetitions: 0, intervalDays: 0, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(fresh, 'hard'), '1d');
    assert.equal(previewSm2Interval(fresh, 'good'), '1d');
    assert.equal(previewSm2Interval(fresh, 'easy'), '4d');
  });

  it('matches backend SM-2 second repetition (rep=1)', () => {
    const rep1 = { repetitions: 1, intervalDays: 1, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(rep1, 'hard'), '6d');
    assert.equal(previewSm2Interval(rep1, 'good'), '6d');
    assert.equal(previewSm2Interval(rep1, 'easy'), '6d');
  });

  it('matches backend SM-2 later repetitions (rep=2, interval=6, ef=2.5)', () => {
    const rep2 = { repetitions: 2, intervalDays: 6, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(rep2, 'hard'), '12d');
    assert.equal(previewSm2Interval(rep2, 'good'), '15d');
    assert.equal(previewSm2Interval(rep2, 'easy'), '20d');
  });

  it('clamps interval to at least 1d and handles NaN/non-finite fields safely', () => {
    assert.equal(
      previewSm2Interval({ repetitions: 3, intervalDays: 0, easeFactor: 1.3 }, 'hard'),
      '1d',
    );
    assert.equal(
      previewSm2Interval({ repetitions: Number.NaN, intervalDays: Number.NaN, easeFactor: Number.NaN }, 'good'),
      '1d',
    );
    assert.equal(
      previewSm2Interval({ repetitions: Number.POSITIVE_INFINITY, intervalDays: Number.NaN, easeFactor: Number.NaN }, 'easy'),
      '4d',
    );
  });
});

describe('formatNextReviewBadge', () => {
  const now = Date.parse('2026-12-26T12:00:00.000Z');

  it('returns Due for past, exact-now, or invalid ISO timestamps', () => {
    assert.equal(formatNextReviewBadge('2026-12-26T11:59:59.000Z', now), 'Due');
    assert.equal(formatNextReviewBadge('2026-12-26T12:00:00.000Z', now), 'Due');
    assert.equal(formatNextReviewBadge('not-a-date', now), 'Due');
    assert.equal(formatNextReviewBadge('', now), 'Due');
  });

  it('formats future minutes, hours, and days', () => {
    assert.equal(formatNextReviewBadge('2026-12-26T12:15:00.000Z', now), 'In 15m');
    assert.equal(formatNextReviewBadge('2026-12-26T17:00:00.000Z', now), 'In 5h');
    assert.equal(formatNextReviewBadge('2026-12-29T12:00:00.000Z', now), 'In 3d');
  });

  it('handles rounding boundaries cleanly (59.6m -> In 1h, 23.6h -> In 1d)', () => {
    assert.equal(formatNextReviewBadge('2026-12-26T12:59:45.000Z', now), 'In 1h');
    assert.equal(formatNextReviewBadge('2026-12-27T11:45:00.000Z', now), 'In 1d');
  });
});

describe('isFlashcardDue', () => {
  const now = Date.parse('2026-12-26T12:00:00.000Z');

  it('returns true when timestamp <= nowMs or invalid, false when strictly in the future', () => {
    assert.equal(isFlashcardDue('2026-12-26T11:59:59.999Z', now), true);
    assert.equal(isFlashcardDue('2026-12-26T12:00:00.000Z', now), true);
    assert.equal(isFlashcardDue('invalid', now), true);
    assert.equal(isFlashcardDue('2026-12-26T12:00:00.001Z', now), false);
    assert.equal(isFlashcardDue('2026-12-27T12:00:00.000Z', now), false);
  });
});

describe('computeEarliestNextReviewLabel', () => {
  const now = Date.parse('2026-12-26T12:00:00.000Z');

  it('returns null when list is empty or any card is due', () => {
    assert.equal(computeEarliestNextReviewLabel([], now), null);
    assert.equal(
      computeEarliestNextReviewLabel(
        [
          { nextReviewAt: '2026-12-28T12:00:00.000Z' },
          { nextReviewAt: '2026-12-26T12:00:00.000Z' },
        ],
        now,
      ),
      null,
    );
  });

  it('returns earliest future badge when all cards are scheduled in the future', () => {
    assert.equal(
      computeEarliestNextReviewLabel(
        [
          { nextReviewAt: '2026-12-29T12:00:00.000Z' },
          { nextReviewAt: '2026-12-26T12:15:00.000Z' },
          { nextReviewAt: '2026-12-27T12:00:00.000Z' },
        ],
        now,
      ),
      'In 15m',
    );
  });
});
