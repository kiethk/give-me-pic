"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import { register } from "@/lib/api-client";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import { useI18n } from "@/components/I18nProvider";
import { Button } from "@/components/ui/Button";

export default function RegisterPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!termsAccepted) {
      setMessage(t("auth.consentRequired"));
      return;
    }
    setIsSubmitting(true);

    try {
      await register({ email, password, displayName, termsAccepted: true });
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
          {t("auth.registerTitle")}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          {t("auth.registerSubtitle")}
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
        {/* Display name Field */}
        <div>
          <label htmlFor="register-display-name" className="block text-xs font-medium text-ink-secondary">
            {t("auth.displayNameLabel")}
          </label>
          <div className="relative mt-1 flex items-center">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
              <User className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <input
              id="register-display-name"
              required
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              placeholder={t("auth.registerNamePlaceholder")}
            />
          </div>
        </div>

        {/* Email Field */}
        <div>
          <label htmlFor="register-email" className="block text-xs font-medium text-ink-secondary">
            {t("auth.emailLabel")}
          </label>
          <div className="relative mt-1 flex items-center">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
              <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <input
              id="register-email"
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
          <label htmlFor="register-password" className="block text-xs font-medium text-ink-secondary">
            {t("auth.passwordLabel")}
          </label>
          <div className="relative mt-1 flex items-center">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
              <Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <input
              id="register-password"
              required
              minLength={8}
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-9 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              placeholder={t("auth.passwordMinPlaceholder")}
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

        {/* Explicit Consent Checkbox (unchecked by default) */}
        <label className="flex cursor-pointer items-start gap-2.5 pt-0.5 text-xs leading-relaxed text-ink-secondary">
          <input
            id="register-consent"
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => {
              setTermsAccepted(e.target.checked);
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

        {/* Submit button */}
        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          className="mt-1 w-full font-semibold"
        >
          {isSubmitting ? t("auth.registering") : t("auth.registerButton")}
        </Button>

        {/* Divider */}
        <div className="relative my-3.5 flex items-center justify-center">
          <div className="w-full border-t border-border" />
          <span className="absolute bg-surface px-2.5 text-xs font-medium uppercase tracking-wider text-ink-secondary">
            {t("common.or")}
          </span>
        </div>

        {/* Google sign-in */}
        <GoogleSignInButton
          mode="register"
          termsAccepted={termsAccepted}
          requireConsentBeforeClick
          onConsentBlocked={() => setMessage(t("auth.consentRequired"))}
          onError={setMessage}
        />
      </form>

      {/* Footer link inside card */}
      <div className="mt-4 border-t border-border pt-3.5 text-center text-sm text-ink-secondary">
        {t("auth.hasAccount")}{" "}
        <Link
          href="/login"
          className="rounded-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          {t("auth.signInLink")}
        </Link>
      </div>
    </div>
  );
}
