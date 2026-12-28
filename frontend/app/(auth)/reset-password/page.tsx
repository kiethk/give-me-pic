"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { resetPassword } from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import { Button } from "@/components/ui/Button";

function ResetPasswordForm() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!token) {
      setError(t("auth.resetMissingToken"));
      return;
    }
    if (newPassword.length < 8) {
      setError(t("auth.passwordTooShort"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t("auth.passwordsMismatch"));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await resetPassword({ token, newPassword });
      setSuccessMessage(
        res.message || t("auth.resetSuccess")
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.resetFailed"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-surface p-6 sm:p-7 shadow-xl">
      <div className="text-center sm:text-left">
        <h2 className="text-xl font-bold tracking-tight text-ink">
          {t("auth.resetTitle")}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          {t("auth.resetSubtitle")}
        </p>
      </div>

      {!token && !successMessage && (
        <div className="mt-4 space-y-3">
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-soft p-3 text-xs text-danger-ink"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
            <p className="flex-1 font-medium leading-relaxed">
              {t("auth.resetMissingTokenBanner")}
            </p>
          </div>
          <Link
            href="/forgot-password"
            className="flex h-10 w-full items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            {t("auth.requestNewResetLink")}
          </Link>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-soft p-3 text-xs text-danger-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
          <p className="flex-1 font-medium leading-relaxed">{error}</p>
        </div>
      )}

      {successMessage ? (
        <div className="mt-5 space-y-4">
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-success/25 bg-success-soft p-3.5 text-xs text-success"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <p className="flex-1 font-medium leading-relaxed">{successMessage}</p>
          </div>
          <Link
            href="/login"
            className="flex h-10 w-full items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            {t("auth.signInNow")}
          </Link>
        </div>
      ) : token ? (
        <form className="mt-5 space-y-3.5" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="reset-new-password" className="block text-xs font-medium text-ink-secondary">
              {t("auth.passwordLabel")}
            </label>
            <div className="relative mt-1 flex items-center">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
                <Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <input
                id="reset-new-password"
                required
                minLength={8}
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-9 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                placeholder={t("auth.resetNewPasswordMin")}
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                className="absolute inset-y-0 right-1 my-auto flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reset-confirm-password" className="block text-xs font-medium text-ink-secondary">
              {t("auth.confirmPasswordLabel")}
            </label>
            <div className="relative mt-1 flex items-center">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
                <Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <input
                id="reset-confirm-password"
                required
                minLength={8}
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                placeholder={t("auth.confirmPasswordPlaceholder")}
                autoComplete="new-password"
              />
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            loading={isSubmitting}
            className="mt-1 w-full font-semibold"
          >
            {isSubmitting ? t("auth.resetting") : t("auth.resetButton")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

export default function ResetPasswordPage() {
  const { t } = useI18n();
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-label={t("common.loading")}
          className="flex h-48 items-center justify-center rounded-2xl border border-border bg-surface p-6 shadow-xl"
        >
          <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
