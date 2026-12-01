import type { ComponentProps } from "react";

export const inputClassName =
    "w-full rounded-lg border border-border-strong bg-canvas/50 px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50";

export function Input({ className, ...props }: ComponentProps<"input">) {
    const classes = [inputClassName, className].filter(Boolean).join(" ");
    return <input className={classes} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
    const classes = [inputClassName, className].filter(Boolean).join(" ");
    return <textarea className={classes} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
    const classes = [inputClassName, "cursor-pointer", className].filter(Boolean).join(" ");
    return <select className={classes} {...props} />;
}
