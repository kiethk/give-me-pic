"use client";

import { memo, type RefObject } from "react";
import { ScanSearch } from "lucide-react";
import { LANDING_COPY, type LandingLocale } from "@/lib/landing-i18n";
import type { PhoneScreenId } from "@/components/landing/scrollytelling-math";

export interface PhoneScreenViewsProps {
    locale: LandingLocale;
    activeScreen: PhoneScreenId;
    /** Controlled props used in Mobile / static modes when imperative GSAP refs are not attached */
    shutterPressed?: boolean;
    shutterRippleActive?: boolean;
    flashOpacity?: number;
    ocrScanProgress?: number;
    /** Imperative GSAP refs used in Desktop scrubbed scrollytelling */
    focusBracketsRef?: RefObject<HTMLDivElement | null>;
    shutterBtnRef?: RefObject<HTMLDivElement | null>;
    shutterRippleRef?: RefObject<HTMLDivElement | null>;
    flashOverlayRef?: RefObject<HTMLDivElement | null>;
    ocrScanBarRef?: RefObject<HTMLDivElement | null>;
    compact?: boolean;
}

const REAL_MOBILE_SCREENS = [
    {
        id: "upload" as const,
        src: "/landing/screens/mobile-upload.webp",
        altKey: "screenAltUpload" as const,
        testId: "phone-real-screen-upload",
    },
    {
        id: "askAi" as const,
        src: "/landing/screens/mobile-ask-ai.webp",
        altKey: "screenAltAskAi" as const,
        testId: "phone-real-screen-askai",
    },
    {
        id: "studio" as const,
        src: "/landing/screens/mobile-studio.webp",
        altKey: "screenAltStudio" as const,
        testId: "phone-real-screen-studio",
    },
];

