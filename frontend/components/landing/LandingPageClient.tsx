"use client";

import Image from "next/image";
import Link from "next/link";
import {
    useCallback,
    useEffect,
    useState,
    useSyncExternalStore,
    type CSSProperties,
    type ReactNode,
} from "react";
import {
    ArrowRight,
    Check,
    ChevronDown,
    Download,
    FileStack,
    Globe,
    GraduationCap,
    QrCode,
    ScanSearch,
    ShieldCheck,
    Sigma,
    Smartphone,
    WifiOff,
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
    type LandingBentoItem,
    type LandingLocale,
} from "@/lib/landing-i18n";
import BlurText from "@/components/BlurText";
import DotGrid from "@/components/DotGrid";
import SpotlightCard from "@/components/SpotlightCard";
import { PhoneScrollytellingHero } from "@/components/landing/PhoneScrollytellingHero";
import { ResonanceBackdrop } from "@/components/landing/ResonanceBackdrop";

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

function getSafeAndroidApkUrl(): string | null {
    const raw = process.env.NEXT_PUBLIC_ANDROID_APK_URL?.trim();
    if (!raw || !raw.startsWith("https://")) {
        return null;
    }
    try {
        const parsed = new URL(raw);
        return parsed.protocol === "https:" ? parsed.toString() : null;
    } catch {
        return null;
    }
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
                <WifiOff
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

const FLAT_CARD_STYLE = {
    "--spotlight-card-surface": "var(--color-surface)",
    "--spotlight-card-border": "var(--color-border)",
    "--spotlight-card-shadow": "none",
} as CSSProperties;

const PRO_CARD_STYLE = {
    "--spotlight-card-surface": "color-mix(in srgb, var(--color-primary-soft) 28%, var(--color-surface))",
    "--spotlight-card-border": "color-mix(in srgb, var(--color-primary) 45%, transparent)",
    "--spotlight-card-shadow": "none",
} as CSSProperties;

function renderBentoIcon(id: LandingBentoItem["id"]): ReactNode {
    switch (id) {
        case "capture":
            return <WifiOff className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />;
        case "ocr":
            return <Sigma className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />;
        case "askAi":
            return <ScanSearch className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />;
        case "studio":
            return <GraduationCap className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />;
    }
}

function AppleLogoIcon({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
            <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
        </svg>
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
    const [showIosGuide, setShowIosGuide] = useState(false);

    const copy = LANDING_COPY[locale];
    const androidApkUrl = getSafeAndroidApkUrl();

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
            className="relative min-h-full overflow-x-clip bg-canvas text-ink selection:bg-primary-soft selection:text-ink"
        >
            {/* ── Full-Page Interactive React Bits DotGrid Backdrop ── */}
            <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-0 z-0"
            >
                <DotGrid
                    dotSize={3}
                    gap={26}
                    baseColor="#d3dff3"
                    activeColor="#0050cb"
                    proximity={110}
                    strength={0.6}
                    shockRadius={180}
                    shockStrength={2.5}
                    swell={0.55}
                    stretch={0.18}
                    glow={0.3}
                    opacity={0.78}
                    intro={false}
                    mouseInteraction={!reducedMotion}
                    clickShock={!reducedMotion}
                    reducedMotion={reducedMotion}
                />
            </div>

            {/* ── Sticky Navigation Bar ── */}
            <header className="sticky top-0 z-40 border-b border-border bg-surface/85 backdrop-blur-md">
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

                    <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
                        <a
                            href="#story"
                            className="rounded-lg px-3 py-2 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            {copy.nav.links.story}
                        </a>
                        <a
                            href="#features"
                            className="rounded-lg px-3 py-2 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            {copy.nav.links.features}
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

            <main className="relative z-10">
                {/* ── Phone-in-Hand Classroom Scrollytelling Hero & 3-Chapter Story (#story) ── */}
                <PhoneScrollytellingHero
                    locale={locale}
                    isAuthenticated={isAuthenticated}
                    reducedMotion={reducedMotion}
                />

                {/* ── Quiet Capability Strip ── */}
                <div className="border-t border-border bg-surface/75 py-5 backdrop-blur-[2px]">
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

                {/* ── Asymmetric 4-Card Bento Features (#features) ── */}
                <section
                    id="features"
                    className="scroll-mt-16 border-t border-border bg-transparent py-16 sm:py-22"
                >
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <div className="max-w-xl">
                            <BlurText
                                as="h2"
                                text={copy.sections.bentoTitle}
                                animateBy="words"
                                delay={45}
                                stepDuration={0.32}
                                blur={6}
                                distance={14}
                                reducedMotion={reducedMotion}
                                className="text-balance text-2xl font-bold leading-[1.18] tracking-[-0.025em] text-ink sm:text-3xl"
                            />
                        </div>

                        <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-12">
                            {copy.bento.map((item, idx) => {
                                const spanClass =
                                    idx === 0 || idx === 3 ? "lg:col-span-7" : "lg:col-span-5";
                                return (
                                    <SpotlightCard
                                        key={item.id}
                                        theme="light"
                                        reducedMotion={reducedMotion}
                                        spotlightColor="rgba(0, 80, 203, 0.14)"
                                        spotlightSize={280}
                                        intensity={0.32}
                                        borderGlow={0.75}
                                        style={FLAT_CARD_STYLE}
                                        className={`rounded-2xl p-6 sm:p-7 ${spanClass}`}
                                    >
                                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                                            {renderBentoIcon(item.id)}
                                        </div>
                                        <h3 className="mt-4 text-lg font-bold tracking-[-0.015em] text-ink">
                                            {item.title}
                                        </h3>
                                        <p className="mt-2 max-w-[58ch] text-sm leading-relaxed text-ink-secondary">
                                            {item.description}
                                        </p>
                                    </SpotlightCard>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* ── Multi-Platform (Web, iOS PWA, Android APK) & Privacy (#platforms) ── */}
                <section
                    id="platforms"
                    className="scroll-mt-16 border-t border-border bg-surface/65 py-16 sm:py-22"
                >
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <div className="mx-auto max-w-xl text-center">
                            <h2 className="text-balance text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
                                {copy.sections.platformsTitle}
                            </h2>
                        </div>

                        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
                            {/* Web App */}
                            <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6">
                                <div>
                                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                                        <Globe className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                                    </div>
                                    <h3 className="mt-4 text-base font-bold text-ink">
                                        {copy.platforms.web.name}
                                    </h3>
                                    <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                                        {copy.platforms.web.description}
                                    </p>
                                </div>
                                <div className="mt-5">
                                    <Link
                                        href={primaryHref}
                                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                    >
                                        <span>
                                            {isAuthenticated
                                                ? copy.platforms.web.ctaAuth
                                                : copy.platforms.web.ctaGuest}
                                        </span>
                                        <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                    </Link>
                                </div>
                            </div>

                            {/* iOS PWA */}
                            <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6">
                                <div>
                                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                                        <AppleLogoIcon className="h-5 w-5" />
                                    </div>
                                    <h3 className="mt-4 text-base font-bold text-ink">
                                        {copy.platforms.ios.name}
                                    </h3>
                                    <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                                        {copy.platforms.ios.description}
                                    </p>

                                    {showIosGuide && (
                                        <ol className="mt-4 space-y-2 border-t border-border pt-4 text-xs leading-relaxed text-ink-secondary">
                                            {copy.platforms.ios.steps.map((step, idx) => (
                                                <li key={step} className="flex items-start gap-2">
                                                    <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary-soft font-mono text-[10px] font-semibold text-primary tabular-nums">
                                                        {idx + 1}
                                                    </span>
                                                    <span>{step}</span>
                                                </li>
                                            ))}
                                        </ol>
                                    )}
                                </div>
                                <div className="mt-5">
                                    <button
                                        type="button"
                                        aria-expanded={showIosGuide}
                                        onClick={() => setShowIosGuide((prev) => !prev)}
                                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-surface-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                    >
                                        <span>{copy.platforms.ios.toggleLabel}</span>
                                        <ChevronDown
                                            className={`h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-200 ${
                                                showIosGuide ? "rotate-180 text-primary" : ""
                                            }`}
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                        />
                                    </button>
                                </div>
                            </div>

                            {/* Android APK */}
                            <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6">
                                <div>
                                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                                        <Smartphone className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                                    </div>
                                    <h3 className="mt-4 text-base font-bold text-ink">
                                        {copy.platforms.android.name}
                                    </h3>
                                    <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                                        {copy.platforms.android.description}
                                    </p>
                                </div>
                                <div className="mt-5">
                                    {androidApkUrl ? (
                                        <a
                                            href={androidApkUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                        >
                                            <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                            <span>{copy.platforms.android.downloadLabel}</span>
                                        </a>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled
                                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface-subtle px-4 text-sm font-semibold text-ink-muted cursor-not-allowed"
                                        >
                                            <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                            <span>{copy.platforms.android.comingSoonLabel}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Quiet single-line Privacy Pledge */}
                        <p className="mx-auto mt-7 flex max-w-2xl items-center justify-center gap-2 text-center text-xs leading-relaxed text-ink-secondary sm:text-[13px]">
                            <ShieldCheck className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                            <span>{copy.platforms.privacyBody}</span>
                        </p>
                    </div>
                </section>

                {/* ── Transparent Freemium Pricing (#pricing) ── */}
                <section
                    id="pricing"
                    className="scroll-mt-16 border-t border-border bg-surface-subtle/40 py-16 sm:py-24"
                >
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <div className="mx-auto max-w-2xl text-center">
                            <h2 className="text-balance text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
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
                            <SpotlightCard
                                theme="light"
                                reducedMotion={reducedMotion}
                                spotlightColor="rgba(0, 80, 203, 0.08)"
                                spotlightSize={260}
                                intensity={0.22}
                                borderGlow={0.55}
                                style={FLAT_CARD_STYLE}
                                className="flex flex-col justify-between rounded-2xl p-6 sm:p-7"
                            >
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
                            </SpotlightCard>

                            {/* Pro Plan (Flat-by-default DESIGN.md highlight: full 1px border + soft tint) */}
                            <SpotlightCard
                                theme="light"
                                reducedMotion={reducedMotion}
                                spotlightColor="rgba(0, 80, 203, 0.16)"
                                spotlightSize={280}
                                intensity={0.32}
                                borderGlow={0.85}
                                style={PRO_CARD_STYLE}
                                className="flex flex-col justify-between rounded-2xl p-6 sm:p-7"
                            >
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
                            </SpotlightCard>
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
                    className="scroll-mt-16 border-t border-border bg-transparent py-16 sm:py-24"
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

                {/* ── Calm Cobalt Wash Final CTA Band with Resonance Arcs ── */}
                <section className="bg-transparent pb-16 pt-2 sm:pb-24">
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-primary-soft/60 px-6 py-10 sm:px-10 sm:py-12">
                            <ResonanceBackdrop variant="cta" reducedMotion={reducedMotion} />
                            <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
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
            <footer className="relative z-10 border-t border-border bg-surface/85 py-8 backdrop-blur-[2px]">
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
