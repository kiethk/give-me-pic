"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, KeyRound, Loader2, Sparkles, Upload } from "lucide-react";
import {
    BillingSummary,
    getBillingOrderStatus,
    getBillingSummary,
    getProfile,
    updatePassword,
    updateProfile,
    uploadAvatar,
    UserProfile,
} from "@/lib/api-client";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";

function formatPlanLabel(summary: BillingSummary): string {
    if (summary.tier === "pro") {
        if (summary.activePlan === "pro_yearly") return "Pro Yearly";
        if (summary.activePlan === "pro_monthly") return "Pro Monthly";
        return "Pro";
    }
    return "Free";
}

function formatExpiryDate(iso: string | null): string | null {
    if (!iso) return null;
    try {
        const date = new Date(iso);
        if (Number.isNaN(date.getTime())) return null;
        return new Intl.DateTimeFormat("en-US", {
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
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [billingSummary, setBillingSummary] = useState<BillingSummary | null>(null);
    const [displayName, setDisplayName] = useState("");
    const [avatarUrl, setAvatarUrl] = useState("");
    const [previewUrl, setPreviewUrl] = useState(""); // local blob preview
    const [isUploading, setIsUploading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState("");
    const [successMsg, setSuccessMsg] = useState("");
    const [paymentNotice, setPaymentNotice] = useState("");

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
    const [passwordError, setPasswordError] = useState("");
    const [passwordSuccess, setPasswordSuccess] = useState("");

    useEffect(() => {
        getProfile()
            .then((data) => {
                setProfile(data);
                setDisplayName(data.displayName);
                setAvatarUrl(data.avatarUrl || "");
                setPreviewUrl(data.avatarUrl || "");
            })
            .catch(() => router.push("/login"));

        getBillingSummary()
            .then(setBillingSummary)
            .catch(() => {});

        function handleBillingUpdated() {
            getProfile().then(setProfile).catch(() => {});
            getBillingSummary().then(setBillingSummary).catch(() => {});
        }

        window.addEventListener("billing-updated", handleBillingUpdated);
        return () => window.removeEventListener("billing-updated", handleBillingUpdated);
    }, [router]);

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

                    if (freshProfile) setProfile(freshProfile);
                    if (freshSummary) setBillingSummary(freshSummary);
                    window.dispatchEvent(new Event("billing-updated"));

                    if (order.status === "active") {
                        setPaymentNotice("");
                        setError("");
                        setSuccessMsg("Pro subscription activated!");
                    } else if (order.status === "cancelled" || payment === "cancelled") {
                        setSuccessMsg("");
                        setError("");
                        setPaymentNotice("Payment was cancelled.");
                    } else {
                        setSuccessMsg("");
                        setError("");
                        setPaymentNotice("Payment is still pending verification.");
                    }
                } catch (err) {
                    if (!active) return;
                    setError(err instanceof Error ? err.message : "Could not verify payment status.");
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
                setPaymentNotice("Payment was cancelled.");
                router.replace("/dashboard/profile");
            }
        }

        if (hasValidOrderCode || payment === "cancelled") {
            void handlePayosReturn();
        }

        return () => {
            active = false;
        };
    }, [router]);

    async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        // Validate
        if (!file.type.startsWith("image/")) {
            setError("Please select an image file (JPG, PNG, WebP...)");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setError("Image is too large. Maximum 5MB.");
            return;
        }

        // Show local preview immediately
        const blob = URL.createObjectURL(file);
        setPreviewUrl(blob);
        setError("");

        // Upload to Backend (which stores in Supabase)
        setIsUploading(true);
        try {
            const updatedProfile = await uploadAvatar(file);
            setProfile(updatedProfile);
            setAvatarUrl(updatedProfile.avatarUrl || "");
            setPreviewUrl(updatedProfile.avatarUrl || "");
            setSuccessMsg("Avatar uploaded successfully!");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
            setPreviewUrl(profile?.avatarUrl || ""); // revert preview
        } finally {
            setIsUploading(false);
            // Reset input so same file can be re-selected
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        const trimmed = displayName.trim();
        if (!trimmed) {
            setError("Name cannot be blank");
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
            setSuccessMsg("Profile updated successfully!");
        } catch (err) {
            setError(err instanceof Error ? err.message : "An error occurred while saving.");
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
            setPasswordError("Please enter your current password.");
            return;
        }
        if (newPassword.length < 8) {
            setPasswordError("Password must be at least 8 characters.");
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordError("Passwords do not match.");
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
                    ? "Password set! You can now sign in with email and password."
                    : "Password updated. Other sessions have been signed out."
            );
        } catch (err) {
            setPasswordError(
                err instanceof Error ? err.message : "Could not update password."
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
                    <p className="text-sm text-ink-muted">Loading profile…</p>
                </div>
            </div>
        );
    }

    const tierLabel = billingSummary?.tier ?? profile.subscriptionTier;

    return (
        <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
            <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-ink">Profile</h1>
                    <p className="mt-1 text-sm text-ink-secondary">
                        Manage your account information and preferences.
                    </p>
                </div>
                {billingSummary && (
                    <Badge
                        variant={billingSummary.tier === "pro" ? "pro" : "primary"}
                        className="shrink-0 uppercase"
                    >
                        {formatPlanLabel(billingSummary)}
                    </Badge>
                )}
            </div>

            {/* Alerts */}
            {error && (
                <div className="mt-5 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-ink">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} />
                    <span>{error}</span>
                </div>
            )}
            {successMsg && (
                <div className="mt-5 flex items-center gap-3 rounded-xl border border-success/25 bg-success-soft px-4 py-3 text-sm text-success">
                    <Check className="h-4 w-4 shrink-0" strokeWidth={2} />
                    <span>{successMsg}</span>
                </div>
            )}
            {paymentNotice && (
                <div className="mt-5 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{paymentNotice}</span>
                </div>
            )}

            {/* 2-Column Workspace */}
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
                {/* Left Column: Account Info + Security */}
                <div className="space-y-6 lg:col-span-6">
                    <form onSubmit={handleSave}>
                        <Card className="p-5 md:p-6">
                            <h2 className="text-[15px] font-semibold text-ink">Account Info</h2>
                            <p className="mt-0.5 text-[13px] text-ink-muted">
                                Update your avatar and display name.
                            </p>

                            {/* Avatar row */}
                            <div className="mt-4 flex items-center gap-4 border-b border-border pb-5">
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isUploading}
                                    aria-label="Upload profile photo"
                                    className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-full ring-2 ring-border transition-all hover:ring-primary/40 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 cursor-pointer"
                                >
                                    {previewUrl ? (
                                        <Image
                                            src={previewUrl}
                                            alt="Avatar"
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

                                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink/50 opacity-0 transition-opacity group-hover:opacity-100">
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
                                                    Upload
                                                </span>
                                            </>
                                        )}
                                    </div>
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
                                            {tierLabel}
                                        </Badge>
                                        <span className="text-[11px] text-ink-muted">
                                            JPG, PNG, WebP · Max 5MB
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
                                    <span>Uploading…</span>
                                </div>
                            )}
                            {avatarUrl && !isUploading && avatarUrl !== (profile?.avatarUrl || "") && (
                                <div className="mt-4 flex items-center gap-2 rounded-lg border border-success/25 bg-success-soft px-3 py-2 text-[13px] text-success">
                                    <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    <span>Image uploaded! Click &quot;Save changes&quot; to apply.</span>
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
                                        Display Name
                                    </label>
                                    <Input
                                        id="profile-display-name"
                                        value={displayName}
                                        onChange={(e) => setDisplayName(e.target.value)}
                                        className="mt-1.5"
                                        placeholder="Your full name"
                                    />
                                </div>

                                <div>
                                    <label
                                        htmlFor="profile-email-address"
                                        className="block text-sm font-medium text-ink-secondary"
                                    >
                                        Email Address
                                    </label>
                                    <Input
                                        id="profile-email-address"
                                        value={profile.email}
                                        disabled
                                        className="mt-1.5 border-border bg-surface-subtle text-ink-muted"
                                    />
                                    <p className="mt-1.5 text-xs text-ink-muted">
                                        Email address cannot be changed.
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
                                        {isSaving ? "Saving…" : "Save changes"}
                                    </Button>
                                </div>
                            </div>
                        </Card>
                    </form>

                    <Card className="p-5 md:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <div className="flex items-center gap-2">
                                    <KeyRound className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
                                    <h2 className="text-[15px] font-semibold text-ink">
                                        {profile.hasPassword ? "Change Password" : "Set Password"}
                                    </h2>
                                    {!profile.hasPassword && (
                                        <Badge variant="primary">Google Sign-In</Badge>
                                    )}
                                </div>
                                <p className="mt-1 text-[13px] text-ink-muted">
                                    {profile.hasPassword
                                        ? "Update your password. Other signed-in devices will be logged out."
                                        : "Add a password so you can also sign in with your email and password."}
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
                                        Current Password
                                    </label>
                                    <Input
                                        id="current-password-input"
                                        type="password"
                                        required
                                        value={currentPassword}
                                        onChange={(e) => setCurrentPassword(e.target.value)}
                                        className="mt-1.5"
                                        placeholder="Enter current password"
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
                                        New Password
                                    </label>
                                    <Input
                                        id="new-password-input"
                                        type="password"
                                        required
                                        minLength={8}
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        className="mt-1.5"
                                        placeholder="At least 8 characters"
                                        autoComplete="new-password"
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor="confirm-password-input"
                                        className="block text-sm font-medium text-ink-secondary"
                                    >
                                        Confirm Password
                                    </label>
                                    <Input
                                        id="confirm-password-input"
                                        type="password"
                                        required
                                        minLength={8}
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        className="mt-1.5"
                                        placeholder="Re-enter new password"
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
                                        ? "Saving…"
                                        : profile.hasPassword
                                        ? "Change password"
                                        : "Set password"}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>

                {/* Right Column: Billing & Usage */}
                <div className="lg:col-span-6">
                    <Card className="p-5 md:p-6 space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2">
                                    <h2 className="text-[15px] font-semibold text-ink">
                                        Billing &amp; Usage
                                    </h2>
                                    {billingSummary && (
                                        <Badge
                                            variant={
                                                billingSummary.tier === "pro" ? "pro" : "primary"
                                            }
                                        >
                                            {formatPlanLabel(billingSummary)}
                                        </Badge>
                                    )}
                                </div>
                                <p className="mt-0.5 text-[13px] text-ink-muted">
                                    {billingSummary?.tier === "pro" &&
                                    formatExpiryDate(billingSummary.expiresAt)
                                        ? `Valid until ${formatExpiryDate(billingSummary.expiresAt)}`
                                        : "Monthly quotas reset on the 1st of each month."}
                                </p>
                            </div>

                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                onClick={() =>
                                    window.dispatchEvent(new CustomEvent("open-upgrade-modal"))
                                }
                            >
                                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                {billingSummary?.tier === "pro"
                                    ? "Renew / Extend Pro"
                                    : "Upgrade to Pro"}
                            </Button>
                        </div>

                        {billingSummary ? (
                            <div className="divide-y divide-border rounded-xl border border-border bg-canvas/60">
                                {[
                                    {
                                        label: "Photos this month",
                                        valueLabel: `${billingSummary.photosUsed} / ${billingSummary.photosLimit}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.photosUsed,
                                            billingSummary.photosLimit
                                        ),
                                    },
                                    {
                                        label: "Documents this month",
                                        valueLabel: `${billingSummary.documentsUsed ?? 0} / ${billingSummary.documentsLimit ?? 5}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.documentsUsed ?? 0,
                                            billingSummary.documentsLimit ?? 5
                                        ),
                                    },
                                    {
                                        label: "AI questions this month",
                                        valueLabel: `${billingSummary.questionsUsed} / ${billingSummary.questionsLimit}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.questionsUsed,
                                            billingSummary.questionsLimit
                                        ),
                                    },
                                    {
                                        label: "Study Studio this month",
                                        valueLabel: `${billingSummary.studioGenerationsUsed ?? 0} / ${billingSummary.studioGenerationsLimit ?? 5}`,
                                        rawPercent: calcRawPercent(
                                            billingSummary.studioGenerationsUsed ?? 0,
                                            billingSummary.studioGenerationsLimit ?? 5
                                        ),
                                    },
                                    {
                                        label: "Storage",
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

                        <p className="text-xs leading-relaxed text-ink-muted">
                            {billingSummary?.tier === "pro"
                                ? "Pro unlocks higher monthly photo, document, AI question, and Study Studio limits with instant PayOS VietQR renewals."
                                : "Upgrade to Pro anytime via PayOS VietQR for higher monthly limits, Study Studio generations, and full document indexing."}
                        </p>
                    </Card>
                </div>
            </div>
        </div>
    );
}
