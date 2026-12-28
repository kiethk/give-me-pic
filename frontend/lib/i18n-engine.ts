export type UiLocale = 'en' | 'vi';

export type LocaleDirection = 'ltr' | 'rtl';

export interface LocaleMeta {
  code: UiLocale;
  nativeLabel: string;
  englishLabel: string;
  bcp47: string;
  dir: LocaleDirection;
}

export type StudioOutputLanguageCode =
  | 'auto'
  | 'vi'
  | 'en'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'fr'
  | 'de'
  | 'es';

export interface StudioOutputLanguageMeta {
  code: StudioOutputLanguageCode;
  nativeLabel: string;
  englishLabel: string;
}

export type TranslationParams = Record<string, string | number>;

export type FlatCatalog = Record<string, string>;

export interface NestedCatalog {
  [key: string]: string | NestedCatalog;
}

export type StripPluralSuffix<K extends string> =
  K extends `${infer Base}_${'zero' | 'one' | 'two' | 'few' | 'many' | 'other'}`
    ? Base
    : K;

export const SUPPORTED_LOCALES: readonly LocaleMeta[] = [
  {
    code: 'vi',
    nativeLabel: 'Tiếng Việt',
    englishLabel: 'Vietnamese',
    bcp47: 'vi-VN',
    dir: 'ltr',
  },
  {
    code: 'en',
    nativeLabel: 'English',
    englishLabel: 'English',
    bcp47: 'en-US',
    dir: 'ltr',
  },
] as const;

export const DEFAULT_LOCALE: UiLocale = 'en';

export const LOCALE_STORAGE_KEY = 'givemepic_locale';

export const LANDING_LOCALE_STORAGE_KEY = 'givemepic_landing_locale';

export const STUDIO_OUTPUT_LANGUAGES: readonly StudioOutputLanguageMeta[] = [
  { code: 'auto', nativeLabel: 'Auto', englishLabel: 'Auto' },
  { code: 'vi', nativeLabel: 'Tiếng Việt', englishLabel: 'Vietnamese' },
  { code: 'en', nativeLabel: 'English', englishLabel: 'English' },
  { code: 'ja', nativeLabel: '日本語', englishLabel: 'Japanese' },
  { code: 'ko', nativeLabel: '한국어', englishLabel: 'Korean' },
  { code: 'zh', nativeLabel: '中文', englishLabel: 'Simplified Chinese' },
  { code: 'fr', nativeLabel: 'Français', englishLabel: 'French' },
  { code: 'de', nativeLabel: 'Deutsch', englishLabel: 'German' },
  { code: 'es', nativeLabel: 'Español', englishLabel: 'Spanish' },
] as const;

const BCP47_POSIX_PATTERN = /^[a-z]{2}(?:[-_][a-z0-9]{2,8})*$/i;
const PLACEHOLDER_PATTERN = /\{([a-zA-Z0-9_]+)\}/g;

const pluralRulesCache = new Map<string, Intl.PluralRules>();

function getBcp47ForLocale(locale: string): string {
  const matched = SUPPORTED_LOCALES.find((item) => item.code === locale);
  return matched ? matched.bcp47 : locale;
}

function selectPluralCategory(tag: string, count: number): string {
  if (typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') {
    const cached = pluralRulesCache.get(tag);
    if (cached) return cached.select(count);

    try {
      const rules = new Intl.PluralRules(tag);
      pluralRulesCache.set(tag, rules);
      return rules.select(count);
    } catch {
      try {
        const fallbackTag = 'en-US';
        const fallbackCached = pluralRulesCache.get(fallbackTag);
        if (fallbackCached) return fallbackCached.select(count);
        const fallbackRules = new Intl.PluralRules(fallbackTag);
        pluralRulesCache.set(fallbackTag, fallbackRules);
        return fallbackRules.select(count);
      } catch {
        // Fall through to pure-JS rule below.
      }
    }
  }

  const primary = tag.trim().split(/[-_]/)[0]?.toLowerCase();
  if (primary === 'vi' || primary === 'ja' || primary === 'ko' || primary === 'zh') {
    return 'other';
  }
  return count === 1 ? 'one' : 'other';
}

