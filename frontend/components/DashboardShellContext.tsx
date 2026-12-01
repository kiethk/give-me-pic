"use client";

import {
    createContext,
    useCallback,
    useContext,
    useMemo,
    useState,
    useSyncExternalStore,
    type ReactNode,
} from "react";

const STORAGE_KEY = "gmp_sidebar_collapsed";
const TOGGLE_EVENT = "gmp-sidebar-toggle";

export interface DashboardShellContextValue {
    sidebarSlotEl: HTMLDivElement | null;
    setSidebarSlotEl: (el: HTMLDivElement | null) => void;
    isSidebarCollapsed: boolean;
    toggleSidebar: () => void;
    expandSidebar: () => void;
}

const DashboardShellContext = createContext<DashboardShellContextValue | null>(null);

function subscribe(onStoreChange: () => void): () => void {
    if (typeof window === "undefined") {
        return () => {};
    }

    const handleStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === STORAGE_KEY) {
            onStoreChange();
        }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener(TOGGLE_EVENT, onStoreChange);
    return () => {
        window.removeEventListener("storage", handleStorage);
        window.removeEventListener(TOGGLE_EVENT, onStoreChange);
    };
}

function getSnapshot(): boolean {
    if (typeof window === "undefined") {
        return false;
    }
    try {
        return window.localStorage.getItem(STORAGE_KEY) === "true";
    } catch {
        return false;
    }
}

function getServerSnapshot(): boolean {
    return false;
}

export function DashboardShellProvider({ children }: { children: ReactNode }) {
    const [sidebarSlotEl, setSidebarSlotEl] = useState<HTMLDivElement | null>(null);
    const isSidebarCollapsed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

    const toggleSidebar = useCallback(() => {
        if (typeof window === "undefined") return;
        try {
            const next = !getSnapshot();
            window.localStorage.setItem(STORAGE_KEY, String(next));
            window.dispatchEvent(new Event(TOGGLE_EVENT));
        } catch {
            // Ignore storage write errors (e.g. private browsing quota)
        }
    }, []);

    const expandSidebar = useCallback(() => {
        if (typeof window === "undefined") return;
        try {
            if (getSnapshot()) {
                window.localStorage.setItem(STORAGE_KEY, "false");
                window.dispatchEvent(new Event(TOGGLE_EVENT));
            }
        } catch {
            // Ignore storage write errors
        }
    }, []);

    const value = useMemo<DashboardShellContextValue>(
        () => ({
            sidebarSlotEl,
            setSidebarSlotEl,
            isSidebarCollapsed,
            toggleSidebar,
            expandSidebar,
        }),
        [sidebarSlotEl, isSidebarCollapsed, toggleSidebar, expandSidebar]
    );

    return (
        <DashboardShellContext.Provider value={value}>
            {children}
        </DashboardShellContext.Provider>
    );
}

export function useDashboardShell(): DashboardShellContextValue {
    const context = useContext(DashboardShellContext);
    if (!context) {
        throw new Error("useDashboardShell must be used within a DashboardShellProvider");
    }
    return context;
}
