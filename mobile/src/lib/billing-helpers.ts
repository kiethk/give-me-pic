import type { BillingPlanCode, BillingSummary } from '../types/api.ts';

export interface BillingPlanOption {
  code: BillingPlanCode;
  label: string;
  amountVnd: number;
  durationDays: number;
  periodLabel: string;
  badge: string | null;
}

export interface TierLimits {
  photos: number;
  documents: number;
  questions: number;
  studioGenerations: number;
  maxDocumentPages: number;
  maxDocxWords: number;
  storageQuotaBytes: number;
}

export const BILLING_PLAN_OPTIONS: readonly BillingPlanOption[] = [
  {
    code: 'pro_monthly',
    label: 'Pro Monthly',
    amountVnd: 49_000,
    durationDays: 30,
    periodLabel: '/month',
    badge: null,
  },
  {
    code: 'pro_yearly',
    label: 'Pro Yearly',
    amountVnd: 490_000,
    durationDays: 365,
    periodLabel: '/year',
    badge: 'Save 17%',
  },
];

export const FREE_TIER_LIMITS: TierLimits = {
  photos: 20,
  documents: 5,
  questions: 30,
  studioGenerations: 5,
  maxDocumentPages: 30,
  maxDocxWords: 15_000,
  storageQuotaBytes: 524_288_000,
};

export const PRO_TIER_LIMITS: TierLimits = {
  photos: 500,
  documents: 100,
  questions: 500,
  studioGenerations: 100,
  maxDocumentPages: 200,
  maxDocxWords: 100_000,
  storageQuotaBytes: 10_737_418_240,
};

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const TERMINAL_ORDER_STATUSES = new Set(['active', 'cancelled', 'expired']);
const BYTES_PER_MB = 1024 * 1024;
const BYTES_PER_GB = 1024 * BYTES_PER_MB;

/**
 * Formats VND deterministically with comma grouping and zero locale variance.
 */
export function formatVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  const digits = String(Math.abs(safe)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${digits}đ`;
}

export function formatPlanLabel(
  summary: Pick<BillingSummary, 'tier' | 'activePlan'> | null | undefined,
): string {
  if (!summary || summary.tier?.toLowerCase() !== 'pro') {
    return 'Free';
  }
  if (summary.activePlan === 'pro_monthly') {
    return 'Pro Monthly';
  }
  if (summary.activePlan === 'pro_yearly') {
    return 'Pro Yearly';
  }
  return 'Pro';
}

export function formatExpiryDate(iso: string | null | undefined): string | null {
  if (!iso) {
    return null;
  }
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return null;
  }
  const date = new Date(ms);
  return `${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 MB';
  }
  if (bytes >= BYTES_PER_GB) {
    const gb = bytes / BYTES_PER_GB;
    const formatted = Number.isInteger(gb) ? String(gb) : gb.toFixed(1).replace(/\.0$/, '');
    return `${formatted} GB`;
  }
  const mb = bytes / BYTES_PER_MB;
  const formatted =
    mb >= 10 || Number.isInteger(mb)
      ? String(Math.round(mb))
      : mb.toFixed(1).replace(/\.0$/, '');
  return `${formatted} MB`;
}

export function calcUsagePercent(used: number, limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(used) || used <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((used / limit) * 100));
}

export function getUsageTone(rawPercent: number): 'primary' | 'warning' | 'danger' {
  if (rawPercent >= 100) {
    return 'danger';
  }
  if (rawPercent >= 80) {
    return 'warning';
  }
  return 'primary';
}

export function isTerminalOrderStatus(status: string | null | undefined): boolean {
  if (!status) {
    return false;
  }
  return TERMINAL_ORDER_STATUSES.has(status.trim().toLowerCase());
}

export function isOrderExpired(
  expiresAtIso: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!expiresAtIso) {
    return false;
  }
  const targetMs = Date.parse(expiresAtIso);
  return Number.isFinite(targetMs) && targetMs <= nowMs;
}

export function shouldAllowManualOrderSync(
  lastSyncMs: number,
  nowMs: number,
  minGapMs = 1500,
): boolean {
  if (!Number.isFinite(lastSyncMs) || lastSyncMs <= 0) {
    return true;
  }
  return nowMs - lastSyncMs >= minGapMs;
}

export function shouldForceReLoginAfterPasswordUpdate(hadExistingPassword: boolean): boolean {
  return hadExistingPassword === true;
}

export function normalizeUuidParam(raw: string | string[] | undefined): string | undefined {
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const normalized = normalizeUuidParam(entry);
      if (normalized) {
        return normalized;
      }
    }
    return undefined;
  }
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!UUID_REGEX.test(trimmed)) {
    return undefined;
  }
  return trimmed.toLowerCase();
}
