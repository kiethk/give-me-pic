import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { UpgradeProModal } from '../components/UpgradeProModal';
import { getBillingSummary } from '../lib/billing-api';
import type { BillingSummary } from '../types/api';
import { useAuth } from './AuthContext';

export interface BillingContextValue {
  summary: BillingSummary | null;
  isLoading: boolean;
  refreshBilling: () => Promise<void>;
  openUpgradeModal: (initialNotice?: string | null) => void;
}

const BillingContext = createContext<BillingContextValue | null>(null);

export function BillingProvider({ children }: { children: React.ReactNode }) {
  const { user, refreshProfile } = useAuth();
  const userId = user?.userId ?? null;

  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);

  const reqIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refreshBilling = useCallback(async () => {
    if (!userId) {
      reqIdRef.current += 1;
      if (isMountedRef.current) {
        setSummary(null);
        setIsLoading(false);
      }
      return;
    }

    const reqId = reqIdRef.current + 1;
    reqIdRef.current = reqId;
    if (isMountedRef.current) {
      setIsLoading(true);
    }

    try {
      const next = await getBillingSummary();
      if (isMountedRef.current && reqIdRef.current === reqId) {
        setSummary(next);
      }
    } catch {
      // Keep last known billing summary on transient offline/network failure.
    } finally {
      if (isMountedRef.current && reqIdRef.current === reqId) {
        setIsLoading(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      reqIdRef.current += 1;
      setSummary(null);
      setIsLoading(false);
      setUpgradeOpen(false);
      setUpgradeNotice(null);
      return;
    }

    void refreshBilling();
  }, [refreshBilling, userId]);

  const openUpgradeModal = useCallback((initialNotice?: string | null) => {
    setUpgradeNotice(initialNotice ?? null);
    setUpgradeOpen(true);
  }, []);

  const handleCloseUpgrade = useCallback(() => {
    setUpgradeOpen(false);
    setUpgradeNotice(null);
  }, []);

  const handleUpgraded = useCallback(async () => {
    await Promise.allSettled([refreshProfile(), refreshBilling()]);
  }, [refreshBilling, refreshProfile]);

  const value = useMemo<BillingContextValue>(
    () => ({
      summary,
      isLoading,
      refreshBilling,
      openUpgradeModal,
    }),
    [isLoading, openUpgradeModal, refreshBilling, summary],
  );

  return (
    <BillingContext.Provider value={value}>
      {children}
      <UpgradeProModal
        visible={upgradeOpen}
        summary={summary}
        initialNotice={upgradeNotice}
        onClose={handleCloseUpgrade}
        onUpgraded={handleUpgraded}
      />
    </BillingContext.Provider>
  );
}

export function useBilling(): BillingContextValue {
  const ctx = useContext(BillingContext);
  if (!ctx) {
    throw new Error('useBilling must be used inside <BillingProvider>.');
  }
  return ctx;
}
