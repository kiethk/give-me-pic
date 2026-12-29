import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_LOCALE,
  LANDING_LOCALE_STORAGE_KEY,
  LOCALE_STORAGE_KEY,
  STUDIO_OUTPUT_LANGUAGES,
  SUPPORTED_LOCALES,
  createTranslator,
  detectDeviceLocale,
  extractPlaceholders,
  flattenCatalog,
  normalizeUiLocale,
  resolveInitialLocale,
  type NestedCatalog,
} from './i18n-engine.ts';
import {
  computeEarliestNextReviewLocalized,
  formatNextReviewLocalized,
  formatRelativeTimeLocalized,
  formatReviewInLocalized,
  formatSm2IntervalLocalized,
} from './i18n-format.ts';

const EN_CATALOG_PATH = fileURLToPath(new URL('../locales/en.json', import.meta.url));
const VI_CATALOG_PATH = fileURLToPath(new URL('../locales/vi.json', import.meta.url));
const MOBILE_EN_CATALOG_PATH = fileURLToPath(new URL('../../mobile/src/locales/en.json', import.meta.url));
const MOBILE_VI_CATALOG_PATH = fileURLToPath(new URL('../../mobile/src/locales/vi.json', import.meta.url));

const REQUIRED_NAMESPACES = [
  'common',
  'nav',
  'auth',
  'subjects',
  'media',
  'upload',
  'chat',
  'studio',
  'guide',
  'flashcards',
  'quiz',
  'profile',
  'billing',
  'time',
  'language',
  'studioOutputLanguage',
  'legal',
  'errorBoundary',
] as const;

const SHARED_CROSS_APP_NAMESPACES = [
  'language',
  'time',
  'billing',
  'studioOutputLanguage',
] as const;

function readCatalog(path: string): NestedCatalog {
  return JSON.parse(fs.readFileSync(path, 'utf8')) as NestedCatalog;
}

describe('normalizeUiLocale', () => {
  it('accepts supported locales, regional variants, and surrounding whitespace', () => {
    assert.equal(normalizeUiLocale('en'), 'en');
    assert.equal(normalizeUiLocale('vi'), 'vi');
    assert.equal(normalizeUiLocale(' VI '), 'vi');
    assert.equal(normalizeUiLocale('en-US'), 'en');
    assert.equal(normalizeUiLocale('vi_VN'), 'vi');
    assert.equal(normalizeUiLocale('EN-gb'), 'en');
  });

  it('rejects unsupported locales, malformed tags, and empty inputs', () => {
    assert.equal(normalizeUiLocale('fr'), null);
    assert.equal(normalizeUiLocale('viking'), null);
    assert.equal(normalizeUiLocale('vi;drop'), null);
    assert.equal(normalizeUiLocale('en/US'), null);
    assert.equal(normalizeUiLocale(''), null);
    assert.equal(normalizeUiLocale('   '), null);
    assert.equal(normalizeUiLocale(null), null);
    assert.equal(normalizeUiLocale(undefined), null);
  });
});

describe('detectDeviceLocale', () => {
  it('never leaks ambient OS locale when explicit tag or null is passed', () => {
    assert.equal(detectDeviceLocale(null), DEFAULT_LOCALE);
    assert.equal(detectDeviceLocale(''), DEFAULT_LOCALE);
    assert.equal(detectDeviceLocale('fr-FR'), DEFAULT_LOCALE);
    assert.equal(detectDeviceLocale('vi-VN'), 'vi');
    assert.equal(detectDeviceLocale('en-GB'), 'en');
  });
});

