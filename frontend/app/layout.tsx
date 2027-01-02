import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/components/I18nProvider";

const plusJakartaSans = Plus_Jakarta_Sans({
    subsets: ["latin", "vietnamese"],
    variable: "--font-jakarta",
});

const jetbrainsMono = JetBrains_Mono({
    subsets: ["latin"],
    variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
    title: "Give Me Pic",
    description: "Capture, organise, and revisit your lecture notes with AI-powered search.",
    manifest: "/manifest.json",
    appleWebApp: {
        capable: true,
        statusBarStyle: "default",
        title: "Give Me Pic",
    },
};

export const viewport: Viewport = {
    themeColor: "#0050cb",
    width: "device-width",
    initialScale: 1,
    maximumScale: 1,
    userScalable: false,
    viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html
            lang="en"
            className={`h-full ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
            suppressHydrationWarning
        >
            <head>
                <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
            </head>
            <body className="h-full font-sans">
                <I18nProvider>{children}</I18nProvider>
            </body>
        </html>
    );
}
