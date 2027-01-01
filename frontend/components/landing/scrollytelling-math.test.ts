import test from "node:test";
import assert from "node:assert/strict";
import {
    CAPTURE_SCROLL_TARGET,
    CHAPTER_SCROLL_TARGETS,
    HAND_LAYER_CSS,
    THUMB_TRANSFORM_ORIGIN,
    clampUnit,
    computeScrollytellingFrame,
    resolveActiveScreen,
} from "./scrollytelling-math.ts";

test("clampUnit bounds values to [0, 1] and maps NaN to 0", () => {
    assert.equal(clampUnit(-0.5), 0);
    assert.equal(clampUnit(0), 0);
    assert.equal(clampUnit(0.42), 0.42);
    assert.equal(clampUnit(1.9), 1);
    assert.equal(clampUnit(Number.NaN), 0);
});

test("exported hand calibration constants and scroll targets match spec", () => {
    assert.deepEqual(CHAPTER_SCROLL_TARGETS, [0.58, 0.76, 0.94]);
    assert.equal(CAPTURE_SCROLL_TARGET, 0.38);
    assert.equal(HAND_LAYER_CSS.widthPct, 196);
    assert.equal(HAND_LAYER_CSS.leftPct, -24.0);
    assert.equal(HAND_LAYER_CSS.topPct, 50.8);
    assert.equal(THUMB_TRANSFORM_ORIGIN, "76% 53%");
});

test("Phase 0 (p = 0) opens with visible Hero, soft bokeh backdrop, and half-risen phone", () => {
    const f0 = computeScrollytellingFrame(0, false);
    assert.equal(f0.heroOpacity, 1);
    assert.equal(f0.phoneRaiseProgress, 0);
    assert.equal(f0.backdropOpacity, 1);
    assert.equal(f0.backdropBlurPx, 3);
    assert.equal(f0.focusBracketScale, 1.08);
    assert.equal(f0.vignetteOpacity, 0);
    assert.equal(f0.phoneGlideX, 0);
    assert.equal(f0.phoneRotateYDeg, 0);
    assert.equal(f0.phoneRotateXDeg, 0);
    assert.equal(f0.thumbTapProgress, 0);
    assert.equal(f0.handOpacity, 1);
    assert.equal(f0.leftColumnOpacity, 0);
    assert.equal(f0.activeScreen, "camera");
    assert.ok(f0.phoneScale < 0.9, `Expected smaller peek scale at p=0, got ${f0.phoneScale}`);
});

test("Phase 0 end (p = 0.20) raises phone to center, hides Hero, locks focus brackets & pulls bokeh", () => {
    const f0 = computeScrollytellingFrame(0, false);
    const f = computeScrollytellingFrame(0.2, false);
    assert.equal(f.phoneRaiseProgress, 1);
    assert.ok(f.phoneScale > f0.phoneScale, `Expected phone to grow from peek to center`);
    assert.equal(f.phoneScale, 1);
    assert.equal(f.heroOpacity, 0);
    assert.equal(f.focusBracketScale, 1);
    assert.ok(f.backdropBlurPx >= 6.5, `Expected deepened bokeh, got ${f.backdropBlurPx}`);
    assert.ok(f.vignetteOpacity > 0.5, `Expected cinema vignette, got ${f.vignetteOpacity}`);
    assert.equal(f.activeScreen, "camera");
});

test("Phase 1 (p = 0.27 & p = 0.295) presses shutter with thumb tap, ripple, glass shadow, and flash swap", () => {
    const tap = computeScrollytellingFrame(0.27, false);
    assert.ok(tap.thumbTapProgress > 0.85, `Expected near-peak thumb tap, got ${tap.thumbTapProgress}`);
    assert.equal(tap.shutterPressed, true);
    assert.ok(tap.thumbShadowOpacity > 0.5, `Expected tightened thumb shadow, got ${tap.thumbShadowOpacity}`);
    assert.ok(tap.shutterRippleScale > 1, `Expected expanding shutter ripple, got ${tap.shutterRippleScale}`);
    assert.ok(tap.shutterRippleOpacity > 0.2, `Expected visible shutter ripple, got ${tap.shutterRippleOpacity}`);
    assert.ok(tap.phoneScale < 1, `Expected shutter recoil < 1, got ${tap.phoneScale}`);
    assert.equal(tap.activeScreen, "camera");

    const flash = computeScrollytellingFrame(0.295, false);
    assert.ok(flash.flashOpacity > 0.65, `Expected flash peak at 0.295, got ${flash.flashOpacity}`);
    assert.equal(flash.activeScreen, "ocr");
});

test("Phase 2->3 (p = 0.38 & p = 0.46) runs OCR scan, withdraws hand, and glides phone right in 3D", () => {
    const ocr = computeScrollytellingFrame(0.38, false);
    assert.equal(ocr.activeScreen, "ocr");
    assert.ok(ocr.ocrScanProgress > 0.35 && ocr.ocrScanProgress < 0.75);

    const glide = computeScrollytellingFrame(0.46, false);
    assert.ok(glide.handOpacity < 0.6 && glide.handTranslateY > 40);
    assert.ok(glide.phoneGlideX > 0.4 && glide.phoneGlideX < 0.95);
    assert.ok(glide.phoneRotateYDeg < -2 && glide.phoneRotateXDeg > 0.4);
});

test("Phase 4 chapters dock phone right in 3D and switch Upload -> Ask AI -> Study Studio", () => {
    const c1 = computeScrollytellingFrame(CHAPTER_SCROLL_TARGETS[0], false);
    const c2 = computeScrollytellingFrame(CHAPTER_SCROLL_TARGETS[1], false);
    const c3 = computeScrollytellingFrame(CHAPTER_SCROLL_TARGETS[2], false);

    for (const f of [c1, c2, c3]) {
        assert.equal(f.phoneRaiseProgress, 1);
        assert.equal(f.phoneGlideX, 1);
        assert.equal(f.phoneRotateYDeg, -7);
        assert.equal(f.phoneRotateXDeg, 1.5);
        assert.equal(f.handOpacity, 0);
        assert.equal(f.backdropOpacity, 0);
        assert.equal(f.leftColumnOpacity, 1);
        assert.ok(f.phoneScale > 1.1, `Expected larger phone beside 3-step guide, got ${f.phoneScale}`);
    }

    assert.equal(c1.activeScreen, "upload");
    assert.equal(c1.activeChapterIndex, 0);
    assert.equal(c2.activeScreen, "askAi");
    assert.equal(c2.activeChapterIndex, 1);
    assert.equal(c3.activeScreen, "studio");
    assert.equal(c3.activeChapterIndex, 2);

    assert.deepEqual(resolveActiveScreen(0.76), { activeScreen: "askAi", activeChapterIndex: 1 });
});

test("reducedMotion disables flash, thumb tap, shutter ripple, and 3D rotation cleanly", () => {
    const tap = computeScrollytellingFrame(0.27, true);
    assert.equal(tap.thumbTapProgress, 0);
    assert.equal(tap.shutterPressed, false);
    assert.equal(tap.flashOpacity, 0);
    assert.equal(tap.shutterRippleOpacity, 0);
    assert.equal(tap.thumbShadowOpacity, 0);
    assert.equal(tap.phoneScale, 1);

    const docked = computeScrollytellingFrame(0.76, true);
    assert.equal(docked.phoneRotateYDeg, 0);
    assert.equal(docked.phoneRotateXDeg, 0);
});
