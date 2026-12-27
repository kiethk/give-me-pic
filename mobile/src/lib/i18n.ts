import en from '../locales/en.json';
import vi from '../locales/vi.json';
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  STUDIO_OUTPUT_LANGUAGES,
  SUPPORTED_LOCALES,
  createTranslator,
  detectDeviceLocale,
  flattenCatalog,
  normalizeUiLocale,
  resolveInitialLocale,
  type LocaleMeta,
  type NestedCatalog,
  type StripPluralSuffix,
  type StudioOutputLanguageCode,
  type StudioOutputLanguageMeta,
  type TranslationParams,
  type UiLocale,
} from './i18n-engine.ts';
import {
  computeEarliestNextReviewLocalized,
  computeEarliestReviewInLocalized,
  formatNextReviewLocalized,
  formatRelativeTimeLocalized,
  formatReviewInLocalized,
  formatSm2IntervalLocalized,
} from './i18n-format.ts';

type FlattenKeys<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : FlattenKeys<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type TranslationKey = StripPluralSuffix<FlattenKeys<typeof en>>;

export type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string;

const CATALOGS = {
  en: flattenCatalog(en as NestedCatalog),
  vi: flattenCatalog(vi as NestedCatalog),
};

const rawTranslate = createTranslator(CATALOGS, DEFAULT_LOCALE);

export function translate(
  locale: UiLocale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  return rawTranslate(locale, key, params);
}

export function createBoundT(locale: UiLocale): TranslateFn {
  return (key: TranslationKey, params?: TranslationParams): string =>
    rawTranslate(locale, key, params);
}

// Compile-time type verification for plural base keys and formatter assignability.
const _keyTypeChecks = [
  'time.minutesAgo' satisfies TranslationKey,
  'subjects.itemCount' satisfies TranslationKey,
] as const;

const _formatterAssignabilityCheck = () => {
  const boundT = createBoundT('vi');
  formatRelativeTimeLocalized('', boundT, 'vi-VN');
  formatSm2IntervalLocalized({ repetitions: 0, intervalDays: 0, easeFactor: 2.5 }, 'good', boundT);
  formatNextReviewLocalized('', boundT);
  formatReviewInLocalized('', boundT);
  computeEarliestNextReviewLocalized([], boundT);
  computeEarliestReviewInLocalized([], boundT);
};

void _keyTypeChecks;
void _formatterAssignabilityCheck;

export {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  STUDIO_OUTPUT_LANGUAGES,
  SUPPORTED_LOCALES,
  detectDeviceLocale,
  normalizeUiLocale,
  resolveInitialLocale,
};

export type {
  LocaleMeta,
  StudioOutputLanguageCode,
  StudioOutputLanguageMeta,
  TranslationParams,
  UiLocale,
};
