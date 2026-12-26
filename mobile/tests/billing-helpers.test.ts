import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BILLING_PLAN_OPTIONS,
  FREE_TIER_LIMITS,
  PRO_TIER_LIMITS,
  calcUsagePercent,
  formatExpiryDate,
  formatPlanLabel,
  formatStorageBytes,
  formatVnd,
  getUsageTone,
  isOrderExpired,
  isTerminalOrderStatus,
  normalizeUuidParam,
  shouldAllowManualOrderSync,
  shouldForceReLoginAfterPasswordUpdate,
} from '../src/lib/billing-helpers.ts';

describe('billing constants & formatting', () => {
  it('matches backend BillingPlan limits and pricing', () => {
    assert.equal(BILLING_PLAN_OPTIONS.length, 2);
    assert.equal(BILLING_PLAN_OPTIONS[0].code, 'pro_monthly');
    assert.equal(BILLING_PLAN_OPTIONS[0].amountVnd, 49_000);
    assert.equal(BILLING_PLAN_OPTIONS[1].code, 'pro_yearly');
    assert.equal(BILLING_PLAN_OPTIONS[1].amountVnd, 490_000);
    assert.equal(FREE_TIER_LIMITS.photos, 20);
    assert.equal(FREE_TIER_LIMITS.studioGenerations, 5);
    assert.equal(PRO_TIER_LIMITS.photos, 500);
    assert.equal(PRO_TIER_LIMITS.studioGenerations, 100);
    assert.equal(FREE_TIER_LIMITS.storageQuotaBytes, 524_288_000);
    assert.equal(PRO_TIER_LIMITS.storageQuotaBytes, 10_737_418_240);
  });

  it('formats VND deterministically without locale variance', () => {
    assert.equal(formatVnd(49000), '49,000đ');
    assert.equal(formatVnd(490000), '490,000đ');
    assert.equal(formatVnd(0), '0đ');
    assert.equal(formatVnd(1250000), '1,250,000đ');
  });

  it('formats plan labels accurately', () => {
    assert.equal(formatPlanLabel({ tier: 'pro', activePlan: 'pro_monthly' }), 'Pro Monthly');
    assert.equal(formatPlanLabel({ tier: 'pro', activePlan: 'pro_yearly' }), 'Pro Yearly');
    assert.equal(formatPlanLabel({ tier: 'pro', activePlan: null }), 'Pro');
    assert.equal(formatPlanLabel({ tier: 'free', activePlan: null }), 'Free');
    assert.equal(formatPlanLabel(null), 'Free');
  });

  it('formats expiry dates or returns null when missing/invalid', () => {
    assert.equal(formatExpiryDate(null), null);
    assert.equal(formatExpiryDate('not-a-date'), null);
    const formatted = formatExpiryDate('2027-01-25T10:00:00.000Z');
    assert.ok(formatted && formatted.includes('2027'));
  });

  it('formats storage bytes cleanly', () => {
    assert.equal(formatStorageBytes(0), '0 MB');
    assert.equal(formatStorageBytes(2.5 * 1024 * 1024), '2.5 MB');
    assert.equal(formatStorageBytes(500 * 1024 * 1024), '500 MB');
    assert.equal(formatStorageBytes(10 * 1024 * 1024 * 1024), '10 GB');
  });
});

describe('usage percent & tone', () => {
  it('calculates bounded usage percentage and guards zero limits', () => {
    assert.equal(calcUsagePercent(5, 0), 0);
    assert.equal(calcUsagePercent(0, 20), 0);
    assert.equal(calcUsagePercent(10, 20), 50);
    assert.equal(calcUsagePercent(25, 20), 100);
  });

  it('maps usage percentages to design tones', () => {
    assert.equal(getUsageTone(0), 'primary');
    assert.equal(getUsageTone(79), 'primary');
    assert.equal(getUsageTone(80), 'warning');
    assert.equal(getUsageTone(99), 'warning');
    assert.equal(getUsageTone(100), 'danger');
    assert.equal(getUsageTone(120), 'danger');
  });
});

describe('order status, expiry, sync throttle, password, and UUID helpers', () => {
  it('identifies terminal order statuses', () => {
    assert.equal(isTerminalOrderStatus('active'), true);
    assert.equal(isTerminalOrderStatus('cancelled'), true);
    assert.equal(isTerminalOrderStatus('expired'), true);
    assert.equal(isTerminalOrderStatus('pending'), false);
    assert.equal(isTerminalOrderStatus(null), false);
  });

  it('checks order expiry boundaries', () => {
    const now = Date.parse('2026-12-26T12:00:00.000Z');
    assert.equal(isOrderExpired('2026-12-26T11:59:59.000Z', now), true);
    assert.equal(isOrderExpired('2026-12-26T12:00:00.000Z', now), true);
    assert.equal(isOrderExpired('2026-12-26T12:05:00.000Z', now), false);
    assert.equal(isOrderExpired(null, now), false);
    assert.equal(isOrderExpired('invalid', now), false);
  });

  it('throttles manual order sync with default 1500ms minimum gap', () => {
    assert.equal(shouldAllowManualOrderSync(0, 1000), true);
    assert.equal(shouldAllowManualOrderSync(1000, 2499), false);
    assert.equal(shouldAllowManualOrderSync(1000, 2500), true);
    assert.equal(shouldAllowManualOrderSync(1000, 3000, 3000), false);
    assert.equal(shouldAllowManualOrderSync(1000, 4000, 3000), true);
  });

  it('forces re-login only when user already had a password', () => {
    assert.equal(shouldForceReLoginAfterPasswordUpdate(true), true);
    assert.equal(shouldForceReLoginAfterPasswordUpdate(false), false);
  });

  it('normalizes valid UUID route params and rejects unassigned/invalid values', () => {
    const upper = '550E8400-E29B-41D4-A716-446655440000';
    const lower = upper.toLowerCase();
    assert.equal(normalizeUuidParam(upper), lower);
    assert.equal(normalizeUuidParam(['unassigned', upper]), lower);
    assert.equal(normalizeUuidParam('unassigned'), undefined);
    assert.equal(normalizeUuidParam('not-a-uuid'), undefined);
    assert.equal(normalizeUuidParam(undefined), undefined);
  });
});
