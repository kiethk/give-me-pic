import test from "node:test";
import assert from "node:assert/strict";
import {
    BILLING_LIMITS,
    LANDING_COPY,
    LANDING_LOCALE_STORAGE_KEY,
    parseStoredLocale,
} from "./landing-i18n.ts";

function assertAllStringsNonEmpty(value: unknown, path: string): void {
    if (typeof value === "string") {
        assert.ok(value.trim().length > 0, `Expected non-empty string at ${path}`);
        return;
    }
    if (Array.isArray(value)) {
        assert.ok(value.length > 0, `Expected non-empty array at ${path}`);
        value.forEach((item, index) => assertAllStringsNonEmpty(item, `${path}[${index}]`));
        return;
    }
    if (value && typeof value === "object") {
        for (const [key, nested] of Object.entries(value)) {
            assertAllStringsNonEmpty(nested, `${path}.${key}`);
        }
        return;
    }
    assert.fail(`Unexpected value type at ${path}: ${typeof value}`);
}

test("LANDING_LOCALE_STORAGE_KEY matches expected key", () => {
    assert.equal(LANDING_LOCALE_STORAGE_KEY, "givemepic_landing_locale");
});

test("parseStoredLocale returns valid locale or falls back to vi", () => {
    assert.equal(parseStoredLocale("en"), "en");
    assert.equal(parseStoredLocale("vi"), "vi");
    assert.equal(parseStoredLocale(null), "vi");
    assert.equal(parseStoredLocale("fr"), "vi");
    assert.equal(parseStoredLocale(""), "vi");
});

test("BILLING_LIMITS matches backend BillingPlan.java verbatim", () => {
    assert.equal(BILLING_LIMITS.freePhotos, 20);
    assert.equal(BILLING_LIMITS.freeDocs, 5);
    assert.equal(BILLING_LIMITS.freeDocPages, 30);
    assert.equal(BILLING_LIMITS.freeQuestions, 30);
    assert.equal(BILLING_LIMITS.freeStudio, 5);
    assert.equal(BILLING_LIMITS.freeStorageLabel, "500 MB");

    assert.equal(BILLING_LIMITS.proMonthlyVnd, 49_000);
    assert.equal(BILLING_LIMITS.proYearlyVnd, 490_000);
    assert.equal(BILLING_LIMITS.proPhotos, 500);
    assert.equal(BILLING_LIMITS.proDocs, 100);
    assert.equal(BILLING_LIMITS.proDocPages, 200);
    assert.equal(BILLING_LIMITS.proQuestions, 500);
    assert.equal(BILLING_LIMITS.proStudio, 100);
    assert.equal(BILLING_LIMITS.proStorageLabel, "10 GB");
});

test("LANDING_COPY has structural parity across vi and en with concise jargon-free copy", () => {
    for (const locale of ["vi", "en"] as const) {
        const copy = LANDING_COPY[locale];
        assert.equal(copy.chapters.length, 3, `${locale}.chapters must have 3 right-docked items`);
        assert.equal(copy.bento.length, 4, `${locale}.bento must have 4 feature tiles`);
        assert.equal(copy.platforms.ios.steps.length, 3, `${locale}.platforms.ios.steps must have 3 steps`);
        assert.equal(copy.faq.length, 5, `${locale}.faq must have 5 items`);
        assert.ok(
            !copy.hero.capabilities.some((c) => /payos/i.test(c)),
            `${locale}.hero.capabilities must not expose payment vendor jargon`,
        );
        assert.ok(
            copy.phoneUi.ocrScanningBadge.length <= 26,
            `${locale}.phoneUi.ocrScanningBadge too long for phone pill (${copy.phoneUi.ocrScanningBadge.length})`,
        );
        for (const ch of copy.chapters) {
            assert.ok(ch.description.length <= 120, `${locale} chapter ${ch.step} should stay concise`);
        }
        assertAllStringsNonEmpty(copy, `LANDING_COPY.${locale}`);
    }
});

test("LANDING_COPY pricing lines reflect exact BillingPlan quotas and VND prices", () => {
    for (const locale of ["vi", "en"] as const) {
        const { pricing } = LANDING_COPY[locale];
        assert.equal(pricing.free.priceLabel, "0đ");
        assert.equal(pricing.pro.monthlyPriceLabel, "49,000đ");
        assert.equal(pricing.pro.yearlyPriceLabel, "490,000đ");

        const freeJoined = pricing.free.items.join(" | ");
        assert.ok(freeJoined.includes("20"), `${locale} Free must include 20 photos`);
        assert.ok(freeJoined.includes("5"), `${locale} Free must include 5 docs/studio`);
        assert.ok(freeJoined.includes("30"), `${locale} Free must include 30 pages/questions`);
        assert.ok(freeJoined.includes("500 MB"), `${locale} Free must include 500 MB`);

        const proJoined = pricing.pro.items.join(" | ");
        assert.ok(proJoined.includes("500"), `${locale} Pro must include 500 photos/questions`);
        assert.ok(proJoined.includes("100"), `${locale} Pro must include 100 docs/studio`);
        assert.ok(proJoined.includes("200"), `${locale} Pro must include 200 pages`);
        assert.ok(proJoined.includes("10 GB"), `${locale} Pro must include 10 GB`);
    }

    assert.equal(LANDING_COPY.vi.pricing.free.ctaAuth, "Mở không gian học");
    assert.equal(LANDING_COPY.vi.pricing.pro.ctaAuth, "Quản lý gói Pro");
});
