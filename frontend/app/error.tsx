"use client";

import { useEffect } from "react";
import Link from "next/link";
import * as Sentry from "@sentry/nextjs";
import { useI18n } from "@/components/I18nProvider";

export default function AppError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    const { t } = useI18n();

    useEffect(() => {
        Sentry.captureException(error);
    }, [error]);

    return (
        <main className="flex min-h-screen items-center justify-center bg-[#f8f9fa] px-4 py-12 text-[#000000]">
            <div className="w-full max-w-md rounded-2xl border border-[#e5e7eb] bg-white p-8 shadow-sm">
                <h1 className="text-xl font-semibold tracking-tight text-[#000000]">
                    {t("errorBoundary.title")}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#4b5563]">
                    {t("errorBoundary.description")}
                </p>
                {error.digest && (
                    <p className="mt-3 font-mono text-xs text-[#6b7280]">
                        {error.digest}
                    </p>
                )}
                <div className="mt-6 flex flex-wrap gap-3">
                    <button
                        type="button"
                        onClick={reset}
                        className="rounded-xl bg-[#0050cb] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#0041a8]"
                    >
                        {t("errorBoundary.tryAgain")}
                    </button>
                    <Link
                        href="/"
                        className="rounded-xl border border-[#d1d5db] bg-white px-4 py-2.5 text-sm font-medium text-[#111827] transition hover:bg-[#f3f4f6]"
                    >
                        {t("errorBoundary.goHome")}
                    </Link>
                </div>
            </div>
        </main>
    );
}
