"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowRight, Camera, RotateCcw } from "lucide-react";
import { LANDING_COPY, type LandingChapterCopy, type LandingLocale } from "@/lib/landing-i18n";
import { PhoneScreenViews } from "@/components/landing/PhoneScreenViews";
import { ResonanceBackdrop } from "@/components/landing/ResonanceBackdrop";
import {
    CAPTURE_SCROLL_TARGET,
    CHAPTER_SCROLL_TARGETS,
    HAND_LAYER_CSS,
    THUMB_POSE,
    THUMB_TRANSFORM_ORIGIN,
    clampUnit,
    computeScrollytellingFrame,
    type PhoneScreenId,
} from "@/components/landing/scrollytelling-math";

export interface PhoneScrollytellingHeroProps {
    locale: LandingLocale;
    isAuthenticated: boolean;
    reducedMotion: boolean;
}

const CHAPTER_TO_SCREEN: readonly [PhoneScreenId, PhoneScreenId, PhoneScreenId] = [
    "upload",
    "askAi",
    "studio",
];

const HEADER_OFFSET_PX = 64;

const STAGE_SIZE_VARS = {
    "--phone-h": "clamp(460px, calc((100svh - 64px) * 0.68), 540px)",
    "--phone-w": "calc(var(--phone-h) * 0.484)",
} as CSSProperties;

const HAND_IMG_BASE_STYLE: CSSProperties = {
    width: `${HAND_LAYER_CSS.widthPct}%`,
    left: `${HAND_LAYER_CSS.leftPct}%`,
    top: `${HAND_LAYER_CSS.topPct}%`,
};

const THUMB_REST_TRANSFORM = `translate3d(${THUMB_POSE.restTranslateXPct}%, ${THUMB_POSE.restTranslateYPct}%, 0) rotate(${THUMB_POSE.restRotateDeg}deg)`;
const THUMB_TAP_TRANSFORM = `translate3d(${THUMB_POSE.tapTranslateXPct}%, ${THUMB_POSE.tapTranslateYPct}%, 0) rotate(${THUMB_POSE.tapRotateDeg}deg)`;

interface ScrollTriggerBounds {
    start: number;
    end: number;
}

interface VerticalStepRailProps {
    chapters: readonly [LandingChapterCopy, LandingChapterCopy, LandingChapterCopy];
    activeIndex: 0 | 1 | 2;
    ariaLabel: string;
    testIdPrefix?: string;
    onSelect: (index: 0 | 1 | 2) => void;
}

/**
 * Clean Apple/Linear typographic vertical step list — ZERO bordered cards,
 * active step shows crisp title + 1 plain sentence beside a Cobalt vertical bar,
 * inactive steps collapse gently so the entire 3-step story scans in 2 seconds.
 */
function VerticalStepRail({
    chapters,
    activeIndex,
    ariaLabel,
    testIdPrefix = "chapter-pill",
    onSelect,
}: VerticalStepRailProps) {
    return (
        <div role="group" aria-label={ariaLabel} className="mt-7 space-y-1">
            {chapters.map((chapter, index) => {
                const idx = index as 0 | 1 | 2;
                const active = activeIndex === idx;
                return (
                    <button
                        key={chapter.step}
                        type="button"
                        data-testid={`${testIdPrefix}-${index + 1}`}
                        aria-pressed={active}
                        onClick={() => onSelect(idx)}
                        className="group relative flex w-full items-start gap-4 py-3.5 pl-5 pr-2 text-left transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-lg"
                    >
                        {/* Minimal Vertical Cobalt Progress Line */}
                        <span
                            aria-hidden="true"
                            className={`absolute bottom-2 left-0 top-2 w-[2px] rounded-full transition-colors duration-200 ${
                                active
                                    ? "bg-primary"
                                    : "bg-border group-hover:bg-border-strong"
                            }`}
                        />

                        <span
                            className={`mt-1 shrink-0 font-mono text-xs font-semibold tabular-nums transition-colors duration-200 ${
                                active ? "text-primary" : "text-ink-muted"
                            }`}
                        >
                            {chapter.step}
                        </span>

                        <div className="min-w-0 flex-1">
                            <span
                                className={`block leading-snug tracking-[-0.015em] transition-colors duration-200 ${
                                    active
                                        ? "text-lg font-bold text-ink sm:text-xl"
                                        : "text-base font-medium text-ink-muted group-hover:text-ink-secondary"
                                }`}
                            >
                                {chapter.title}
                            </span>

                            <div
                                className={`grid transition-[grid-template-rows,opacity] duration-250 ease-out motion-reduce:transition-none ${
                                    active
                                        ? "grid-rows-[1fr] opacity-100"
                                        : "grid-rows-[0fr] opacity-0"
                                }`}
                            >
                                <div className="min-h-0 overflow-hidden">
                                    <p className="pt-2 text-[15px] leading-relaxed text-ink-secondary">
                                        {chapter.description}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </button>
                );
            })}
        </div>
    );
}

