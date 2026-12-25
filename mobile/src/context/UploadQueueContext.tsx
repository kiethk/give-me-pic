import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import * as Network from 'expo-network';
import { Crown } from 'lucide-react-native';
import { BottomSheet, Button } from '../components/ui';
import { QuotaExceededError } from '../lib/api-client';
import { listMedia } from '../lib/media-api';
import {
  type EnqueuePhotoInput,
  type QueueItem,
  type UploadDocumentInput,
  type UploadQueueEngine,
} from '../lib/upload-queue';
import { createRuntimeUploadQueueEngine } from '../lib/upload-queue-storage';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { MediaItem, QuotaType } from '../types/api';
import { useAuth } from './AuthContext';

export interface QuotaPromptState {
  message: string;
  quotaType?: QuotaType;
}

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
  quotaPrompt: QuotaPromptState | null;
  dismissQuotaPrompt: () => void;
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
  const currentUserId = user?.userId ?? null;

  const [items, setItems] = useState<QueueItem[]>([]);
  const [recentUploads, setRecentUploads] = useState<MediaItem[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [destinationSubjectId, setDestinationSubjectId] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [instantUpload, setInstantUpload] = useState(true);
  const [quotaPrompt, setQuotaPrompt] = useState<QuotaPromptState | null>(null);
  const [rateLimitNotice, setRateLimitNotice] = useState<string | null>(null);

  const onlineRef = useRef(true);
  const activeUserIdRef = useRef<string | null>(currentUserId);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const engineRef = useRef<UploadQueueEngine | null>(null);

  activeUserIdRef.current = currentUserId;

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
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
    engineRef.current = null;
    setItems([]);
    setRecentUploads([]);
    setDestinationSubjectId(null);
    setCaption('');
    setQuotaPrompt(null);
    setRateLimitNotice(null);

    if (!currentUserId) {
      return;
    }

    let active = true;
    const engine = createRuntimeUploadQueueEngine(currentUserId, {
      isOnline: () => onlineRef.current && activeUserIdRef.current === currentUserId,
      onQuotaExceeded: (err: QuotaExceededError) => {
        if (!active || activeUserIdRef.current !== currentUserId) return;
        setQuotaPrompt({
          message: err.message,
          quotaType: err.quotaType,
        });
      },
      onRateLimited: (seconds: number) => {
        if (!active || activeUserIdRef.current !== currentUserId) return;
        setRateLimitNotice(`Server rate limit reached. Resuming in ${seconds}s.`);
        clearRetryTimer();
        retryTimerRef.current = setTimeout(() => {
          if (!active || activeUserIdRef.current !== currentUserId) return;
          setRateLimitNotice(null);
          if (onlineRef.current) {
            void engine.processQueue();
          }
        }, seconds * 1000 + 200);
      },
      onUploadSuccess: (media: MediaItem) => {
        if (!active || activeUserIdRef.current !== currentUserId) return;
        setRateLimitNotice(null);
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
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, [clearRetryTimer, currentUserId, refreshRecentUploads]);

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
      throw new Error('Please sign in to upload photos or documents.');
    }
    return engineRef.current;
  };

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
    quotaPrompt,
    dismissQuotaPrompt: () => setQuotaPrompt(null),
    rateLimitNotice,
    enqueuePhoto: (input) => requireEngine().enqueuePhoto(input),
    updateStagedDestination: (id, subjId, cap) =>
      requireEngine().updateStagedDestination(id, subjId, cap),
    uploadStagedItems: (ids) => requireEngine().uploadStagedItems(ids),
    processQueue: () => (engineRef.current ? engineRef.current.processQueue() : Promise.resolve()),
    retryItem: (id) => requireEngine().retryItem(id),
    dismissItem: (id) => requireEngine().dismissItem(id),
    clearAll: () => requireEngine().clearAll(),
    uploadDocumentOnline: (input) => requireEngine().uploadDocumentOnline(input),
    refreshRecentUploads,
  };

  return (
    <UploadQueueContext.Provider value={value}>
      {children}
      <BottomSheet
        visible={Boolean(quotaPrompt)}
        onClose={() => setQuotaPrompt(null)}
        title="Free plan limit reached"
        subtitle="Upgrade to Pro for expanded monthly uploads and full documents"
      >
        <View style={styles.quotaBody}>
          <View style={styles.quotaNoticeCard}>
            <View style={styles.quotaIconTile}>
              <Crown size={20} color={colors.primary} strokeWidth={1.75} />
            </View>
            <Text style={styles.quotaText}>
              {quotaPrompt?.message ||
                'You reached your current plan upload limit. Your queued photos stay safely stored on your device.'}
            </Text>
          </View>
          <Text style={styles.quotaHint}>
            Pro unlocks higher photo, document, and AI study quotas (49,000đ/month). In-app VietQR billing arrives in Phase D3, or upgrade anytime on the Give Me Pic web app.
          </Text>
          <Button
            label="Got it"
            fullWidth
            onPress={() => setQuotaPrompt(null)}
          />
        </View>
      </BottomSheet>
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

const styles = StyleSheet.create({
  quotaBody: {
    gap: spacing.md,
  },
  quotaNoticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.warningSoft,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  quotaIconTile: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quotaText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink,
  },
  quotaHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSecondary,
  },
});
