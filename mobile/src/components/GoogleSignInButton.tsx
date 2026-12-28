import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { ConsentRequiredError } from '../lib/api-client';
import { colors, fontFamilies, radii } from '../theme/tokens';

interface GoogleGsiWindow extends Window {
  google?: {
    accounts?: {
      id?: {
        initialize: (config: {
          client_id: string;
          callback: (response: { credential?: string }) => void;
          auto_select?: boolean;
          cancel_on_tap_outside?: boolean;
        }) => void;
        renderButton: (
          parent: HTMLElement,
          options: {
            theme?: 'outline' | 'filled_blue' | 'filled_black';
            size?: 'large' | 'medium' | 'small';
            text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
            shape?: 'rectangular' | 'pill' | 'circle' | 'square';
            logo_alignment?: 'left' | 'center';
            width?: number;
          },
        ) => void;
      };
    };
  };
}

export interface GoogleSignInButtonProps {
  onError?: (message: string) => void;
  termsAccepted?: boolean;
  requireConsentBeforeClick?: boolean;
  onConsentBlocked?: () => void;
  onConsentRequired?: (idToken: string) => void;
  onCredential?: (idToken: string) => void;
  disabled?: boolean;
}

let gsiInitializedClientId: string | null = null;
let latestGsiCredentialCallback: ((response: { credential?: string }) => void) | null = null;

function GoogleLogoSvg() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <Path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <Path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <Path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </Svg>
  );
}

export function GoogleSignInButton({
  onError,
  termsAccepted,
  requireConsentBeforeClick = false,
  onConsentBlocked,
  onConsentRequired,
  onCredential,
  disabled = false,
}: GoogleSignInButtonProps) {
  const { loginWithGoogle } = useAuth();
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const webOverlayRef = useRef<React.ComponentRef<typeof View> | null>(null);

  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? '';

  const tRef = useRef(t);
  tRef.current = t;

  const handleCredential = useCallback(
    async (response: { credential?: string }) => {
      if (!response.credential) {
        onError?.(tRef.current('auth.googleNoToken'));
        return;
      }
      if (onCredential) {
        onCredential(response.credential);
        return;
      }
      setLoading(true);
      try {
        await loginWithGoogle(response.credential, termsAccepted);
      } catch (err) {
        if (err instanceof ConsentRequiredError && onConsentRequired) {
          onConsentRequired(response.credential);
          return;
        }
        onError?.(err instanceof Error ? err.message : tRef.current('auth.googleFailed'));
      } finally {
        setLoading(false);
      }
    },
    [loginWithGoogle, onConsentRequired, onCredential, onError, termsAccepted],
  );

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    latestGsiCredentialCallback = (response) => {
      void handleCredential(response);
    };
  }, [handleCredential]);

  // On Expo Web, load Google Identity Services when EXPO_PUBLIC_GOOGLE_CLIENT_ID is configured.
  useEffect(() => {
    if (Platform.OS !== 'web' || !webClientId || typeof document === 'undefined') {
      return;
    }

    const win = window as GoogleGsiWindow;
    if (win.google?.accounts?.id) {
      setGsiReady(true);
      return;
    }

    const existing = document.getElementById('google-gsi-client');
    if (existing) {
      const onLoad = () => setGsiReady(true);
      existing.addEventListener('load', onLoad);
      return () => existing.removeEventListener('load', onLoad);
    }

    const script = document.createElement('script');
    script.id = 'google-gsi-client';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => setGsiReady(true);
    script.onerror = () => onErrorRef.current?.(tRef.current('auth.googleLoadFailed'));
    document.head.appendChild(script);
  }, [webClientId]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !webClientId || !gsiReady || !webOverlayRef.current) {
      return;
    }

    const win = window as GoogleGsiWindow;
    const container = webOverlayRef.current as unknown as HTMLElement;
    if (!win.google?.accounts?.id || !container) return;

    try {
      if (gsiInitializedClientId !== webClientId) {
        win.google.accounts.id.initialize({
          client_id: webClientId,
          callback: (response) => latestGsiCredentialCallback?.(response),
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        gsiInitializedClientId = webClientId;
      }
      container.innerHTML = '';
      const width = Math.min(Math.max(container.offsetWidth || 320, 220), 400);
      win.google.accounts.id.renderButton(container, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width,
      });
    } catch {
      // Fallback button press will inform the user cleanly.
    }
  }, [webClientId, gsiReady]);

  const blockedByConsent = requireConsentBeforeClick && !termsAccepted;

  const handleFallbackPress = () => {
    if (blockedByConsent) {
      onConsentBlocked?.();
      return;
    }
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onError?.(t('auth.googleNativeBuildRequired'));
      return;
    }

    if (!webClientId) {
      onError?.(t('auth.googleWebClientIdMissing'));
      return;
    }

    onError?.(t('auth.googleInitializing'));
  };

  const hasLiveWebOverlay =
    Platform.OS === 'web' &&
    Boolean(webClientId) &&
    gsiReady &&
    !loading &&
    !blockedByConsent;

  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('auth.googleButton')}
        disabled={disabled || loading}
        android_ripple={{ color: 'rgba(17, 28, 45, 0.06)' }}
        onPress={handleFallbackPress}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.buttonPressed,
          (disabled || loading) && styles.disabled,
        ]}
      >
        {loading ? (
          <>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.label}>{t('auth.googleLoading')}</Text>
          </>
        ) : (
          <>
            <GoogleLogoSvg />
            <Text style={styles.label}>{t('auth.googleButton')}</Text>
          </>
        )}
      </Pressable>

      {hasLiveWebOverlay ? (
        <View
          ref={webOverlayRef}
          style={styles.webOverlay}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    width: '100%',
  },
  button: {
    minHeight: 48,
    width: '100%',
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  buttonPressed: {
    backgroundColor: colors.surfaceHover,
  },
  label: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  disabled: {
    opacity: 0.55,
  },
  webOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.001,
    overflow: 'hidden',
    borderRadius: radii.control,
  },
});
