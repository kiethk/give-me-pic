import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AppStateStatus,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import QRCode from 'react-native-qrcode-svg';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  RefreshCw,
} from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { createBillingOrder, getBillingOrderStatus } from '../lib/billing-api';
import {
  BILLING_PLAN_OPTIONS,
  FREE_TIER_LIMITS,
  PRO_TIER_LIMITS,
  formatExpiryDate,
  formatStorageBytes,
  formatVnd,
  isOrderExpired,
  isTerminalOrderStatus,
  shouldAllowManualOrderSync,
} from '../lib/billing-helpers';
import type { TranslateFn, TranslationKey } from '../lib/i18n';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { BillingOrder, BillingPlanCode, BillingSummary } from '../types/api';
import { Badge, BottomSheet, Button } from './ui';

export interface UpgradeProModalProps {
  visible: boolean;
  summary: BillingSummary | null;
  initialNotice?: string | null;
  onClose: () => void;
  onUpgraded: () => void | Promise<void>;
}

type ModalStep = 'select' | 'qr' | 'success';
type CopiedField = 'orderCode' | 'checkoutUrl' | 'qrCode' | null;

const POLL_INTERVAL_MS = 3000;
const COPY_FEEDBACK_MS = 1600;

function formatCount(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatLocalizedExpiryDate(iso: string | null | undefined, bcp47: string): string | null {
  if (!iso) {
    return null;
  }
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return null;
  }
  try {
    return new Intl.DateTimeFormat(bcp47, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(ms));
  } catch {
    return formatExpiryDate(iso);
  }
}

function getLocalizedPlanLabel(code: BillingPlanCode, t: TranslateFn): string {
  return code === 'pro_yearly' ? t('billing.proYearlyLabel') : t('billing.proMonthlyLabel');
}

const LIMIT_COMPARISON_ROWS: ReadonlyArray<{
  labelKey: TranslationKey;
  freeValue: string;
  proValue: string;
}> = [
  {
    labelKey: 'billing.limitPhotosPerMonth',
    freeValue: String(FREE_TIER_LIMITS.photos),
    proValue: String(PRO_TIER_LIMITS.photos),
  },
  {
    labelKey: 'billing.limitDocsPerMonth',
    freeValue: String(FREE_TIER_LIMITS.documents),
    proValue: String(PRO_TIER_LIMITS.documents),
  },
  {
    labelKey: 'billing.limitQuestionsPerMonth',
    freeValue: String(FREE_TIER_LIMITS.questions),
    proValue: String(PRO_TIER_LIMITS.questions),
  },
  {
    labelKey: 'billing.limitStudioPerMonth',
    freeValue: String(FREE_TIER_LIMITS.studioGenerations),
    proValue: String(PRO_TIER_LIMITS.studioGenerations),
  },
  {
    labelKey: 'billing.limitPdfPagesPerDoc',
    freeValue: String(FREE_TIER_LIMITS.maxDocumentPages),
    proValue: String(PRO_TIER_LIMITS.maxDocumentPages),
  },
  {
    labelKey: 'billing.limitDocxWordsPerDoc',
    freeValue: formatCount(FREE_TIER_LIMITS.maxDocxWords),
    proValue: formatCount(PRO_TIER_LIMITS.maxDocxWords),
  },
  {
    labelKey: 'billing.storageMeter',
    freeValue: formatStorageBytes(FREE_TIER_LIMITS.storageQuotaBytes),
    proValue: formatStorageBytes(PRO_TIER_LIMITS.storageQuotaBytes),
  },
];

function isAppStateActive(state: AppStateStatus | null | undefined): boolean {
  return state !== 'background' && state !== 'inactive';
}