describe('resolveInitialLocale', () => {
  it('is strictly pure and defaults to en when all inputs are empty', () => {
    assert.equal(resolveInitialLocale({}), 'en');
    assert.equal(
      resolveInitialLocale({
        userPreferredLanguage: null,
        storedLocale: null,
        deviceLocale: null,
      }),
      'en',
    );
  });

  it('enforces precedence userPreferredLanguage > storedLocale > deviceLocale > en', () => {
    assert.equal(
      resolveInitialLocale({
        userPreferredLanguage: 'en',
        storedLocale: 'vi',
        deviceLocale: 'vi-VN',
      }),
      'en',
    );
    assert.equal(
      resolveInitialLocale({
        userPreferredLanguage: null,
        storedLocale: 'vi',
        deviceLocale: 'en-US',
      }),
      'vi',
    );
    assert.equal(
      resolveInitialLocale({
        userPreferredLanguage: null,
        storedLocale: 'xx',
        deviceLocale: 'vi-VN',
      }),
      'vi',
    );
    assert.equal(
      resolveInitialLocale({
        userPreferredLanguage: 'viking',
        storedLocale: 'vi',
        deviceLocale: 'en-US',
      }),
      'vi',
    );
  });
});

describe('supportedLocalesAndStorageKeys', () => {
  it('exports expected web and shared storage keys and locale registry', () => {
    assert.equal(LOCALE_STORAGE_KEY, 'givemepic_locale');
    assert.equal(LANDING_LOCALE_STORAGE_KEY, 'givemepic_landing_locale');
    assert.deepEqual(
      SUPPORTED_LOCALES.map((item) => item.code),
      ['vi', 'en'],
    );
  });
});

describe('flattenCatalog', () => {
  it('flattens nested objects into a null-prototype map and rejects non-string leaves', () => {
    const flat = flattenCatalog({ a: { b: 'ok' } });
    assert.equal(Object.getPrototypeOf(flat), null);
    assert.equal(flat['a.b'], 'ok');
    assert.equal('toString' in flat, false);

    assert.throws(() => flattenCatalog({ bad: 123 as unknown as string }));
    assert.throws(() => flattenCatalog({ bad: null as unknown as string }));
    assert.throws(() => flattenCatalog({ bad: ['x'] as unknown as string }));
  });
});

describe('createTranslator', () => {
  const enFlat = flattenCatalog({
    items_one: '{count} item',
    items_other: '{count} items',
    greet: 'Hello {name}!',
    secondOrder: '{a} and {b}',
    onlyEn_one: '{count} note',
    onlyEn_other: '{count} notes',
  });
  const viFlat = flattenCatalog({
    items_one: '{count} mục',
    items_other: '{count} mục',
    greet: 'Xin chào {name}!',
  });

  const t = createTranslator({ en: enFlat, vi: viFlat }, 'en');

  it('falls back cleanly when Intl.PluralRules is unavailable (Hermes runtime)', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(Intl, 'PluralRules');
    try {
      Object.defineProperty(Intl, 'PluralRules', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      assert.equal(t('en', 'items', { count: 0 }), '0 items');
      assert.equal(t('en', 'items', { count: 1 }), '1 item');
      assert.equal(t('en', 'items', { count: 3 }), '3 items');
      assert.equal(t('vi', 'items', { count: 1 }), '1 mục');
      assert.equal(t('vi', 'onlyEn', { count: 1 }), '1 note');
      assert.equal(t('vi', 'onlyEn', { count: 2 }), '2 notes');
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(Intl, 'PluralRules', originalDescriptor);
      }
    }
  });

  it('resolves plural forms for count 0, 1, 2, 12 in en and vi', () => {
    assert.equal(t('en', 'items', { count: 0 }), '0 items');
    assert.equal(t('en', 'items', { count: 1 }), '1 item');
    assert.equal(t('en', 'items', { count: 2 }), '2 items');
    assert.equal(t('en', 'items', { count: 12 }), '12 items');

    assert.equal(t('vi', 'items', { count: 0 }), '0 mục');
    assert.equal(t('vi', 'items', { count: 1 }), '1 mục');
    assert.equal(t('vi', 'items', { count: 2 }), '2 mục');
    assert.equal(t('vi', 'items', { count: 12 }), '12 mục');
  });

  it('uses matched fallback catalog bcp47 for plural rules when primary locale misses key', () => {
    assert.equal(t('vi', 'onlyEn', { count: 1 }), '1 note');
    assert.equal(t('vi', 'onlyEn', { count: 2 }), '2 notes');
  });

  it('guards NaN counts and invalid locale tags without throwing', () => {
    assert.equal(t('en', 'items', { count: Number.NaN }), 'NaN items');
    assert.equal(t('invalid_locale!!!', 'onlyEn', { count: 1 }), '1 note');
    assert.equal(
      createTranslator({ 'not_a_tag!': enFlat }, 'en')('not_a_tag!', 'items', { count: 1 }),
      '1 item',
    );
  });

  it('blocks Object.prototype keys like toString', () => {
    assert.equal(t('en', 'toString'), 'toString');
    assert.equal(t('vi', 'constructor'), 'constructor');
    assert.equal(t('en', 'hasOwnProperty'), 'hasOwnProperty');
  });

  it('interpolates in a single pass immune to $& / $1 / $$ and second-order {otherKey}', () => {
    assert.equal(t('en', 'greet', { name: '$& $1 $$' }), 'Hello $& $1 $$!');
    assert.equal(
      t('en', 'secondOrder', { a: '{b}', b: 'SECOND' }),
      '{b} and SECOND',
    );
    assert.equal(t('en', 'greet'), 'Hello {name}!');
    assert.equal(t('en', 'missing.key'), 'missing.key');
  });
});

