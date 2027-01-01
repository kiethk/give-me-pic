"use client";

import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Check } from "lucide-react";
import type { BillingSummary } from "@/lib/api-client";
import { BILLING_LIMITS } from "@/lib/landing-i18n";
import { BottomSheet } from "@/components/BottomSheet";
import { useI18n } from "@/components/I18nProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

interface UpgradeProModalProps {
    open: boolean;
    onClose: () => void;
    summary: BillingSummary | null;
    onUpgraded: () => void;
    initialNotice?: string | null;
}

/**
 * Compact quota-limit alert dialog (Option A). Preserves unsent Chat / Upload /
 * Studio work while guiding the user to the dedicated /dashboard/billing page.
 */
export function UpgradeProModal({
    open,
    onClose,
    initialNotice,
}: UpgradeProModalProps) {
    const router = useRouter();
    const { t } = useI18n();

    const highlights = [
        `${BILLING_LIMITS.proPhotos} ${t("billing.limitPhotosPerMonth")} / ${BILLING_LIMITS.proDocs} ${t("billing.limitDocsPerMonth")}`,
        `${BILLING_LIMITS.proQuestions} ${t("billing.limitQuestionsPerMonth")} / ${BILLING_LIMITS.proStudio} ${t("billing.limitStudioPerMonth")}`,
        `${BILLING_LIMITS.proStorageLabel} ${t("billing.storageMeter")}`,
    ];

    function handleOpenBillingPage() {
        onClose();
        router.push("/dashboard/billing");
    }

    return (
        <BottomSheet open={open} onClose={onClose} title={t("billing.title")}>
            <div className="space-y-4 px-5 py-4">
                <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-warning"
                >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{initialNotice || t("billing.quotaExceededBody")}</span>
                </div>

                <div className="rounded-xl border border-primary/25 bg-primary-soft/20 p-4">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Badge variant="pro">PRO</Badge>
                            <span className="font-mono text-sm font-bold tabular-nums text-ink">
                                {`${t("billing.proMonthlyPrice")} ${t("billing.perMonth")}`}
                            </span>
                        </div>
                    </div>

                    <ul className="mt-3 space-y-2 text-[13px] text-ink-secondary">
                        {highlights.map((line) => (
                            <li key={line} className="flex items-start gap-2">
                                <Check
                                    className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                />
                                <span>{line}</span>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="flex flex-col gap-2">
                    <Button
                        type="button"
                        size="lg"
                        onClick={handleOpenBillingPage}
                        className="w-full font-semibold"
                    >
                        <span>{t("billing.openBillingPage")}</span>
                        <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={onClose}
                        className="w-full"
                    >
                        {t("common.close")}
                    </Button>
                </div>
            </div>
        </BottomSheet>
    );
}
