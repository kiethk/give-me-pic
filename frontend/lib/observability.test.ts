import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildSecurityHeaders } from "./security-headers.ts";
import { scrubSentryEvent, stripUrlQuery } from "./sentry-scrub.ts";

describe("buildSecurityHeaders", () => {
    it("sets baseline security headers without HSTS outside Vercel production", () => {
        const headers = buildSecurityHeaders(false);
        const map = new Map(headers.map((h) => [h.key, h.value]));

        assert.equal(map.get("X-Content-Type-Options"), "nosniff");
        assert.equal(map.get("X-Frame-Options"), "DENY");
        assert.equal(map.get("Referrer-Policy"), "strict-origin-when-cross-origin");
        assert.equal(map.get("Permissions-Policy"), "camera=(self), microphone=(), geolocation=()");
        assert.equal(map.has("Strict-Transport-Security"), false);
    });

    it("adds HSTS in Vercel production without includeSubDomains", () => {
        const headers = buildSecurityHeaders(true);
        const map = new Map(headers.map((h) => [h.key, h.value]));

        assert.equal(map.get("Strict-Transport-Security"), "max-age=63072000");
    });
});

describe("sentry-scrub", () => {
    it("strips query string and hash from URLs", () => {
        assert.equal(
            stripUrlQuery("https://givemepic.app/reset-password?token=secret123#frag"),
            "https://givemepic.app/reset-password"
        );
        assert.equal(stripUrlQuery("/dashboard/chat?q=notes"), "/dashboard/chat");
        assert.equal(stripUrlQuery(undefined), undefined);
    });

    it("removes sensitive request fields, user context, and breadcrumb query params", () => {
        const event = {
            request: {
                url: "https://givemepic.app/reset-password?token=live-secret-token",
                query_string: "token=live-secret-token",
                headers: { authorization: "Bearer jwt" },
                cookies: { access_token: "jwt" },
                data: { password: "pw" },
            },
            user: { id: "u-1", email: "student@example.com" },
            breadcrumbs: [
                {
                    data: {
                        url: "https://givemepic.app/reset-password?token=abc",
                        from: "/login?next=%2Fdashboard",
                        to: "/dashboard?tab=1",
                    },
                },
            ],
        };

        const scrubbed = scrubSentryEvent(event);
        assert.equal(scrubbed.request?.url, "https://givemepic.app/reset-password");
        assert.equal(scrubbed.request?.query_string, undefined);
        assert.equal(scrubbed.request?.headers, undefined);
        assert.equal(scrubbed.request?.cookies, undefined);
        assert.equal(scrubbed.request?.data, undefined);
        assert.equal(scrubbed.user, undefined);
        assert.equal(scrubbed.breadcrumbs?.[0].data?.url, "https://givemepic.app/reset-password");
        assert.equal(scrubbed.breadcrumbs?.[0].data?.from, "/login");
        assert.equal(scrubbed.breadcrumbs?.[0].data?.to, "/dashboard");
    });
});
