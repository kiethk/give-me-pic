"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { resetPassword } from "@/lib/api-client";

function ResetPasswordForm() {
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
      setError("Reset token is missing. Please open the link from your email again.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await resetPassword({ token, newPassword });
      setSuccessMessage(
        res.message || "Password has been reset successfully. You can now sign in."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-white/50 bg-white/95 p-6 sm:p-7 shadow-xl backdrop-blur-xl">
      <div className="text-center sm:text-left">
        <h2 className="text-xl font-bold tracking-tight text-ink">
          Set a new password
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Choose a strong password with at least 8 characters.
        </p>
      </div>

      {!token && !successMessage && (
        <div className="mt-4 space-y-3">
          <div className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft/70 p-3 text-xs text-danger-ink">
            <AlertCircle className="h-4 w-4 shrink-0 text-danger mt-0.5" strokeWidth={1.75} />
            <p className="flex-1 font-medium leading-relaxed">
              Invalid or missing reset link. Please request a new password reset email.
            </p>
          </div>
          <Link
            href="/forgot-password"
            className="flex h-10 w-full items-center justify-center rounded-lg bg-primary text-sm font-semibold text-white shadow-sm transition hover:bg-primary-hover"
          >
            Request new reset link
          </Link>
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft/70 p-3 text-xs text-danger-ink">
          <AlertCircle className="h-4 w-4 shrink-0 text-danger mt-0.5" strokeWidth={1.75} />
          <p className="flex-1 font-medium leading-relaxed">{error}</p>
        </div>
      )}

      {successMessage ? (
        <div className="mt-5 space-y-4">
          <div className="flex items-start gap-2.5 rounded-lg border border-success/25 bg-success-soft p-3.5 text-xs text-success">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={2} />
            <p className="flex-1 font-medium leading-relaxed">{successMessage}</p>
          </div>
          <Link
            href="/login"
            className="flex h-10 w-full items-center justify-center rounded-lg bg-primary text-sm font-semibold text-white shadow-sm transition hover:bg-primary-hover"
          >
            Sign in now
          </Link>
        </div>
      ) : token ? (
        <form className="mt-5 space-y-3.5" onSubmit={handleSubmit}>
          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              New Password
            </label>
            <div className="relative mt-1 flex items-center">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
                <Lock className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <input
                required
                minLength={8}
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-9 text-sm text-ink placeholder-ink-muted shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                placeholder="At least 8 characters"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-ink-muted hover:text-ink transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              Confirm New Password
            </label>
            <div className="relative mt-1 flex items-center">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
                <Lock className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <input
                required
                minLength={8}
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder-ink-muted shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                placeholder="Re-enter new password"
                autoComplete="new-password"
              />
            </div>
          </div>

          <button
            disabled={isSubmitting}
            className="mt-1 flex h-10 w-full items-center justify-center rounded-lg bg-primary text-sm font-semibold text-white shadow-sm transition hover:bg-primary-hover active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                Resetting password...
              </span>
            ) : (
              "Reset password"
            )}
          </button>
        </form>
      ) : null}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-48 items-center justify-center rounded-2xl border border-white/50 bg-white/95 p-6 shadow-xl">
          <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={2} />
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
