"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Check,
    Copy,
    Crown,
    ExternalLink,
    RefreshCw,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
    BillingOrder,
    BillingPlanCode,
    BillingSummary,
    createBillingOrder,
    getBillingOrderStatus,
    getBillingSummary,
} from "@/lib/api-client";
import { BILLING_LIMITS } from "@/lib/landing-i18n";
import { useI18n } from "@/components/I18nProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

type PageStep = "select" | "qr" | "success";

function formatVnd(amount: number, bcp47: string): string {
    try {
        return `${amount.toLocaleString(bcp47)} VND`;
    } catch {
        return `${amount.toLocaleString("en-US")} VND`;
    }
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
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
    const gb = bytes / (1024 * 1024 * 1024);
    if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 0 : 1)} GB`;
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
}

function calcRawPercent(used: number, limit: number): number {
    if (!Number.isFinite(limit) || limit <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
}

function isSafeHttpsUrl(raw: string | null | undefined): raw is string {
    if (!raw || !raw.startsWith("https://")) return false;
    try {
        return new URL(raw).protocol === "https:";
    } catch {
        return false;
    }
}

function BillingPageInner() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { t, bcp47 } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    const [summary, setSummary] = useState<BillingSummary | null>(null);
    const [loadingSummary, setLoadingSummary] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [step, setStep] = useState<PageStep>("select");
    const [selectedPlan, setSelectedPlan] = useState<BillingPlanCode>("pro_monthly");
    const [order, setOrder] = useState<BillingOrder | null>(null);
    const [isCreating, setIsCreating] = useState(false);
    const [isChecking, setIsChecking] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [copiedOrderCode, setCopiedOrderCode] = useState(false);

    const copyTimerRef = useRef<number | null>(null);
    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    const paymentParam = searchParams.get("payment");

    const fetchSummary = useCallback(async () => {
        setLoadingSummary(true);
        setLoadError(null);
        try {
            const data = await getBillingSummary();
            setSummary(data);
        } catch (err) {
            setLoadError(err instanceof Error ? err.message : tRef.current("billing.loadFailed"));
        } finally {
            setLoadingSummary(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        getBillingSummary()
            .then((data) => {
                if (!cancelled) {
                    setSummary(data);
                    setLoadError(null);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setLoadError(
                        err instanceof Error ? err.message : tRef.current("billing.loadFailed")
                    );
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadingSummary(false);
                }
            });

        const handleUpdated = () => {
            void fetchSummary();
        };
        window.addEventListener("billing-updated", handleUpdated);
        return () => {
            cancelled = true;
            window.removeEventListener("billing-updated", handleUpdated);
        };
    }, [fetchSummary]);

    const orderCode = order?.orderCode;
    const orderStatus = order?.status;

    useEffect(() => {
        if (step !== "qr" || !orderCode || orderStatus !== "pending") {
            return;
        }
        let cancelled = false;
        const intervalId = window.setInterval(async () => {
            try {
                const latest = await getBillingOrderStatus(orderCode);
                if (cancelled) return;
                setOrder(latest);
                if (latest.status === "active") {
                    setErrorMessage(null);
                    setStep("success");
                    window.dispatchEvent(new Event("billing-updated"));
                } else if (latest.status === "cancelled" || latest.status === "expired") {
                    setErrorMessage(
                        latest.status === "expired"
                            ? tRef.current("billing.orderExpired")
                            : tRef.current("billing.orderCancelled")
                    );
                }
            } catch {
                // Retry on next tick for transient network drops
            }
        }, 3000);

        return () => {
            cancelled = true;
            window.clearInterval(intervalId);
        };
    }, [step, orderCode, orderStatus]);

    async function handleCreateOrder(planToCreate: BillingPlanCode = selectedPlan) {
        setIsCreating(true);
        setErrorMessage(null);
        try {
            const created = await createBillingOrder(planToCreate);
            setOrder(created);
            if (created.status === "active") {
                setStep("success");
                window.dispatchEvent(new Event("billing-updated"));
            } else {
                setStep("qr");
            }
        } catch (err) {
            setErrorMessage(
                err instanceof Error ? err.message : tRef.current("billing.createOrderFailed")
            );
        } finally {
            setIsCreating(false);
        }
    }

    async function handleCheckStatus() {
        if (!order) return;
        setIsChecking(true);
        setErrorMessage(null);
        try {
            const latest = await getBillingOrderStatus(order.orderCode);
            setOrder(latest);
            if (latest.status === "active") {
                setStep("success");
                window.dispatchEvent(new Event("billing-updated"));
            } else if (latest.status === "cancelled" || latest.status === "expired") {
                setErrorMessage(
                    latest.status === "expired"
                        ? tRef.current("billing.orderExpired")
                        : tRef.current("billing.orderCancelled")
                );
            }
        } catch (err) {
            setErrorMessage(
                err instanceof Error ? err.message : tRef.current("billing.statusCheckFailed")
            );
        } finally {
            setIsChecking(false);
        }
    }

    async function handleCopyOrderCode() {
        if (!order) return;
        try {
            await navigator.clipboard.writeText(String(order.orderCode));
            setCopiedOrderCode(true);
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
            copyTimerRef.current = window.setTimeout(() => setCopiedOrderCode(false), 1800);
        } catch {
            // Clipboard unavailable
        }
    }

    function handleBackToPlans() {
        setStep("select");
        setOrder(null);
        setErrorMessage(null);
    }

    function handleMobileBack() {
        if (typeof window !== "undefined" && window.history.length > 1) {
            router.back();
        } else {
            router.push("/dashboard/profile");
        }
    }

    const isPro = summary?.tier === "pro";
    const proExpiresLabel = formatExpiryDate(summary?.expiresAt ?? null, bcp47);
    const isOrderTerminalFailure = order?.status === "cancelled" || order?.status === "expired";
    const activePlanLabel =
        order?.plan === "pro_yearly" ? t("billing.proYearlyLabel") : t("billing.proMonthlyLabel");

    const freeFeatures = [
        { label: t("billing.limitPhotosPerMonth"), value: String(BILLING_LIMITS.freePhotos) },
        { label: t("billing.limitDocsPerMonth"), value: String(BILLING_LIMITS.freeDocs) },
        { label: t("billing.limitPdfPagesPerDoc"), value: String(BILLING_LIMITS.freeDocPages) },
        { label: t("billing.limitQuestionsPerMonth"), value: String(BILLING_LIMITS.freeQuestions) },
        { label: t("billing.limitStudioPerMonth"), value: String(BILLING_LIMITS.freeStudio) },
        { label: t("billing.storageMeter"), value: BILLING_LIMITS.freeStorageLabel },
    ];

    const proFeatures = [
        { label: t("billing.limitPhotosPerMonth"), value: String(BILLING_LIMITS.proPhotos) },
        { label: t("billing.limitDocsPerMonth"), value: String(BILLING_LIMITS.proDocs) },
        { label: t("billing.limitPdfPagesPerDoc"), value: String(BILLING_LIMITS.proDocPages) },
        { label: t("billing.limitQuestionsPerMonth"), value: String(BILLING_LIMITS.proQuestions) },
        { label: t("billing.limitStudioPerMonth"), value: String(BILLING_LIMITS.proStudio) },
        { label: t("billing.storageMeter"), value: BILLING_LIMITS.proStorageLabel },
    ];

    const usageMeters = summary
        ? [
              {
                  label: t("billing.photosMeter"),
                  valueLabel: `${summary.photosUsed} / ${summary.photosLimit}`,
                  percent: calcRawPercent(summary.photosUsed, summary.photosLimit),
              },
              {
                  label: t("billing.docsMeter"),
                  valueLabel: `${summary.documentsUsed ?? 0} / ${summary.documentsLimit ?? BILLING_LIMITS.freeDocs}`,
                  percent: calcRawPercent(
                      summary.documentsUsed ?? 0,
                      summary.documentsLimit ?? BILLING_LIMITS.freeDocs
                  ),
              },
              {
                  label: t("billing.questionsMeter"),
                  valueLabel: `${summary.questionsUsed} / ${summary.questionsLimit}`,
                  percent: calcRawPercent(summary.questionsUsed, summary.questionsLimit),
              },
              {
                  label: t("billing.studioMeter"),
                  valueLabel: `${summary.studioGenerationsUsed ?? 0} / ${summary.studioGenerationsLimit ?? BILLING_LIMITS.freeStudio}`,
                  percent: calcRawPercent(
                      summary.studioGenerationsUsed ?? 0,
                      summary.studioGenerationsLimit ?? BILLING_LIMITS.freeStudio
                  ),
              },
              {
                  label: t("billing.storageMeter"),
                  valueLabel: `${formatStorage(summary.storageUsedBytes)} / ${formatStorage(summary.storageQuotaBytes)}`,
                  percent: calcRawPercent(summary.storageUsedBytes, summary.storageQuotaBytes),
              },
          ]
        : [];

    return (
        <div className="min-h-full bg-canvas">
            {/* Sticky Mobile Stack Header */}
            <header className="md:hidden sticky top-0 z-20 border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
                <div className="flex min-h-[52px] items-center gap-2 px-2 py-1.5">
                    <button
                        type="button"
                        onClick={handleMobileBack}
                        aria-label={t("common.back")}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-secondary transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                    >
                        <ArrowLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </button>

                    <span className="min-w-0 flex-1 truncate text-base font-bold tracking-tight text-ink">
                        {t("billing.title")}
                    </span>

                    {step !== "select" ? (
                        <button
                            type="button"
                            onClick={handleBackToPlans}
                            className="shrink-0 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink active:bg-surface-hover cursor-pointer"
                        >
                            {t("billing.changePlan")}
                        </button>
                    ) : summary ? (
                        <Badge variant={isPro ? "pro" : "primary"} className="shrink-0 mr-1.5">
                            {isPro ? "PRO" : t("billing.freePlan")}
                        </Badge>
                    ) : null}
                </div>
            </header>

            <div className="mx-auto max-w-4xl px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 md:py-10 space-y-5 md:space-y-6">
                {/* Desktop Header */}
                <div className="hidden md:flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="text-2xl font-bold tracking-tight text-ink">
                                {t("billing.managePageTitle")}
                            </h1>
                            {summary && (
                                <Badge variant={isPro ? "pro" : "primary"}>
                                    {isPro ? "PRO" : t("billing.freePlan")}
                                </Badge>
                            )}
                        </div>
                        <p className="mt-1 text-sm text-ink-secondary">
                            {isPro && proExpiresLabel
                                ? `${t("billing.activeUntil", { date: proExpiresLabel })}. ${t("billing.proRenewExtendHint")}`
                                : t("billing.monthlyResetHint")}
                        </p>
                    </div>

                    {step !== "select" && (
                        <Button type="button" variant="outline" size="sm" onClick={handleBackToPlans}>
                            {t("billing.changePlan")}
                        </Button>
                    )}
                </div>

                {/* Compact Mobile Subtitle */}
                <p className="md:hidden text-xs leading-relaxed text-ink-secondary">
                    {isPro && proExpiresLabel
                        ? `${t("billing.activeUntil", { date: proExpiresLabel })}. ${t("billing.proRenewExtendHint")}`
                        : t("billing.monthlyResetHint")}
                </p>

            {/* Redirect return banners */}
            {paymentParam === "success" && step === "select" && (
                <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-success/25 bg-success-soft px-4 py-3 text-sm text-success"
                >
                    <Check className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>{t("billing.paidSuccess")}</span>
                </div>
            )}

            {paymentParam === "cancelled" && step === "select" && (
                <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning"
                >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{t("billing.orderCancelled")}</span>
                </div>
            )}

            {errorMessage && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger-ink"
                >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                    <span>{errorMessage}</span>
                </div>
            )}

            {loadError && !summary && (
                <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
                    <p className="text-sm text-danger-ink">{loadError}</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void fetchSummary()}>
                        {t("common.retry")}
                    </Button>
                </Card>
            )}

            {/* Step 1: Plan Comparison + Usage */}
            {step === "select" && (
                <>
                    <div className="flex justify-center pt-1">
                        <div
                            role="group"
                            aria-label={`${t("billing.monthly")} / ${t("billing.yearly")}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface p-1"
                        >
                            <button
                                type="button"
                                aria-pressed={selectedPlan === "pro_monthly"}
                                onClick={() => setSelectedPlan("pro_monthly")}
                                className={`min-h-[38px] rounded-lg px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    selectedPlan === "pro_monthly"
                                        ? "bg-primary text-white"
                                        : "bg-transparent text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                }`}
                            >
                                {t("billing.monthly")}
                            </button>
                            <button
                                type="button"
                                aria-pressed={selectedPlan === "pro_yearly"}
                                onClick={() => setSelectedPlan("pro_yearly")}
                                className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                    selectedPlan === "pro_yearly"
                                        ? "bg-primary text-white"
                                        : "bg-transparent text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                }`}
                            >
                                <span>{t("billing.yearly")}</span>
                                <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                        selectedPlan === "pro_yearly"
                                            ? "bg-white/20 text-white"
                                            : "bg-primary-soft text-primary"
                                    }`}
                                >
                                    {t("billing.save17")}
                                </span>
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        {/* Free Plan */}
                        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <h2 className="text-lg font-bold tracking-tight text-ink">
                                        {t("billing.freePlan")}
                                    </h2>
                                    {summary && !isPro && (
                                        <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                                            {t("billing.currentPlanBadge")}
                                        </span>
                                    )}
                                </div>

                                <div className="mt-4 flex items-baseline gap-1.5">
                                    <span className="font-sans text-3xl font-bold tracking-[-0.03em] text-ink tabular-nums">
                                        {t("billing.freePrice")}
                                    </span>
                                    <span className="text-sm text-ink-secondary">
                                        {t("billing.perMonth")}
                                    </span>
                                </div>

                                <ul className="mt-6 space-y-3 border-t border-border pt-5">
                                    {freeFeatures.map((row) => (
                                        <li
                                            key={row.label}
                                            className="flex items-center justify-between gap-3 text-sm"
                                        >
                                            <span className="flex items-center gap-2 text-ink-secondary">
                                                <Check
                                                    className="h-4 w-4 shrink-0 text-ink-muted"
                                                    strokeWidth={1.75}
                                                    aria-hidden="true"
                                                />
                                                <span>{row.label}</span>
                                            </span>
                                            <span className="font-mono text-[13px] font-semibold tabular-nums text-ink">
                                                {row.value}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <div className="mt-7">
                                <Link
                                    href="/dashboard/chat"
                                    className="inline-flex h-11 w-full items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                >
                                    {t("nav.chat")}
                                </Link>
                            </div>
                        </div>

                        {/* Pro Plan */}
                        <div className="flex flex-col justify-between rounded-2xl border border-primary/45 bg-primary-soft/20 p-6">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <h2 className="text-lg font-bold tracking-tight text-ink">
                                            {t("billing.proPlan")}
                                        </h2>
                                        <Badge variant="pro">PRO</Badge>
                                    </div>
                                    {summary && isPro && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">
                                            <Crown className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                                            {t("billing.currentPlanBadge")}
                                        </span>
                                    )}
                                </div>

                                <div className="mt-4 flex items-baseline gap-1.5">
                                    <span className="font-sans text-3xl font-bold tracking-[-0.03em] text-ink tabular-nums">
                                        {selectedPlan === "pro_monthly"
                                            ? t("billing.proMonthlyPrice")
                                            : t("billing.proYearlyPrice")}
                                    </span>
                                    <span className="text-sm text-ink-secondary">
                                        {selectedPlan === "pro_monthly"
                                            ? t("billing.perMonth")
                                            : t("billing.perYear")}
                                    </span>
                                </div>

                                <ul className="mt-6 space-y-3 border-t border-primary/15 pt-5">
                                    {proFeatures.map((row) => (
                                        <li
                                            key={row.label}
                                            className="flex items-center justify-between gap-3 text-sm"
                                        >
                                            <span className="flex items-center gap-2 text-ink">
                                                <Check
                                                    className="h-4 w-4 shrink-0 text-primary"
                                                    strokeWidth={2}
                                                    aria-hidden="true"
                                                />
                                                <span>{row.label}</span>
                                            </span>
                                            <span className="font-mono text-[13px] font-semibold tabular-nums text-ink">
                                                {row.value}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <div className="mt-7">
                                <Button
                                    type="button"
                                    size="lg"
                                    loading={isCreating}
                                    onClick={() => void handleCreateOrder()}
                                    className="h-11 w-full font-semibold"
                                >
                                    {isCreating
                                        ? t("billing.creatingVietQr")
                                        : isPro
                                          ? t("billing.renewExtendPro")
                                          : t("billing.payWithVietQr")}
                                </Button>
                            </div>
                        </div>
                    </div>

                    {/* Monthly Usage Breakdown */}
                    <Card className="p-5 sm:p-6">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-[15px] font-semibold text-ink">
                                {t("billing.usageTitle")}
                            </h2>
                            <span className="text-xs text-ink-muted">
                                {t("billing.monthlyResetHint")}
                            </span>
                        </div>

                        {loadingSummary && !summary ? (
                            <p className="mt-4 text-sm text-ink-muted">{t("billing.loadingUsage")}</p>
                        ) : (
                            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {usageMeters.map((meter) => (
                                    <div key={meter.label} className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-2 text-xs">
                                            <span className="font-medium text-ink-secondary">
                                                {meter.label}
                                            </span>
                                            <span className="font-mono font-semibold tabular-nums text-ink">
                                                {meter.valueLabel}
                                            </span>
                                        </div>
                                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                                            <div
                                                className={`h-full rounded-full transition-[width] duration-300 ${
                                                    meter.percent >= 90 ? "bg-danger" : "bg-primary"
                                                }`}
                                                style={{ width: `${meter.percent}%` }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>
                </>
            )}

            {/* Step 2: Spacious VietQR Checkout */}
            {step === "qr" && order && (
                <Card className="p-6 sm:p-8">
                    <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
                        <div className="flex flex-col items-center md:col-span-5">
                            <div className="rounded-2xl border border-border bg-white p-4">
                                {order.qrCode ? (
                                    <QRCodeSVG
                                        value={order.qrCode}
                                        size={224}
                                        level="M"
                                        bgColor="#ffffff"
                                        fgColor="#111c2d"
                                    />
                                ) : (
                                    <div className="flex h-[224px] w-[224px] items-center justify-center px-4 text-center text-xs text-ink-muted">
                                        {t("billing.qrUnavailable")}
                                    </div>
                                )}
                            </div>

                            {!isOrderTerminalFailure && (
                                <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-soft px-3.5 py-1.5 text-xs font-medium text-primary">
                                    <span className="h-2 w-2 animate-pulse rounded-full bg-primary" aria-hidden="true" />
                                    {t("billing.waitingPayment")}
                                </div>
                            )}
                        </div>

                        <div className="space-y-5 md:col-span-7">
                            <div>
                                <p className="text-sm font-medium text-ink-secondary">
                                    {activePlanLabel}
                                </p>
                                <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-ink">
                                    {formatVnd(order.amountVnd, bcp47)}
                                </p>
                            </div>

                            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-canvas px-4 py-3">
                                <div>
                                    <p className="text-xs text-ink-muted">{t("billing.orderCodeLabel")}</p>
                                    <p className="font-mono text-sm font-bold tabular-nums text-ink">
                                        #{order.orderCode}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => void handleCopyOrderCode()}
                                >
                                    {copiedOrderCode ? (
                                        <Check className="h-3.5 w-3.5 text-success" strokeWidth={2} aria-hidden="true" />
                                    ) : (
                                        <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    )}
                                    <span>{t("billing.copyOrderCode")}</span>
                                </Button>
                            </div>

                            <p className="text-sm leading-relaxed text-ink-secondary">
                                {t("billing.paymentWindowHint")}
                            </p>

                            {isOrderTerminalFailure ? (
                                <div className="flex flex-wrap gap-3">
                                    <Button
                                        type="button"
                                        size="lg"
                                        loading={isCreating}
                                        onClick={() => void handleCreateOrder(order.plan)}
                                        className="flex-1 font-semibold"
                                    >
                                        {isCreating
                                            ? t("billing.creatingVietQr")
                                            : t("billing.generateNewVietQr")}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="lg"
                                        onClick={handleBackToPlans}
                                    >
                                        {t("billing.changePlan")}
                                    </Button>
                                </div>
                            ) : (
                                <div className="flex flex-col gap-2.5 sm:flex-row">
                                    <Button
                                        type="button"
                                        size="lg"
                                        loading={isChecking}
                                        onClick={() => void handleCheckStatus()}
                                        className="flex-1 font-semibold"
                                    >
                                        <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                        {t("billing.checkStatus")}
                                    </Button>
                                    {isSafeHttpsUrl(order.checkoutUrl) && (
                                        <a
                                            href={order.checkoutUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-primary bg-surface px-4 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                        >
                                            <span>{t("billing.payInBrowser")}</span>
                                            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                        </a>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </Card>
            )}

            {/* Step 3: Success */}
            {step === "success" && (
                <Card className="mx-auto max-w-lg p-8 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-success/20 bg-success-soft text-success">
                        <Check className="h-7 w-7" strokeWidth={2} aria-hidden="true" />
                    </div>
                    <h2 className="mt-4 text-xl font-bold tracking-tight text-ink">
                        {t("billing.proUnlockedExclamation")}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                        {t("billing.proUnlockedBody", { plan: activePlanLabel })}
                    </p>
                    <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                        <Link
                            href="/dashboard/chat"
                            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                            <span>{t("nav.chat")}</span>
                            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                        <Button type="button" variant="outline" onClick={handleBackToPlans}>
                            {t("billing.managePageTitle")}
                        </Button>
                    </div>
                </Card>
            )}
            </div>
        </div>
    );
}

export default function BillingPage() {
    return (
        <Suspense
            fallback={
                <div className="mx-auto max-w-4xl px-4 py-10">
                    <div className="h-8 w-48 animate-pulse rounded-lg bg-surface-subtle" />
                </div>
            }
        >
            <BillingPageInner />
        </Suspense>
    );
}
