import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../../context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../../theme/tokens';
import { getAuthImageHeaders } from '../../lib/auth-headers';
import { getRuntimeApiBaseUrl } from '../../lib/runtime-env';
import type { UserProfile } from '../../types/api';
import { AuthenticatedImage } from './AuthenticatedImage';

export interface HeaderBarProps {
  title: string;
  user: UserProfile | null;
  accessToken: string | null;
  onPressAccount: () => void;
  hideAccountAvatar?: boolean;
  leftAccessory?: React.ReactNode;
  rightAccessory?: React.ReactNode;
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
  hideAccountAvatar = false,
  leftAccessory,
  rightAccessory,
}: HeaderBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const apiBaseUrl = getRuntimeApiBaseUrl();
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
        </View>
        <View style={styles.rightRow}>
          {rightAccessory}
          {!hideAccountAvatar ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('nav.openProfile')}
              hitSlop={6}
              onPress={onPressAccount}
              style={({ pressed }) => [
                styles.avatarBtn,
                pressed && styles.avatarBtnPressed,
              ]}
            >
              {avatarUri ? (
                <AuthenticatedImage
                  uri={avatarUri}
                  headers={imageHeaders}
                  style={styles.avatarImg}
                  resizeMode="cover"
                />
              ) : (
                <Text style={styles.avatarInitials}>
                  {getInitials(user?.displayName, user?.email)}
                </Text>
              )}
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  inner: {
    height: 54,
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
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.35,
    color: colors.ink,
    flexShrink: 1,
  },
  avatarBtn: {
    width: 38,
    height: 38,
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
    opacity: 0.85,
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
