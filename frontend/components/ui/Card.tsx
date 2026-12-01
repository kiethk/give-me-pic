import type { ComponentProps } from "react";

export function Card({ className, ...props }: ComponentProps<"div">) {
    const classes = ["rounded-xl border border-border bg-surface", className]
        .filter(Boolean)
        .join(" ");
    return <div className={classes} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
    const classes = ["px-5 pt-5 pb-3", className].filter(Boolean).join(" ");
    return <div className={classes} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<"h3">) {
    const classes = ["text-base font-semibold text-ink tracking-tight", className]
        .filter(Boolean)
        .join(" ");
    return <h3 className={classes} {...props} />;
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
    const classes = ["mt-1 text-sm text-ink-secondary", className]
        .filter(Boolean)
        .join(" ");
    return <p className={classes} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
    const classes = ["px-5 pb-5", className].filter(Boolean).join(" ");
    return <div className={classes} {...props} />;
}
