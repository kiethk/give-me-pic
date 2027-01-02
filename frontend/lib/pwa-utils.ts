export const IOS_INSTALL_DISMISSED_KEY = "givemepic_ios_install_dismissed";

const MOBILE_ROOT_TAB_ROUTES = new Set([
    "/dashboard",
    "/dashboard/chat",
    "/dashboard/studio",
    "/dashboard/profile",
]);

export function normalizePathname(pathname: string): string {
    if (!pathname || pathname === "/") return "/";
    return pathname.replace(/\/+$/, "") || "/";
}

export function isMobileRootTabRoute(pathname: string): boolean {
    return MOBILE_ROOT_TAB_ROUTES.has(normalizePathname(pathname));
}

export interface IosInstallBannerInput {
    userAgent: string;
    platform?: string;
    maxTouchPoints?: number;
    isStandalone: boolean;
    dismissed: boolean;
}

export function shouldShowIosInstallBanner({
    userAgent,
    platform = "",
    maxTouchPoints = 0,
    isStandalone,
    dismissed,
}: IosInstallBannerInput): boolean {
    if (isStandalone || dismissed) return false;
    const ua = userAgent || "";
    const isIosUa = /iphone|ipad|ipod/i.test(ua);
    const isIpadOs = platform === "MacIntel" && maxTouchPoints > 1;
    if (!isIosUa && !isIpadOs) return false;

    const isThirdPartyIosBrowser = /crios|fxios|edgios|opios/i.test(ua);
    if (isThirdPartyIosBrowser) return false;

    return /safari/i.test(ua);
}
