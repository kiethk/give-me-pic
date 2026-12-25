import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontFamilies, radii, spacing } from '../../theme/tokens';
import { getAuthImageHeaders } from '../../lib/auth-headers';
import { getRuntimeApiBaseUrl } from '../../lib/runtime-env';
import type { UserProfile } from '../../types/api';
import { Badge } from './Badge';

export interface HeaderBarProps {
  title: string;
  user: UserProfile | null;
  accessToken: string | null;
  onPressAccount: () => void;
  leftAccessory?: React.ReactNode;
}

function getInitials(displayName?: string | null, email?: string | null): string {
  const source = (displayName || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function HeaderBar({
  title,
  user,
  accessToken,
  onPressAccount,
  leftAccessory,
}: HeaderBarProps) {
  const insets = useSafeAreaInsets();
  const apiBaseUrl = getRuntimeApiBaseUrl();
  const isPro = user?.subscriptionTier?.toLowerCase() === 'pro';
  const avatarUri = user?.avatarUrl
    ? user.avatarUrl.startsWith('/') && apiBaseUrl
      ? `${apiBaseUrl}${user.avatarUrl}`
      : user.avatarUrl
    : null;
  const imageHeaders = avatarUri
    ? getAuthImageHeaders(avatarUri, apiBaseUrl, accessToken)
    : undefined;

  return (
    <View style={[styles.wrapper, { paddingTop: Math.max(insets.top, spacing.sm) }]}>
      <View style={styles.inner}>
        <View style={styles.leftRow}>
          {leftAccessory}
          <Text numberOfLines={1} style={styles.title}>
            {title}
          </Text>
          {isPro ? <Badge label="PRO" variant="pro" /> : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open account menu"
          onPress={onPressAccount}
          style={({ pressed }) => [
            styles.avatarBtn,
            pressed && styles.avatarBtnPressed,
          ]}
        >
          {avatarUri ? (
            <Image
              source={imageHeaders ? { uri: avatarUri, headers: imageHeaders } : { uri: avatarUri }}
              style={styles.avatarImg}
            />
          ) : (
            <Text style={styles.avatarInitials}>
              {getInitials(user?.displayName, user?.email)}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  inner: {
    height: 52,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.25,
    color: colors.ink,
    flexShrink: 1,
  },
  avatarBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarBtnPressed: {
    borderColor: colors.primary,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.primary,
  },
});
