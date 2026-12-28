import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';
import * as Network from 'expo-network';
import { QuotaExceededError } from '../lib/api-client';
import { listMedia } from '../lib/media-api';
import {
  type EnqueuePhotoInput,
  type QueueItem,
  type UploadDocumentInput,
  type UploadQueueEngine,
} from '../lib/upload-queue';
import { createRuntimeUploadQueueEngine, purgeStorageForUser } from '../lib/upload-queue-storage';
import type { MediaItem } from '../types/api';
import { useAuth } from './AuthContext';
import { useBilling } from './BillingContext';
import { useI18n } from './I18nContext';

export interface UploadQueueContextValue {
  items: QueueItem[];
  recentUploads: MediaItem[];
  isOnline: boolean;
  destinationSubjectId: string | null;
  setDestinationSubjectId: (subjectId: string | null) => void;
  caption: string;
  setCaption: (caption: string) => void;
  instantUpload: boolean;
  setInstantUpload: (enabled: boolean) => void;
  rateLimitNotice: string | null;
  enqueuePhoto: (input: EnqueuePhotoInput) => Promise<QueueItem>;
  updateStagedDestination: (
    id: string,
    subjectId: string | null,
    caption?: string | null,
  ) => Promise<void>;
  uploadStagedItems: (ids?: string[]) => Promise<void>;
  processQueue: () => Promise<void>;
  retryItem: (id: string) => Promise<void>;
  dismissItem: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
  purgeQueueForCurrentUser: () => Promise<void>;
  uploadDocumentOnline: (input: UploadDocumentInput) => Promise<MediaItem>;
  refreshRecentUploads: () => Promise<void>;
}

const UploadQueueContext = createContext<UploadQueueContextValue | null>(null);

function isNetworkOnline(state: Network.NetworkState): boolean {
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  return Boolean(state.isConnected ?? true);
}

