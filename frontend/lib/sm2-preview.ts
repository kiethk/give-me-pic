export interface Sm2CardState {
    repetitions: number;
    intervalDays: number;
    easeFactor: number;
}

export type Sm2Rating = "again" | "hard" | "good" | "easy";

const QUALITY_BY_RATING: Record<Sm2Rating, number> = {
    again: 1,
    hard: 3,
    good: 4,
    easy: 5,
};

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * Computes the next-review interval label matching backend
 * FlashcardReviewService.applySm2 verbatim.
 */
export function previewSm2Interval(card: Sm2CardState, rating: Sm2Rating): string {
    const q = QUALITY_BY_RATING[rating];
    if (q < 3) {
        return "10m";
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

    return `${nextIntervalDays}d`;
}

/**
 * Formats an ISO timestamp for a flashcard's next review relative to nowMs.
 * Returns "Due" when <= nowMs, "In Xm" when < 1h, "In Xh" when < 24h, "In Xd" otherwise.
 */
export function formatNextReviewBadge(nextReviewAtIso: string, nowMs: number = Date.now()): string {
    const targetMs = Date.parse(nextReviewAtIso);
    if (!Number.isFinite(targetMs)) {
        return "Due";
    }

    const diffMs = targetMs - nowMs;
    if (diffMs <= 0) {
        return "Due";
    }

    if (diffMs < MS_PER_HOUR) {
        const mins = Math.max(1, Math.round(diffMs / MS_PER_MINUTE));
        if (mins < 60) {
            return `In ${mins}m`;
        }
    }

    if (diffMs < MS_PER_DAY) {
        const hours = Math.max(1, Math.round(diffMs / MS_PER_HOUR));
        if (hours < 24) {
            return `In ${hours}h`;
        }
    }

    const days = Math.max(1, Math.round(diffMs / MS_PER_DAY));
    return `In ${days}d`;
}
