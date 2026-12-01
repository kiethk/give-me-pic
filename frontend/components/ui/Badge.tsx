import type { ComponentProps } from "react";

export type BadgeVariant = "neutral" | "primary" | "pro" | "success" | "warning" | "danger";

export interface BadgeProps extends ComponentProps<"span"> {
    variant?: BadgeVariant;
    dot?: boolean;
}

const variantClasses: Record<BadgeVariant, string> = {
    neutral: "bg-surface-subtle text-ink-secondary border border-border",
    primary: "bg-primary-soft text-primary",
    pro: "bg-primary text-white font-semibold uppercase tracking-wider",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger-ink",
};

const dotClasses: Record<BadgeVariant, string> = {
    neutral: "bg-ink-muted",
    primary: "bg-primary",
    pro: "bg-white",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-danger",
};

export function Badge({
    variant = "neutral",
    dot = false,
    className,
    children,
    ...props
}: BadgeProps) {
    const classes = [
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tracking-wide",
        variantClasses[variant],
        className,
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <span className={classes} {...props}>
            {dot && (
                <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClasses[variant]}`}
                    aria-hidden="true"
                />
            )}
            {children}
        </span>
    );
}
