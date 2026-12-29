"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        Sentry.captureException(error);
    }, [error]);

    return (
        <html lang="en">
            <body
                style={{
                    margin: 0,
                    minHeight: "100vh",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "#f8f9fa",
                    color: "#000000",
                    fontFamily: "system-ui, -apple-system, sans-serif",
                    padding: "24px",
                }}
            >
                <main
                    style={{
                        width: "100%",
                        maxWidth: "420px",
                        backgroundColor: "#ffffff",
                        border: "1px solid #e5e7eb",
                        borderRadius: "16px",
                        padding: "32px",
                        boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                    }}
                >
                    <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 600 }}>
                        Something went wrong / Đã xảy ra lỗi
                    </h1>
                    <p style={{ marginTop: "8px", fontSize: "14px", lineHeight: 1.6, color: "#4b5563" }}>
                        An unexpected error occurred. Please try again.
                    </p>
                    {error.digest && (
                        <p style={{ marginTop: "12px", fontSize: "12px", fontFamily: "monospace", color: "#6b7280" }}>
                            {error.digest}
                        </p>
                    )}
                    <button
                        type="button"
                        onClick={reset}
                        style={{
                            marginTop: "20px",
                            backgroundColor: "#0050cb",
                            color: "#ffffff",
                            border: "none",
                            borderRadius: "12px",
                            padding: "10px 18px",
                            fontSize: "14px",
                            fontWeight: 500,
                            cursor: "pointer",
                        }}
                    >
                        Try again / Thử lại
                    </button>
                </main>
            </body>
        </html>
    );
}
