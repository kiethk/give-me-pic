"use client";

import { RotateCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-7 sm:p-8 text-center">
        {/* Icon */}
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/15 bg-primary-soft text-primary">
          <WifiOff className="h-8 w-8" strokeWidth={1.75} aria-hidden="true" />
        </div>

        <h1 className="mt-5 text-2xl font-bold tracking-tight text-ink">
          You&apos;re offline
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
          Give Me Pic needs an internet connection to load your notes and chat with AI.
          Check your connection and try again.
        </p>

        <Button
          type="button"
          size="lg"
          onClick={() => window.location.reload()}
          className="mt-6 w-full sm:w-auto font-semibold"
        >
          <RotateCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Try again
        </Button>

        <div className="mt-6 border-t border-border pt-4">
          <p className="text-xs text-ink-muted">
            Give Me Pic &mdash; your notes, in the right place.
          </p>
        </div>
      </div>
    </main>
  );
}
