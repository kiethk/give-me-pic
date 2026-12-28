"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { login, loginWithGoogle } from "@/lib/api-client";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import { useI18n } from "@/components/I18nProvider";
import { Button } from "@/components/ui/Button";

export default function LoginPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingGoogleToken, setPendingGoogleToken] = useState<string | null>(null);
  const [googleConsentChecked, setGoogleConsentChecked] = useState(false);
  const [isConfirmingGoogle, setIsConfirmingGoogle] = useState(false);

  async function handleConfirmGoogleConsent() {
    if (!pendingGoogleToken) return;
    if (!googleConsentChecked) {
      setMessage(t("auth.consentRequired"));
      return;
    }
    setIsConfirmingGoogle(true);
    setMessage("");
    try {
      await loginWithGoogle(pendingGoogleToken, true);
      router.push("/dashboard/chat");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("auth.googleFailed"));
    } finally {
      setIsConfirmingGoogle(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    try {
      await login({ email, password });
      router.push("/dashboard/chat");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("auth.genericError"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-surface p-6 sm:p-7 shadow-xl">
      {/* Header */}
      <div className="text-center sm:text-left">
        <h2 className="text-xl font-bold tracking-tight text-ink">
          {t("auth.signInTitle")}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          {t("auth.signInSubtitle")}
        </p>
      </div>

      {message && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-soft p-3 text-xs text-danger-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
          <p className="flex-1 font-medium leading-relaxed">{message}</p>
        </div>
      )}

      <form className="mt-5 space-y-3.5" onSubmit={handleSubmit}>
        {/* Email Field */}
        <div>
          <label htmlFor="login-email" className="block text-xs font-medium text-ink-secondary">
            {t("auth.emailLabel")}
          </label>
          <div className="relative mt-1 flex items-center">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
              <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <input
              id="login-email"
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              placeholder={t("auth.emailPlaceholder")}
            />
          </div>
        </div>

        {/* Password Field */}
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="login-password" className="block text-xs font-medium text-ink-secondary">
              {t("auth.passwordLabel")}
            </label>
            <Link
              href={
                email.trim()
                  ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
                  : "/forgot-password"
              }
              className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-sm"
            >
              {t("auth.forgotShortLink")}
            </Link>
          </div>
          <div className="relative mt-1 flex items-center">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
              <Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <input
              id="login-password"
              required
              minLength={8}
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-9 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              placeholder={t("auth.passwordPlaceholder")}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
              className="absolute inset-y-0 right-1 my-auto flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:text-ink transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Submit button */}
        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          className="mt-1 w-full font-semibold"
        >
          {isSubmitting ? t("auth.signingIn") : t("auth.signInButton")}
        </Button>

        {/* Divider */}
        <div className="relative my-3.5 flex items-center justify-center">
          <div className="w-full border-t border-border" />
          <span className="absolute bg-surface px-2.5 text-xs font-medium uppercase tracking-wider text-ink-secondary">
            {t("common.or")}
          </span>
        </div>

        {/* Google sign-in */}
        {pendingGoogleToken ? (
          <div className="space-y-3 rounded-xl border border-primary/25 bg-primary-soft/50 p-3.5">
            <p className="text-xs font-semibold text-ink">
              {t("auth.googleConsentHeading")}
            </p>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-ink-secondary">
              <input
                type="checkbox"
                checked={googleConsentChecked}
                onChange={(e) => {
                  setGoogleConsentChecked(e.target.checked);
                  if (e.target.checked && message === t("auth.consentRequired")) {
                    setMessage("");
                  }
                }}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-strong text-primary focus:ring-2 focus:ring-primary/30"
              />
              <span>
                {t("auth.consentPrefix")}{" "}
                <Link
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-primary hover:underline"
                >
                  {t("legal.termsTitle")}
                </Link>{" "}
                {t("auth.consentAnd")}{" "}
                <Link
                  href="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-primary hover:underline"
                >
                  {t("legal.privacyTitle")}
                </Link>
                {t("auth.consentSuffix")}
              </span>
            </label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                disabled={isConfirmingGoogle}
                onClick={() => {
                  setPendingGoogleToken(null);
                  setGoogleConsentChecked(false);
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                size="sm"
                className="flex-[1.6] font-semibold"
                loading={isConfirmingGoogle}
                onClick={handleConfirmGoogleConsent}
              >
                {t("auth.googleConsentAcceptButton")}
              </Button>
            </div>
          </div>
        ) : (
          <GoogleSignInButton
            mode="login"
            onConsentRequired={(idToken) => {
              setPendingGoogleToken(idToken);
              setGoogleConsentChecked(false);
              setMessage("");
            }}
            onError={setMessage}
          />
        )}
      </form>

      {/* Footer link inside card */}
      <div className="mt-4 border-t border-border pt-3.5 text-center text-sm text-ink-secondary">
        {t("auth.noAccount")}{" "}
        <Link
          href="/register"
          className="font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-sm"
        >
          {t("auth.signUpLink")}
        </Link>
      </div>
    </div>
  );
}
