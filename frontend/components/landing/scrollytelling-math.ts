export type PhoneScreenId = "camera" | "ocr" | "upload" | "askAi" | "studio";

export interface ScrollytellingFrame {
    progress: number;
    heroOpacity: number;
    heroTranslateY: number;
    phoneRaiseProgress: number;
    backdropOpacity: number;
    backdropBlurPx: number;
    vignetteOpacity: number;
    focusBracketScale: number;
    thumbTapProgress: number;
    thumbShadowOpacity: number;
    shutterPressed: boolean;
    shutterRippleScale: number;
    shutterRippleOpacity: number;
    flashOpacity: number;
    ocrScanProgress: number;
    handOpacity: number;
    handTranslateY: number;
    phoneGlideX: number;
    phoneRotateYDeg: number;
    phoneRotateXDeg: number;
    phoneScale: number;
    leftColumnOpacity: number;
    activeScreen: PhoneScreenId;
    activeChapterIndex: 0 | 1 | 2;
    captureCaptionOpacity: number;
}

export const CHAPTER_SCROLL_TARGETS: readonly [number, number, number] = [
    0.58,
    0.76,
    0.94,
];

export const CAPTURE_SCROLL_TARGET = 0.38;

/**
 * Percentage offsets relative to the Phone Chassis box (`--phone-w` × `--phone-h`),
 * calibrated via `reprocess_hand_v3.py` so fingers & thumb stay locked across
 * 1366×768, 1280×800, 1440×900, and 375×812 without pixel drift.
 */
export const HAND_LAYER_CSS = {
    widthPct: 196,
    leftPct: -24.0,
    topPct: 50.8,
} as const;

export const THUMB_TRANSFORM_ORIGIN = "76% 53%";

export const THUMB_POSE = {
    restRotateDeg: 7.5,
    restTranslateXPct: 1.2,
    restTranslateYPct: 0.8,
    tapRotateDeg: 0,
    tapTranslateXPct: 0,
    tapTranslateYPct: 0,
} as const;

export function clampUnit(value: number): number {
    if (!Number.isFinite(value)) return 0;
    if (value <= 0) return 0;
    if (value >= 1) return 1;
    return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    if (edge1 === edge0) return x < edge0 ? 0 : 1;
    const t = clampUnit((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

function trianglePeak(x: number, start: number, peak: number, end: number): number {
    if (x <= start || x >= end) return 0;
    if (x <= peak) {
        return smoothstep(start, peak, x);
    }
    return 1 - smoothstep(peak, end, x);
}

export function resolveActiveScreen(progress: number): {
    activeScreen: PhoneScreenId;
    activeChapterIndex: 0 | 1 | 2;
} {
    const p = clampUnit(progress);
    if (p < 0.29) {
        return { activeScreen: "camera", activeChapterIndex: 0 };
    }
    if (p < 0.51) {
        return { activeScreen: "ocr", activeChapterIndex: 0 };
    }
    if (p < 0.68) {
        return { activeScreen: "upload", activeChapterIndex: 0 };
    }
    if (p < 0.84) {
        return { activeScreen: "askAi", activeChapterIndex: 1 };
    }
    return { activeScreen: "studio", activeChapterIndex: 2 };
}

export function computeScrollytellingFrame(
    rawProgress: number,
    reducedMotion = false,
): ScrollytellingFrame {
    const p = clampUnit(rawProgress);

    // Phase 0 (0.00 -> 0.20): Hero rises & fades out while phone lifts from bottom peek to dead center
    const heroFade = smoothstep(0.03, 0.17, p);
    const heroOpacity = 1 - heroFade;
    const heroTranslateY = reducedMotion ? 0 : -40 * heroFade;
    const phoneRaiseProgress = smoothstep(0.0, 0.2, p);

    // Optical bokeh deepens as camera locks focus (3px at 0 -> 7px at 0.20)
    const focusLock = smoothstep(0.02, 0.2, p);
    const focusBracketScale = reducedMotion ? 1 : 1.08 - 0.08 * focusLock;

    // Classroom backdrop dissolves to Daylight Paper over 0.38 -> 0.52
    const backdropFade = smoothstep(0.38, 0.52, p);
    const backdropOpacity = 1 - backdropFade;
    const backdropBlurPx = reducedMotion ? 2 : 3 + 4 * focusLock + 3 * backdropFade;
    const vignetteOpacity = reducedMotion
        ? 0
        : 0.72 * smoothstep(0.08, 0.22, p) * (1 - smoothstep(0.36, 0.49, p));

    // Phase 1 (0.20 -> 0.34): Articulated thumb sweeps onto shutter center -> press -> ripple -> flash
    const thumbTapProgress = reducedMotion ? 0 : trianglePeak(p, 0.2, 0.27, 0.34);
    const thumbShadowOpacity = reducedMotion ? 0 : 0.7 * thumbTapProgress;
    const shutterPressed = !reducedMotion && p >= 0.25 && p <= 0.29;

    const rippleT = smoothstep(0.255, 0.32, p);
    const shutterRippleScale = reducedMotion ? 1 : 1 + 0.55 * rippleT;
    const shutterRippleOpacity = reducedMotion
        ? 0
        : 0.85 * trianglePeak(p, 0.25, 0.275, 0.32);

    // Crisp camera flash peaking at 0.295 (exact moment camera -> ocr swaps cleanly behind flash)
    const flashOpacity = reducedMotion ? 0 : 0.82 * trianglePeak(p, 0.27, 0.295, 0.33);

    // Phase 2 (0.30 -> 0.48): Laser OCR scan sweeps across captured photo
    const ocrScanProgress = smoothstep(0.3, 0.47, p);

    // Capture status pill shown briefly during capture + OCR scan
    const captureCaptionOpacity =
        smoothstep(0.21, 0.26, p) * (1 - smoothstep(0.42, 0.48, p));

    // Phase 3 (0.38 -> 0.52): Hand withdraws smoothly downward & phone glides right in 3D perspective
    const handExit = smoothstep(0.38, 0.51, p);
    const handOpacity = 1 - handExit;
    const handTranslateY = reducedMotion ? 0 : 180 * handExit;

    const phoneGlideX = smoothstep(0.38, 0.52, p);
    const phoneRotateYDeg = reducedMotion || phoneGlideX === 0 ? 0 : -7 * phoneGlideX;
    const phoneRotateXDeg = reducedMotion ? 0 : 1.5 * phoneGlideX;
    const baseScale = reducedMotion
        ? 1
        : 0.84 + 0.16 * phoneRaiseProgress + 0.15 * phoneGlideX;
    const recoil = !reducedMotion && shutterPressed ? -0.018 : 0;
    const phoneScale = baseScale + recoil;

    // Left narrative column fades in as phone docks right (0.46 -> 0.54)
    const leftColumnOpacity = smoothstep(0.46, 0.54, p);

    const { activeScreen, activeChapterIndex } = resolveActiveScreen(p);

    return {
        progress: p,
        heroOpacity,
        heroTranslateY,
        phoneRaiseProgress,
        backdropOpacity,
        backdropBlurPx,
        vignetteOpacity,
        focusBracketScale,
        thumbTapProgress,
        thumbShadowOpacity,
        shutterPressed,
        shutterRippleScale,
        shutterRippleOpacity,
        flashOpacity,
        ocrScanProgress,
        handOpacity,
        handTranslateY,
        phoneGlideX,
        phoneRotateYDeg,
        phoneRotateXDeg,
        phoneScale,
        leftColumnOpacity,
        activeScreen,
        activeChapterIndex,
        captureCaptionOpacity,
    };
}
