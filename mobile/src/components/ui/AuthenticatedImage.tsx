import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  View,
  type ImageResizeMode,
  type ImageStyle,
  type StyleProp,
} from 'react-native';
import { ImageOff } from 'lucide-react-native';
import { colors } from '../../theme/tokens';

export interface AuthenticatedImageProps {
  uri: string;
  headers?: Record<string, string>;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  fallbackIconSize?: number;
  onLoadStatusChange?: (status: 'loading' | 'loaded' | 'error') => void;
}

export function AuthenticatedImage({
  uri,
  headers,
  style,
  resizeMode = 'cover',
  fallbackIconSize = 20,
  onLoadStatusChange,
}: AuthenticatedImageProps) {
  const needsWebBlobFetch = Platform.OS === 'web' && Boolean(headers?.Authorization);
  const [resolvedUri, setResolvedUri] = useState<string | null>(
    needsWebBlobFetch ? null : uri,
  );
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(
    needsWebBlobFetch ? 'loading' : 'loading',
  );

  const authHeader = headers?.Authorization ?? '';

  useEffect(() => {
    if (!needsWebBlobFetch) {
      setResolvedUri(uri);
      setStatus('loading');
      onLoadStatusChange?.('loading');
      return;
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;
    setResolvedUri(null);
    setStatus('loading');
    onLoadStatusChange?.('loading');

    fetch(uri, {
      headers: { Authorization: authHeader },
      credentials: 'omit',
    })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        createdBlobUrl = URL.createObjectURL(blob);
        setResolvedUri(createdBlobUrl);
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('error');
        onLoadStatusChange?.('error');
      });

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [uri, authHeader, needsWebBlobFetch]);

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
      source={
        !needsWebBlobFetch && headers
          ? { uri: resolvedUri, headers }
          : { uri: resolvedUri }
      }
      style={style}
      resizeMode={resizeMode}
      onLoad={() => {
        setStatus('loaded');
        onLoadStatusChange?.('loaded');
      }}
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
