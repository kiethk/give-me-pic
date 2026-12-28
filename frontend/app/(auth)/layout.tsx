"use client";

import Image from "next/image";
import Link from "next/link";
import { useI18n } from "@/components/I18nProvider";
import { LanguageToggleChip } from "@/components/LanguageSwitcher";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden bg-ink px-4 py-8 sm:px-6 sm:py-12">
      {/* ── Background photo (visible on both Mobile and Desktop) ── */}
      <div className="fixed inset-0 z-0">
        <Image
          src="/login-background.png"
          alt={t("auth.brandImageAlt")}
          fill
          priority
          sizes="100vw"
          className="object-cover object-center scale-105"
        />
        {/* Deep Slate Ink scrim so the photo shows through with strong text contrast */}
        <div className="absolute inset-0 bg-gradient-to-b from-ink/85 via-ink/75 to-ink/90" />
      </div>

      {/* ── Language Switcher (top-right) ── */}
      <div className="fixed right-4 top-4 z-20 sm:right-6 sm:top-6">
        <LanguageToggleChip />
      </div>

      {/* ── Content container ── */}
      <div className="relative z-10 flex w-full max-w-5xl items-center justify-between gap-10 lg:gap-16">
        {/* Left Branding (Desktop only) */}
        <div className="hidden max-w-lg flex-1 flex-col justify-between text-surface lg:flex">
          <div>
            <div className="inline-flex items-center gap-2.5 rounded-xl border border-surface/20 bg-ink/60 px-3.5 py-1.5">
              <Image src="/icons/icon-192x192.png" alt="Logo" width={28} height={28} className="h-7 w-7 rounded-md object-cover" priority />
              <span className="text-base font-bold tracking-tight text-surface">Give Me Pic</span>
            </div>

            <div className="mt-12">
              <h1 className="mt-4 text-4xl font-extrabold leading-[1.15] tracking-tight text-surface xl:text-5xl">
                {t("auth.brandTaglineLine1")} <br />
                <span className="text-primary-soft">
                  {t("auth.brandTaglineLine2")}
                </span>
              </h1>

              <p className="mt-4 text-sm leading-relaxed text-primary-soft/90">
                {t("auth.brandDescription")}
              </p>
            </div>
          </div>

          <div className="mt-16 border-t border-surface/15 pt-4 text-xs text-primary-soft/75">
            {t("auth.brandFooter")}
          </div>
        </div>

        {/* Right Auth Box (Centered on Mobile, Right on Desktop) */}
        <div className="mx-auto w-full max-w-[380px] lg:mx-0">
          {/* Mobile Top Logo Badge */}
          <div className="mb-4 flex flex-col items-center justify-center gap-1.5 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-surface/20 bg-ink/60 p-2">
              <Image src="/icons/icon-192x192.png" alt="Logo" width={32} height={32} className="h-8 w-8 rounded-lg object-cover" priority />
            </div>
            <span className="text-base font-semibold tracking-tight text-surface">Give Me Pic</span>
          </div>

          {/* Children: Login or Register card */}
          {children}

          <div className="mt-4 flex items-center justify-center gap-4 text-xs text-primary-soft/80">
            <Link href="/terms" className="hover:text-surface hover:underline">
              {t("legal.termsTitle")}
            </Link>
            <Link href="/privacy" className="hover:text-surface hover:underline">
              {t("legal.privacyTitle")}
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
