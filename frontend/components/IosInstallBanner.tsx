"use client";

import { useEffect, useState } from "react";
import { Share, X } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import {
    IOS_INSTALL_DISMISSED_KEY,
    shouldShowIosInstallBanner,
} from "@/lib/pwa-utils";

function readDismissed(): boolean {
    try {
        return window.localStorage.getItem(IOS_INSTALL_DISMISSED_KEY) === "1";
    } catch {
        return false;
    }
}

function writeDismissed(): void {
    try {
        window.localStorage.setItem(IOS_INSTALL_DISMISSED_KEY, "1");
    } catch {
        // Ignore storage errors in Safari private mode.
    }
}

export function IosInstallBanner() {
    const { t } = useI18n();
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        if (typeof window === "undefined") return;
        const nav = window.navigator as Navigator & { standalone?: boolean };
        const isStandalone =
            window.matchMedia?.("(display-mode: standalone)").matches ||
            nav.standalone === true;
        const show = shouldShowIosInstallBanner({
            userAgent: nav.userAgent ?? "",
            platform: nav.platform ?? "",
            maxTouchPoints: nav.maxTouchPoints ?? 0,
            isStandalone,
            dismissed: readDismissed(),
        });
        if (show) {
            const frame = requestAnimationFrame(() => setVisible(true));
            return () => cancelAnimationFrame(frame);
        }
    }, []);

    if (!visible) return null;

    return (
        <div
            role="status"
            className="flex md:hidden shrink-0 items-center gap-2.5 border-b border-primary/15 bg-primary-soft/80 px-4 py-2 text-xs text-ink"
        >
            <Share className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden="true" />
            <span className="min-w-0 flex-1 leading-snug">{t("nav.iosInstallHint")}</span>
            <button
                type="button"
                aria-label={t("nav.iosInstallDismiss")}
                onClick={() => {
                    writeDismissed();
                    setVisible(false);
                }}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-primary/10 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
            >
                <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
        </div>
    );
}
