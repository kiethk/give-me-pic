"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
    AlertCircle,
    Camera,
    Check,
    ChevronRight,
    Crown,
    FileText,
    Globe,
    KeyRound,
    Loader2,
    LogOut,
    Sparkles,
    Trash2,
    Upload,
} from "lucide-react";
import {
    BillingSummary,
    deleteAccount,
    getBillingOrderStatus,
    getBillingSummary,
    getProfile,
    logout,
    updatePassword,
    updateProfile,
    uploadAvatar,
    UserProfile,
} from "@/lib/api-client";
import { useRouter } from "next/navigation";
import { BottomSheet } from "@/components/BottomSheet";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import { useI18n } from "@/components/I18nProvider";
import { LanguageSelect } from "@/components/LanguageSwitcher";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { SUPPORTED_LOCALES, type TranslateFn } from "@/lib/i18n";
import { consumePendingUploadFiles } from "@/lib/pending-upload-store";
import { clearAllUploads } from "@/lib/upload-queue";

function formatPlanLabel(summary: BillingSummary, t: TranslateFn): string {
    if (summary.tier === "pro") {
        if (summary.activePlan === "pro_yearly") return t("billing.proYearlyLabel");
        if (summary.activePlan === "pro_monthly") return t("billing.proMonthlyLabel");
        return t("billing.proPlan");
    }
    return t("billing.freePlan");
}

function formatExpiryDate(iso: string | null, bcp47: string): string | null {
    if (!iso) return null;
    try {
        const date = new Date(iso);
        if (Number.isNaN(date.getTime())) return null;
        return new Intl.DateTimeFormat(bcp47, {
            year: "numeric",
            month: "short",
            day: "numeric",
        }).format(date);
    } catch {
        return null;
    }
}

function formatStorage(bytes: number): string {
    const gb = 1024 * 1024 * 1024;
    const mb = 1024 * 1024;
    if (bytes >= gb) {
        const val = bytes / gb;
        return `${Number.isInteger(val) ? val : val.toFixed(2)} GB`;
    }
    const val = bytes / mb;
    return `${val >= 10 || val === 0 ? Math.round(val) : val.toFixed(1)} MB`;
}

function calcRawPercent(used: number, limit: number): number {
    if (limit <= 0) return 0;
    return (used / limit) * 100;
}

function getUsageBarColor(rawPercent: number): string {
    if (rawPercent >= 100) return "bg-danger";
    if (rawPercent >= 80) return "bg-warning";
    return "bg-primary";
}

function getUsageTextColor(rawPercent: number): string {
    if (rawPercent >= 100) return "text-danger";
    if (rawPercent >= 80) return "text-warning";
    return "text-ink";
}