describe('web canonical catalogs (en.json <-> vi.json)', () => {
  const enNested = readCatalog(EN_CATALOG_PATH);
  const viNested = readCatalog(VI_CATALOG_PATH);
  const enFlat = flattenCatalog(enNested);
  const viFlat = flattenCatalog(viNested);

  it('contains all 17 required top-level namespaces', () => {
    assert.deepEqual(Object.keys(enNested).sort(), [...REQUIRED_NAMESPACES].sort());
    assert.deepEqual(Object.keys(viNested).sort(), [...REQUIRED_NAMESPACES].sort());
  });

  it('has strict key parity between en.json and vi.json', () => {
    const enKeys = Object.keys(enFlat).sort();
    const viKeys = Object.keys(viFlat).sort();
    assert.deepEqual(viKeys, enKeys);
  });

  it('pairs every *_one plural key with *_other and vice versa', () => {
    for (const [label, flat] of [
      ['en.json', enFlat],
      ['vi.json', viFlat],
    ] as const) {
      for (const key of Object.keys(flat)) {
        if (key.endsWith('_one')) {
          const sibling = `${key.slice(0, -4)}_other`;
          assert.equal(Object.hasOwn(flat, sibling), true, `${label} missing ${sibling} for ${key}`);
        } else if (key.endsWith('_other')) {
          const sibling = `${key.slice(0, -6)}_one`;
          assert.equal(Object.hasOwn(flat, sibling), true, `${label} missing ${sibling} for ${key}`);
        }
      }
    }
  });

  it('has matching placeholders, non-empty trimmed values, and zero middle-dot characters', () => {
    for (const key of Object.keys(enFlat)) {
      const enVal = enFlat[key];
      const viVal = viFlat[key];

      assert.ok(enVal.trim().length > 0, `en.json empty value at ${key}`);
      assert.ok(viVal.trim().length > 0, `vi.json empty value at ${key}`);
      assert.equal(enVal.includes('\u00B7'), false, `en.json contains middle-dot at ${key}: ${enVal}`);
      assert.equal(viVal.includes('\u00B7'), false, `vi.json contains middle-dot at ${key}: ${viVal}`);
      assert.deepEqual(
        extractPlaceholders(viVal),
        extractPlaceholders(enVal),
        `placeholder mismatch at ${key}: en=${enVal} vi=${viVal}`,
      );
    }
  });

  it('maps every STUDIO_OUTPUT_LANGUAGES code in exact order to catalog labels', () => {
    assert.deepEqual(
      STUDIO_OUTPUT_LANGUAGES.map((item) => item.code),
      ['auto', 'vi', 'en', 'ja', 'ko', 'zh', 'fr', 'de', 'es'],
    );
    for (const lang of STUDIO_OUTPUT_LANGUAGES) {
      const key = `studioOutputLanguage.${lang.code}`;
      assert.equal(Object.hasOwn(enFlat, key), true, `en.json missing ${key}`);
      assert.equal(Object.hasOwn(viFlat, key), true, `vi.json missing ${key}`);
    }
  });
});

