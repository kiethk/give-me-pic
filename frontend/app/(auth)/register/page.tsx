"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import { register } from "@/lib/api-client";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import { Button } from "@/components/ui/Button";

export default function RegisterPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    try {
      await register({ email, password, displayName });
      router.push("/dashboard/chat");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "An error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-surface p-6 sm:p-7 shadow-xl">
      {/* Header */}
      <div className="text-center sm:text-left">
        <h2 className="text-xl font-bold tracking-tight text-ink">
          Create account
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Set up your study archive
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
            Display name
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
              placeholder="e.g. Alex Student"
            />
          </div>
        </div>

        {/* Email Field */}
        <div>
          <label htmlFor="register-email" className="block text-xs font-medium text-ink-secondary">
            Email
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
              placeholder="name@email.com"
            />
          </div>
        </div>

        {/* Password Field */}
        <div>
          <label htmlFor="register-password" className="block text-xs font-medium text-ink-secondary">
            Password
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
              placeholder="Password (min. 8 characters)"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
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

        {/* Submit button */}
        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          className="mt-1 w-full font-semibold"
        >
          {isSubmitting ? "Creating account..." : "Create account"}
        </Button>

        {/* Divider */}
        <div className="relative my-3.5 flex items-center justify-center">
          <div className="w-full border-t border-border" />
          <span className="absolute bg-surface px-2.5 text-xs font-medium uppercase tracking-wider text-ink-secondary">
            or
          </span>
        </div>

        {/* Google sign-in */}
        <GoogleSignInButton mode="register" onError={setMessage} />
      </form>

      {/* Footer link inside card */}
      <div className="mt-4 border-t border-border pt-3.5 text-center text-sm text-ink-secondary">
        Already have an account?{" "}
        <Link
          href="/login"
          className="rounded-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          Sign in
        </Link>
      </div>
    </div>
  );
}
