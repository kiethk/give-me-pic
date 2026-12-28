"use client";

import { Check, Globe } from "lucide-react";
import { SUPPORTED_LOCALES, type UiLocale } from "@/lib/i18n";
import { useI18n } from "@/components/I18nProvider";

export function LanguageToggleChip({
  className = "",
  variant = "dark",
  syncRemote = true,
}: {
  className?: string;
  variant?: "dark" | "light";
  syncRemote?: boolean;
}) {
  const { locale, t, setLocale } = useI18n();
  const isLight = variant === "light";

  return (
    <div
      role="group"
      aria-label={t("language.label")}
      className={`inline-flex shrink-0 items-center rounded-lg border p-0.5 ${
        isLight
          ? "border-border bg-surface-subtle"
          : "border-surface/25 bg-ink/60 backdrop-blur-sm"
      } ${className}`}
    >
      {SUPPORTED_LOCALES.map((item) => {
        const active = locale === item.code;
        return (
          <button
            key={item.code}
            type="button"
            onClick={() => void setLocale(item.code, { syncRemote })}
            aria-pressed={active}
            aria-label={item.nativeLabel}
            className={`inline-flex min-h-[34px] min-w-[36px] items-center justify-center rounded-md px-2.5 font-mono text-xs font-semibold uppercase transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
              isLight
                ? active
                  ? "bg-surface text-primary shadow-sm focus-visible:ring-primary/30"
                  : "bg-transparent text-ink-secondary hover:text-ink focus-visible:ring-primary/30"
                : active
                  ? "bg-surface text-primary shadow-sm focus-visible:ring-primary-soft/60"
                  : "bg-transparent text-surface/80 hover:text-surface focus-visible:ring-primary-soft/60"
            }`}
          >
            {item.code.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}

export interface LanguageSelectProps {
  id?: string;
  className?: string;
  disabled?: boolean;
  showSyncError?: boolean;
}

export function LanguageSelect({
  id = "language-select",
  className = "",
  disabled = false,
  showSyncError = true,
}: LanguageSelectProps) {
  const { locale, t, setLocale, syncError } = useI18n();

  return (
    <div className={className}>
      <select
        id={id}
        value={locale}
        disabled={disabled}
        aria-label={t("language.label")}
        onChange={(event) => {
          const next = event.target.value as UiLocale;
          void setLocale(next);
        }}
        className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium text-ink transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {SUPPORTED_LOCALES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.nativeLabel}
          </option>
        ))}
      </select>
      {showSyncError && syncError && (
        <p role="status" className="mt-1.5 text-xs text-warning">
          {syncError}
        </p>
      )}
    </div>
  );
}

export interface LanguageMenuOptionProps {
  onSelect?: () => void;
  variant?: "menu" | "sheet";
}

export function LanguageMenuOption({
  onSelect,
  variant = "menu",
}: LanguageMenuOptionProps) {
  const { locale, t, setLocale } = useI18n();

  const handleChoose = (code: UiLocale) => {
    void setLocale(code);
    onSelect?.();
  };

  if (variant === "sheet") {
    return (
      <div className="border-t border-border pt-2 mt-2">
        <div className="flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-ink-muted">
          <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{t("language.label")}</span>
        </div>
        <div role="menu" aria-label={t("language.chooseLanguage")} className="space-y-0.5">
          {SUPPORTED_LOCALES.map((item) => {
            const checked = locale === item.code;
            return (
              <button
                key={item.code}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                onClick={() => handleChoose(item.code)}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-4 py-2.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                  checked
                    ? "bg-primary-soft font-semibold text-primary"
                    : "font-medium text-ink hover:bg-surface-hover"
                }`}
              >
                <span>{item.nativeLabel}</span>
                {checked && <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="border-t border-border mt-1.5 pt-1.5">
      <div className="flex items-center gap-2 px-2.5 py-1 text-[11px] font-semibold text-ink-muted">
        <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>{t("language.label")}</span>
      </div>
      <div role="group" aria-label={t("language.label")}>
      {SUPPORTED_LOCALES.map((item) => {
        const checked = locale === item.code;
        return (
          <button
            key={item.code}
            type="button"
            role="menuitemradio"
            aria-checked={checked}
            onClick={() => handleChoose(item.code)}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
              checked
                ? "bg-primary-soft font-semibold text-primary"
                : "font-medium text-ink hover:bg-surface-hover"
            }`}
          >
            <span>{item.nativeLabel}</span>
            {checked && <Check className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />}
          </button>
        );
      })}
      </div>
    </div>
  );
}