export function UpgradeProModal({
  visible,
  summary,
  initialNotice,
  onClose,
  onUpgraded,
}: UpgradeProModalProps) {
  const { bcp47, t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;

  const [step, setStep] = useState<ModalStep>('select');
  const [selectedPlan, setSelectedPlan] = useState<BillingPlanCode>('pro_monthly');
  const [order, setOrder] = useState<BillingOrder | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [openingBrowser, setOpeningBrowser] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [qrRenderFailed, setQrRenderFailed] = useState(false);
  const [localExpired, setLocalExpired] = useState(false);
  const [copiedField, setCopiedField] = useState<CopiedField>(null);
  const [isAppActive, setIsAppActive] = useState<boolean>(() =>
    isAppStateActive(AppState.currentState as AppStateStatus | null | undefined),
  );

  const prevVisibleRef = useRef(false);
  const isMountedRef = useRef(true);
  const visibleRef = useRef(visible);
  const stepRef = useRef<ModalStep>(step);
  const orderRef = useRef<BillingOrder | null>(order);
  const localExpiredRef = useRef(localExpired);
  const activeOrderCodeRef = useRef<number | null>(null);
  const createOrderReqIdRef = useRef(0);
  const upgradedNotifiedRef = useRef(false);
  const lastSyncMsRef = useRef(0);
  const syncInFlightRef = useRef(false);
  const finalExpiryCheckDoneRef = useRef(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUpgradedRef = useRef(onUpgraded);
  const prevAppActiveRef = useRef(isAppActive);

  visibleRef.current = visible;
  stepRef.current = step;
  orderRef.current = order;
  localExpiredRef.current = localExpired;
  onUpgradedRef.current = onUpgraded;

  const clearCopyTimer = useCallback(() => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearCopyTimer();
    };
  }, [clearCopyTimer]);

  // Reset all modal state whenever visible transitions false -> true.
  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;

    if (visible && !wasVisible) {
      createOrderReqIdRef.current += 1;
      clearCopyTimer();
      setStep('select');
      setSelectedPlan('pro_monthly');
      setOrder(null);
      setCreatingOrder(false);
      setCheckingStatus(false);
      setOpeningBrowser(false);
      setErrorMessage(null);
      setQrRenderFailed(false);
      setLocalExpired(false);
      setCopiedField(null);
      activeOrderCodeRef.current = null;
      upgradedNotifiedRef.current = false;
      lastSyncMsRef.current = 0;
      syncInFlightRef.current = false;
      finalExpiryCheckDoneRef.current = false;
    } else if (!visible && wasVisible) {
      createOrderReqIdRef.current += 1;
      clearCopyTimer();
      activeOrderCodeRef.current = null;
      syncInFlightRef.current = false;
    }
  }, [clearCopyTimer, visible]);

  const applyOrderUpdate = useCallback((updated: BillingOrder) => {
    if (!isMountedRef.current || !visibleRef.current) return;
    if (activeOrderCodeRef.current !== updated.orderCode) return;

    setOrder(updated);
    const normalizedStatus = updated.status?.trim().toLowerCase() ?? '';

    if (normalizedStatus === 'active') {
      setLocalExpired(false);
      setErrorMessage(null);
      setStep('success');
      if (!upgradedNotifiedRef.current) {
        upgradedNotifiedRef.current = true;
        void onUpgradedRef.current();
      }
    }
  }, []);

  const syncOrderStatus = useCallback(
    async (
      orderCode: number,
      options?: {
        respectThrottle?: boolean;
        showSpinner?: boolean;
        markLocalExpiredIfPending?: boolean;
      },
    ) => {
      const respectThrottle = options?.respectThrottle ?? true;
      const showSpinner = options?.showSpinner ?? false;
      const markLocalExpiredIfPending = options?.markLocalExpiredIfPending ?? false;

      if (!isMountedRef.current || !visibleRef.current) return;
      if (activeOrderCodeRef.current !== orderCode) return;
      if (syncInFlightRef.current) return;

      const nowMs = Date.now();
      if (respectThrottle && !shouldAllowManualOrderSync(lastSyncMsRef.current, nowMs)) {
        return;
      }

      syncInFlightRef.current = true;
      lastSyncMsRef.current = nowMs;
      if (showSpinner) {
        setCheckingStatus(true);
      }

      try {
        const updated = await getBillingOrderStatus(orderCode);
        if (!isMountedRef.current || !visibleRef.current) return;
        if (activeOrderCodeRef.current !== orderCode) return;

        applyOrderUpdate(updated);
        const normalizedStatus = updated.status?.trim().toLowerCase() ?? '';
        if (markLocalExpiredIfPending && !isTerminalOrderStatus(normalizedStatus)) {
          setLocalExpired(true);
        }
        if (showSpinner && normalizedStatus === 'pending') {
          setErrorMessage(null);
        }
      } catch (err) {
        if (!isMountedRef.current || !visibleRef.current) return;
        if (activeOrderCodeRef.current !== orderCode) return;

        if (markLocalExpiredIfPending) {
          setLocalExpired(true);
        } else if (showSpinner) {
          setErrorMessage(
            err instanceof Error ? err.message : tRef.current('billing.statusCheckFailed'),
          );
        }
      } finally {
        if (activeOrderCodeRef.current === orderCode) {
          syncInFlightRef.current = false;
          if (isMountedRef.current && showSpinner) {
            setCheckingStatus(false);
          }
        }
      }
    },
    [applyOrderUpdate],
  );

  // Track AppState reactively and run one throttled sync when returning from banking app/browser.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const nextActive = isAppStateActive(nextState);
      const wasActive = prevAppActiveRef.current;
      prevAppActiveRef.current = nextActive;
      setIsAppActive(nextActive);

      if (
        nextActive &&
        !wasActive &&
        visibleRef.current &&
        stepRef.current === 'qr' &&
        orderRef.current &&
        !isTerminalOrderStatus(orderRef.current.status) &&
        !localExpiredRef.current
      ) {
        void syncOrderStatus(orderRef.current.orderCode, {
          respectThrottle: true,
          markLocalExpiredIfPending: isOrderExpired(orderRef.current.expiresAt),
        });
      }
    });

    return () => {
      subscription.remove();
    };
  }, [syncOrderStatus]);

  // Poll every 3s only while visible on QR step, app active, non-terminal, and not locally expired.
  useEffect(() => {
    if (
      !visible ||
      step !== 'qr' ||
      !order ||
      !isAppActive ||
      isTerminalOrderStatus(order.status) ||
      localExpired
    ) {
      return;
    }

    const orderCode = order.orderCode;
    const expiresAt = order.expiresAt;

    const timer = setInterval(() => {
      if (isOrderExpired(expiresAt)) {
        if (syncInFlightRef.current) {
          return;
        }
        if (!finalExpiryCheckDoneRef.current) {
          finalExpiryCheckDoneRef.current = true;
          void syncOrderStatus(orderCode, {
            respectThrottle: false,
            markLocalExpiredIfPending: true,
          });
        }
        return;
      }
      void syncOrderStatus(orderCode, { respectThrottle: false });
    }, POLL_INTERVAL_MS);

    return () => {
      clearInterval(timer);
    };
  }, [isAppActive, localExpired, order, step, syncOrderStatus, visible]);

  const handleCreateOrder = async (planCode: BillingPlanCode) => {
    const reqId = createOrderReqIdRef.current + 1;
    createOrderReqIdRef.current = reqId;
    setCreatingOrder(true);
    setErrorMessage(null);
    setQrRenderFailed(false);
    setLocalExpired(false);
    setCopiedField(null);
    clearCopyTimer();
    upgradedNotifiedRef.current = false;
    finalExpiryCheckDoneRef.current = false;
    syncInFlightRef.current = false;

    try {
      const created = await createBillingOrder(planCode);
      if (
        !isMountedRef.current ||
        !visibleRef.current ||
        createOrderReqIdRef.current !== reqId
      ) {
        return;
      }

      activeOrderCodeRef.current = created.orderCode;
      lastSyncMsRef.current = Date.now();
      setSelectedPlan(planCode);
      setOrder(created);

      const normalizedStatus = created.status?.trim().toLowerCase() ?? '';
      if (normalizedStatus === 'active') {
        setStep('success');
        if (!upgradedNotifiedRef.current) {
          upgradedNotifiedRef.current = true;
          void onUpgradedRef.current();
        }
      } else {
        setStep('qr');
      }
    } catch (err) {
      if (
        !isMountedRef.current ||
        !visibleRef.current ||
        createOrderReqIdRef.current !== reqId
      ) {
        return;
      }
      setErrorMessage(
        err instanceof Error ? err.message : tRef.current('billing.createOrderFailed'),
      );
    } finally {
      if (isMountedRef.current && createOrderReqIdRef.current === reqId) {
        setCreatingOrder(false);
      }
    }
  };

  const handleChangePlan = () => {
    createOrderReqIdRef.current += 1;
    activeOrderCodeRef.current = null;
    syncInFlightRef.current = false;
    setCreatingOrder(false);
    setErrorMessage(null);
    setStep('select');
  };

  const handlePayInBrowser = async () => {
    const activeOrder = order;
    const checkoutUrl = activeOrder?.checkoutUrl?.trim() ?? '';
    if (!activeOrder || !checkoutUrl) return;
    if (!/^https?:\/\//i.test(checkoutUrl)) {
      setErrorMessage(tRef.current('billing.invalidCheckoutLink'));
      return;
    }
    setErrorMessage(null);
    setOpeningBrowser(true);

    try {
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && typeof window.open === 'function') {
          window.open(checkoutUrl, '_blank', 'noopener,noreferrer');
        }
        return;
      }

      await WebBrowser.openBrowserAsync(checkoutUrl);
      if (!isMountedRef.current || !visibleRef.current) return;
      await syncOrderStatus(activeOrder.orderCode, { respectThrottle: true });
    } catch (err) {
      if (!isMountedRef.current || !visibleRef.current) return;
      setErrorMessage(
        err instanceof Error ? err.message : tRef.current('billing.openCheckoutFailed'),
      );
    } finally {
      if (isMountedRef.current) {
        setOpeningBrowser(false);
      }
    }
  };

  const handleCopy = async (field: Exclude<CopiedField, null>, value: string) => {
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      if (!isMountedRef.current) return;
      setCopiedField(field);
      clearCopyTimer();
      copyTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setCopiedField((current) => (current === field ? null : current));
        }
      }, COPY_FEEDBACK_MS);
    } catch {
      // Ignore clipboard failures gracefully.
    }
  };

  const isAlreadyPro = summary?.tier?.toLowerCase() === 'pro';
  const activeExpiryLabel = formatLocalizedExpiryDate(summary?.expiresAt, bcp47);
  const selectedPlanOption =
    BILLING_PLAN_OPTIONS.find((option) => option.code === selectedPlan) ??
    BILLING_PLAN_OPTIONS[0];
  const orderPlanOption =
    BILLING_PLAN_OPTIONS.find((option) => option.code === order?.plan) ??
    selectedPlanOption;
  const orderPlanLabel = getLocalizedPlanLabel(orderPlanOption.code, t);
  const normalizedOrderStatus = order?.status?.trim().toLowerCase() ?? '';
  const isOrderStopped =
    normalizedOrderStatus === 'cancelled' ||
    normalizedOrderStatus === 'expired' ||
    localExpired;
  const canRenderQr = Boolean(order?.qrCode?.trim()) && !qrRenderFailed;

  const sheetTitle =
    step === 'success'
      ? t('billing.proUnlockedTitle')
      : step === 'qr'
        ? t('billing.scanVietQrTitle')
        : isAlreadyPro
          ? t('billing.renewExtendPro')
          : t('billing.title');

  return (
    <BottomSheet visible={visible} onClose={onClose} scrollable title={sheetTitle}>
      {step === 'select' ? (
        <View style={styles.container}>
          {initialNotice ? (
            <View style={styles.warningBanner}>
              <AlertTriangle size={16} color={colors.warning} strokeWidth={1.75} />
              <Text style={styles.warningText}>{initialNotice}</Text>
            </View>
          ) : null}

          {isAlreadyPro ? (
            <View style={styles.proActiveBanner}>
              <Crown size={16} color={colors.primary} strokeWidth={1.75} />
              <View style={styles.proActiveCopy}>
                <Text style={styles.proActiveTitle}>{t('billing.proPlanActiveTitle')}</Text>
                <Text style={styles.proActiveSub}>
                  {activeExpiryLabel
                    ? t('billing.activeUntil', { date: activeExpiryLabel })
                    : t('billing.proRenewExtendHint')}
                </Text>
              </View>
            </View>
          ) : null}

          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.planGrid}>
            {BILLING_PLAN_OPTIONS.map((option) => {
              const isSelected = selectedPlan === option.code;
              const shortLabel =
                option.code === 'pro_yearly' ? t('billing.yearly') : t('billing.monthly');
              const badgeLabel = option.code === 'pro_yearly' ? t('billing.save17') : null;
              return (
                <Pressable
                  key={option.code}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelectedPlan(option.code)}
                  style={({ pressed }) => [
                    styles.planCard,
                    isSelected && styles.planCardSelected,
                    pressed && !isSelected && styles.planCardPressed,
                  ]}
                >
                  <View style={styles.planCardHeader}>
                    <Text
                      style={[
                        styles.planTitle,
                        isSelected && styles.planTitleSelected,
                      ]}
                    >
                      {shortLabel}
                    </Text>
                    {badgeLabel ? (
                      <Badge label={badgeLabel} variant="success" />
                    ) : null}
                  </View>
                  <Text style={styles.planPrice}>{formatVnd(option.amountVnd)}</Text>
                  <Text style={styles.planPeriod}>
                    {option.code === 'pro_yearly'
                      ? t('billing.perYearLabel')
                      : t('billing.perMonthLabel')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.compareCard}>
            <View style={styles.compareHeader}>
              <Text style={styles.compareColLabel}>{t('billing.compareColLimit')}</Text>
              <Text style={styles.compareColFree}>{t('billing.freePlan')}</Text>
              <Text style={styles.compareColPro}>{t('billing.proPlan')}</Text>
            </View>
            {LIMIT_COMPARISON_ROWS.map((row, index) => (
              <View
                key={row.labelKey}
                style={[
                  styles.compareRow,
                  index === LIMIT_COMPARISON_ROWS.length - 1 && styles.compareRowLast,
                ]}
              >
                <Text style={styles.compareLabel}>{t(row.labelKey)}</Text>
                <Text style={styles.compareFreeValue}>{row.freeValue}</Text>
                <Text style={styles.compareProValue}>{row.proValue}</Text>
              </View>
            ))}
          </View>

          <Button
            label={creatingOrder ? t('billing.creatingVietQr') : t('billing.payWithVietQr')}
            size="lg"
            fullWidth
            loading={creatingOrder}
            onPress={() => void handleCreateOrder(selectedPlan)}
          />

          <Text style={styles.footnote}>
            {t('billing.vietQrFootnote')}
          </Text>
        </View>
      ) : null}

      {step === 'qr' && order ? (
        <View style={styles.container}>
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {isOrderStopped ? (
            <View style={styles.expiredCard}>
              <View style={styles.expiredIconTile}>
                <Clock size={24} color={colors.warning} strokeWidth={1.75} />
              </View>
              <Text style={styles.expiredTitle}>
                {normalizedOrderStatus === 'cancelled'
                  ? t('billing.orderCancelled')
                  : t('billing.orderExpiredTitle')}
              </Text>
              <Text style={styles.expiredBody}>
                {t('billing.orderStoppedBody', { orderCode: order.orderCode })}
              </Text>
              <View style={styles.expiredActions}>
                <Button
                  label={t('billing.generateNewVietQr')}
                  size="lg"
                  fullWidth
                  loading={creatingOrder}
                  onPress={() => void handleCreateOrder(order.plan)}
                />
                <Button
                  label={t('billing.changePlan')}
                  variant="outline"
                  fullWidth
                  disabled={creatingOrder}
                  onPress={handleChangePlan}
                />
              </View>
            </View>
          ) : (
            <>
              <View style={styles.qrCard}>
                {canRenderQr ? (
                  <QRCode
                    value={order.qrCode}
                    size={200}
                    color={colors.ink}
                    backgroundColor={colors.surface}
                    onError={() => setQrRenderFailed(true)}
                  />
                ) : (
                  <View style={styles.qrFallback}>
                    <AlertTriangle size={24} color={colors.warning} strokeWidth={1.75} />
                    <Text style={styles.qrFallbackText}>
                      {t('billing.qrUnavailable')}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.orderSummaryCard}>
                <View style={styles.orderRow}>
                  <Text style={styles.orderMetaLabel}>
                    {t('billing.amountWithPlan', { plan: orderPlanLabel })}
                  </Text>
                  <Text style={styles.orderAmount}>{formatVnd(order.amountVnd)}</Text>
                </View>
                <View style={styles.orderRow}>
                  <Text style={styles.orderMetaLabel}>{t('billing.orderCodeLabel')}</Text>
                  <Text style={styles.orderCodeMono}>#{order.orderCode}</Text>
                </View>
                <View style={styles.expiryHintRow}>
                  <Clock size={14} color={colors.inkMuted} strokeWidth={1.75} />
                  <Text style={styles.expiryHintText}>
                    {t('billing.paymentWindowHint')}
                  </Text>
                </View>
              </View>

              <View style={styles.waitingPill}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.waitingText}>
                  {t('billing.waitingPayment')}
                </Text>
              </View>

              {order.checkoutUrl?.trim() ? (
                <Button
                  label={t('billing.payInBrowser')}
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={openingBrowser}
                  icon={<ExternalLink size={16} color={colors.surface} strokeWidth={1.75} />}
                  onPress={() => void handlePayInBrowser()}
                />
              ) : null}

              <View style={styles.copyGrid}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('billing.copyOrderCodeAria')}
                  onPress={() => void handleCopy('orderCode', String(order.orderCode))}
                  style={({ pressed }) => [
                    styles.copyChip,
                    pressed && styles.copyChipPressed,
                  ]}
                >
                  {copiedField === 'orderCode' ? (
                    <Check size={14} color={colors.success} strokeWidth={2} />
                  ) : (
                    <Copy size={14} color={colors.inkSecondary} strokeWidth={1.75} />
                  )}
                  <Text
                    style={[
                      styles.copyChipText,
                      copiedField === 'orderCode' && styles.copyChipTextSuccess,
                    ]}
                  >
                    {copiedField === 'orderCode'
                      ? t('common.copied')
                      : t('billing.copyOrderCode')}
                  </Text>
                </Pressable>

                {order.checkoutUrl?.trim() ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('billing.copyCheckoutLinkAria')}
                    onPress={() => void handleCopy('checkoutUrl', order.checkoutUrl)}
                    style={({ pressed }) => [
                      styles.copyChip,
                      pressed && styles.copyChipPressed,
                    ]}
                  >
                    {copiedField === 'checkoutUrl' ? (
                      <Check size={14} color={colors.success} strokeWidth={2} />
                    ) : (
                      <Copy size={14} color={colors.inkSecondary} strokeWidth={1.75} />
                    )}
                    <Text
                      style={[
                        styles.copyChipText,
                        copiedField === 'checkoutUrl' && styles.copyChipTextSuccess,
                      ]}
                    >
                      {copiedField === 'checkoutUrl'
                        ? t('common.copied')
                        : t('billing.copyCheckoutLink')}
                    </Text>
                  </Pressable>
                ) : null}

                {order.qrCode?.trim() ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('billing.copyQrPayloadAria')}
                    onPress={() => void handleCopy('qrCode', order.qrCode)}
                    style={({ pressed }) => [
                      styles.copyChip,
                      pressed && styles.copyChipPressed,
                    ]}
                  >
                    {copiedField === 'qrCode' ? (
                      <Check size={14} color={colors.success} strokeWidth={2} />
                    ) : (
                      <Copy size={14} color={colors.inkSecondary} strokeWidth={1.75} />
                    )}
                    <Text
                      style={[
                        styles.copyChipText,
                        copiedField === 'qrCode' && styles.copyChipTextSuccess,
                      ]}
                    >
                      {copiedField === 'qrCode'
                        ? t('common.copied')
                        : t('billing.copyQrPayload')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.qrFooterActions}>
                <Button
                  label={t('billing.checkStatus')}
                  variant="outline"
                  loading={checkingStatus}
                  icon={<RefreshCw size={15} color={colors.ink} strokeWidth={1.75} />}
                  onPress={() =>
                    void syncOrderStatus(order.orderCode, {
                      respectThrottle: true,
                      showSpinner: true,
                    })
                  }
                  style={styles.qrFooterBtn}
                />
                <Button
                  label={t('billing.changePlan')}
                  variant="ghost"
                  onPress={handleChangePlan}
                  style={styles.qrFooterBtn}
                />
              </View>
            </>
          )}
        </View>
      ) : null}

      {step === 'success' ? (
        <View style={styles.successContainer}>
          <View style={styles.successIconTile}>
            <CheckCircle2 size={34} color={colors.success} strokeWidth={1.75} />
          </View>
          <Text style={styles.successTitle}>{t('billing.proUnlockedExclamation')}</Text>
          <Text style={styles.successBody}>
            {t('billing.proUnlockedBody', { plan: orderPlanLabel })}
          </Text>
          <Button label={t('common.done')} size="lg" fullWidth onPress={onClose} />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
    paddingBottom: spacing.xs,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: radii.md,
    padding: 12,
  },
  warningText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.warning,
  },
  proActiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  proActiveCopy: {
    flex: 1,
    gap: 1,
  },
  proActiveTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.primary,
  },
  proActiveSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkSecondary,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dangerInk,
  },
  planGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  planCard: {
    flex: 1,
    minHeight: 96,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: 14,
    gap: 4,
    justifyContent: 'center',
  },
  planCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  planCardPressed: {
    backgroundColor: colors.surfaceHover,
  },
  planCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  planTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  planTitleSelected: {
    color: colors.primary,
  },
  planPrice: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 18,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
    color: colors.ink,
    marginTop: 2,
  },
  planPeriod: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkSecondary,
  },
  compareCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
    overflow: 'hidden',
  },
  compareHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.surfaceSubtle,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  compareColLabel: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    color: colors.inkSecondary,
  },
  compareColFree: {
    width: 64,
    textAlign: 'right',
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    color: colors.inkMuted,
  },
  compareColPro: {
    width: 64,
    textAlign: 'right',
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    color: colors.primary,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  compareRowLast: {
    borderBottomWidth: 0,
  },
  compareLabel: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.ink,
  },
  compareFreeValue: {
    width: 64,
    textAlign: 'right',
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  compareProValue: {
    width: 64,
    textAlign: 'right',
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.primary,
  },
  footnote: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkMuted,
    textAlign: 'center',
  },
  qrCard: {
    alignSelf: 'center',
    padding: 16,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrFallback: {
    width: 200,
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 12,
  },
  qrFallbackText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSecondary,
    textAlign: 'center',
  },
  orderSummaryCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
    padding: 14,
    gap: 8,
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  orderMetaLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  orderAmount: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
    color: colors.ink,
  },
  orderCodeMono: {
    fontFamily: fontFamilies.mono,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    color: colors.ink,
  },
  expiryHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  expiryHintText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkMuted,
  },
  waitingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
  waitingText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.primary,
  },
  copyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  copyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexGrow: 1,
  },
  copyChipPressed: {
    backgroundColor: colors.surfaceHover,
  },
  copyChipText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  copyChipTextSuccess: {
    color: colors.success,
  },
  qrFooterActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  qrFooterBtn: {
    flex: 1,
  },
  expiredCard: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  expiredIconTile: {
    width: 52,
    height: 52,
    borderRadius: radii.full,
    backgroundColor: colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expiredTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    color: colors.ink,
    textAlign: 'center',
  },
  expiredBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSecondary,
    textAlign: 'center',
  },
  expiredActions: {
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
  successContainer: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: spacing.md,
  },
  successIconTile: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  successBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSecondary,
    textAlign: 'center',
    marginBottom: 4,
  },
});
