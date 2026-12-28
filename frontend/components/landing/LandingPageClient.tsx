"use client";

import Image from "next/image";
import Link from "next/link";
import {
    useCallback,
    useEffect,
    useState,
    useSyncExternalStore,
    type ReactNode,
} from "react";
import {
    ArrowRight,
    Check,
    ChevronDown,
    FileStack,
    QrCode,
    ScanSearch,
    Sigma,
} from "lucide-react";
import { updatePreferredLanguage } from "@/lib/api-client";
import {
    LANDING_LOCALE_STORAGE_KEY,
    LOCALE_STORAGE_KEY,
    LOCALE_SYNC_EVENT,
    normalizeUiLocale,
} from "@/lib/i18n-sync";
import {
    LANDING_COPY,
    type LandingLocale,
} from "@/lib/landing-i18n";
import { PhoneScrollytellingHero } from "@/components/landing/PhoneScrollytellingHero";

export interface LandingPageClientProps {
    isAuthenticated: boolean;
}

let inMemoryLocale: LandingLocale | null = null;
let isDispatchingSelf = false;

function subscribeLocale(onStoreChange: () => void): () => void {
    if (typeof window === "undefined") {
        return () => {};
    }

    const handleStorage = (event: StorageEvent) => {
        if (
            event.key === null ||
            event.key === LANDING_LOCALE_STORAGE_KEY ||
            event.key === LOCALE_STORAGE_KEY
        ) {
            inMemoryLocale = null;
            onStoreChange();
        }
    };

    const handleSyncEvent = (event: Event) => {
        if (!isDispatchingSelf) {
            inMemoryLocale = null;
            if (event instanceof CustomEvent) {
                const detailLocale = normalizeUiLocale(
                    (event.detail as { locale?: unknown } | null)?.locale as
                        | string
                        | null
                        | undefined
                );
                if (detailLocale) {
                    inMemoryLocale = detailLocale;
                }
            }
        }
        onStoreChange();
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener(LOCALE_SYNC_EVENT, handleSyncEvent);
    return () => {
        window.removeEventListener("storage", handleStorage);
        window.removeEventListener(LOCALE_SYNC_EVENT, handleSyncEvent);
    };
}

function getLocaleSnapshot(): LandingLocale {
    if (inMemoryLocale) {
        return inMemoryLocale;
    }
    if (typeof window === "undefined") {
        return "vi";
    }
    try {
        const appRaw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        const landingRaw = window.localStorage.getItem(LANDING_LOCALE_STORAGE_KEY);
        return normalizeUiLocale(appRaw) ?? normalizeUiLocale(landingRaw) ?? "vi";
    } catch {
        return "vi";
    }
}

function getLocaleServerSnapshot(): LandingLocale {
    return "vi";
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
    }
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", onStoreChange);
        return () => mediaQuery.removeEventListener("change", onStoreChange);
    }
    mediaQuery.addListener(onStoreChange);
    return () => mediaQuery.removeListener(onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot(): boolean {
    return false;
}

function renderCapabilityIcon(index: number): ReactNode {
    switch (index) {
        case 0:
            return (
                <FileStack
                    className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                    strokeWidth={1.75}
                    aria-hidden="true"
                />
            );
        case 1:
            return (
                <Sigma
                    className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                    strokeWidth={1.75}
                    aria-hidden="true"
                />
            );
        case 2:
            return (
                <ScanSearch
                    className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                    strokeWidth={1.75}
                    aria-hidden="true"
                />
            );
        default:
            return (
                <QrCode
                    className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                    strokeWidth={1.75}
                    aria-hidden="true"
                />
            );
    }
}

function renderQuotaText(line: string): ReactNode {
    const parts = line.split(/(\b\d+(?:,\d+)*(?:\s?(?:MB|GB))?\b)/g);
    return parts.map((part, idx) =>
        /^\d+(?:,\d+)*(?:\s?(?:MB|GB))?$/.test(part) ? (
            <span key={idx} className="font-mono font-semibold text-ink tabular-nums">
                {part}
            </span>
        ) : (
            <span key={idx}>{part}</span>
        )
    );
}

interface LocaleToggleProps {
    locale: LandingLocale;
    onSelect: (next: LandingLocale) => void;
    compact?: boolean;
}

function LocaleToggle({ locale, onSelect, compact = false }: LocaleToggleProps) {
    return (
        <div
            role="group"
            aria-label="Language"
            className="inline-flex shrink-0 items-center rounded-lg border border-border bg-canvas p-0.5"
        >
            {(["vi", "en"] as const).map((code) => {
                const active = locale === code;
                return (
                    <button
                        key={code}
                        type="button"
                        onClick={() => onSelect(code)}
                        aria-pressed={active}
                        className={`inline-flex items-center justify-center rounded-md font-mono text-xs font-semibold uppercase transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                            compact
                                ? "min-h-[44px] min-w-[36px] px-2 sm:min-h-[32px] sm:px-2.5"
                                : "min-h-[44px] min-w-[34px] px-2 sm:min-h-[34px] sm:px-2.5"
                        } ${
                            active
                                ? "border border-border-strong bg-surface text-primary"
                                : "border border-transparent bg-transparent text-ink-secondary hover:text-ink"
                        }`}
                    >
                        {code.toUpperCase()}
                    </button>
                );
            })}
        </div>
    );
}

export function LandingPageClient({ isAuthenticated }: LandingPageClientProps) {
    const locale = useSyncExternalStore(
        subscribeLocale,
        getLocaleSnapshot,
        getLocaleServerSnapshot
    );
    const reducedMotion = useSyncExternalStore(
        subscribeReducedMotion,
        getReducedMotionSnapshot,
        getReducedMotionServerSnapshot
    );

    const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
    const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

    const copy = LANDING_COPY[locale];

    useEffect(() => {
        document.documentElement.lang = locale;
    }, [locale]);

    const handleSetLocale = useCallback(
        (nextLocale: LandingLocale) => {
            inMemoryLocale = nextLocale;
            if (typeof window !== "undefined") {
                try {
                    window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
                    window.localStorage.setItem(LANDING_LOCALE_STORAGE_KEY, nextLocale);
                } catch {
                    // Ignore storage quota or privacy-mode errors
                }
                isDispatchingSelf = true;
                try {
                    window.dispatchEvent(
                        new CustomEvent(LOCALE_SYNC_EVENT, { detail: { locale: nextLocale } })
                    );
                } finally {
                    isDispatchingSelf = false;
                }
            }
            if (isAuthenticated) {
                void updatePreferredLanguage(nextLocale).catch(() => {});
            }
        },
        [isAuthenticated]
    );

    const primaryHref = isAuthenticated ? "/dashboard/chat" : "/register";

    return (
        <div
            id="top"
            className="min-h-full overflow-x-clip bg-canvas text-ink selection:bg-primary-soft selection:text-ink"
        >
            {/* ── Sticky Navigation Bar ── */}
            <header className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur-md">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
                    <a
                        href="#top"
                        className="flex shrink-0 items-center gap-2 rounded-lg py-1 pr-1 transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                        <Image
                            src="/icons/icon-192x192.png"
                            alt={copy.nav.brandName}
                            width={28}
                            height={28}
                            className="h-7 w-7 shrink-0 rounded-lg object-cover"
                            priority
                        />
                        <span className="whitespace-nowrap text-sm font-bold tracking-tight text-ink sm:text-[15px]">
                            {copy.nav.brandName}
                        </span>
                    </a>

                    <nav
                        aria-label="Primary"
                        className="hidden items-center gap-1 md:flex"
                    >
                        <a
                            href="#story"
                            className="rounded-lg px-3 py-2 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            {copy.nav.links.story}
                        </a>
                        <a
                            href="#pricing"
                            className="rounded-lg px-3 py-2 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            {copy.nav.links.pricing}
                        </a>
                        <a
                            href="#faq"
                            className="rounded-lg px-3 py-2 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            {copy.nav.links.faq}
                        </a>
                    </nav>

                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
                        <LocaleToggle locale={locale} onSelect={handleSetLocale} />

                        {isAuthenticated ? (
                            <Link
                                href="/dashboard/chat"
                                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-2.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[36px] sm:px-3.5 sm:text-[13px]"
                            >
                                <span className="sm:hidden">
                                    {locale === "en" ? "Workspace" : "Vào app"}
                                </span>
                                <span className="hidden sm:inline">{copy.nav.openWorkspace}</span>
                                <ArrowRight
                                    className="h-3.5 w-3.5 shrink-0"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                            </Link>
                        ) : (
                            <>
                                <Link
                                    href="/login"
                                    className="hidden min-h-[36px] items-center justify-center whitespace-nowrap rounded-lg px-3 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:inline-flex"
                                >
                                    {copy.nav.signIn}
                                </Link>
                                <Link
                                    href="/register"
                                    className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-primary px-3 text-xs font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[36px] sm:px-3.5 sm:text-[13px]"
                                >
                                    {copy.nav.startFree}
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            </header>

            <main>
                {/* ── Phone-in-Hand Classroom Scrollytelling Hero & 3-Chapter Story (#story) ── */}
                <PhoneScrollytellingHero
                    locale={locale}
                    isAuthenticated={isAuthenticated}
                    reducedMotion={reducedMotion}
                />

                {/* ── Quiet Capability Strip ── */}
                <div className="border-t border-border bg-surface py-5">
                    <ul className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-2.5 px-4 sm:px-6 lg:px-8">
                        {copy.hero.capabilities.map((capability, idx) => (
                            <li
                                key={capability}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary"
                            >
                                {renderCapabilityIcon(idx)}
                                <span>{capability}</span>
                            </li>
                        ))}
                    </ul>
                </div>

                {/* ── Transparent Freemium Pricing (#pricing) ── */}
                <section
                    id="pricing"
                    className="scroll-mt-16 border-t border-border bg-surface-subtle/40 py-16 sm:py-24"
                >
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <div className="mx-auto max-w-2xl text-center">
                            <h2 className="text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
                                {copy.pricing.title}
                            </h2>
                            <p className="mt-3 text-sm leading-relaxed text-ink-secondary sm:text-base">
                                {copy.pricing.subtitle}
                            </p>

                            <div className="mt-7 flex justify-center">
                                <div
                                    role="group"
                                    aria-label={`${copy.pricing.monthlyLabel} / ${copy.pricing.yearlyLabel}`}
                                    className="inline-flex flex-wrap items-center justify-center gap-1 rounded-xl border border-border bg-surface p-1"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={billingCycle === "monthly"}
                                        onClick={() => setBillingCycle("monthly")}
                                        className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[38px] sm:text-sm ${
                                            billingCycle === "monthly"
                                                ? "bg-primary text-white"
                                                : "bg-transparent text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                        }`}
                                    >
                                        {copy.pricing.monthlyLabel}
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={billingCycle === "yearly"}
                                        onClick={() => setBillingCycle("yearly")}
                                        className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[38px] sm:text-sm ${
                                            billingCycle === "yearly"
                                                ? "bg-primary text-white"
                                                : "bg-transparent text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                        }`}
                                    >
                                        {copy.pricing.yearlyLabel}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="mx-auto mt-10 grid max-w-4xl grid-cols-1 gap-6 md:grid-cols-2">
                            {/* Free Plan */}
                            <article className="flex flex-col justify-between rounded-xl border border-border bg-surface p-6 sm:p-7">
                                <div>
                                    <div className="flex items-center justify-between gap-3">
                                        <h3 className="text-lg font-bold tracking-tight text-ink">
                                            {copy.pricing.free.name}
                                        </h3>
                                        <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                                            {copy.pricing.free.badge}
                                        </span>
                                    </div>

                                    <div className="mt-4 flex items-baseline gap-1.5">
                                        <span className="font-sans text-3xl font-bold tracking-[-0.03em] text-ink tabular-nums sm:text-4xl">
                                            {copy.pricing.free.priceLabel}
                                        </span>
                                        <span className="text-sm text-ink-secondary">
                                            {copy.pricing.perMonthSuffix}
                                        </span>
                                    </div>

                                    <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                                        {copy.pricing.free.description}
                                    </p>

                                    <ul className="mt-6 space-y-3 border-t border-border pt-5">
                                        {copy.pricing.free.items.map((item) => (
                                            <li
                                                key={item}
                                                className="flex items-start gap-2.5 text-sm leading-snug text-ink-secondary"
                                            >
                                                <Check
                                                    className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary"
                                                    strokeWidth={1.75}
                                                    aria-hidden="true"
                                                />
                                                <span>{renderQuotaText(item)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div className="mt-8">
                                    <Link
                                        href={isAuthenticated ? "/dashboard/chat" : "/register"}
                                        className="flex min-h-[44px] w-full items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                    >
                                        {isAuthenticated
                                            ? copy.pricing.free.ctaAuth
                                            : copy.pricing.free.ctaGuest}
                                    </Link>
                                </div>
                            </article>

                            {/* Pro Plan (Flat-by-default DESIGN.md highlight: full 1px border + soft tint) */}
                            <article className="flex flex-col justify-between rounded-xl border border-primary/50 bg-primary-soft/25 p-6 sm:p-7">
                                <div>
                                    <div className="flex items-center justify-between gap-3">
                                        <h3 className="text-lg font-bold tracking-tight text-ink">
                                            {copy.pricing.pro.name}
                                        </h3>
                                        <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-white">
                                            {copy.pricing.pro.badge}
                                        </span>
                                    </div>

                                    <div className="mt-4 flex items-baseline gap-1.5">
                                        <span className="font-sans text-3xl font-bold tracking-[-0.03em] text-ink tabular-nums sm:text-4xl">
                                            {billingCycle === "monthly"
                                                ? copy.pricing.pro.monthlyPriceLabel
                                                : copy.pricing.pro.yearlyPriceLabel}
                                        </span>
                                        <span className="text-sm text-ink-secondary">
                                            {billingCycle === "monthly"
                                                ? copy.pricing.perMonthSuffix
                                                : copy.pricing.perYearSuffix}
                                        </span>
                                    </div>

                                    <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                                        {copy.pricing.pro.description}
                                    </p>

                                    <ul className="mt-6 space-y-3 border-t border-border pt-5">
                                        {copy.pricing.pro.items.map((item) => (
                                            <li
                                                key={item}
                                                className="flex items-start gap-2.5 text-sm leading-snug text-ink-secondary"
                                            >
                                                <Check
                                                    className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                                                    strokeWidth={1.75}
                                                    aria-hidden="true"
                                                />
                                                <span>{renderQuotaText(item)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div className="mt-8">
                                    <Link
                                        href={isAuthenticated ? "/dashboard/profile" : "/register"}
                                        className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                    >
                                        {isAuthenticated
                                            ? copy.pricing.pro.ctaAuth
                                            : copy.pricing.pro.ctaGuest}
                                    </Link>
                                </div>
                            </article>
                        </div>

                        <p className="mx-auto mt-6 flex max-w-2xl items-center justify-center gap-2 text-center text-xs leading-relaxed text-ink-secondary sm:text-[13px]">
                            <QrCode
                                className="h-4 w-4 shrink-0 text-primary"
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                            <span>{copy.pricing.paymentNote}</span>
                        </p>
                    </div>
                </section>

                {/* ── FAQ Accordion (#faq) ── */}
                <section
                    id="faq"
                    className="scroll-mt-16 border-t border-border bg-canvas py-16 sm:py-24"
                >
                    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
                        <div>
                            <h2 className="text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
                                {copy.sections.faqTitle}
                            </h2>
                        </div>

                        <div className="mt-8 divide-y divide-border rounded-xl border border-border bg-surface">
                            {copy.faq.map((item, idx) => {
                                const isOpen = openFaqIndex === idx;
                                const buttonId = `faq-button-${idx}`;
                                const panelId = `faq-panel-${idx}`;
                                return (
                                    <div key={item.question}>
                                        <button
                                            id={buttonId}
                                            type="button"
                                            aria-expanded={isOpen}
                                            aria-controls={panelId}
                                            onClick={() =>
                                                setOpenFaqIndex((prev) => (prev === idx ? null : idx))
                                            }
                                            className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-ink transition-colors duration-150 hover:bg-surface-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30 sm:px-6 sm:text-[15px]"
                                        >
                                            <span>{item.question}</span>
                                            <ChevronDown
                                                className={`h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-200 ${
                                                    isOpen ? "rotate-180 text-primary" : ""
                                                }`}
                                                strokeWidth={1.75}
                                                aria-hidden="true"
                                            />
                                        </button>
                                        <div
                                            id={panelId}
                                            role="region"
                                            aria-labelledby={buttonId}
                                            inert={!isOpen}
                                            className={`grid transition-[grid-template-rows,visibility] duration-200 ease-out motion-reduce:transition-none ${
                                                isOpen
                                                    ? "visible grid-rows-[1fr]"
                                                    : "invisible grid-rows-[0fr]"
                                            }`}
                                        >
                                            <div className="min-h-0 overflow-hidden">
                                                <div className="px-5 pb-5 text-sm leading-relaxed text-ink-secondary sm:px-6">
                                                    {item.answer}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* ── Calm Cobalt Wash Final CTA Band ── */}
                <section className="bg-canvas pb-16 pt-2 sm:pb-24">
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <div className="rounded-2xl border border-primary/20 bg-primary-soft/60 px-6 py-10 sm:px-10 sm:py-12">
                            <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                                <div className="max-w-xl">
                                    <h2 className="text-xl font-bold tracking-[-0.015em] text-ink sm:text-2xl">
                                        {copy.finalCta.title}
                                    </h2>
                                    <p className="mt-2.5 text-sm leading-relaxed text-ink/80 sm:text-[15px]">
                                        {copy.finalCta.subtitle}
                                    </p>
                                </div>

                                <Link
                                    href={primaryHref}
                                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                >
                                    <span>
                                        {isAuthenticated
                                            ? copy.finalCta.ctaAuth
                                            : copy.finalCta.ctaGuest}
                                    </span>
                                    <ArrowRight
                                        className="h-4 w-4 shrink-0"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                </Link>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            {/* ── Minimal Footer ── */}
            <footer className="border-t border-border bg-surface py-8">
                <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
                    <div className="flex items-center gap-3">
                        <Image
                            src="/icons/icon-192x192.png"
                            alt={copy.nav.brandName}
                            width={28}
                            height={28}
                            className="h-7 w-7 shrink-0 rounded-lg object-cover"
                        />
                        <div>
                            <p className="text-sm font-bold tracking-tight text-ink">
                                {copy.nav.brandName}
                            </p>
                            <p className="text-xs text-ink-secondary">{copy.footer.tagline}</p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                        <LocaleToggle locale={locale} onSelect={handleSetLocale} compact />

                        {isAuthenticated ? (
                            <Link
                                href="/dashboard/chat"
                                className="inline-flex min-h-[44px] items-center text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[32px] sm:text-[13px]"
                            >
                                {copy.footer.openWorkspace}
                            </Link>
                        ) : (
                            <>
                                <Link
                                    href="/login"
                                    className="inline-flex min-h-[44px] items-center text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[32px] sm:text-[13px]"
                                >
                                    {copy.footer.signIn}
                                </Link>
                                <Link
                                    href="/register"
                                    className="inline-flex min-h-[44px] items-center text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[32px] sm:text-[13px]"
                                >
                                    {copy.footer.register}
                                </Link>
                            </>
                        )}

                        <Link
                            href={`/terms?lang=${locale}`}
                            className="inline-flex min-h-[44px] items-center text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[32px] sm:text-[13px]"
                        >
                            {copy.footer.terms}
                        </Link>
                        <Link
                            href={`/privacy?lang=${locale}`}
                            className="inline-flex min-h-[44px] items-center text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:min-h-[32px] sm:text-[13px]"
                        >
                            {copy.footer.privacy}
                        </Link>

                        <span className="font-mono text-xs text-ink-secondary">
                            {copy.footer.copyright}
                        </span>
                    </div>
                </div>
            </footer>
        </div>
    );
}