describe('crossAppSharedNamespacesMatchMobileCatalogs', () => {
  it('matches mobile/src/locales/{en,vi}.json exactly on shared namespaces', () => {
    const webEn = readCatalog(EN_CATALOG_PATH);
    const webVi = readCatalog(VI_CATALOG_PATH);
    const mobileEn = readCatalog(MOBILE_EN_CATALOG_PATH);
    const mobileVi = readCatalog(MOBILE_VI_CATALOG_PATH);

    for (const ns of SHARED_CROSS_APP_NAMESPACES) {
      assert.deepEqual(webEn[ns], mobileEn[ns], `en.json mismatch in shared namespace "${ns}"`);
      assert.deepEqual(webVi[ns], mobileVi[ns], `vi.json mismatch in shared namespace "${ns}"`);
    }
  });
});

describe('localized relative time and SM-2 formatters', () => {
  const enFlat = flattenCatalog(readCatalog(EN_CATALOG_PATH));
  const viFlat = flattenCatalog(readCatalog(VI_CATALOG_PATH));
  const translate = createTranslator({ en: enFlat, vi: viFlat }, 'en');
  const enT = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
  const viT = (key: string, params?: Record<string, string | number>) => translate('vi', key, params);
  const now = Date.parse('2026-12-26T12:00:00.000Z');

  it('formatRelativeTimeLocalized handles invalid, future skew, boundaries, and 7d+ dates', () => {
    assert.equal(formatRelativeTimeLocalized('not-a-date', enT, 'en-US', now), '');
    assert.equal(formatRelativeTimeLocalized('2026-12-26T12:05:00.000Z', enT, 'en-US', now), 'Just now');
    assert.equal(formatRelativeTimeLocalized('2026-12-26T12:05:00.000Z', viT, 'vi-VN', now), 'Vừa xong');

    assert.equal(formatRelativeTimeLocalized('2026-12-26T11:59:01.000Z', enT, 'en-US', now), 'Just now');
    assert.equal(formatRelativeTimeLocalized('2026-12-26T11:59:00.000Z', enT, 'en-US', now), '1m ago');
    assert.equal(formatRelativeTimeLocalized('2026-12-26T11:59:00.000Z', viT, 'vi-VN', now), '1 phút trước');

    assert.equal(formatRelativeTimeLocalized('2026-12-26T11:01:00.000Z', enT, 'en-US', now), '59m ago');
    assert.equal(formatRelativeTimeLocalized('2026-12-26T11:00:00.000Z', enT, 'en-US', now), '1h ago');
    assert.equal(formatRelativeTimeLocalized('2026-12-26T10:00:00.000Z', viT, 'vi-VN', now), '2 giờ trước');

    assert.equal(formatRelativeTimeLocalized('2026-12-25T13:00:00.000Z', enT, 'en-US', now), '23h ago');
    assert.equal(formatRelativeTimeLocalized('2026-12-25T12:00:00.000Z', enT, 'en-US', now), '1d ago');
    assert.equal(formatRelativeTimeLocalized('2026-12-20T12:00:00.000Z', enT, 'en-US', now), '6d ago');
    assert.equal(formatRelativeTimeLocalized('2026-12-20T12:00:00.000Z', viT, 'vi-VN', now), '6 ngày trước');

    const olderIso = '2026-12-19T12:00:00.000Z';
    assert.equal(
      formatRelativeTimeLocalized(olderIso, enT, 'en-US', now),
      new Date(Date.parse(olderIso)).toLocaleDateString('en-US'),
    );
    assert.equal(
      formatRelativeTimeLocalized(olderIso, viT, 'vi-VN', now),
      new Date(Date.parse(olderIso)).toLocaleDateString('vi-VN'),
    );
  });

  it('formatSm2IntervalLocalized matches SM-2 math and guards NaN/Infinity', () => {
    const fresh = { repetitions: 0, intervalDays: 0, easeFactor: 2.5 };
    assert.equal(formatSm2IntervalLocalized(fresh, 'again', enT), '10m');
    assert.equal(formatSm2IntervalLocalized(fresh, 'again', viT), '10 phút');
    assert.equal(formatSm2IntervalLocalized(fresh, 'good', enT), '1d');
    assert.equal(formatSm2IntervalLocalized(fresh, 'good', viT), '1 ngày');
    assert.equal(formatSm2IntervalLocalized(fresh, 'easy', enT), '4d');

    const rep1 = { repetitions: 1, intervalDays: 1, easeFactor: 2.5 };
    assert.equal(formatSm2IntervalLocalized(rep1, 'good', enT), '6d');
    assert.equal(formatSm2IntervalLocalized(rep1, 'good', viT), '6 ngày');

    const rep2 = { repetitions: 2, intervalDays: 6, easeFactor: 2.5 };
    assert.equal(formatSm2IntervalLocalized(rep2, 'hard', enT), '12d');
    assert.equal(formatSm2IntervalLocalized(rep2, 'good', enT), '15d');
    assert.equal(formatSm2IntervalLocalized(rep2, 'easy', enT), '20d');

    assert.equal(
      formatSm2IntervalLocalized(
        { repetitions: Number.NaN, intervalDays: Number.NaN, easeFactor: Number.NaN },
        'good',
        enT,
      ),
      '1d',
    );
    assert.equal(
      formatSm2IntervalLocalized(
        { repetitions: Number.POSITIVE_INFINITY, intervalDays: Number.NaN, easeFactor: Number.NaN },
        'easy',
        viT,
      ),
      '4 ngày',
    );
  });

  it('formatNextReviewLocalized and formatReviewInLocalized handle Due, units, and rounding boundaries', () => {
    assert.equal(formatNextReviewLocalized('', enT, now), 'Due');
    assert.equal(formatNextReviewLocalized('2026-12-26T12:00:00.000Z', viT, now), 'Đến hạn');
    assert.equal(formatReviewInLocalized('bad-date', enT, now), 'Due');
    assert.equal(formatReviewInLocalized('2026-12-26T12:00:00.000Z', viT, now), 'Đến hạn');

    assert.equal(formatNextReviewLocalized('2026-12-26T12:15:00.000Z', enT, now), 'In 15m');
    assert.equal(formatNextReviewLocalized('2026-12-26T12:59:45.000Z', enT, now), 'In 1h');
    assert.equal(formatNextReviewLocalized('2026-12-27T11:45:00.000Z', enT, now), 'In 1d');
    assert.equal(formatNextReviewLocalized('2027-01-01T12:00:00.000Z', enT, now), 'In 6d');
    assert.equal(formatNextReviewLocalized('2027-01-01T12:00:00.000Z', viT, now), 'Sau 6 ngày');

    assert.equal(formatReviewInLocalized('2026-12-26T12:15:00.000Z', enT, now), 'Review in 15m');
    assert.equal(formatReviewInLocalized('2026-12-26T12:59:45.000Z', enT, now), 'Review in 1h');
    assert.equal(formatReviewInLocalized('2026-12-27T11:45:00.000Z', enT, now), 'Review in 1d');
    assert.equal(formatReviewInLocalized('2027-01-01T12:00:00.000Z', enT, now), 'Review in 6d');
    assert.equal(formatReviewInLocalized('2027-01-01T12:00:00.000Z', viT, now), 'Ôn sau 6 ngày');
  });

  it('computeEarliestNextReviewLocalized returns null if empty or any card due, else earliest label', () => {
    assert.equal(computeEarliestNextReviewLocalized([], enT, now), null);
    assert.equal(
      computeEarliestNextReviewLocalized(
        [
          { nextReviewAt: '2026-12-28T12:00:00.000Z' },
          { nextReviewAt: '2026-12-26T11:59:59.000Z' },
        ],
        enT,
        now,
      ),
      null,
    );
    assert.equal(
      computeEarliestNextReviewLocalized(
        [
          { nextReviewAt: '2027-01-02T12:00:00.000Z' },
          { nextReviewAt: '2027-01-01T12:00:00.000Z' },
        ],
        viT,
        now,
      ),
      'Sau 6 ngày',
    );
  });
});
