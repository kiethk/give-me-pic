"use client";

import type { CSSProperties } from "react";

export interface ResonanceBackdropProps {
    variant: "stage" | "phone" | "cta";
    reducedMotion?: boolean;
    activeStep?: 0 | 1 | 2;
    className?: string;
}

interface RingSpec {
    sizePx: number;
    borderColor: string;
    borderWidth: string;
    delay: string;
    bg?: string;
}

const STEP_GLOW_COLORS: Record<0 | 1 | 2, string> = {
    0: "radial-gradient(circle at center, rgba(14, 165, 233, 0.16) 0%, rgba(0, 80, 203, 0.08) 42%, transparent 72%)",
    1: "radial-gradient(circle at center, rgba(0, 80, 203, 0.15) 0%, rgba(14, 165, 233, 0.09) 42%, transparent 72%)",
    2: "radial-gradient(circle at center, rgba(37, 99, 235, 0.15) 0%, rgba(14, 165, 233, 0.1) 42%, transparent 72%)",
};

const STAGE_RINGS: readonly RingSpec[] = [
    {
        sizePx: 270,
        borderColor: "rgba(14, 165, 233, 0.30)",
        borderWidth: "1.5px",
        delay: "0s",
        bg: "rgba(255, 255, 255, 0.32)",
    },
    {
        sizePx: 396,
        borderColor: "rgba(14, 165, 233, 0.22)",
        borderWidth: "1px",
        delay: "1.4s",
    },
    {
        sizePx: 536,
        borderColor: "rgba(0, 80, 203, 0.16)",
        borderWidth: "1px",
        delay: "2.8s",
    },
    {
        sizePx: 690,
        borderColor: "rgba(0, 80, 203, 0.09)",
        borderWidth: "1px",
        delay: "4.2s",
    },
];

const PHONE_RINGS: readonly RingSpec[] = [
    {
        sizePx: 230,
        borderColor: "rgba(14, 165, 233, 0.28)",
        borderWidth: "1.5px",
        delay: "0s",
    },
    {
        sizePx: 326,
        borderColor: "rgba(0, 80, 203, 0.16)",
        borderWidth: "1px",
        delay: "1.8s",
    },
    {
        sizePx: 430,
        borderColor: "rgba(0, 80, 203, 0.08)",
        borderWidth: "1px",
        delay: "3.6s",
    },
];

const CTA_RINGS: readonly RingSpec[] = [
    {
        sizePx: 220,
        borderColor: "rgba(14, 165, 233, 0.28)",
        borderWidth: "1.5px",
        delay: "0s",
    },
    {
        sizePx: 340,
        borderColor: "rgba(0, 80, 203, 0.18)",
        borderWidth: "1px",
        delay: "1.6s",
    },
    {
        sizePx: 470,
        borderColor: "rgba(0, 80, 203, 0.10)",
        borderWidth: "1px",
        delay: "3.2s",
    },
];

function renderRings(
    rings: readonly RingSpec[],
    centerStyle: CSSProperties,
    reducedMotion: boolean
) {
    return rings.map((ring) => (
        <div
            key={ring.sizePx}
            style={{
                width: `${ring.sizePx}px`,
                height: `${ring.sizePx}px`,
                borderColor: ring.borderColor,
                borderWidth: ring.borderWidth,
                borderStyle: "solid",
                backgroundColor: ring.bg,
                animationDelay: reducedMotion ? undefined : ring.delay,
                transform: "translate(-50%, -50%)",
                ...centerStyle,
            }}
            className={`pointer-events-none absolute rounded-full ${
                reducedMotion ? "" : "resonance-ring"
            }`}
        />
    ));
}

/**
 * Daylight white + Cobalt/Cyan concentric resonance backdrop echoing the
 * aperture rings of the Give Me Pic app icon.
 */
export function ResonanceBackdrop({
    variant,
    reducedMotion = false,
    activeStep = 0,
    className = "",
}: ResonanceBackdropProps) {
    if (variant === "stage") {
        return (
            <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`.trim()}
            >
                {/* Soft daylight blue wash centered behind the docked phone */}
                <div
                    style={{
                        background:
                            "radial-gradient(ellipse 68% 78% at 72% 50%, rgba(231, 238, 255, 0.58) 0%, rgba(240, 245, 255, 0.25) 50%, transparent 100%)",
                    }}
                    className="absolute inset-0"
                />

                {/* Soft aperture glow behind the phone */}
                <div
                    style={{
                        left: "calc(50% + min(290px, max(200px, 21vw)))",
                        top: "50%",
                        width: "660px",
                        height: "660px",
                        transform: "translate(-50%, -50%)",
                        background: STEP_GLOW_COLORS[activeStep],
                    }}
                    className="absolute rounded-full transition-[background] duration-500"
                />

                {/* Concentric resonance rings echoing the app logo */}
                {renderRings(
                    STAGE_RINGS,
                    {
                        left: "calc(50% + min(290px, max(200px, 21vw)))",
                        top: "50%",
                    },
                    reducedMotion
                )}
            </div>
        );
    }

    if (variant === "phone") {
        return (
            <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 overflow-visible ${className}`.trim()}
            >
                <div
                    style={{
                        left: "50%",
                        top: "50%",
                        width: "420px",
                        height: "420px",
                        transform: "translate(-50%, -50%)",
                        background: STEP_GLOW_COLORS[activeStep],
                    }}
                    className="absolute rounded-full transition-[background] duration-500"
                />
                {renderRings(PHONE_RINGS, { left: "50%", top: "50%" }, reducedMotion)}
            </div>
        );
    }

    return (
        <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`.trim()}
        >
            <div
                style={{
                    right: "-60px",
                    top: "50%",
                    width: "440px",
                    height: "440px",
                    transform: "translateY(-50%)",
                    background:
                        "radial-gradient(circle at center, rgba(14, 165, 233, 0.14) 0%, rgba(0, 80, 203, 0.08) 45%, transparent 72%)",
                }}
                className="absolute rounded-full"
            />
            {renderRings(CTA_RINGS, { left: "88%", top: "50%" }, reducedMotion)}
        </div>
    );
}
