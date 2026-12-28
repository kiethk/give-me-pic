"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";

interface BottomSheetProps {
    /** Whether the sheet is visible */
    open: boolean;
    /** Called when the sheet should close (backdrop tap, swipe down, Escape) */
    onClose: () => void;
    /** Optional sheet title rendered in the drag-handle bar */
    title?: string;
    /** Content rendered inside the sheet */
    children: React.ReactNode;
    /** Optional fullscreen overlay rendered above the sheet (outside transform/clipping) */
    overlay?: React.ReactNode;
    /** Max height as a Tailwind / CSS value. Defaults to 90dvh */
    maxHeight?: string;
    /** If true, sheet snaps to full screen height */
    fullScreen?: boolean;
}

/**
 * A native-feel Bottom Sheet component.
 *
 * Features:
 * - Smooth slide-up / slide-down animation via CSS transitions
 * - Swipe-down gesture to dismiss (touch & pointer events)
 * - Backdrop tap to dismiss
 * - Keyboard: Escape to dismiss
 * - Body scroll-lock while open
 * - iOS safe-area-inset-bottom padding
 * - Focus management on open/close
 */
export function BottomSheet({
    open,
    onClose,
    title,
    children,
    overlay,
    maxHeight = "90dvh",
    fullScreen = false,
}: BottomSheetProps) {
    const { t } = useI18n();
    const titleId = useId();
    const sheetRef = useRef<HTMLDivElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [dragOffset, setDragOffset] = useState(0);
    const dragStartY = useRef(0);
    const [mounted, setMounted] = useState(false);
    const [visible, setVisible] = useState(false);
    const [isDesktop, setIsDesktop] = useState(() => {
        if (typeof window !== "undefined") {
            return window.innerWidth >= 768;
        }
        return false;
    });

    useEffect(() => {
        const check = () => setIsDesktop(window.innerWidth >= 768);
        window.addEventListener("resize", check);
        return () => window.removeEventListener("resize", check);
    }, []);

    // Mount first, then animate in on next frame
    useEffect(() => {
        if (open) {
            previousFocusRef.current = document.activeElement as HTMLElement | null;
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setMounted(true);
            requestAnimationFrame(() => setVisible(true));
        } else {
            setVisible(false);
            const timer = setTimeout(() => setMounted(false), 350);
            if (previousFocusRef.current) {
                previousFocusRef.current.focus();
                previousFocusRef.current = null;
            }
            return () => clearTimeout(timer);
        }
    }, [open]);

    // Move keyboard focus inside the sheet when opened
    useEffect(() => {
        if (!open || !mounted) return;
        const frame = requestAnimationFrame(() => {
            const container = sheetRef.current;
            if (!container || container.contains(document.activeElement)) return;
            const focusable = container.querySelector<HTMLElement>(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            );
            (focusable ?? container).focus();
        });
        return () => cancelAnimationFrame(frame);
    }, [open, mounted]);

    // Body scroll lock
    useEffect(() => {
        if (open) {
            const prev = document.body.style.overflow;
            document.body.style.overflow = "hidden";
            return () => { document.body.style.overflow = prev; };
        }
    }, [open]);

    // Escape key
    useEffect(() => {
        if (!open) return;
        function handleKey(e: KeyboardEvent) {
            if (e.key === "Escape") onClose();
        }
        document.addEventListener("keydown", handleKey);
        return () => document.removeEventListener("keydown", handleKey);
    }, [open, onClose]);

    // ── Swipe-down gesture ─────────────────────────────────────────────────────

    function onDragStart(clientY: number) {
        if (isDesktop) return;
        dragStartY.current = clientY;
        setIsDragging(true);
        setDragOffset(0);
    }

    function onDragMove(clientY: number) {
        if (!isDragging) return;
        const delta = clientY - dragStartY.current;
        if (delta > 0) setDragOffset(delta);
    }

    function onDragEnd() {
        if (!isDragging) return;
        setIsDragging(false);
        if (dragOffset > 100) {
            onClose();
        }
        setDragOffset(0);
    }

    // Touch events
    function handleTouchStart(e: React.TouchEvent) { onDragStart(e.touches[0].clientY); }
    function handleTouchMove(e: React.TouchEvent) { onDragMove(e.touches[0].clientY); }
    function handleTouchEnd() { onDragEnd(); }

    // Pointer events (for mobile-width testing via mouse)
    function handlePointerDown(e: React.PointerEvent) { onDragStart(e.clientY); }
    function handlePointerMove(e: React.PointerEvent) { onDragMove(e.clientY); }
    function handlePointerUp() { onDragEnd(); }

    if (!mounted) return null;

    const sheetStyle: React.CSSProperties = isDesktop
        ? {
            opacity: visible ? 1 : 0,
            transform: visible ? "scale(1)" : "scale(0.96)",
            transition: "opacity 0.2s cubic-bezier(0.16, 1, 0.3, 1), transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
        }
        : {
            maxHeight: fullScreen ? "100dvh" : maxHeight,
            transform: visible ? `translateY(${dragOffset}px)` : "translateY(100%)",
            transition: isDragging ? "none" : "transform 0.35s cubic-bezier(0.32, 0.72, 0, 1)",
        };

    return (
        <div
            className="fixed inset-0 z-[200] flex flex-col justify-end md:justify-center md:items-center md:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
        >
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
                style={{
                    opacity: visible ? 1 : 0,
                    transition: "opacity 0.25s ease",
                }}
                onClick={onClose}
                aria-hidden="true"
            />

            {/* Sheet / Dialog Container */}
            <div
                ref={sheetRef}
                tabIndex={-1}
                className="relative z-10 flex flex-col overflow-hidden rounded-t-3xl md:rounded-2xl border border-border bg-surface shadow-xl w-full md:max-w-lg md:max-h-[85vh] focus:outline-none"
                style={sheetStyle}
            >
                {/* Drag handle / header */}
                <div
                    className={`flex shrink-0 cursor-grab md:cursor-default flex-col items-center gap-2 px-5 pt-3 select-none touch-none ${
                        title ? "pb-3" : "pb-2"
                    }`}
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                >
                    {/* Pill handle (mobile only) */}
                    <div className="h-1 w-10 rounded-full bg-border-strong md:hidden" aria-hidden="true" />
                    {title && (
                        <div className="flex w-full items-center justify-between gap-3">
                            <h2 id={titleId} className="text-base font-semibold tracking-tight text-ink">
                                {title}
                            </h2>
                            <button
                                type="button"
                                onClick={onClose}
                                className="-mr-1 flex h-9 w-9 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-ink-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                                aria-label={t("common.close")}
                            >
                                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                        </div>
                    )}
                </div>

                {/* Divider */}
                {title && <div className="shrink-0 border-t border-border" />}

                {/* Scrollable content */}
                <div
                    className="flex-1 overflow-y-auto overscroll-contain"
                    style={{ paddingBottom: "env(safe-area-inset-bottom, 16px)" }}
                >
                    {children}
                </div>
            </div>
            {overlay}
        </div>
    );
}
