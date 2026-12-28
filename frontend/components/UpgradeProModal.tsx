"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, ExternalLink } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
    BillingOrder,
    BillingPlanCode,
    BillingSummary,
    createBillingOrder,
    getBillingOrderStatus,
} from "@/lib/api-client";
import { BottomSheet } from "@/components/BottomSheet";
import { useI18n } from "@/components/I18nProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { TranslationKey } from "@/lib/i18n";

interface UpgradeProModalProps {
    open: boolean;
    onClose: () => void;
    summary: BillingSummary | null;
    onUpgraded: () => void;
    initialNotice?: string | null;
}

type ModalStep = "select" | "qr" | "success";

interface PlanOption {
    code: BillingPlanCode;
    labelKey: TranslationKey;
    priceKey: TranslationKey;
    periodKey: TranslationKey;
    badgeKey?: TranslationKey;
}

const PLAN_OPTIONS: PlanOption[] = [
    {
        code: "pro_monthly",
        labelKey: "billing.monthly",
        priceKey: "billing.proMonthlyPrice",
        periodKey: "billing.perMonth",
    },
    {
        code: "pro_yearly",
        labelKey: "billing.yearly",
        priceKey: "billing.proYearlyPrice",
        periodKey: "billing.perYear",
        badgeKey: "billing.save17",
    },
];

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

