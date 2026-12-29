export interface SecurityHeader {
    key: string;
    value: string;
}

export function buildSecurityHeaders(isVercelProd: boolean): SecurityHeader[] {
    const headers: SecurityHeader[] = [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    ];

    if (isVercelProd) {
        headers.push({
            key: "Strict-Transport-Security",
            value: "max-age=63072000",
        });
    }

    return headers;
}