export default function ProfilePage() {
    const router = useRouter();
    const { t, bcp47, locale, setLocale, syncError, syncServerProfile } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    const fileInputRef = useRef<HTMLInputElement>(null);

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [billingSummary, setBillingSummary] = useState<BillingSummary | null>(null);
    const [displayName, setDisplayName] = useState("");
    const [avatarUrl, setAvatarUrl] = useState("");
    const [previewUrl, setPreviewUrl] = useState("");
    const [isUploading, setIsUploading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState("");
    const [successMsg, setSuccessMsg] = useState("");
    const [paymentNotice, setPaymentNotice] = useState("");

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");

    const [deleteOpen, setDeleteOpen] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState("");
    const [deletePassword, setDeletePassword] = useState("");
    const [deleteGoogleToken, setDeleteGoogleToken] = useState<string | null>(null);
    const [deleteError, setDeleteError] = useState("");
    const [isDeletingAccount, setIsDeletingAccount] = useState(false);

    async function handleDeleteAccount() {
        if (!profile) return;
        setDeleteError("");
        if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
            setDeleteError(t("profile.deleteConfirmMismatch"));
            return;
        }
        if (profile.hasPassword && !deletePassword) {
            setDeleteError(t("profile.deletePasswordRequired"));
            return;
        }
        if (!profile.hasPassword && !deleteGoogleToken) {
            setDeleteError(t("profile.deleteGoogleRequired"));
            return;
        }

        setIsDeletingAccount(true);
        try {
            await deleteAccount({
                confirmationText: deleteConfirmText.trim(),
                currentPassword: profile.hasPassword ? deletePassword : undefined,
                googleIdToken: !profile.hasPassword ? deleteGoogleToken ?? undefined : undefined,
            });
            try {
                await clearAllUploads();
            } catch {
                // Best-effort local queue cleanup.
            }
            consumePendingUploadFiles();
            syncServerProfile(null);
            setDeleteOpen(false);
            router.replace("/login");
        } catch (err) {
            setDeleteError(
                err instanceof Error ? err.message : t("profile.deleteAccountFailed"),
            );
        } finally {
            setIsDeletingAccount(false);
        }
    }
    const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
    const [passwordError, setPasswordError] = useState("");
    const [passwordSuccess, setPasswordSuccess] = useState("");
    const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
    const [passwordSheetOpen, setPasswordSheetOpen] = useState(false);
    const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    function resetPasswordForm() {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPasswordError("");
    }

    function openPasswordSheet() {
        resetPasswordForm();
        setPasswordSuccess("");
        setPasswordSheetOpen(true);
    }

    function closePasswordSheet() {
        if (isUpdatingPassword) return;
        setPasswordSheetOpen(false);
        resetPasswordForm();
    }

    async function handleConfirmLogout() {
        if (isLoggingOut) return;
        setIsLoggingOut(true);
        try {
            syncServerProfile(null);
            await logout();
            setLogoutConfirmOpen(false);
            router.replace("/login");
        } catch (err) {
            setLogoutConfirmOpen(false);
            setError(err instanceof Error ? err.message : t("common.networkError"));
        } finally {
            setIsLoggingOut(false);
        }
    }

    useEffect(() => {
        getProfile()
            .then((data) => {
                setProfile(data);
                syncServerProfile(data);
                setDisplayName(data.displayName);
                setAvatarUrl(data.avatarUrl || "");
                setPreviewUrl(data.avatarUrl || "");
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
        let active = true;
        const params = new URLSearchParams(window.location.search);
        const payment = params.get("payment");
        const orderCodeRaw = params.get("orderCode");
        const trimmedOrderCode = orderCodeRaw?.trim() ?? "";
        const parsedOrderCode = /^\d+$/.test(trimmedOrderCode) ? Number(trimmedOrderCode) : NaN;
        const hasValidOrderCode = Number.isSafeInteger(parsedOrderCode) && parsedOrderCode > 0;

        async function handlePayosReturn() {
            if (hasValidOrderCode) {
                try {
                    const order = await getBillingOrderStatus(parsedOrderCode);
                    if (!active) return;

                    const [freshProfile, freshSummary] = await Promise.all([
                        getProfile().catch(() => null),
                        getBillingSummary().catch(() => null),
                    ]);
                    if (!active) return;

                    if (freshProfile) {
                        setProfile(freshProfile);
                        syncServerProfile(freshProfile);
                    }
                    if (freshSummary) setBillingSummary(freshSummary);
                    window.dispatchEvent(new Event("billing-updated"));

                    if (order.status === "active") {
                        setPaymentNotice("");
                        setError("");
                        setSuccessMsg(tRef.current("profile.proActivated"));
                    } else if (order.status === "cancelled" || payment === "cancelled") {
                        setSuccessMsg("");
                        setError("");
                        setPaymentNotice(tRef.current("profile.paymentCancelled"));
                    } else {
                        setSuccessMsg("");
                        setError("");
                        setPaymentNotice(tRef.current("profile.paymentPending"));
                    }
                } catch (err) {
                    if (!active) return;
                    setError(err instanceof Error ? err.message : tRef.current("profile.paymentVerifyFailed"));
                } finally {
                    if (active) {
                        router.replace("/dashboard/profile");
                    }
                }
            } else if (payment === "cancelled") {
                await Promise.resolve();
                if (!active) return;
                setSuccessMsg("");
                setError("");
                setPaymentNotice(tRef.current("profile.paymentCancelled"));
                router.replace("/dashboard/profile");
            }
        }

        if (hasValidOrderCode || payment === "cancelled") {
            void handlePayosReturn();
        }

        return () => {
            active = false;
        };
    }, [router, syncServerProfile]);

    async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            setError(t("profile.avatarInvalidType"));
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setError(t("profile.avatarTooLarge"));
            return;
        }

        const blob = URL.createObjectURL(file);
        setPreviewUrl(blob);
        setError("");

        setIsUploading(true);
        try {
            const updatedProfile = await uploadAvatar(file);
            setProfile(updatedProfile);
            setAvatarUrl(updatedProfile.avatarUrl || "");
            setPreviewUrl(updatedProfile.avatarUrl || "");
            setSuccessMsg(t("profile.avatarUploadSuccess"));
        } catch (err) {
            setError(err instanceof Error ? err.message : t("profile.avatarUploadFailed"));
            setPreviewUrl(profile?.avatarUrl || "");
        } finally {
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        const trimmed = displayName.trim();
        if (!trimmed) {
            setError(t("profile.displayNameBlank"));
            return;
        }

        setIsSaving(true);
        setError("");
        setSuccessMsg("");

        try {
            const updated = await updateProfile({
                displayName: trimmed,
                avatarUrl: avatarUrl || undefined,
            });
            setProfile(updated);
            setSuccessMsg(t("profile.profileSaveSuccess"));
        } catch (err) {
            setError(err instanceof Error ? err.message : t("profile.profileSaveFailed"));
        } finally {
            setIsSaving(false);
        }
    }

    async function handlePasswordSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!profile) return;

        setPasswordError("");
        setPasswordSuccess("");

        if (profile.hasPassword && !currentPassword) {
            setPasswordError(t("profile.currentPasswordRequired"));
            return;
        }
        if (newPassword.length < 8) {
            setPasswordError(t("profile.passwordMinError"));
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordError(t("profile.passwordsMismatch"));
            return;
        }

        setIsUpdatingPassword(true);
        try {
            const updated = await updatePassword({
                currentPassword: profile.hasPassword ? currentPassword : undefined,
                newPassword,
            });
            const wasSet = !profile.hasPassword;
            setProfile(updated);
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
            setPasswordSuccess(
                wasSet
                    ? t("profile.passwordSetSuccess")
                    : t("profile.passwordChangedSuccess")
            );
            setPasswordSheetOpen(false);
        } catch (err) {
            setPasswordError(
                err instanceof Error ? err.message : t("profile.passwordUpdateFailed")
            );
        } finally {
            setIsUpdatingPassword(false);
        }
    }

    const isDirty =
        displayName.trim() !== profile?.displayName ||
        avatarUrl !== (profile?.avatarUrl || "");

    if (!profile) {
        return (
            <div className="flex h-full items-center justify-center">
                <div className="flex flex-col items-center gap-3">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" strokeWidth={1.75} />
                    <p className="text-sm text-ink-muted">{t("profile.loadingProfile")}</p>
                </div>
            </div>
        );
    }

    const tierLabel = billingSummary?.tier ?? profile.subscriptionTier;
    const expiryLabel = billingSummary ? formatExpiryDate(billingSummary.expiresAt, bcp47) : null;
    const currentLocaleMeta =
        SUPPORTED_LOCALES.find((item) => item.code === locale) ?? SUPPORTED_LOCALES[0];

    return (
        <div className="mx-auto max-w-5xl px-4 py-4 md:px-8 md:py-8">
            <div className="hidden md:flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-ink">{t("profile.title")}</h1>
                    <p className="mt-1 text-sm text-ink-secondary">
                        {t("profile.pageSubtitle")}
                    </p>
                </div>
                {billingSummary && (
                    <Badge
                        variant={billingSummary.tier === "pro" ? "pro" : "primary"}
                        className="shrink-0 uppercase"
                    >
                        {formatPlanLabel(billingSummary, t)}
                    </Badge>
                )}
            </div>

            {error && (
                <div className="mt-0 mb-4 md:mb-0 md:mt-5 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-ink">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} />
                    <span>{error}</span>
                </div>
            )}
            {successMsg && (
                <div className="mt-0 mb-4 md:mb-0 md:mt-5 flex items-center gap-3 rounded-xl border border-success/25 bg-success-soft px-4 py-3 text-sm text-success">
                    <Check className="h-4 w-4 shrink-0" strokeWidth={2} />
                    <span>{successMsg}</span>
                </div>
            )}
            {paymentNotice && (
                <div className="mt-0 mb-4 md:mb-0 md:mt-5 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{paymentNotice}</span>
                </div>
            )}

            <div className="md:mt-6 grid items-start gap-4 md:gap-6 lg:grid-cols-12">
                <div className="space-y-4 md:space-y-6 lg:col-span-6">
                    <form onSubmit={handleSave}>
                        <Card className="p-5 md:p-6">
                            <h2 className="text-[15px] font-semibold text-ink">{t("profile.accountInfoTitle")}</h2>
                            <p className="mt-0.5 text-[13px] text-ink-muted">
                                {t("profile.accountInfoSubtitle")}
                            </p>

                            <div className="mt-4 flex items-center gap-4 border-b border-border pb-5">
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isUploading}
                                    aria-label={t("profile.uploadAvatarAria")}
                                    className="group relative h-20 w-20 shrink-0 rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2"
                                >
                                    <div className="relative h-full w-full overflow-hidden rounded-full ring-2 ring-border transition-all group-hover:ring-primary/40">
                                        {previewUrl ? (
                                            <Image
                                                src={previewUrl}
                                                alt={profile.displayName}
                                                width={80}
                                                height={80}
                                                unoptimized
                                                className="h-full w-full object-cover"
                                            />
                                        ) : (
                                            <div className="flex h-full w-full items-center justify-center bg-primary text-2xl font-bold text-white">
                                                {profile.displayName?.[0]?.toUpperCase() ?? "U"}
                                            </div>
                                        )}

                                        <div className="hidden md:flex absolute inset-0 flex-col items-center justify-center bg-ink/50 opacity-0 transition-opacity group-hover:opacity-100">
                                            {isUploading ? (
                                                <Loader2
                                                    className="h-5 w-5 animate-spin text-white"
                                                    strokeWidth={1.75}
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <>
                                                    <Upload
                                                        className="h-4 w-4 text-white"
                                                        strokeWidth={2}
                                                        aria-hidden="true"
                                                    />
                                                    <span className="mt-1 text-[10px] font-semibold text-white">
                                                        {t("profile.uploadShort")}
                                                    </span>
                                                </>
                                            )}
                                        </div>

                                        {isUploading && (
                                            <div className="flex md:hidden absolute inset-0 items-center justify-center bg-ink/50">
                                                <Loader2
                                                    className="h-5 w-5 animate-spin text-white"
                                                    strokeWidth={1.75}
                                                    aria-hidden="true"
                                                />
                                            </div>
                                        )}
                                    </div>

                                    <span
                                        aria-hidden="true"
                                        className="md:hidden absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface bg-primary text-white"
                                    >
                                        <Camera className="h-3 w-3" strokeWidth={2} />
                                    </span>
                                </button>

                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-[15px] font-semibold text-ink">
                                        {profile.displayName}
                                    </p>
                                    <p className="truncate text-[13px] text-ink-muted">
                                        {profile.email}
                                    </p>
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                        <Badge
                                            variant={tierLabel === "pro" ? "pro" : "primary"}
                                            className="uppercase"
                                        >
                                            {tierLabel === "pro" ? t("billing.proPlan") : t("billing.freePlan")}
                                        </Badge>
                                        <span className="text-[11px] text-ink-muted">
                                            {t("profile.avatarFormatsHint")}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {isUploading && (
                                <div className="mt-4 flex items-center gap-2 rounded-lg border border-border bg-surface-subtle px-3 py-2 text-[13px] text-ink-secondary">
                                    <Loader2
                                        className="h-4 w-4 shrink-0 animate-spin text-primary"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                    <span>{t("profile.avatarUploading")}</span>
                                </div>
                            )}
                            {avatarUrl && !isUploading && avatarUrl !== (profile?.avatarUrl || "") && (
                                <div className="mt-4 flex items-center gap-2 rounded-lg border border-success/25 bg-success-soft px-3 py-2 text-[13px] text-success">
                                    <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    <span>{t("profile.avatarUploadedApplyHint")}</span>
                                </div>
                            )}

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleFileChange}
                            />

                            <div className="mt-5 space-y-4">
                                <div>
                                    <label
                                        htmlFor="profile-display-name"
                                        className="block text-sm font-medium text-ink-secondary"
                                    >
                                        {t("profile.displayNameLabel")}
                                    </label>
                                    <Input
                                        id="profile-display-name"
                                        value={displayName}
                                        onChange={(e) => setDisplayName(e.target.value)}
                                        className="mt-1.5"
                                        placeholder={t("profile.displayNamePlaceholder")}
                                    />
                                </div>

                                <div>
                                    <label
                                        htmlFor="profile-email-address"
                                        className="block text-sm font-medium text-ink-secondary"
                                    >
                                        {t("profile.emailAddressLabel")}
                                    </label>
                                    <Input
                                        id="profile-email-address"
                                        value={profile.email}
                                        disabled
                                        className="mt-1.5 border-border bg-surface-subtle text-ink-muted"
                                    />
                                    <p className="mt-1.5 text-xs text-ink-muted">
                                        {t("profile.emailCannotChange")}
                                    </p>
                                </div>

                                <div className="pt-1">
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        size="md"
                                        loading={isSaving}
                                        disabled={isSaving || isUploading || !displayName.trim() || !isDirty}
                                        className="w-full sm:w-auto"
                                    >
                                        {isSaving ? t("common.saving") : t("profile.saveChanges")}
                                    </Button>
                                </div>
                            </div>
                        </Card>
                    </form>

                    {/* Desktop Language Card */}
                    <div className="hidden md:block">
                        <Card className="p-5 md:p-6">
                            <div className="flex items-start gap-2">
                                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                <div className="min-w-0 flex-1">
                                    <h2 className="text-[15px] font-semibold text-ink">
                                        {t("language.title")}
                                    </h2>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        {t("profile.languageHint")}
                                    </p>
                                </div>
                            </div>
                            <div className="mt-4">
                                <LanguageSelect id="profile-language-select" showSyncError={false} />
                            </div>
                        </Card>
                    </div>

                    {/* Desktop Password Card */}
                    <div className="hidden md:block">
                        <Card className="p-5 md:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <div className="flex items-center gap-2">
                                    <KeyRound className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                    <h2 className="text-[15px] font-semibold text-ink">
                                        {profile.hasPassword ? t("profile.changePassword") : t("profile.setPassword")}
                                    </h2>
                                    {!profile.hasPassword && (
                                        <Badge variant="primary">{t("profile.googleSignInBadge")}</Badge>
                                    )}
                                </div>
                                <p className="mt-1 text-[13px] text-ink-muted">
                                    {profile.hasPassword
                                        ? t("profile.changePasswordDesc")
                                        : t("profile.setPasswordDesc")}
                                </p>
                            </div>
                        </div>

                        {passwordError && (
                            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs text-danger-ink">
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                                <span>{passwordError}</span>
                            </div>
                        )}
                        {passwordSuccess && (
                            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-success/25 bg-success-soft px-3.5 py-2.5 text-xs text-success">
                                <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                <span>{passwordSuccess}</span>
                            </div>
                        )}

                        <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-3.5">
                            {profile.hasPassword && (
                                <div>
                                    <label
                                        htmlFor="current-password-input"
                                        className="block text-sm font-medium text-ink-secondary"
                                    >
                                        {t("profile.currentPassword")}
                                    </label>
                                    <Input
                                        id="current-password-input"
                                        type="password"
                                        required
                                        value={currentPassword}
                                        onChange={(e) => setCurrentPassword(e.target.value)}
                                        className="mt-1.5"
                                        placeholder={t("profile.currentPasswordPlaceholder")}
                                        autoComplete="current-password"
                                    />
                                </div>
                            )}

                            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="new-password-input"
                                        className="block text-sm font-medium text-ink-secondary"
                                    >
                                        {t("profile.newPassword")}
                                    </label>
                                    <Input
                                        id="new-password-input"
                                        type="password"
                                        required
                                        minLength={8}
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        className="mt-1.5"
                                        placeholder={t("profile.newPasswordPlaceholder")}
                                        autoComplete="new-password"
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor="confirm-password-input"
                                        className="block text-sm font-medium text-ink-secondary"
                                    >
                                        {t("profile.confirmNewPassword")}
                                    </label>
                                    <Input
                                        id="confirm-password-input"
                                        type="password"
                                        required
                                        minLength={8}
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        className="mt-1.5"
                                        placeholder={t("profile.confirmPasswordPlaceholder")}
                                        autoComplete="new-password"
                                    />
                                </div>
                            </div>

                            <div className="pt-1">
                                <Button
                                    type="submit"
                                    variant="primary"
                                    size="md"
                                    loading={isUpdatingPassword}
                                    disabled={isUpdatingPassword || !newPassword || !confirmPassword}
                                    className="w-full sm:w-auto"
                                >
                                    {isUpdatingPassword
                                        ? t("common.saving")
                                        : profile.hasPassword
                                        ? t("profile.changePassword")
                                        : t("profile.setPassword")}
                                </Button>
                            </div>
                        </form>
                    </Card>
                    </div>
                </div>

                <div className="space-y-4 md:space-y-6 lg:col-span-6">
                    <Card className="p-5 md:p-6 space-y-5">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-3">
                                <div className="flex md:hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                    <Crown className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="text-[15px] font-semibold text-ink">
                                            {t("profile.billingTitle")}
                                        </h2>
                                        {billingSummary && (
                                            <Badge
                                                variant={
                                                    billingSummary.tier === "pro" ? "pro" : "primary"
                                                }
                                            >
                                                {formatPlanLabel(billingSummary, t)}
                                            </Badge>
                                        )}
                                    </div>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        {billingSummary?.tier === "pro" && expiryLabel
                                            ? t("billing.activeUntil", { date: expiryLabel })
                                            : t("billing.monthlyResetHint")}
                                    </p>
                                </div>
                            </div>

                            <div className="hidden md:block shrink-0">
                                <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    onClick={() => router.push("/dashboard/billing")}
                                >
                                    <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    {billingSummary?.tier === "pro"
                                        ? t("billing.renewExtendPro")
                                        : t("profile.upgradeToPro")}
                                </Button>
                            </div>
                        </div>

                        {billingSummary ? (
                            <div className="divide-y divide-border rounded-xl border border-border bg-canvas/60">
                                {[
                                    {
                                        label: t("profile.photosThisMonth"),
                                        valueLabel: `${billingSummary.photosUsed} / ${billingSummary.photosLimit}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.photosUsed,
                                            billingSummary.photosLimit
                                        ),
                                    },
                                    {
                                        label: t("profile.docsThisMonth"),
                                        valueLabel: `${billingSummary.documentsUsed ?? 0} / ${billingSummary.documentsLimit ?? 5}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.documentsUsed ?? 0,
                                            billingSummary.documentsLimit ?? 5
                                        ),
                                    },
                                    {
                                        label: t("profile.aiQuestionsThisMonth"),
                                        valueLabel: `${billingSummary.questionsUsed} / ${billingSummary.questionsLimit}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.questionsUsed,
                                            billingSummary.questionsLimit
                                        ),
                                    },
                                    {
                                        label: t("profile.studioThisMonth"),
                                        valueLabel: `${billingSummary.studioGenerationsUsed ?? 0} / ${billingSummary.studioGenerationsLimit ?? 5}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.studioGenerationsUsed ?? 0,
                                            billingSummary.studioGenerationsLimit ?? 5
                                        ),
                                    },
                                    {
                                        label: t("profile.storageLabel"),
                                        valueLabel: `${formatStorage(
                                            billingSummary.storageUsedBytes
                                        )} / ${formatStorage(billingSummary.storageQuotaBytes)}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.storageUsedBytes,
                                            billingSummary.storageQuotaBytes
                                        ),
                                    },
                                ].map((item) => {
                                    const barWidth = Math.min(100, Math.round(item.rawPercent));
                                    const barColor = getUsageBarColor(item.rawPercent);
                                    const textColor = getUsageTextColor(item.rawPercent);
                                    return (
                                        <div key={item.label} className="space-y-2 p-4">
                                            <div className="flex items-center justify-between gap-3 text-[13px]">
                                                <span className="font-medium text-ink-secondary">
                                                    {item.label}
                                                </span>
                                                <span className={`font-mono text-xs font-semibold tabular-nums ${textColor}`}>
                                                    {item.valueLabel}
                                                </span>
                                            </div>
                                            <div
                                                role="progressbar"
                                                aria-label={item.label}
                                                aria-valuenow={barWidth}
                                                aria-valuemin={0}
                                                aria-valuemax={100}
                                                className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle"
                                            >
                                                <div
                                                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                                                    style={{ width: `${barWidth}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="divide-y divide-border rounded-xl border border-border bg-canvas/60">
                                {[...Array(5)].map((_, i) => (
                                    <div key={i} className="space-y-2 p-4">
                                        <div className="flex items-center justify-between">
                                            <div className="h-3.5 w-32 animate-pulse rounded bg-surface-subtle" />
                                            <div className="h-3.5 w-16 animate-pulse rounded bg-surface-subtle" />
                                        </div>
                                        <div className="h-2 w-full animate-pulse rounded-full bg-surface-subtle" />
                                    </div>
                                ))}
                            </div>
                        )}

                        <p className="hidden md:block text-xs leading-relaxed text-ink-muted">
                            {billingSummary?.tier === "pro"
                                ? t("profile.proFooterNote")
                                : t("profile.freeFooterNote")}
                        </p>

                        <div className="md:hidden">
                            <Button
                                type="button"
                                variant="primary"
                                size="md"
                                onClick={() => router.push("/dashboard/billing")}
                                className="w-full"
                            >
                                <Crown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                {billingSummary?.tier === "pro"
                                    ? t("billing.renewExtendPro")
                                    : t("profile.upgradeToPro")}
                            </Button>
                        </div>
                    </Card>

                    {/* Mobile Grouped Settings Rows (Language + Password) */}
                    <div className="md:hidden space-y-3">
                        <Card className="overflow-hidden">
                            <button
                                type="button"
                                onClick={() => setLanguageSheetOpen(true)}
                                className="flex w-full min-h-[56px] items-center gap-3 px-4 py-3 text-left transition-colors active:bg-surface-hover cursor-pointer"
                            >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                    <Globe className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                                </span>
                                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                                    {t("language.label")}
                                </span>
                                <span className="max-w-[120px] truncate text-xs font-medium text-ink-muted">
                                    {currentLocaleMeta.nativeLabel}
                                </span>
                                <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            {syncError && (
                                <div role="status" className="flex items-center gap-2 border-t border-warning/20 bg-warning-soft px-4 py-2 text-xs text-warning">
                                    <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                    <span className="truncate">{syncError}</span>
                                </div>
                            )}
                        </Card>

                        {passwordSuccess && (
                            <div className="flex items-center gap-2.5 rounded-xl border border-success/25 bg-success-soft px-4 py-3 text-xs text-success">
                                <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                <span>{passwordSuccess}</span>
                            </div>
                        )}

                        <Card className="overflow-hidden">
                            <button
                                type="button"
                                onClick={openPasswordSheet}
                                className="flex w-full min-h-[56px] items-center gap-3 px-4 py-3 text-left transition-colors active:bg-surface-hover cursor-pointer"
                            >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                    <KeyRound className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                                </span>
                                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                                    {profile.hasPassword
                                        ? t("profile.changePassword")
                                        : t("profile.setPassword")}
                                </span>
                                {!profile.hasPassword && (
                                    <Badge variant="primary" className="shrink-0">
                                        {t("profile.googleSignInBadge")}
                                    </Badge>
                                )}
                                <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                        </Card>
                    </div>

                    {/* Desktop Legal Card */}
                    <div className="hidden md:block">
                        <Card className="p-5 md:p-6 space-y-3">
                            <div className="flex items-start gap-2.5">
                                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                                <div>
                                    <h2 className="text-[15px] font-semibold text-ink">
                                        {t("profile.legalSectionTitle")}
                                    </h2>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        {t("profile.legalSectionSubtitle")}
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Link
                                    href="/terms"
                                    className="inline-flex min-h-[38px] items-center rounded-lg border border-border bg-surface px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
                                >
                                    {t("legal.termsTitle")}
                                </Link>
                                <Link
                                    href="/privacy"
                                    className="inline-flex min-h-[38px] items-center rounded-lg border border-border bg-surface px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
                                >
                                    {t("legal.privacyTitle")}
                                </Link>
                            </div>
                        </Card>
                    </div>

                    {/* Mobile Grouped Legal Card */}
                    <Card className="md:hidden overflow-hidden divide-y divide-border">
                        <div className="px-4 pt-4 pb-2">
                            <p className="text-[15px] font-semibold text-ink">
                                {t("profile.legalSectionTitle")}
                            </p>
                        </div>
                        <Link
                            href="/terms"
                            className="flex min-h-[52px] items-center gap-3 px-4 py-2.5 transition-colors active:bg-surface-hover"
                        >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                <FileText className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                                {t("legal.termsTitle")}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                        <Link
                            href="/privacy"
                            className="flex min-h-[52px] items-center gap-3 px-4 py-2.5 transition-colors active:bg-surface-hover"
                        >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                <FileText className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                                {t("legal.privacyTitle")}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                    </Card>

                    <Card className="border-danger/30 bg-danger-soft/20 p-5 md:p-6 space-y-3">
                        <div>
                            <h2 className="text-[15px] font-semibold text-danger-ink">
                                {t("profile.dangerZoneTitle")}
                            </h2>
                            <p className="mt-0.5 text-[13px] text-ink-secondary">
                                {t("profile.dangerZoneSubtitle")}
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full md:w-auto border-danger/40 text-danger hover:bg-danger-soft"
                            onClick={() => {
                                setDeleteConfirmText("");
                                setDeletePassword("");
                                setDeleteGoogleToken(null);
                                setDeleteError("");
                                setDeleteOpen(true);
                            }}
                        >
                            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            {t("profile.deleteAccountButton")}
                        </Button>
                    </Card>

                    {/* Mobile Full-Width Sign Out Button */}
                    <button
                        type="button"
                        onClick={() => setLogoutConfirmOpen(true)}
                        className="md:hidden flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-ink transition-colors active:bg-surface-hover cursor-pointer"
                    >
                        <LogOut className="h-4 w-4 text-ink-secondary" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("nav.logOut")}</span>
                    </button>
                </div>
            </div>

            <BottomSheet
                open={deleteOpen}
                onClose={() => {
                    if (!isDeletingAccount) setDeleteOpen(false);
                }}
                title={t("profile.deleteAccountSheetTitle")}
            >
                <div className="space-y-4 px-5 py-4">
                    <div className="rounded-xl border border-danger/25 bg-danger-soft p-3 text-xs leading-relaxed text-danger-ink">
                        {t("profile.deleteAccountWarning")}
                    </div>

                    {deleteError && (
                        <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft p-2.5 text-xs text-danger-ink">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                            <span>{deleteError}</span>
                        </div>
                    )}

                    {profile.hasPassword ? (
                        <div>
                            <label htmlFor="delete-account-password" className="block text-xs font-medium text-ink-secondary">
                                {t("profile.deletePasswordLabel")}
                            </label>
                            <Input
                                id="delete-account-password"
                                type="password"
                                autoComplete="current-password"
                                value={deletePassword}
                                onChange={(e) => setDeletePassword(e.target.value)}
                                placeholder={t("profile.currentPasswordPlaceholder")}
                                className="mt-1.5"
                            />
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <p className="text-xs font-medium text-ink-secondary">
                                {t("profile.deleteGoogleReauthHint")}
                            </p>
                            {deleteGoogleToken ? (
                                <div className="flex items-center gap-2 rounded-lg border border-success/25 bg-success-soft px-3 py-2 text-xs font-medium text-success">
                                    <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    <span>{t("profile.deleteGoogleVerified")}</span>
                                </div>
                            ) : (
                                <GoogleSignInButton
                                    mode="login"
                                    onCredential={(idToken) => {
                                        setDeleteGoogleToken(idToken);
                                        setDeleteError("");
                                    }}
                                    onError={setDeleteError}
                                />
                            )}
                        </div>
                    )}

                    <div>
                        <label htmlFor="delete-account-confirm" className="block text-xs font-medium text-ink-secondary">
                            {t("profile.deleteConfirmLabel")}
                        </label>
                        <Input
                            id="delete-account-confirm"
                            value={deleteConfirmText}
                            onChange={(e) => setDeleteConfirmText(e.target.value)}
                            placeholder={t("profile.deleteConfirmPlaceholder")}
                            className="mt-1.5 font-mono"
                            autoComplete="off"
                        />
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                        <Button
                            type="button"
                            variant="outline"
                            disabled={isDeletingAccount}
                            onClick={() => setDeleteOpen(false)}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            loading={isDeletingAccount}
                            disabled={
                                isDeletingAccount ||
                                deleteConfirmText.trim().toUpperCase() !== "DELETE" ||
                                (profile.hasPassword ? !deletePassword : !deleteGoogleToken)
                            }
                            onClick={handleDeleteAccount}
                        >
                            {t("profile.deleteAccountButton")}
                        </Button>
                    </div>
                </div>
            </BottomSheet>

            {/* Mobile Language Picker Sheet */}
            <BottomSheet
                open={languageSheetOpen}
                onClose={() => setLanguageSheetOpen(false)}
                title={t("language.label")}
            >
                <div className="px-4 pb-6 pt-1 space-y-1.5">
                    {SUPPORTED_LOCALES.map((item) => {
                        const isSelected = locale === item.code;
                        return (
                            <button
                                key={item.code}
                                type="button"
                                onClick={() => {
                                    void setLocale(item.code);
                                    setLanguageSheetOpen(false);
                                }}
                                className={`flex w-full min-h-[48px] items-center justify-between gap-3 rounded-xl px-3.5 text-left transition-colors cursor-pointer ${
                                    isSelected
                                        ? "bg-primary-soft text-primary font-semibold"
                                        : "text-ink hover:bg-surface-hover active:bg-surface-subtle font-medium"
                                }`}
                            >
                                <span className="text-sm">{item.nativeLabel}</span>
                                {isSelected && (
                                    <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />
                                )}
                            </button>
                        );
                    })}
                </div>
            </BottomSheet>

            {/* Mobile Set / Change Password Sheet */}
            <BottomSheet
                open={passwordSheetOpen}
                onClose={closePasswordSheet}
                title={profile.hasPassword ? t("profile.changePassword") : t("profile.setPassword")}
            >
                <form onSubmit={handlePasswordSubmit} className="space-y-4 px-5 pb-6 pt-2">
                    {passwordError && (
                        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs text-danger-ink">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                            <span>{passwordError}</span>
                        </div>
                    )}

                    {profile.hasPassword && (
                        <div>
                            <label
                                htmlFor="mobile-current-password"
                                className="block text-sm font-medium text-ink-secondary"
                            >
                                {t("profile.currentPassword")}
                            </label>
                            <Input
                                id="mobile-current-password"
                                type="password"
                                required
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                className="mt-1.5"
                                placeholder={t("profile.currentPasswordPlaceholder")}
                                autoComplete="current-password"
                            />
                        </div>
                    )}

                    <div>
                        <label
                            htmlFor="mobile-new-password"
                            className="block text-sm font-medium text-ink-secondary"
                        >
                            {t("profile.newPassword")}
                        </label>
                        <Input
                            id="mobile-new-password"
                            type="password"
                            required
                            minLength={8}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="mt-1.5"
                            placeholder={t("profile.newPasswordPlaceholder")}
                            autoComplete="new-password"
                        />
                    </div>

                    <div>
                        <label
                            htmlFor="mobile-confirm-password"
                            className="block text-sm font-medium text-ink-secondary"
                        >
                            {t("profile.confirmNewPassword")}
                        </label>
                        <Input
                            id="mobile-confirm-password"
                            type="password"
                            required
                            minLength={8}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="mt-1.5"
                            placeholder={t("profile.confirmPasswordPlaceholder")}
                            autoComplete="new-password"
                        />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isUpdatingPassword}
                            onClick={closePasswordSheet}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            loading={isUpdatingPassword}
                            disabled={isUpdatingPassword || !newPassword || !confirmPassword}
                        >
                            {isUpdatingPassword
                                ? t("common.saving")
                                : profile.hasPassword
                                ? t("profile.changePassword")
                                : t("profile.setPassword")}
                        </Button>
                    </div>
                </form>
            </BottomSheet>

            {/* Mobile Sign Out Confirmation Sheet */}
            <BottomSheet
                open={logoutConfirmOpen}
                onClose={() => {
                    if (!isLoggingOut) setLogoutConfirmOpen(false);
                }}
                title={t("profile.signOutConfirmTitle")}
            >
                <div className="space-y-4 px-5 pb-6 pt-1">
                    <p className="text-sm text-ink-secondary">
                        {t("profile.signOutConfirmBody")}
                    </p>
                    <div className="flex items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isLoggingOut}
                            onClick={() => setLogoutConfirmOpen(false)}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            loading={isLoggingOut}
                            disabled={isLoggingOut}
                            onClick={() => void handleConfirmLogout()}
                        >
                            {t("nav.logOut")}
                        </Button>
                    </div>
                </div>
            </BottomSheet>
        </div>
    );
}
