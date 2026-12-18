import test from "node:test";
import assert from "node:assert/strict";
import { formatNextReviewBadge, previewSm2Interval } from "./sm2-preview.ts";

test("SM-2 preview matches backend FlashcardReviewService.applySm2 for new cards (rep=0)", () => {
    const fresh = { repetitions: 0, intervalDays: 0, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(fresh, "again"), "10m");
    assert.equal(previewSm2Interval(fresh, "hard"), "1d");
    assert.equal(previewSm2Interval(fresh, "good"), "1d");
    assert.equal(previewSm2Interval(fresh, "easy"), "4d");
});

test("SM-2 preview matches backend for rep=1 and rep>=2", () => {
    const rep1 = { repetitions: 1, intervalDays: 1, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(rep1, "again"), "10m");
    assert.equal(previewSm2Interval(rep1, "hard"), "6d");
    assert.equal(previewSm2Interval(rep1, "good"), "6d");
    assert.equal(previewSm2Interval(rep1, "easy"), "6d");

    const rep2 = { repetitions: 2, intervalDays: 6, easeFactor: 2.5 };
    assert.equal(previewSm2Interval(rep2, "again"), "10m");
    assert.equal(previewSm2Interval(rep2, "hard"), "12d");
    assert.equal(previewSm2Interval(rep2, "good"), "15d");
    assert.equal(previewSm2Interval(rep2, "easy"), "20d");
});

test("SM-2 preview clamps minimum interval to 1d for low easeFactor", () => {
    const low = { repetitions: 3, intervalDays: 1, easeFactor: 1.3 };
    assert.equal(previewSm2Interval(low, "hard"), "1d");
});

test("formatNextReviewBadge formats due, minutes (Again 10m), hours, and days cleanly", () => {
    const now = Date.parse("2026-12-16T12:00:00Z");
    assert.equal(formatNextReviewBadge("2026-12-16T11:55:00Z", now), "Due");
    assert.equal(formatNextReviewBadge("2026-12-16T12:10:00Z", now), "In 10m");
    assert.equal(formatNextReviewBadge("2026-12-16T15:00:00Z", now), "In 3h");
    assert.equal(formatNextReviewBadge("2026-12-20T12:00:00Z", now), "In 4d");
});
