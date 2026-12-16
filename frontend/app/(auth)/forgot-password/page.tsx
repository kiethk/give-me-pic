"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { requestPasswordReset } from "@/lib/api-client";
import { Button } from "@/components/ui/Button";

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(() => searchParams.get("email")?.trim() ?? "");
  const [error, setError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmittedMessage("");
    setIsSubmitting(true);

    try {
      const res = await requestPasswordReset(email.trim());
      setSubmittedMessage(
        res.message || "If an account exists for that email, a password reset link has been sent."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process request.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-surface p-6 sm:p-7 shadow-xl">
      <div className="text-center sm:text-left">
        <h2 className="text-xl font-bold tracking-tight text-ink">
          Forgot password
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Enter your email and we&apos;ll send you a link to reset your password.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-soft p-3 text-xs text-danger-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
          <p className="flex-1 font-medium leading-relaxed">{error}</p>
        </div>
      )}

      {submittedMessage ? (
        <div className="mt-5 space-y-4">
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-success/25 bg-success-soft p-3.5 text-xs text-success"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <p className="flex-1 font-medium leading-relaxed">{submittedMessage}</p>
          </div>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Check your inbox (and spam folder). The reset link expires in 15 minutes.
          </p>
          <Link
            href="/login"
            className="flex h-10 w-full items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            Back to Sign in
          </Link>
        </div>
      ) : (
        <form className="mt-5 space-y-3.5" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="forgot-email" className="block text-xs font-medium text-ink-secondary">
              Email
            </label>
            <div className="relative mt-1 flex items-center">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
                <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <input
                id="forgot-email"
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                placeholder="name@email.com"
                autoComplete="email"
              />
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            loading={isSubmitting}
            className="mt-1 w-full font-semibold"
          >
            {isSubmitting ? "Sending reset link..." : "Send reset link"}
          </Button>

          <div className="pt-1 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Back to Sign in
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-label="Loading"
          className="flex h-48 items-center justify-center rounded-2xl border border-border bg-surface p-6 shadow-xl"
        >
          <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={1.75} aria-hidden="true" />
        </div>
      }
    >
      <ForgotPasswordForm />
    </Suspense>
  );
}