export function normalizeUiLocale(raw: string | null | undefined): UiLocale | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !BCP47_POSIX_PATTERN.test(trimmed)) return null;

  const primary = trimmed.split(/[-_]/)[0]?.toLowerCase();
  if (!primary) return null;

  const matched = SUPPORTED_LOCALES.find((item) => item.code === primary);
  return matched ? matched.code : null;
}

export function detectDeviceLocale(tag?: string | null): UiLocale {
  let candidate: string | null | undefined = tag;
  if (tag === undefined) {
    try {
      candidate = Intl.DateTimeFormat().resolvedOptions().locale;
    } catch {
      return DEFAULT_LOCALE;
    }
  }
  return normalizeUiLocale(candidate) ?? DEFAULT_LOCALE;
}

export function resolveInitialLocale(opts: {
  userPreferredLanguage?: string | null;
  storedLocale?: string | null;
  deviceLocale?: string | null;
}): UiLocale {
  return (
    normalizeUiLocale(opts.userPreferredLanguage) ??
    normalizeUiLocale(opts.storedLocale) ??
    normalizeUiLocale(opts.deviceLocale) ??
    DEFAULT_LOCALE
  );
}

export function flattenCatalog(catalog: NestedCatalog): FlatCatalog {
  const result: FlatCatalog = Object.create(null);

  const walk = (node: NestedCatalog, prefix: string) => {
    for (const key of Object.keys(node)) {
      const value = node[key];
      const fullKey = prefix ? `${prefix}.${key}` : key;
      if (typeof value === 'string') {
        result[fullKey] = value;
      } else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        walk(value as NestedCatalog, fullKey);
      } else {
        throw new TypeError(`Invalid catalog leaf value at "${fullKey}": expected string`);
      }
    }
  };

  walk(catalog, '');
  return result;
}

export function extractPlaceholders(template: string): string[] {
  const found = new Set<string>();
  const regex = new RegExp(PLACEHOLDER_PATTERN.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(template)) !== null) {
    if (match[1]) found.add(match[1]);
  }
  return [...found].sort();
}

function lookupTemplate(
  catalog: FlatCatalog,
  localeCode: string,
  key: string,
  params?: TranslationParams,
): string | undefined {
  const hasCount = params !== undefined && typeof params.count === 'number';
  const hasFiniteCount = hasCount && Number.isFinite(params.count);

  if (hasFiniteCount) {
    const category = selectPluralCategory(getBcp47ForLocale(localeCode), params.count as number);
    const categoryKey = `${key}_${category}`;
    if (Object.hasOwn(catalog, categoryKey)) {
      return catalog[categoryKey];
    }
    const otherKey = `${key}_other`;
    if (Object.hasOwn(catalog, otherKey)) {
      return catalog[otherKey];
    }
  }

  if (Object.hasOwn(catalog, key)) {
    return catalog[key];
  }

  if (hasCount) {
    const otherKey = `${key}_other`;
    if (Object.hasOwn(catalog, otherKey)) {
      return catalog[otherKey];
    }
  }

  return undefined;
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(PLACEHOLDER_PATTERN, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  );
}

export function createTranslator(
  catalogs: Record<string, FlatCatalog>,
  fallbackLocale: UiLocale = DEFAULT_LOCALE,
): (locale: string, key: string, params?: TranslationParams) => string {
  return (locale: string, key: string, params?: TranslationParams): string => {
    let template: string | undefined;

    if (locale !== fallbackLocale && Object.hasOwn(catalogs, locale)) {
      template = lookupTemplate(catalogs[locale], locale, key, params);
    }

    if (template === undefined && Object.hasOwn(catalogs, fallbackLocale)) {
      template = lookupTemplate(catalogs[fallbackLocale], fallbackLocale, key, params);
    }

    if (template === undefined) {
      return key;
    }

    return interpolate(template, params);
  };
}
