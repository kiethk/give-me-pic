"use client";

import { RotateCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 text-center">
      {/* Icon */}
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-border bg-primary-soft text-primary">
        <WifiOff className="h-9 w-9" strokeWidth={1.75} />
      </div>

      <h1 className="mt-6 text-2xl font-bold tracking-tight text-ink">
        You&apos;re offline
      </h1>
      <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-muted">
        Give Me Pic needs an internet connection to load your notes and chat with AI.
        Check your connection and try again.
      </p>

      <Button
        type="button"
        size="lg"
        onClick={() => window.location.reload()}
        className="mt-8"
      >
        <RotateCw className="h-4 w-4" strokeWidth={2} />
        Try again
      </Button>

      <p className="mt-12 text-xs text-ink-muted">
        Give Me Pic &mdash; your notes, in the right place.
      </p>
    </main>
  );
}