export const PhoneScreenViews = memo(function PhoneScreenViews({
    locale,
    activeScreen,
    shutterPressed = false,
    shutterRippleActive = false,
    flashOpacity = 0,
    ocrScanProgress = 0,
    focusBracketsRef,
    shutterBtnRef,
    shutterRippleRef,
    flashOverlayRef,
    ocrScanBarRef,
    compact = false,
}: PhoneScreenViewsProps) {
    const copy = LANDING_COPY[locale].phoneUi;
    const isCameraMode = activeScreen === "camera" || activeScreen === "ocr";
    const isOcrMode = activeScreen === "ocr";

    return (
        <div
            data-testid="phone-screen-chassis"
            data-active-screen={activeScreen}
            className={`relative select-none rounded-[38px] bg-[#111c2d] p-[9px] ring-1 ring-white/15 shadow-[0_28px_64px_-16px_rgba(17,28,45,0.28),0_10px_24px_-10px_rgba(0,80,203,0.14)] ${
                compact
                    ? "h-[456px] w-[224px]"
                    : "h-[var(--phone-h,496px)] w-[var(--phone-w,240px)]"
            }`}
        >
            {/* Hardware side keys */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-[2px] top-[17%] h-7 w-[2px] rounded-l bg-[#243247]"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-[2px] top-[25%] h-11 w-[2px] rounded-l bg-[#243247]"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-[2px] top-[22%] h-14 w-[2px] rounded-r bg-[#243247]"
            />

            {/* Inner Viewport */}
            <div
                className={`relative flex h-full w-full flex-col overflow-hidden rounded-[30px] ${
                    isCameraMode ? "bg-[#0d1522] text-white" : "bg-surface text-ink"
                }`}
            >
                {/* Status Bar + Dynamic Island */}
                <div
                    className={`relative z-20 flex h-7 shrink-0 items-center justify-between px-4 pt-0.5 text-[10px] font-semibold ${
                        isCameraMode
                            ? "bg-[#0d1522]/70 text-white backdrop-blur-xs"
                            : "bg-surface text-ink"
                    }`}
                >
                    <span className="font-mono tabular-nums">9:41</span>
                    <div
                        aria-hidden="true"
                        className="h-[14px] w-[58px] rounded-full bg-[#090f19]"
                    />
                    <div className="flex items-center gap-1" aria-hidden="true">
                        <span className="inline-block h-2 w-2.5 rounded-[2px] border border-current opacity-85" />
                        <span className="inline-block h-2 w-4 rounded-[3px] border border-current p-[1px]">
                            <span className="block h-full w-full rounded-[1px] bg-current" />
                        </span>
                    </div>
                </div>

                {/* Screen Content Area */}
                <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                    {isCameraMode ? (
                        <div className="relative flex min-h-0 flex-1 flex-col">
                            {/* Live / Frozen Viewfinder */}
                            <div className="relative min-h-0 flex-1 overflow-hidden bg-[#1a2433]">
                                <img
                                    src="/landing/lecture-board-bg.jpg"
                                    alt=""
                                    draggable={false}
                                    className="h-full w-full object-cover object-[46%_54%] scale-[1.12]"
                                />

                                {/* Animated Autofocus Corner Brackets */}
                                <div
                                    ref={focusBracketsRef}
                                    aria-hidden="true"
                                    style={
                                        focusBracketsRef
                                            ? undefined
                                            : { transform: "scale(1)" }
                                    }
                                    className="pointer-events-none absolute inset-4 will-change-transform"
                                >
                                    <span className="absolute left-0 top-0 h-4 w-4 border-l-2 border-t-2 border-white/90" />
                                    <span className="absolute right-0 top-0 h-4 w-4 border-r-2 border-t-2 border-white/90" />
                                    <span className="absolute bottom-0 left-0 h-4 w-4 border-b-2 border-l-2 border-white/90" />
                                    <span className="absolute bottom-0 right-0 h-4 w-4 border-b-2 border-r-2 border-white/90" />
                                </div>

                                {/* Compact Non-Overflowing Viewfinder Status Pill */}
                                <div className="absolute inset-x-3 top-2.5 flex justify-center">
                                    <span
                                        data-testid="phone-viewfinder-pill"
                                        className="inline-flex max-w-[88%] items-center gap-1.5 rounded-full bg-[#111c2d]/85 px-2.5 py-1 font-mono text-[9px] font-semibold tracking-tight text-white backdrop-blur-xs"
                                    >
                                        <ScanSearch
                                            className="h-2.5 w-2.5 shrink-0 text-[#7eb2ff]"
                                            strokeWidth={2}
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            {isOcrMode ? copy.ocrScanningBadge : copy.cameraBadge}
                                        </span>
                                    </span>
                                </div>

                                {/* Formula Detection Highlights */}
                                {isOcrMode ? (
                                    <>
                                        <div
                                            data-testid="phone-ocr-bbox-1"
                                            className="pointer-events-none absolute left-[8%] top-[52.5%] h-[9.5%] w-[56%] rounded-[4px] border border-primary bg-primary/15"
                                        >
                                            <span className="absolute left-[calc(100%+4px)] top-0.5 whitespace-nowrap rounded bg-primary px-1.5 py-[1px] font-mono text-[7.5px] font-semibold text-white">
                                                {copy.ocrBboxFormula1}
                                            </span>
                                        </div>

                                        <div
                                            data-testid="phone-ocr-bbox-2"
                                            className="pointer-events-none absolute left-[8%] top-[62.5%] h-[8.5%] w-[72%] rounded-[4px] border border-primary bg-primary/18"
                                        >
                                            <span className="absolute -bottom-4 left-0 whitespace-nowrap rounded bg-primary px-1.5 py-[1px] font-mono text-[7.5px] font-semibold text-white">
                                                {copy.ocrBboxFormula2}
                                            </span>
                                        </div>

                                        {ocrScanBarRef || ocrScanProgress > 0 ? (
                                            <div
                                                ref={ocrScanBarRef}
                                                aria-hidden="true"
                                                style={
                                                    ocrScanBarRef
                                                        ? undefined
                                                        : {
                                                              top: `${Math.round(
                                                                  ocrScanProgress * 92
                                                              )}%`,
                                                          }
                                                }
                                                className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-transparent via-primary/35 to-primary will-change-transform"
                                            />
                                        ) : null}
                                    </>
                                ) : null}
                            </div>

                            {/* Proportional Opaque Camera Control Footer */}
                            <div className="relative z-10 flex h-[18.5%] shrink-0 flex-col items-center justify-center gap-[5%] bg-[#0d1522] px-3 py-[4%]">
                                <span className="text-[8.5px] leading-none font-medium text-white/75">
                                    {copy.cameraHint}
                                </span>

                                <div className="relative flex h-[58%] aspect-square shrink-0 items-center justify-center">
                                    <div
                                        ref={shutterRippleRef}
                                        aria-hidden="true"
                                        style={
                                            shutterRippleRef
                                                ? undefined
                                                : {
                                                      opacity: shutterRippleActive ? 0.75 : 0,
                                                      transform: shutterRippleActive
                                                          ? "scale(1.42)"
                                                          : "scale(1)",
                                                  }
                                        }
                                        className="pointer-events-none absolute inset-0 rounded-full border-2 border-primary transition-all duration-200 will-change-[transform,opacity]"
                                    />

                                    <div
                                        ref={shutterBtnRef}
                                        data-testid="phone-shutter-button"
                                        style={
                                            shutterBtnRef
                                                ? undefined
                                                : {
                                                      transform: shutterPressed
                                                          ? "scale(0.84)"
                                                          : "scale(1)",
                                                  }
                                        }
                                        className="flex h-full w-full items-center justify-center rounded-full border-2 border-white/90 p-[3px] transition-transform duration-75 will-change-transform"
                                    >
                                        <div className="h-full w-full rounded-full bg-primary" />
                                    </div>
                                </div>
                            </div>

                            {/* Camera Flash Overlay */}
                            <div
                                ref={flashOverlayRef}
                                aria-hidden="true"
                                style={
                                    flashOverlayRef
                                        ? undefined
                                        : { opacity: flashOpacity }
                                }
                                className="pointer-events-none absolute inset-0 z-30 bg-white will-change-[opacity]"
                            />
                        </div>
                    ) : (
                        /* Real Captured Mobile PWA Retina Screens (smooth cross-fade, zero layout clipping) */
                        <div className="relative min-h-0 flex-1 overflow-hidden bg-surface">
                            {REAL_MOBILE_SCREENS.map((screen) => {
                                const isActive = activeScreen === screen.id;
                                return (
                                    <img
                                        key={screen.id}
                                        src={screen.src}
                                        alt={copy[screen.altKey]}
                                        data-testid={screen.testId}
                                        data-active={isActive ? "true" : "false"}
                                        draggable={false}
                                        className={`absolute inset-0 h-full w-full bg-surface object-contain object-center transition-opacity duration-300 ease-out motion-reduce:transition-none ${
                                            isActive
                                                ? "z-10 opacity-100"
                                                : "pointer-events-none z-0 opacity-0"
                                        }`}
                                    />
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Bottom Home Indicator */}
                <div
                    aria-hidden="true"
                    className={`flex h-3 shrink-0 items-center justify-center ${
                        isCameraMode ? "bg-[#0d1522]" : "bg-surface"
                    }`}
                >
                    <div
                        className={`h-[3px] w-20 rounded-full ${
                            isCameraMode ? "bg-white/45" : "bg-ink/20"
                        }`}
                    />
                </div>
            </div>
        </div>
    );
});