export function PhoneScrollytellingHero({
    locale,
    isAuthenticated,
    reducedMotion,
}: PhoneScrollytellingHeroProps) {
    const copy = LANDING_COPY[locale];
    const primaryHref = isAuthenticated ? "/dashboard/chat" : "/register";
    const primaryHeroLabel = isAuthenticated
        ? copy.hero.primaryCtaAuth
        : copy.hero.primaryCtaGuest;

    const [activeScreen, setActiveScreen] = useState<PhoneScreenId>("camera");
    const [activeChapter, setActiveChapter] = useState<0 | 1 | 2>(0);

    const [mobilePhase, setMobilePhase] = useState<"ready" | "tapping" | "captured">("ready");
    const [mobileTourChapter, setMobileTourChapter] = useState<0 | 1 | 2>(0);
    const [reducedChapter, setReducedChapter] = useState<0 | 1 | 2>(0);

    const desktopTrackRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const backdropRef = useRef<HTMLDivElement | null>(null);
    const resonanceLayerRef = useRef<HTMLDivElement | null>(null);
    const vignetteRef = useRef<HTMLDivElement | null>(null);
    const heroRef = useRef<HTMLDivElement | null>(null);
    const leftColRef = useRef<HTMLDivElement | null>(null);
    const phoneRigRef = useRef<HTMLDivElement | null>(null);
    const handBackRef = useRef<HTMLImageElement | null>(null);
    const handThumbRef = useRef<HTMLImageElement | null>(null);
    const thumbShadowRef = useRef<HTMLDivElement | null>(null);
    const captureCaptionRef = useRef<HTMLDivElement | null>(null);
    const focusBracketsRef = useRef<HTMLDivElement | null>(null);
    const shutterBtnRef = useRef<HTMLDivElement | null>(null);
    const shutterRippleRef = useRef<HTMLDivElement | null>(null);
    const flashOverlayRef = useRef<HTMLDivElement | null>(null);
    const ocrScanBarRef = useRef<HTMLDivElement | null>(null);

    const activeScreenRef = useRef<PhoneScreenId>("camera");
    const activeChapterRef = useRef<0 | 1 | 2>(0);
    const stRef = useRef<ScrollTriggerBounds | null>(null);
    const mobileTimersRef = useRef<number[]>([]);

    const clearMobileTimers = useCallback(() => {
        for (const id of mobileTimersRef.current) {
            window.clearTimeout(id);
        }
        mobileTimersRef.current = [];
    }, []);

    useEffect(() => {
        return () => clearMobileTimers();
    }, [clearMobileTimers]);

    const handleMobileCapture = useCallback(() => {
        if (mobilePhase === "captured") {
            clearMobileTimers();
            setMobilePhase("ready");
            return;
        }
        clearMobileTimers();
        setMobilePhase("tapping");
        const t1 = window.setTimeout(() => {
            setMobilePhase("captured");
        }, 420);
        mobileTimersRef.current.push(t1);
    }, [clearMobileTimers, mobilePhase]);

    // Lazily load GSAP + ScrollTrigger ONLY when !reducedMotion
    useEffect(() => {
        if (reducedMotion || typeof window === "undefined") {
            return;
        }

        let cancelled = false;
        let mm: { revert: () => void } | null = null;

        const applyFrame = (rawProgress: number) => {
            const stageEl = stageRef.current;
            if (!stageEl) return;

            const stageW = stageEl.clientWidth;
            const stageH = stageEl.clientHeight;
            if (stageW === 0 || stageH === 0) return;

            const frame = computeScrollytellingFrame(rawProgress, false);
            stageEl.dataset.timelineProgress = frame.progress.toFixed(3);

            if (backdropRef.current) {
                backdropRef.current.style.opacity = frame.backdropOpacity.toFixed(3);
                backdropRef.current.style.filter =
                    frame.backdropBlurPx > 0.05
                        ? `blur(${frame.backdropBlurPx.toFixed(2)}px)`
                        : "none";
            }

            if (resonanceLayerRef.current) {
                const resonanceOpacity = clampUnit(0.15 + (1 - frame.backdropOpacity) * 0.85);
                resonanceLayerRef.current.style.opacity = resonanceOpacity.toFixed(3);
            }

            if (vignetteRef.current) {
                vignetteRef.current.style.opacity = frame.vignetteOpacity.toFixed(3);
            }

            if (heroRef.current) {
                heroRef.current.style.opacity = frame.heroOpacity.toFixed(3);
                heroRef.current.style.transform = `translate3d(0, ${frame.heroTranslateY.toFixed(
                    1
                )}px, 0)`;
                heroRef.current.style.pointerEvents = frame.heroOpacity > 0.15 ? "auto" : "none";
            }

            if (leftColRef.current) {
                leftColRef.current.style.opacity = frame.leftColumnOpacity.toFixed(3);
                const lift = (1 - frame.leftColumnOpacity) * 20;
                leftColRef.current.style.transform = `translate3d(0, ${lift.toFixed(1)}px, 0)`;
                leftColRef.current.style.pointerEvents =
                    frame.leftColumnOpacity > 0.2 ? "auto" : "none";
            }

            if (phoneRigRef.current) {
                const startPeekY = stageH * 0.46;
                const ty = (1 - frame.phoneRaiseProgress) * startPeekY;
                const maxRightOffset = Math.min(290, Math.max(200, stageW * 0.21));
                const tx = frame.phoneGlideX * maxRightOffset;
                phoneRigRef.current.style.transform = `translate3d(${tx.toFixed(
                    1
                )}px, ${ty.toFixed(
                    1
                )}px, 0) perspective(1200px) rotateY(${frame.phoneRotateYDeg.toFixed(
                    2
                )}deg) rotateX(${frame.phoneRotateXDeg.toFixed(
                    2
                )}deg) scale(${frame.phoneScale.toFixed(3)})`;
            }

            if (handBackRef.current) {
                handBackRef.current.style.opacity = frame.handOpacity.toFixed(3);
                handBackRef.current.style.transform = `translate3d(0, ${frame.handTranslateY.toFixed(
                    1
                )}px, 0)`;
            }

            if (handThumbRef.current) {
                const tap = frame.thumbTapProgress;
                const txPct =
                    THUMB_POSE.restTranslateXPct +
                    (THUMB_POSE.tapTranslateXPct - THUMB_POSE.restTranslateXPct) * tap;
                const tyPct =
                    THUMB_POSE.restTranslateYPct +
                    (THUMB_POSE.tapTranslateYPct - THUMB_POSE.restTranslateYPct) * tap;
                const rot =
                    THUMB_POSE.restRotateDeg +
                    (THUMB_POSE.tapRotateDeg - THUMB_POSE.restRotateDeg) * tap;
                handThumbRef.current.style.opacity = frame.handOpacity.toFixed(3);
                handThumbRef.current.style.transform = `translate3d(0, ${frame.handTranslateY.toFixed(
                    1
                )}px, 0) translate3d(${txPct.toFixed(2)}%, ${tyPct.toFixed(
                    2
                )}%, 0) rotate(${rot.toFixed(2)}deg)`;
            }

            if (thumbShadowRef.current) {
                thumbShadowRef.current.style.opacity = (
                    frame.thumbShadowOpacity * frame.handOpacity
                ).toFixed(3);
                const shadowScale = 1.18 - 0.28 * frame.thumbTapProgress;
                thumbShadowRef.current.style.transform = `scale(${shadowScale.toFixed(3)})`;
            }

            if (captureCaptionRef.current) {
                captureCaptionRef.current.style.opacity = frame.captureCaptionOpacity.toFixed(3);
            }

            if (focusBracketsRef.current) {
                focusBracketsRef.current.style.transform = `scale(${frame.focusBracketScale.toFixed(
                    3
                )})`;
            }
            if (shutterBtnRef.current) {
                shutterBtnRef.current.style.transform = frame.shutterPressed
                    ? "scale(0.84)"
                    : "scale(1)";
            }
            if (shutterRippleRef.current) {
                shutterRippleRef.current.style.opacity = frame.shutterRippleOpacity.toFixed(3);
                shutterRippleRef.current.style.transform = `scale(${frame.shutterRippleScale.toFixed(
                    3
                )})`;
            }
            if (flashOverlayRef.current) {
                flashOverlayRef.current.style.opacity = frame.flashOpacity.toFixed(3);
            }
            if (ocrScanBarRef.current) {
                ocrScanBarRef.current.style.top = `${(frame.ocrScanProgress * 92).toFixed(1)}%`;
            }

            if (frame.activeScreen !== activeScreenRef.current) {
                activeScreenRef.current = frame.activeScreen;
                setActiveScreen(frame.activeScreen);
            }
            if (frame.activeChapterIndex !== activeChapterRef.current) {
                activeChapterRef.current = frame.activeChapterIndex;
                setActiveChapter(frame.activeChapterIndex);
            }
        };

        const resetImperativeStyles = () => {
            stRef.current = null;
            if (stageRef.current) {
                stageRef.current.dataset.timelineProgress = "0.000";
            }
            const clearNodes = [
                backdropRef.current,
                resonanceLayerRef.current,
                vignetteRef.current,
                heroRef.current,
                leftColRef.current,
                phoneRigRef.current,
                handBackRef.current,
                handThumbRef.current,
                thumbShadowRef.current,
                captureCaptionRef.current,
                focusBracketsRef.current,
                shutterBtnRef.current,
                shutterRippleRef.current,
                flashOverlayRef.current,
                ocrScanBarRef.current,
            ];
            for (const el of clearNodes) {
                if (el) {
                    el.style.transform = "";
                    el.style.opacity = "";
                    el.style.filter = "";
                    el.style.pointerEvents = "";
                }
            }
            if (ocrScanBarRef.current) {
                ocrScanBarRef.current.style.top = "";
            }
        };

        void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
            ([{ default: gsap }, { ScrollTrigger }]) => {
                if (cancelled) return;
                gsap.registerPlugin(ScrollTrigger);

                const matchMedia = gsap.matchMedia();
                mm = matchMedia;

                matchMedia.add(
                    "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
                    () => {
                        const trackEl = desktopTrackRef.current;
                        if (!trackEl) return;

                        const proxy = { p: 0 };
                        const tween = gsap.to(proxy, {
                            p: 1,
                            ease: "none",
                            scrollTrigger: {
                                trigger: trackEl,
                                start: `top ${HEADER_OFFSET_PX}px`,
                                end: "bottom bottom",
                                scrub: 0.75,
                                invalidateOnRefresh: true,
                                onRefresh: (self) => {
                                    stRef.current = { start: self.start, end: self.end };
                                    proxy.p = self.progress;
                                    applyFrame(proxy.p);
                                },
                            },
                            onUpdate: () => {
                                applyFrame(proxy.p);
                            },
                        });

                        const st = tween.scrollTrigger;
                        if (st) {
                            stRef.current = { start: st.start, end: st.end };
                            proxy.p = st.progress;
                        }
                        applyFrame(proxy.p);

                        return () => {
                            tween.kill();
                            resetImperativeStyles();
                        };
                    }
                );
            }
        );

        return () => {
            cancelled = true;
            if (mm) {
                mm.revert();
            }
        };
    }, [reducedMotion]);

    const scrollToTrackFraction = useCallback((fraction: number) => {
        if (typeof window === "undefined") return;
        const clamped = clampUnit(fraction);

        let startY = 0;
        let endY = 1;
        if (stRef.current && stRef.current.end > stRef.current.start) {
            startY = stRef.current.start;
            endY = stRef.current.end;
        } else if (desktopTrackRef.current) {
            const trackTop = desktopTrackRef.current.getBoundingClientRect().top + window.scrollY;
            startY = Math.max(0, trackTop - HEADER_OFFSET_PX);
            endY = Math.max(
                startY + 1,
                trackTop + desktopTrackRef.current.offsetHeight - window.innerHeight
            );
        } else {
            return;
        }

        const targetY = Math.round(startY + clamped * (endY - startY));
        const isInsideStory = window.scrollY >= startY - 40 && window.scrollY <= endY + 40;
        window.scrollTo({
            top: targetY,
            behavior: isInsideStory ? "auto" : "smooth",
        });
    }, []);

    // ── Reduced Motion Static Experience ──
    if (reducedMotion) {
        return (
            <section
                id="story"
                data-testid="landing-scrollytelling-reduced"
                className="scroll-mt-16"
            >
                <div className="relative overflow-hidden border-b border-border">
                    <img
                        src="/landing/lecture-board-bg.jpg"
                        alt=""
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-30 blur-[2px]"
                    />
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-canvas/95 via-canvas/80 to-canvas"
                    />
                    <div className="relative mx-auto max-w-4xl px-4 py-12 text-center sm:px-6 lg:py-16">
                        <span className="inline-flex rounded-full border border-border bg-surface px-3 py-1 font-mono text-[11px] font-medium text-ink-secondary">
                            {copy.phoneUi.reducedMotionBadge}
                        </span>
                        <h1 className="mt-4 text-3xl font-bold leading-[1.14] tracking-[-0.025em] text-ink sm:text-4xl lg:text-[2.625rem]">
                            {copy.hero.title}
                        </h1>
                        <p className="mx-auto mt-3.5 max-w-2xl text-[15px] leading-relaxed text-ink-secondary sm:text-base">
                            {copy.hero.subtitle}
                        </p>
                        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                            <Link
                                href={primaryHref}
                                data-testid="hero-primary-cta"
                                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <span>{primaryHeroLabel}</span>
                                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                            </Link>
                        </div>
                    </div>
                </div>

                <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
                    <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
                        <div className="lg:col-span-6">
                            <h2 className="text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
                                {copy.sections.storyTitle}
                            </h2>
                            <VerticalStepRail
                                chapters={copy.chapters}
                                activeIndex={reducedChapter}
                                ariaLabel={copy.phoneUi.chapterSelectorLabel}
                                onSelect={setReducedChapter}
                            />
                        </div>

                        <div className="relative flex justify-center py-6 lg:col-span-6">
                            <ResonanceBackdrop
                                variant="phone"
                                reducedMotion={reducedMotion}
                                activeStep={reducedChapter}
                            />
                            <div data-testid="landing-phone-rig" className="relative z-10">
                                <PhoneScreenViews
                                    locale={locale}
                                    activeScreen={CHAPTER_TO_SCREEN[reducedChapter]}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        );
    }

    return (
        <section id="story" className="relative scroll-mt-16">
            {/* ═══════════════════════════════════════════════════════════════
                DESKTOP (lg+): 440vh GSAP Raise-to-Shoot Editorial Scrollytelling
            ═══════════════════════════════════════════════════════════════ */}
            <div
                ref={desktopTrackRef}
                aria-label={copy.phoneUi.stageAriaLabel}
                className="relative hidden h-[440vh] lg:block"
            >
                <div
                    ref={stageRef}
                    data-testid="landing-sticky-stage"
                    data-timeline-progress="0.000"
                    style={STAGE_SIZE_VARS}
                    className="sticky top-16 h-[calc(100svh-64px)] w-full overflow-hidden bg-transparent"
                >
                    {/* Layer 0: Soft Bokeh Daylight Lecture Backdrop */}
                    <div
                        ref={backdropRef}
                        aria-hidden="true"
                        style={{ filter: "blur(3px)" }}
                        className="pointer-events-none absolute -inset-3 z-0 will-change-[opacity,filter]"
                    >
                        <img
                            src="/landing/lecture-board-bg.jpg"
                            alt=""
                            className="h-full w-full object-cover object-center"
                        />
                        <div className="absolute inset-x-0 top-0 h-[52%] bg-gradient-to-b from-canvas/95 via-canvas/78 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 h-[18%] bg-gradient-to-t from-canvas/75 to-transparent" />
                    </div>

                    {/* Layer 0.5: Concentric Logo Resonance + DotGrid Backdrop behind docked phone */}
                    <div
                        ref={resonanceLayerRef}
                        aria-hidden="true"
                        style={{ opacity: 0.15 }}
                        className="pointer-events-none absolute inset-0 z-[2] will-change-[opacity]"
                    >
                        <ResonanceBackdrop
                            variant="stage"
                            reducedMotion={reducedMotion}
                            activeStep={activeChapter}
                        />
                    </div>

                    {/* Cinema Focus Vignette during Capture */}
                    <div
                        ref={vignetteRef}
                        aria-hidden="true"
                        style={{
                            opacity: 0,
                            background:
                                "radial-gradient(circle at 50% 50%, transparent 34%, rgba(17, 28, 45, 0.24) 100%)",
                        }}
                        className="pointer-events-none absolute inset-0 z-[5] will-change-[opacity]"
                    />

                    {/* Layer 1: Clean Apple Product Hero */}
                    <div
                        ref={heroRef}
                        className="relative z-20 mx-auto max-w-3xl px-6 pt-[clamp(28px,6svh,64px)] text-center will-change-[opacity,transform]"
                    >
                        <h1 className="text-[2.25rem] font-bold leading-[1.12] tracking-[-0.03em] text-ink xl:text-[2.85rem]">
                            {copy.hero.title}
                        </h1>
                        <p className="mx-auto mt-3 max-w-xl text-[15px] leading-[1.55] text-ink-secondary">
                            {copy.hero.subtitle}
                        </p>
                        <div className="mt-5 flex items-center justify-center gap-3">
                            <Link
                                href={primaryHref}
                                data-testid="hero-primary-cta"
                                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <span>{primaryHeroLabel}</span>
                                <ArrowRight
                                    className="h-4 w-4 shrink-0"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                            </Link>

                            <button
                                type="button"
                                onClick={() => scrollToTrackFraction(CAPTURE_SCROLL_TARGET)}
                                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface/92 px-4 text-sm font-medium text-ink backdrop-blur-xs transition-colors duration-150 hover:bg-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <span>{copy.hero.scrollToCaptureCue}</span>
                                <ArrowDown
                                    className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                            </button>
                        </div>
                    </div>

                    {/* Capture Status Pill */}
                    <div
                        ref={captureCaptionRef}
                        style={{ opacity: 0 }}
                        className="pointer-events-none absolute inset-x-0 top-5 z-20 flex justify-center will-change-[opacity]"
                    >
                        <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-surface/95 px-4 py-1.5 font-mono text-xs font-semibold text-primary backdrop-blur-sm">
                            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{copy.hero.captureStatus}</span>
                        </span>
                    </div>

                    {/* Layer 2: Minimalist Vertical 3-Step Rail (ZERO cards, ZERO text walls) */}
                    <div className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-6xl items-center px-8">
                        <div
                            ref={leftColRef}
                            style={{ opacity: 0, pointerEvents: "none" }}
                            className="w-full max-w-[468px] will-change-[opacity,transform]"
                        >
                            <h2 className="text-[1.75rem] font-bold leading-[1.18] tracking-[-0.025em] text-ink xl:text-[2.15rem]">
                                {copy.sections.storyTitle}
                            </h2>

                            <VerticalStepRail
                                chapters={copy.chapters}
                                activeIndex={activeChapter}
                                ariaLabel={copy.phoneUi.chapterSelectorLabel}
                                onSelect={(idx) =>
                                    scrollToTrackFraction(CHAPTER_SCROLL_TARGETS[idx])
                                }
                            />
                        </div>
                    </div>

                    {/* Layer 3: Unified Phone-in-Hand Rig */}
                    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                        <div
                            ref={phoneRigRef}
                            data-testid="landing-phone-rig"
                            style={{
                                transform: "translate3d(0, calc((100svh - 64px) * 0.46), 0) scale(0.84)",
                            }}
                            className="pointer-events-auto relative h-[var(--phone-h,496px)] w-[var(--phone-w,240px)] will-change-transform"
                        >
                            <img
                                ref={handBackRef}
                                src="/landing/hand-hold-back.png?v=5"
                                alt=""
                                draggable={false}
                                style={HAND_IMG_BASE_STYLE}
                                className="pointer-events-none absolute z-10 max-w-none select-none will-change-[opacity,transform]"
                            />

                            <div className="relative z-20">
                                <PhoneScreenViews
                                    locale={locale}
                                    activeScreen={activeScreen}
                                    focusBracketsRef={focusBracketsRef}
                                    shutterBtnRef={shutterBtnRef}
                                    shutterRippleRef={shutterRippleRef}
                                    flashOverlayRef={flashOverlayRef}
                                    ocrScanBarRef={ocrScanBarRef}
                                />
                            </div>

                            <div
                                ref={thumbShadowRef}
                                aria-hidden="true"
                                style={{
                                    opacity: 0,
                                    background:
                                        "radial-gradient(ellipse at center, rgba(11, 18, 32, 0.45) 0%, transparent 70%)",
                                }}
                                className="pointer-events-none absolute bottom-[6%] left-[36%] z-[25] h-[11%] w-[38%] rounded-full will-change-[opacity,transform]"
                            />

                            <img
                                ref={handThumbRef}
                                src="/landing/hand-thumb-overlay.png?v=5"
                                alt=""
                                draggable={false}
                                style={{
                                    ...HAND_IMG_BASE_STYLE,
                                    transformOrigin: THUMB_TRANSFORM_ORIGIN,
                                    transform: THUMB_REST_TRANSFORM,
                                }}
                                className="pointer-events-none absolute z-30 max-w-none select-none will-change-[opacity,transform]"
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* ═══════════════════════════════════════════════════════════════
                MOBILE / TABLET (<lg): Vertical Hero + Tap-to-Capture + Real PWA Tour
            ═══════════════════════════════════════════════════════════════ */}
            <div className="block lg:hidden">
                <div className="relative overflow-hidden border-b border-border pb-10 pt-7">
                    <img
                        src="/landing/lecture-board-bg.jpg"
                        alt=""
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center blur-[2px]"
                    />
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-canvas/95 via-canvas/80 to-canvas/95"
                    />

                    <div className="relative mx-auto max-w-lg px-4 text-center">
                        <h1 className="text-[1.75rem] font-bold leading-[1.16] tracking-[-0.025em] text-ink sm:text-3xl">
                            {copy.hero.title}
                        </h1>
                        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
                            {copy.hero.subtitle}
                        </p>

                        <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
                            <Link
                                href={primaryHref}
                                className="inline-flex min-h-[44px] min-w-[184px] items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover"
                            >
                                <span>{primaryHeroLabel}</span>
                                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                            </Link>

                            <button
                                type="button"
                                data-testid="mobile-tap-capture"
                                onClick={handleMobileCapture}
                                className="inline-flex min-h-[44px] min-w-[184px] items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-surface-hover cursor-pointer"
                            >
                                {mobilePhase === "captured" ? (
                                    <RotateCcw className="h-4 w-4 shrink-0 text-primary" />
                                ) : (
                                    <Camera className="h-4 w-4 shrink-0 text-primary" />
                                )}
                                <span>
                                    {mobilePhase === "captured"
                                        ? copy.hero.capturedReplay
                                        : copy.hero.tapToCapture}
                                </span>
                            </button>
                        </div>

                        <div className="relative mx-auto mt-6 flex justify-center pb-8">
                            <div
                                data-testid="mobile-phone-capture-rig"
                                data-capture-phase={mobilePhase}
                                className="relative h-[456px] w-[224px]"
                            >
                                <img
                                    src="/landing/hand-hold-back.png?v=5"
                                    alt=""
                                    draggable={false}
                                    style={HAND_IMG_BASE_STYLE}
                                    className="pointer-events-none absolute z-10 max-w-none select-none"
                                />
                                <div className="relative z-20">
                                    <PhoneScreenViews
                                        locale={locale}
                                        compact
                                        activeScreen={
                                            mobilePhase === "captured" ? "ocr" : "camera"
                                        }
                                        shutterPressed={mobilePhase === "tapping"}
                                        shutterRippleActive={mobilePhase === "tapping"}
                                        flashOpacity={mobilePhase === "tapping" ? 0.65 : 0}
                                        ocrScanProgress={0}
                                    />
                                </div>
                                <img
                                    src="/landing/hand-thumb-overlay.png?v=5"
                                    alt=""
                                    draggable={false}
                                    style={{
                                        ...HAND_IMG_BASE_STYLE,
                                        transformOrigin: THUMB_TRANSFORM_ORIGIN,
                                        transform:
                                            mobilePhase === "tapping"
                                                ? THUMB_TAP_TRANSFORM
                                                : THUMB_REST_TRANSFORM,
                                    }}
                                    className="pointer-events-none absolute z-30 max-w-none select-none transition-transform duration-300 ease-out"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Mobile Vertical Step Rail + Real Mobile PWA Screenshot Preview */}
                <div className="overflow-x-clip px-4 py-12">
                    <div className="mx-auto max-w-lg">
                        <h2 className="text-xl font-bold tracking-[-0.02em] text-ink sm:text-2xl">
                            {copy.sections.storyTitle}
                        </h2>

                        <VerticalStepRail
                            chapters={copy.chapters}
                            activeIndex={mobileTourChapter}
                            ariaLabel={copy.phoneUi.chapterSelectorLabel}
                            testIdPrefix="mobile-chapter-pill"
                            onSelect={setMobileTourChapter}
                        />

                        <div
                            data-testid="mobile-tour-phone"
                            className="relative mt-7 flex justify-center py-6"
                        >
                            <ResonanceBackdrop
                                variant="phone"
                                reducedMotion={reducedMotion}
                                activeStep={mobileTourChapter}
                            />
                            <div className="relative z-10">
                                <PhoneScreenViews
                                    locale={locale}
                                    compact
                                    activeScreen={CHAPTER_TO_SCREEN[mobileTourChapter]}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