export function UploadQueueProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { openUpgradeModal } = useBilling();
  const { t } = useI18n();
  const currentUserId = user?.userId ?? null;

  const [items, setItems] = useState<QueueItem[]>([]);
  const [recentUploads, setRecentUploads] = useState<MediaItem[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [destinationSubjectId, setDestinationSubjectId] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [instantUpload, setInstantUpload] = useState(true);
  const [rateLimitSeconds, setRateLimitSeconds] = useState<number | null>(null);

  const onlineRef = useRef(true);
  const activeUserIdRef = useRef<string | null>(currentUserId);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quotaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openUpgradeModalRef = useRef(openUpgradeModal);
  const tRef = useRef(t);
  const engineRef = useRef<UploadQueueEngine | null>(null);

  activeUserIdRef.current = currentUserId;
  openUpgradeModalRef.current = openUpgradeModal;
  tRef.current = t;

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const clearQuotaTimer = useCallback(() => {
    if (quotaTimerRef.current) {
      clearTimeout(quotaTimerRef.current);
      quotaTimerRef.current = null;
    }
  }, []);

  const refreshRecentUploads = useCallback(async () => {
    const uid = activeUserIdRef.current;
    if (!uid) {
      setRecentUploads([]);
      return;
    }
    try {
      const all = await listMedia();
      if (activeUserIdRef.current === uid) {
        setRecentUploads(all.slice(0, 12));
      }
    } catch {
      // Keep existing recent list if offline or transient error.
    }
  }, []);

  // Isolate upload queue engine, persisted state, and composer destination strictly per userId.
  useEffect(() => {
    clearRetryTimer();
    clearQuotaTimer();
    engineRef.current = null;
    setItems([]);
    setRecentUploads([]);
    setDestinationSubjectId(null);
    setCaption('');
    setRateLimitSeconds(null);

    if (!currentUserId) {
      return;
    }

    let active = true;
    const engine = createRuntimeUploadQueueEngine(currentUserId, {
      isOnline: () => onlineRef.current && activeUserIdRef.current === currentUserId,
      onQuotaExceeded: (err: QuotaExceededError) => {
        if (!active || activeUserIdRef.current !== currentUserId) return;
        clearQuotaTimer();
        // Defer opening UpgradeProModal so CaptureSheet finishes dismissing on 402.
        const delay = Platform.OS === 'ios' ? 250 : 50;
        quotaTimerRef.current = setTimeout(() => {
          quotaTimerRef.current = null;
          if (!active || activeUserIdRef.current !== currentUserId) return;
          const message = err.message || tRef.current('upload.quotaFallbackNotice');
          openUpgradeModalRef.current(message);
        }, delay);
      },
      onRateLimited: (seconds: number) => {
        if (!active || activeUserIdRef.current !== currentUserId) return;
        setRateLimitSeconds(seconds);
        clearRetryTimer();
        retryTimerRef.current = setTimeout(() => {
          if (!active || activeUserIdRef.current !== currentUserId) return;
          setRateLimitSeconds(null);
          if (onlineRef.current) {
            void engine.processQueue();
          }
        }, seconds * 1000 + 200);
      },
      onUploadSuccess: (media: MediaItem) => {
        if (!active || activeUserIdRef.current !== currentUserId) return;
        setRateLimitSeconds(null);
        setRecentUploads((prev) => {
          const filtered = prev.filter((entry) => entry.id !== media.id);
          return [media, ...filtered].slice(0, 12);
        });
      },
    });

    engineRef.current = engine;
    const unsubscribe = engine.subscribe((snapshot) => {
      if (active && activeUserIdRef.current === currentUserId) {
        setItems(snapshot);
      }
    });

    void engine.hydrate().then(() => {
      if (active && activeUserIdRef.current === currentUserId && onlineRef.current) {
        void engine.processQueue();
      }
    });

    void refreshRecentUploads();

    return () => {
      active = false;
      unsubscribe();
      clearRetryTimer();
      clearQuotaTimer();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, [clearQuotaTimer, clearRetryTimer, currentUserId, refreshRecentUploads]);

  useEffect(() => {
    let active = true;

    void Network.getNetworkStateAsync()
      .then((state) => {
        if (!active) return;
        const connected = isNetworkOnline(state);
        onlineRef.current = connected;
        setIsOnline(connected);
        if (connected && activeUserIdRef.current) {
          void engineRef.current?.processQueue();
        }
      })
      .catch(() => {});

    const networkSub = Network.addNetworkStateListener((state) => {
      const connected = isNetworkOnline(state);
      const wasOffline = !onlineRef.current;
      onlineRef.current = connected;
      setIsOnline(connected);
      if (connected && wasOffline && activeUserIdRef.current) {
        void engineRef.current?.processQueue();
      }
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && onlineRef.current && activeUserIdRef.current) {
        void engineRef.current?.processQueue();
        void refreshRecentUploads();
      }
    });

    return () => {
      active = false;
      networkSub.remove();
      appStateSub.remove();
    };
  }, [refreshRecentUploads]);

  const requireEngine = (): UploadQueueEngine => {
    if (!engineRef.current || !activeUserIdRef.current) {
      throw new Error(t('upload.signInRequired'));
    }
    return engineRef.current;
  };

  const rateLimitNotice =
    rateLimitSeconds !== null
      ? t('upload.rateLimitNotice', { seconds: rateLimitSeconds })
      : null;

  const value: UploadQueueContextValue = {
    items,
    recentUploads,
    isOnline,
    destinationSubjectId,
    setDestinationSubjectId,
    caption,
    setCaption,
    instantUpload,
    setInstantUpload,
    rateLimitNotice,
    enqueuePhoto: (input) => requireEngine().enqueuePhoto(input),
    updateStagedDestination: (id, subjId, cap) =>
      requireEngine().updateStagedDestination(id, subjId, cap),
    uploadStagedItems: (ids) => requireEngine().uploadStagedItems(ids),
    processQueue: () => (engineRef.current ? engineRef.current.processQueue() : Promise.resolve()),
    retryItem: (id) => requireEngine().retryItem(id),
    dismissItem: (id) => requireEngine().dismissItem(id),
    clearAll: () => requireEngine().clearAll(),
    purgeQueueForCurrentUser: async () => {
      clearRetryTimer();
      clearQuotaTimer();
      setRateLimitSeconds(null);
      const uid = activeUserIdRef.current;
      if (engineRef.current) {
        try {
          await engineRef.current.clearAll();
        } catch {
          // Best-effort engine clear before hard purge.
        }
      }
      if (uid) {
        await purgeStorageForUser(uid);
      }
      setItems([]);
      setRecentUploads([]);
      setDestinationSubjectId(null);
      setCaption('');
    },
    uploadDocumentOnline: (input) => requireEngine().uploadDocumentOnline(input),
    refreshRecentUploads,
  };

  return (
    <UploadQueueContext.Provider value={value}>
      {children}
    </UploadQueueContext.Provider>
  );
}

export function useUploadQueue(): UploadQueueContextValue {
  const ctx = useContext(UploadQueueContext);
  if (!ctx) {
    throw new Error('useUploadQueue must be used inside <UploadQueueProvider>.');
  }
  return ctx;
}
