"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import { LanguageToggleChip } from "@/components/LanguageSwitcher";
import { normalizeUiLocale } from "@/lib/i18n";

export type LegalDocKind = "terms" | "privacy";

function LangQuerySync() {
  const searchParams = useSearchParams();
  const { setLocale } = useI18n();
  const appliedRef = useRef(false);

  useEffect(() => {
    if (appliedRef.current) return;
    appliedRef.current = true;
    const raw = searchParams.get("lang");
    const parsed = normalizeUiLocale(raw);
    if (parsed) {
      void setLocale(parsed, { syncRemote: false });
    }
  }, [searchParams, setLocale]);

  return null;
}

export function LegalDocumentView({ kind }: { kind: LegalDocKind }) {
  const { t, locale } = useI18n();

  const isTerms = kind === "terms";
  const sections = isTerms
    ? [
        { title: t("legal.termsSection1Title"), body: t("legal.termsSection1Body") },
        { title: t("legal.termsSection2Title"), body: t("legal.termsSection2Body") },
        { title: t("legal.termsSection3Title"), body: t("legal.termsSection3Body") },
        { title: t("legal.termsSection4Title"), body: t("legal.termsSection4Body") },
        { title: t("legal.termsSection5Title"), body: t("legal.termsSection5Body") },
      ]
    : [
        { title: t("legal.privacySection1Title"), body: t("legal.privacySection1Body") },
        { title: t("legal.privacySection2Title"), body: t("legal.privacySection2Body") },
        { title: t("legal.privacySection3Title"), body: t("legal.privacySection3Body") },
        { title: t("legal.privacySection4Title"), body: t("legal.privacySection4Body") },
        { title: t("legal.privacySection5Title"), body: t("legal.privacySection5Body") },
      ];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Suspense fallback={null}>
        <LangQuerySync />
      </Suspense>

      <header className="sticky top-0 z-10 border-b border-border bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("legal.backHome")}</span>
          </Link>
          <LanguageToggleChip variant="light" syncRemote={false} />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <Link
            href={`/terms?lang=${locale}`}
            className={`inline-flex min-h-[36px] items-center rounded-full px-4 text-xs font-semibold transition-colors ${
              isTerms
                ? "bg-primary text-surface"
                : "border border-border bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink"
            }`}
          >
            {t("legal.termsTitle")}
          </Link>
          <Link
            href={`/privacy?lang=${locale}`}
            className={`inline-flex min-h-[36px] items-center rounded-full px-4 text-xs font-semibold transition-colors ${
              !isTerms
                ? "bg-primary text-surface"
                : "border border-border bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink"
            }`}
          >
            {t("legal.privacyTitle")}
          </Link>
        </div>

        <article className="rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-sm">
          <div className="flex items-start gap-3 border-b border-border pb-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-ink">
                {isTerms ? t("legal.termsTitle") : t("legal.privacyTitle")}
              </h1>
              <p className="mt-1 font-mono text-xs text-ink-muted">
                {t("legal.lastUpdated", { version: "2026-12-28" })}
              </p>
            </div>
          </div>

          <p className="mt-5 text-sm leading-relaxed text-ink-secondary">
            {isTerms ? t("legal.termsIntro") : t("legal.privacyIntro")}
          </p>

          <div className="mt-6 space-y-6">
            {sections.map((section) => (
              <section key={section.title} className="space-y-2">
                <h2 className="text-base font-semibold text-ink">{section.title}</h2>
                <p className="text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                  {section.body}
                </p>
              </section>
            ))}
          </div>

          <div className="mt-8 border-t border-border pt-5 text-xs text-ink-muted">
            {t("legal.contactNote")}
          </div>
        </article>
      </main>
    </div>
  );
}