function UpgradeProContent({
    open,
    onClose,
    summary,
    onUpgraded,
    initialNotice,
}: UpgradeProModalProps) {
    const { t, bcp47 } = useI18n();
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    const [step, setStep] = useState<ModalStep>("select");
    const [selectedPlan, setSelectedPlan] = useState<BillingPlanCode>("pro_monthly");
    const [order, setOrder] = useState<BillingOrder | null>(null);
    const [isCreating, setIsCreating] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const onUpgradedRef = useRef(onUpgraded);
    useEffect(() => {
        onUpgradedRef.current = onUpgraded;
    }, [onUpgraded]);

    const orderCode = order?.orderCode;
    const orderStatus = order?.status;

    useEffect(() => {
        if (!open || step !== "qr" || !orderCode || orderStatus !== "pending") {
            return;
        }

        let cancelled = false;
        const intervalId = setInterval(async () => {
            try {
                const latest = await getBillingOrderStatus(orderCode);
                if (cancelled) return;
                setOrder(latest);
                if (latest.status === "active") {
                    setErrorMessage(null);
                    setStep("success");
                    onUpgradedRef.current();
                } else if (latest.status === "cancelled" || latest.status === "expired") {
                    setErrorMessage(
                        latest.status === "expired"
                            ? tRef.current("billing.orderExpired")
                            : tRef.current("billing.orderCancelled"),
                    );
                }
            } catch {
                // Transient network error while polling — retry on next tick
            }
        }, 3000);

        return () => {
            cancelled = true;
            clearInterval(intervalId);
        };
    }, [open, step, orderCode, orderStatus]);

    async function handleCreateOrder(planToCreate: BillingPlanCode = selectedPlan) {
        setIsCreating(true);
        setErrorMessage(null);
        try {
            const created = await createBillingOrder(planToCreate);
            setOrder(created);
            if (created.status === "active") {
                setStep("success");
                onUpgradedRef.current();
            } else {
                setStep("qr");
            }
        } catch (err) {
            setErrorMessage(
                err instanceof Error ? err.message : tRef.current("billing.createOrderFailed"),
            );
        } finally {
            setIsCreating(false);
        }
    }

    function handleBackToPlans() {
        setStep("select");
        setOrder(null);
        setErrorMessage(null);
    }

    const isPro = summary?.tier === "pro";
    const proExpiresLabel = formatExpiryDate(summary?.expiresAt ?? null, bcp47);
    const isOrderTerminalFailure = order?.status === "cancelled" || order?.status === "expired";
    const activePlanLabel =
        order?.plan === "pro_yearly" ? t("billing.proYearlyLabel") : t("billing.proMonthlyLabel");

    return (
        <div className="px-5 py-4 space-y-4">
            {initialNotice && step === "select" && (
                <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-warning"
                >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{initialNotice}</span>
                </div>
            )}

            {errorMessage && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-danger-ink"
                >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
                    <span>{errorMessage}</span>
                </div>
            )}

            {step === "select" && (
                <div className="space-y-4">
                    {isPro && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-surface-subtle px-3.5 py-2.5">
                            <div>
                                <p className="text-[13px] font-semibold text-primary">
                                    {t("billing.proPlanActiveTitle")}
                                </p>
                                <p className="text-xs text-ink-secondary">
                                    {proExpiresLabel
                                        ? t("billing.activeUntil", { date: proExpiresLabel })
                                        : t("billing.activeProSub")}
                                </p>
                            </div>
                            <Badge variant="pro">PRO</Badge>
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                        {PLAN_OPTIONS.map((plan) => {
                            const selected = selectedPlan === plan.code;
                            return (
                                <button
                                    key={plan.code}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => setSelectedPlan(plan.code)}
                                    className={`relative flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${
                                        selected
                                            ? "border-primary bg-surface-subtle ring-2 ring-primary/15"
                                            : "border-border bg-canvas hover:border-border-strong hover:bg-surface-hover/50"
                                    }`}
                                >
                                    <div className="flex w-full items-center justify-between gap-1.5">
                                        <span className="text-[13px] font-semibold text-ink">
                                            {t(plan.labelKey)}
                                        </span>
                                        {plan.badgeKey && (
                                            <Badge variant="pro" className="px-2 py-0.5 text-[10px]">
                                                {t(plan.badgeKey)}
                                            </Badge>
                                        )}
                                    </div>
                                    <span className="mt-1.5 font-mono text-[13px] font-bold tabular-nums text-primary">
                                        {`${t(plan.priceKey)} ${t(plan.periodKey)}`}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="rounded-xl border border-border bg-canvas p-3 space-y-2.5">
                        <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                                {t("billing.freePlan")}
                            </p>
                            <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">
                                {t("billing.freeLimitsSummary")}
                            </p>
                        </div>
                        <div className="rounded-lg border border-primary/30 bg-surface px-3 py-2.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                                {t("billing.proPlan")}
                            </p>
                            <p className="mt-1 text-[13px] font-medium leading-relaxed text-ink">
                                {t("billing.proLimitsSummary")}
                            </p>
                        </div>
                    </div>

                    <Button
                        type="button"
                        onClick={() => handleCreateOrder()}
                        loading={isCreating}
                        size="lg"
                        className="w-full font-semibold"
                    >
                        {isCreating ? t("billing.creatingVietQr") : t("billing.payWithVietQr")}
                    </Button>
                </div>
            )}

            {step === "qr" && order && (
                <div className="space-y-4">
                    <div className="flex flex-col items-center rounded-xl border border-border bg-canvas p-5 text-center">
                        <div className="rounded-xl border border-border bg-surface p-3.5">
                            {order.qrCode ? (
                                <QRCodeSVG
                                    value={order.qrCode}
                                    size={200}
                                    level="M"
                                    bgColor="#ffffff"
                                    fgColor="#111c2d"
                                />
                            ) : (
                                <div className="flex h-[200px] w-[200px] items-center justify-center px-3 text-xs text-ink-muted">
                                    {t("billing.qrUnavailable")}
                                </div>
                            )}
                        </div>

                        <p className="mt-4 font-mono text-lg font-bold tabular-nums text-ink">
                            {formatVnd(order.amountVnd, bcp47)}
                        </p>
                        <p className="mt-0.5 text-[13px] text-ink-secondary">
                            {`${t("billing.orderCodeLabel")}: `}
                            <span className="font-mono font-semibold tabular-nums text-ink">
                                #{order.orderCode}
                            </span>
                        </p>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                            {t("billing.paymentWindowHint")}
                        </p>

                        {!isOrderTerminalFailure && (
                            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-soft px-3 py-1 text-xs font-medium text-primary">
                                <span className="h-2 w-2 animate-pulse rounded-full bg-primary" aria-hidden="true" />
                                {t("billing.waitingPayment")}
                            </div>
                        )}
                    </div>

                    {isOrderTerminalFailure ? (
                        <div className="flex flex-col gap-2">
                            <Button
                                type="button"
                                onClick={() => handleCreateOrder(order.plan)}
                                loading={isCreating}
                                size="lg"
                                className="w-full font-semibold"
                            >
                                {isCreating ? t("billing.creatingVietQr") : t("billing.generateNewVietQr")}
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleBackToPlans}
                                size="lg"
                                className="w-full"
                            >
                                {t("billing.changePlan")}
                            </Button>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {order.checkoutUrl && (
                                <a
                                    href={order.checkoutUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-primary bg-surface px-4 text-[13px] font-semibold text-primary transition-colors duration-150 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                >
                                    {t("billing.payInBrowser")}
                                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </a>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleBackToPlans}
                                size="lg"
                                className="w-full"
                            >
                                {t("billing.changePlan")}
                            </Button>
                        </div>
                    )}
                </div>
            )}

            {step === "success" && (
                <div className="flex flex-col items-center rounded-xl border border-border bg-canvas px-5 py-6 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full border border-success/20 bg-success-soft text-success">
                        <Check className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
                    </div>
                    <h3 className="mt-3 text-lg font-bold tracking-tight text-ink">
                        {t("billing.proUnlockedExclamation")}
                    </h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">
                        {t("billing.proUnlockedBody", { plan: activePlanLabel })}
                    </p>
                    <Button
                        type="button"
                        onClick={onClose}
                        size="lg"
                        className="mt-5 w-full font-semibold"
                    >
                        {t("common.done")}
                    </Button>
                </div>
            )}
        </div>
    );
}

export function UpgradeProModal(props: UpgradeProModalProps) {
    const { t } = useI18n();
    const [sessionKey, setSessionKey] = useState(0);
    const [prevOpen, setPrevOpen] = useState(props.open);

    if (props.open !== prevOpen) {
        setPrevOpen(props.open);
        if (props.open) {
            setSessionKey((k) => k + 1);
        }
    }

    return (
        <BottomSheet
            open={props.open}
            onClose={props.onClose}
            title={t("billing.title")}
        >
            <UpgradeProContent key={sessionKey} {...props} />
        </BottomSheet>
    );
}
