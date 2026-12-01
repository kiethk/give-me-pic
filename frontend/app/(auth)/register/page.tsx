"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail, User } from "lucide-react";
import { register } from "@/lib/api-client";
import GoogleSignInButton from "@/components/GoogleSignInButton";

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
    <div className="rounded-2xl border border-white/50 bg-white/95 p-6 sm:p-7 shadow-xl backdrop-blur-xl">
      {/* Header */}
      <div className="text-center sm:text-left">
        <h2 className="text-xl font-bold tracking-tight text-ink">
          Create account
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Set up your study archive
        </p>
      </div>

      {message && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft/70 p-3 text-xs text-danger-ink animate-in fade-in">
          <AlertCircle className="h-4 w-4 shrink-0 text-danger mt-0.5" strokeWidth={1.75} />
          <p className="flex-1 font-medium leading-relaxed">{message}</p>
        </div>
      )}

      <form className="mt-5 space-y-3.5" onSubmit={handleSubmit}>
        {/* Display name Field */}
        <div>
          <label className="block text-xs font-medium text-ink-secondary">
            Display name
          </label>
          <div className="relative mt-1 flex items-center">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
              <User className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <input
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder-ink-muted shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
              placeholder="e.g. Alex Student"
            />
          </div>
        </div>

        {/* Email Field */}
        <div>
          <label className="block text-xs font-medium text-ink-secondary">
            Email
          </label>
          <div className="relative mt-1 flex items-center">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
              <Mail className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder-ink-muted shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
              placeholder="name@email.com"
            />
          </div>
        </div>

        {/* Password Field */}
        <div>
          <label className="block text-xs font-medium text-ink-secondary">
            Password
          </label>
          <div className="relative mt-1 flex items-center">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
              <Lock className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <input
              required
              minLength={8}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-9 text-sm text-ink placeholder-ink-muted shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
              placeholder="Password (min. 8 characters)"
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

        {/* Submit button */}
        <button
          disabled={isSubmitting}
          className="mt-1 flex h-10 w-full items-center justify-center rounded-lg bg-primary text-sm font-semibold text-white shadow-sm transition hover:bg-primary-hover active:scale-[0.99] disabled:opacity-60 cursor-pointer"
        >
          {isSubmitting ? (
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
              Creating account...
            </span>
          ) : (
            "Create account"
          )}
        </button>

        {/* Divider */}
        <div className="relative my-3.5 flex items-center justify-center">
          <div className="w-full border-t border-border" />
          <span className="absolute bg-white px-2 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            or
          </span>
        </div>

        {/* Google sign-in */}
        <GoogleSignInButton mode="register" onError={setMessage} />
      </form>

      {/* Footer link inside card */}
      <div className="mt-4 border-t border-border pt-3.5 text-center text-xs text-ink-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </div>
    </div>
  );
}
