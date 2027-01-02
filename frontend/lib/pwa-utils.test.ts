import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
    isMobileRootTabRoute,
    normalizePathname,
    shouldShowIosInstallBanner,
} from "./pwa-utils.ts";

describe("normalizePathname", () => {
    it("strips trailing slashes while preserving root", () => {
        assert.equal(normalizePathname("/"), "/");
        assert.equal(normalizePathname(""), "/");
        assert.equal(normalizePathname("/dashboard/"), "/dashboard");
        assert.equal(normalizePathname("/dashboard/chat///"), "/dashboard/chat");
    });
});

describe("isMobileRootTabRoute", () => {
    it("matches only the 4 root tab routes including trailing slashes", () => {
        assert.equal(isMobileRootTabRoute("/dashboard"), true);
        assert.equal(isMobileRootTabRoute("/dashboard/"), true);
        assert.equal(isMobileRootTabRoute("/dashboard/chat"), true);
        assert.equal(isMobileRootTabRoute("/dashboard/studio/"), true);
        assert.equal(isMobileRootTabRoute("/dashboard/profile"), true);

        assert.equal(isMobileRootTabRoute("/dashboard/subjects/sub-1"), false);
        assert.equal(isMobileRootTabRoute("/dashboard/unsorted"), false);
        assert.equal(isMobileRootTabRoute("/dashboard/upload"), false);
        assert.equal(isMobileRootTabRoute("/dashboard/billing"), false);
        assert.equal(isMobileRootTabRoute("/dashboard/studio/guides/g-1"), false);
        assert.equal(isMobileRootTabRoute("/dashboard/studio/review"), false);
    });
});

describe("shouldShowIosInstallBanner", () => {
    const iphoneSafariUa =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
    const ipadOsUa =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
    const iphoneChromeUa =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1";

    it("shows on iPhone Safari when not standalone and not dismissed", () => {
        assert.equal(
            shouldShowIosInstallBanner({
                userAgent: iphoneSafariUa,
                isStandalone: false,
                dismissed: false,
            }),
            true,
        );
    });

    it("detects iPadOS 13+ Safari via MacIntel + maxTouchPoints", () => {
        assert.equal(
            shouldShowIosInstallBanner({
                userAgent: ipadOsUa,
                platform: "MacIntel",
                maxTouchPoints: 5,
                isStandalone: false,
                dismissed: false,
            }),
            true,
        );
        assert.equal(
            shouldShowIosInstallBanner({
                userAgent: ipadOsUa,
                platform: "MacIntel",
                maxTouchPoints: 0,
                isStandalone: false,
                dismissed: false,
            }),
            false,
        );
    });

    it("hides when standalone, dismissed, Android, or Chrome on iOS", () => {
        assert.equal(
            shouldShowIosInstallBanner({
                userAgent: iphoneSafariUa,
                isStandalone: true,
                dismissed: false,
            }),
            false,
        );
        assert.equal(
            shouldShowIosInstallBanner({
                userAgent: iphoneSafariUa,
                isStandalone: false,
                dismissed: true,
            }),
            false,
        );
        assert.equal(
            shouldShowIosInstallBanner({
                userAgent: iphoneChromeUa,
                isStandalone: false,
                dismissed: false,
            }),
            false,
        );
        assert.equal(
            shouldShowIosInstallBanner({
                userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/123.0 Mobile Safari/537.36",
                isStandalone: false,
                dismissed: false,
            }),
            false,
        );
    });
});
