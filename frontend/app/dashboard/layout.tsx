"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Camera, ChevronUp, Crown, Folder, FolderOpen, GraduationCap, History, LayoutGrid, LogOut, MessageSquare, PanelLeftClose, PanelLeftOpen, Sparkles, Upload, User, X } from "lucide-react";
import {
    BillingSummary,
    getBillingSummary,
    getProfile,
    logout,
    UserProfile,
} from "@/lib/api-client";
import { DashboardShellProvider, useDashboardShell } from "@/components/DashboardShellContext";
import { useI18n } from "@/components/I18nProvider";
import { IosInstallBanner } from "@/components/IosInstallBanner";
import { LanguageMenuOption } from "@/components/LanguageSwitcher";
import { MobileCaptureSheet } from "@/components/MobileCaptureSheet";
import { UpgradeProModal } from "@/components/UpgradeProModal";
import { Badge } from "@/components/ui/Badge";
import { isMobileRootTabRoute, normalizePathname } from "@/lib/pwa-utils";

function DashboardLayoutInner({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const { setSidebarSlotEl, isSidebarCollapsed, toggleSidebar, expandSidebar } = useDashboardShell();
    const { t, syncServerProfile, syncError, clearSyncError } = useI18n();

    const navLinks = [
        { href: "/dashboard/chat", label: t("nav.chat"), Icon: MessageSquare },
        { href: "/dashboard/studio", label: t("nav.studyStudio"), Icon: GraduationCap },
        { href: "/dashboard", label: t("nav.subjects"), Icon: LayoutGrid },
        { href: "/dashboard/upload", label: t("nav.upload"), Icon: Upload },
    ];

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [billingSummary, setBillingSummary] = useState<BillingSummary | null>(null);
    const [showUpgradeModal, setShowUpgradeModal] = useState(false);
    const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);
    const [showCaptureSheet, setShowCaptureSheet] = useState(false);
    const [showUserMenu, setShowUserMenu] = useState(false);

    const userMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        getProfile()
            .then((p) => {
                setProfile(p);
                syncServerProfile(p);
            })
            .catch(() => router.push("/login"));
        getBillingSummary()
            .then(setBillingSummary)
            .catch(() => {});

        function handleBillingUpdated() {
            getProfile()
                .then((p) => {
                    setProfile(p);
                    syncServerProfile(p);
                })
                .catch(() => {});
            getBillingSummary().then(setBillingSummary).catch(() => {});
        }

        window.addEventListener("billing-updated", handleBillingUpdated);
        return () => window.removeEventListener("billing-updated", handleBillingUpdated);
    }, [router, syncServerProfile]);

    useEffect(() => {
        function handleOpenUpgradeModal(event: Event) {
            const customEvent = event as CustomEvent<{ message?: string; quotaType?: string }>;
            setUpgradeNotice(customEvent.detail?.message ?? null);
            setShowUpgradeModal(true);
        }
        window.addEventListener("open-upgrade-modal", handleOpenUpgradeModal);
        return () => window.removeEventListener("open-upgrade-modal", handleOpenUpgradeModal);
    }, []);

    function handleUpgraded() {
        window.dispatchEvent(new Event("billing-updated"));
    }

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
                setShowUserMenu(false);
            }
        }
        function handleEscape(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setShowUserMenu(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleEscape);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleEscape);
        };
    }, []);

    async function handleLogout() {
        syncServerProfile(null);
        await logout();
        router.push("/");
    }

    function isActive(href: string) {
        if (href === "/dashboard") {
            return (
                pathname === "/dashboard" ||
                pathname.startsWith("/dashboard/subjects") ||
                pathname.startsWith("/dashboard/unsorted")
            );
        }
        return pathname === href || pathname.startsWith(`${href}/`);
    }

    const normalizedPath = normalizePathname(pathname);
    const isMobileRootTab = isMobileRootTabRoute(normalizedPath);
    const isProfileTab = normalizedPath === "/dashboard/profile";
    const mobileHeaderTitle =
        normalizedPath === "/dashboard/chat"
            ? t("chat.title")
            : normalizedPath === "/dashboard/studio"
              ? t("studio.title")
              : isProfileTab
                ? t("profile.title")
                : t("subjects.title");

    const isOnChatRoute = normalizedPath.startsWith("/dashboard/chat");
    const isOnStudioRoute = normalizedPath.startsWith("/dashboard/studio");
    const isStudioFocusRoute =
        normalizedPath.startsWith("/dashboard/studio/guides/") ||
        normalizedPath.startsWith("/dashboard/studio/decks/") ||
        normalizedPath.startsWith("/dashboard/studio/quizzes/") ||
        normalizedPath.startsWith("/dashboard/studio/review");
    const isStudioGuideRoute = normalizedPath.startsWith("/dashboard/studio/guides/");

    return (
        <div className="dashboard-shell flex h-full flex-col md:flex-row bg-canvas">
            {/* ── Desktop Left Sidebar ── */}
            {!isStudioFocusRoute && (
                <aside
                    className={`hidden md:flex shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 z-30 ${
                        isSidebarCollapsed ? "w-[64px]" : "w-[248px]"
                    }`}
                >
                {/* Top Header */}
                <div
                    className={`flex h-14 shrink-0 items-center border-b border-border px-3 ${
                        isSidebarCollapsed ? "justify-center" : "justify-between"
                    }`}
                >
                    {!isSidebarCollapsed && (
                        <Link
                            href="/dashboard"
                            className="flex min-w-0 items-center gap-2.5 rounded-lg py-1 pr-2 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            <Image
                                src="/icons/icon-192x192.png"
                                alt="Give Me Pic logo"
                                width={28}
                                height={28}
                                className="h-7 w-7 shrink-0 rounded-lg object-cover"
                            />
                            <span className="truncate text-[15px] font-bold tracking-tight text-ink">
                                Give Me Pic
                            </span>
                        </Link>
                    )}

                    <button
                        type="button"
                        onClick={toggleSidebar}
                        aria-label={t("nav.toggleSidebar")}
                        title={isSidebarCollapsed ? t("nav.expandSidebar") : t("nav.collapseSidebar")}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                    >
                        {isSidebarCollapsed ? (
                            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                            <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                    </button>
                </div>

                {/* Primary Navigation */}
                <nav className="p-2.5 space-y-1 shrink-0" aria-label={t("nav.mainNavAria")}>
                    {navLinks.map(({ href, label, Icon }) => {
                        const active = isActive(href);

                        return (
                            <Link
                                key={href}
                                href={href}
                                title={isSidebarCollapsed ? label : undefined}
                                aria-label={label}
                                aria-current={active ? "page" : undefined}
                                className={`group flex items-center rounded-lg py-2 text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                                    isSidebarCollapsed ? "justify-center px-2" : "gap-2.5 px-3"
                                } ${
                                    active
                                        ? "bg-primary-soft font-semibold text-primary"
                                        : "font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                }`}
                            >
                                <span className="relative flex shrink-0 items-center justify-center">
                                    <Icon
                                        className={`h-[18px] w-[18px] shrink-0 transition-colors duration-150 ${
                                            active ? "text-primary" : "text-ink-muted group-hover:text-ink"
                                        }`}
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                </span>
                                {!isSidebarCollapsed && (
                                    <span className="min-w-0 flex-1 truncate">{label}</span>
                                )}
                            </Link>
                        );
                    })}
                </nav>

                {/* Middle Contextual Slot (Portal host for ChatPage / StudioPage + Collapsed shortcut) */}
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {isSidebarCollapsed && (isOnChatRoute || isOnStudioRoute) && (
                        <div className="border-t border-border p-2.5 flex justify-center shrink-0">
                            <button
                                type="button"
                                onClick={expandSidebar}
                                aria-label={isOnStudioRoute ? t("nav.showSubjects") : t("nav.showHistory")}
                                title={isOnStudioRoute ? t("nav.showSubjects") : t("nav.showHistory")}
                                className="flex h-9 w-full items-center justify-center rounded-lg text-ink-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                            >
                                {isOnStudioRoute ? (
                                    <Folder className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                                ) : (
                                    <History className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                                )}
                            </button>
                        </div>
                    )}

                    <div
                        ref={setSidebarSlotEl}
                        className={isSidebarCollapsed ? "hidden" : "flex-1 min-h-0 flex flex-col overflow-hidden"}
                    />
                </div>

                {/* Bottom Footer: Plan Trigger & User Menu */}
                <div className="border-t border-border p-2.5 space-y-2 shrink-0">
                    {billingSummary !== null &&
                        (billingSummary.tier === "pro" ? (
                            isSidebarCollapsed ? (
                                <Link
                                    href="/dashboard/billing"
                                    aria-label={t("nav.proPlan")}
                                    title={t("nav.proPlan")}
                                    aria-current={pathname === "/dashboard/billing" ? "page" : undefined}
                                    className="flex h-9 w-full items-center justify-center rounded-lg bg-primary-soft text-primary transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                >
                                    <Crown className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                                </Link>
                            ) : (
                                <Link
                                    href="/dashboard/billing"
                                    aria-current={pathname === "/dashboard/billing" ? "page" : undefined}
                                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                                        pathname === "/dashboard/billing"
                                            ? "border-primary/40 bg-primary-soft"
                                            : "border-primary/20 bg-surface-subtle hover:bg-surface-hover"
                                    }`}
                                >
                                    <span className="flex items-center gap-2">
                                        <Badge variant="pro">PRO</Badge>
                                        <span className="text-xs font-medium text-ink-secondary">{t("nav.proActive")}</span>
                                    </span>
                                    <Crown className="h-3.5 w-3.5 text-primary shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                </Link>
                            )
                        ) : isSidebarCollapsed ? (
                            <Link
                                href="/dashboard/billing"
                                aria-label={t("nav.upgradePro")}
                                title={t("nav.upgradePro")}
                                aria-current={pathname === "/dashboard/billing" ? "page" : undefined}
                                className="flex h-9 w-full items-center justify-center rounded-lg border border-border bg-surface-subtle text-primary transition-colors duration-150 hover:bg-surface-hover hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                <Sparkles className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                            </Link>
                        ) : (
                            <Link
                                href="/dashboard/billing"
                                aria-current={pathname === "/dashboard/billing" ? "page" : undefined}
                                className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold text-primary transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                                    pathname === "/dashboard/billing"
                                        ? "border-primary/40 bg-primary-soft"
                                        : "border-border bg-surface-subtle hover:bg-surface-hover hover:border-border-strong"
                                }`}
                            >
                                <Sparkles className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                <span>{t("nav.upgradePro")}</span>
                            </Link>
                        ))}

                    {/* User Profile Row */}
                    <div className="relative" ref={userMenuRef}>
                        <button
                            type="button"
                            onClick={() => setShowUserMenu(!showUserMenu)}
                            aria-label={isSidebarCollapsed ? (profile?.displayName ?? t("nav.accountMenu")) : t("nav.accountMenu")}
                            aria-expanded={showUserMenu}
                            aria-haspopup="menu"
                            title={isSidebarCollapsed ? (profile?.displayName ?? t("nav.accountSheetTitle")) : undefined}
                            className={`flex w-full items-center rounded-lg border border-transparent transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                isSidebarCollapsed ? "justify-center p-1.5" : "gap-2.5 px-2 py-1.5 text-left"
                            } ${
                                showUserMenu
                                    ? "bg-surface-hover border-border"
                                    : "hover:bg-surface-hover"
                            }`}
                        >
                            {profile?.avatarUrl ? (
                                <Image
                                    src={profile.avatarUrl}
                                    alt="Avatar"
                                    width={28}
                                    height={28}
                                    unoptimized
                                    className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-border"
                                />
                            ) : (
                                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
                                    {profile?.displayName?.[0]?.toUpperCase() ?? "U"}
                                </div>
                            )}

                            {!isSidebarCollapsed && (
                                <>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-xs font-semibold text-ink">
                                            {profile?.displayName ?? "…"}
                                        </p>
                                        <p className="truncate text-[11px] text-ink-muted">
                                            {profile?.email ?? ""}
                                        </p>
                                    </div>
                                    <ChevronUp
                                        className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150 ${
                                            showUserMenu ? "rotate-180 text-ink" : ""
                                        }`}
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                </>
                            )}
                        </button>

                        {/* Upward Popover Menu */}
                        {showUserMenu && (
                            <div
                                role="menu"
                                aria-label={t("nav.accountActions")}
                                className="absolute bottom-[calc(100%+8px)] left-0 z-50 w-56 rounded-xl border border-border bg-surface p-1.5 shadow-lg"
                            >
                                <div className="border-b border-border px-2.5 py-2">
                                    <p className="truncate text-xs font-semibold text-ink">
                                        {profile?.displayName ?? "…"}
                                    </p>
                                    <p className="truncate text-[11px] text-ink-muted">
                                        {profile?.email ?? ""}
                                    </p>
                                </div>
                                <div className="pt-1.5 space-y-0.5">
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            setShowUserMenu(false);
                                            router.push("/dashboard/profile");
                                        }}
                                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-ink transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                    >
                                        <User className="h-4 w-4 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                        {t("nav.profile")}
                                    </button>
                                    <LanguageMenuOption
                                        variant="menu"
                                        onSelect={() => setShowUserMenu(false)}
                                    />
                                    <div className="border-t border-border mt-1.5 pt-1.5">
                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                setShowUserMenu(false);
                                                handleLogout();
                                            }}
                                            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-danger transition-colors duration-150 hover:bg-danger-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                        >
                                            <LogOut className="h-4 w-4 text-danger" strokeWidth={1.75} aria-hidden="true" />
                                            {t("nav.logOut")}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </aside>
            )}

            {/* ── Main Content Column ── */}
            <div className="dashboard-main-column flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden relative">
                {/* Mobile HeaderBar (matching Expo mobile app — root 4 tabs only) */}
                {isMobileRootTab && (
                <header className="md:hidden shrink-0 border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
                    <div className="flex h-[54px] items-center justify-between gap-2 px-4">
                        <h1 className="min-w-0 flex-1 truncate text-[20px] font-bold tracking-tight text-ink">
                            {mobileHeaderTitle}
                        </h1>
                        {!isProfileTab && (
                            <Link
                                href="/dashboard/profile"
                                aria-label={t("nav.openProfile")}
                                className="flex h-[38px] w-[38px] shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-primary-soft transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                                {profile?.avatarUrl ? (
                                    <Image
                                        src={profile.avatarUrl}
                                        alt={profile.displayName || "Avatar"}
                                        width={38}
                                        height={38}
                                        unoptimized
                                        className="h-full w-full object-cover"
                                    />
                                ) : (
                                    <span className="text-[13px] font-semibold text-primary">
                                        {profile?.displayName?.[0]?.toUpperCase() ?? "U"}
                                    </span>
                                )}
                            </Link>
                        )}
                    </div>
                </header>
                )}

                {isMobileRootTab && <IosInstallBanner />}

                {/* Non-blocking Language Sync Error Banner */}
                {syncError && (
                    <div
                        role="status"
                        className={`flex shrink-0 items-center justify-between gap-3 border-b border-warning/25 bg-warning-soft px-4 pb-2 text-xs text-warning ${
                            isMobileRootTab
                                ? "pt-2"
                                : "pt-[max(0.5rem,env(safe-area-inset-top))] md:pt-2"
                        }`}
                    >
                        <div className="flex min-w-0 items-center gap-2">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span className="truncate font-medium">{syncError}</span>
                        </div>
                        <button
                            type="button"
                            onClick={clearSyncError}
                            aria-label={t("common.close")}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-warning/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning/30 cursor-pointer"
                        >
                            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                    </div>
                )}

                {/* Page content */}
                <main
                    className={`flex-1 min-h-0 bg-canvas ${
                        isStudioGuideRoute ? "overflow-hidden" : "overflow-y-auto"
                    }`}
                >
                    {children}
                </main>

                {/* Mobile 5-slot QuietStudyTabBar (root 4 tabs only — matches Expo app) */}
                {isMobileRootTab && (
                <nav
                    className="md:hidden shrink-0 border-t border-border bg-surface px-1.5 pt-2 pb-[max(env(safe-area-inset-bottom),10px)] flex items-center justify-around z-40"
                    aria-label={t("nav.mobileNavAria")}
                >
                    <Link
                        href="/dashboard/chat"
                        aria-current={isActive("/dashboard/chat") ? "page" : undefined}
                        className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-lg ${
                            isActive("/dashboard/chat") ? "text-primary font-semibold" : "text-ink-muted font-medium"
                        }`}
                    >
                        <span
                            className={`flex items-center justify-center rounded-full px-3 py-1 transition-colors ${
                                isActive("/dashboard/chat") ? "bg-primary-soft" : ""
                            }`}
                        >
                            <MessageSquare className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                        </span>
                        <span className="truncate text-[11px] leading-[14px]">{t("nav.chat")}</span>
                    </Link>

                    <Link
                        href="/dashboard"
                        aria-current={normalizedPath === "/dashboard" ? "page" : undefined}
                        className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-lg ${
                            normalizedPath === "/dashboard" ? "text-primary font-semibold" : "text-ink-muted font-medium"
                        }`}
                    >
                        <span
                            className={`flex items-center justify-center rounded-full px-3 py-1 transition-colors ${
                                normalizedPath === "/dashboard" ? "bg-primary-soft" : ""
                            }`}
                        >
                            <FolderOpen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                        </span>
                        <span className="truncate text-[11px] leading-[14px]">{t("nav.subjects")}</span>
                    </Link>

                    {/* Center Camera FAB */}
                    <div className="flex w-[68px] shrink-0 items-center justify-center">
                        <button
                            type="button"
                            onClick={() => setShowCaptureSheet(true)}
                            aria-label={t("nav.captureFabLabel")}
                            className="-mt-[22px] flex h-[54px] w-[54px] items-center justify-center rounded-full border-[3px] border-surface bg-primary text-white shadow-lg transition-transform duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2 active:scale-95 cursor-pointer"
                        >
                            <Camera className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                    </div>

                    <Link
                        href="/dashboard/studio"
                        aria-current={isActive("/dashboard/studio") ? "page" : undefined}
                        className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-lg ${
                            isActive("/dashboard/studio") ? "text-primary font-semibold" : "text-ink-muted font-medium"
                        }`}
                    >
                        <span
                            className={`flex items-center justify-center rounded-full px-3 py-1 transition-colors ${
                                isActive("/dashboard/studio") ? "bg-primary-soft" : ""
                            }`}
                        >
                            <Sparkles className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                        </span>
                        <span className="truncate text-[11px] leading-[14px]">{t("nav.studio")}</span>
                    </Link>

                    <Link
                        href="/dashboard/profile"
                        aria-current={isProfileTab ? "page" : undefined}
                        className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-lg ${
                            isProfileTab ? "text-primary font-semibold" : "text-ink-muted font-medium"
                        }`}
                    >
                        <span
                            className={`flex items-center justify-center rounded-full px-3 py-1 transition-colors ${
                                isProfileTab ? "bg-primary-soft" : ""
                            }`}
                        >
                            <User className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                        </span>
                        <span className="truncate text-[11px] leading-[14px]">{t("nav.profile")}</span>
                    </Link>
                </nav>
                )}
            </div>

            <MobileCaptureSheet
                open={showCaptureSheet}
                onClose={() => setShowCaptureSheet(false)}
            />

            <UpgradeProModal
                open={showUpgradeModal}
                onClose={() => {
                    setShowUpgradeModal(false);
                    setUpgradeNotice(null);
                }}
                summary={billingSummary}
                onUpgraded={handleUpgraded}
                initialNotice={upgradeNotice}
            />
        </div>
    );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
    return (
        <DashboardShellProvider>
            <DashboardLayoutInner>{children}</DashboardLayoutInner>
        </DashboardShellProvider>
    );
}
