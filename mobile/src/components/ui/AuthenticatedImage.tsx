import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  View,
  type ImageLoadEvent,
  type ImageResizeMode,
  type ImageStyle,
  type StyleProp,
} from 'react-native';
import { ImageOff } from 'lucide-react-native';
import { apiClient } from '../../lib/api-client';
import { downloadAuthenticatedImageCached } from '../../lib/fs-auth';
import { colors } from '../../theme/tokens';

export interface AuthenticatedImageProps {
  uri: string;
  headers?: Record<string, string>;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  fallbackIconSize?: number;
  onLoadStatusChange?: (status: 'loading' | 'loaded' | 'error') => void;
  onImageDimensions?: (size: { width: number; height: number }) => void;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function AuthenticatedImage({
  uri,
  headers,
  style,
  resizeMode = 'cover',
  fallbackIconSize = 20,
  onLoadStatusChange,
  onImageDimensions,
}: AuthenticatedImageProps) {
  const needsAuthFetch = Boolean(headers?.Authorization);
  const [resolvedUri, setResolvedUri] = useState<string | null>(
    needsAuthFetch ? null : uri,
  );
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  const mountedRef = useRef(true);
  const activeUriRef = useRef<string | null>(resolvedUri);
  const probedUriRef = useRef<string | null>(null);
  const activeProbeRef = useRef<HTMLImageElement | null>(null);
  const onImageDimensionsRef = useRef(onImageDimensions);
  onImageDimensionsRef.current = onImageDimensions;
  activeUriRef.current = resolvedUri;

  const clearActiveProbe = () => {
    if (activeProbeRef.current) {
      activeProbeRef.current.onload = null;
      activeProbeRef.current.onerror = null;
      activeProbeRef.current = null;
    }
  };

  const authHeader = headers?.Authorization ?? '';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearActiveProbe();
    };
  }, []);

  useEffect(() => {
    clearActiveProbe();
    probedUriRef.current = null;

    if (!needsAuthFetch) {
      setResolvedUri(uri);
      setStatus('loading');
      onLoadStatusChange?.('loading');
      return () => {
        clearActiveProbe();
      };
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;
    setResolvedUri(null);
    setStatus('loading');
    onLoadStatusChange?.('loading');

    if (Platform.OS === 'web') {
      const fetchBlob = async (tokenHeader: string) => {
        return fetch(uri, {
          headers: { Authorization: tokenHeader },
          credentials: 'omit',
        });
      };

      void (async () => {
        try {
          let res = await fetchBlob(authHeader);
          if (res.status === 401) {
            const refreshed = await apiClient.refreshAccessTokenSingleFlight();
            res = await fetchBlob(`Bearer ${refreshed}`);
          }
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const blob = await res.blob();
          if (cancelled) return;
          createdBlobUrl = URL.createObjectURL(blob);
          setResolvedUri(createdBlobUrl);
        } catch {
          if (cancelled) return;
          setStatus('error');
          onLoadStatusChange?.('error');
        }
      })();
    } else {
      // On Android RN 0.88 Fabric, ImageProps.cpp omits top-level `headers`, so
      // <Image source={{ uri, headers }} /> drops Authorization on Android.
      // Downloading via expo-file-system to local cache fixes Android Fabric AND
      // adds automatic 401 refresh + disk caching across iOS & Android.
      void downloadAuthenticatedImageCached(uri)
        .then((localUri) => {
          if (cancelled) return;
          setResolvedUri(localUri);
        })
        .catch(() => {
          if (cancelled) return;
          setStatus('error');
          onLoadStatusChange?.('error');
        });
    }

    return () => {
      cancelled = true;
      clearActiveProbe();
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [uri, authHeader, needsAuthFetch]);

  const handleLoad = (event: ImageLoadEvent) => {
    setStatus('loaded');
    onLoadStatusChange?.('loaded');

    if (!onImageDimensionsRef.current) {
      return;
    }

    const nativeSource = event.nativeEvent?.source;
    if (
      isPositiveFinite(nativeSource?.width) &&
      isPositiveFinite(nativeSource?.height)
    ) {
      onImageDimensionsRef.current({
        width: nativeSource.width,
        height: nativeSource.height,
      });
      return;
    }

    const webTarget = (
      event.nativeEvent as unknown as {
        target?: { naturalWidth?: number; naturalHeight?: number };
      }
    )?.target;
    if (
      isPositiveFinite(webTarget?.naturalWidth) &&
      isPositiveFinite(webTarget?.naturalHeight)
    ) {
      onImageDimensionsRef.current({
        width: webTarget.naturalWidth,
        height: webTarget.naturalHeight,
      });
      return;
    }

    if (
      Platform.OS === 'web' &&
      resolvedUri &&
      (resolvedUri.startsWith('blob:') ||
        resolvedUri.startsWith('http://') ||
        resolvedUri.startsWith('https://')) &&
      probedUriRef.current !== resolvedUri &&
      typeof window !== 'undefined' &&
      typeof window.Image === 'function'
    ) {
      clearActiveProbe();
      probedUriRef.current = resolvedUri;
      const probeUri = resolvedUri;
      const img = new window.Image();
      activeProbeRef.current = img;
      const cleanupProbe = () => {
        img.onload = null;
        img.onerror = null;
        if (activeProbeRef.current === img) {
          activeProbeRef.current = null;
        }
      };
      img.onload = () => {
        cleanupProbe();
        if (!mountedRef.current || activeUriRef.current !== probeUri) {
          return;
        }
        if (isPositiveFinite(img.naturalWidth) && isPositiveFinite(img.naturalHeight)) {
          onImageDimensionsRef.current?.({
            width: img.naturalWidth,
            height: img.naturalHeight,
          });
        }
      };
      img.onerror = () => {
        cleanupProbe();
      };
      img.src = probeUri;
    }
  };

  if (status === 'error') {
    return (
      <View style={[styles.fallback, style]}>
        <ImageOff size={fallbackIconSize} color={colors.inkMuted} strokeWidth={1.75} />
      </View>
    );
  }

  if (!resolvedUri) {
    return (
      <View style={[styles.fallback, style]}>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri: resolvedUri }}
      style={style}
      resizeMode={resizeMode}
      onLoad={handleLoad}
      onError={() => {
        setStatus('error');
        onLoadStatusChange?.('error');
      }}
    />
  );
}

const styles = StyleSheet.create({
  fallback: {
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
