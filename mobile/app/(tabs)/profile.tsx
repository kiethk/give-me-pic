import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ChevronRight,
  Crown,
  LogOut,
  Shield,
} from 'lucide-react-native';
import { AuthenticatedImage, Badge, ConfirmSheet } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { getAuthImageHeaders } from '../../src/lib/auth-headers';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';

function getInitials(displayName?: string | null, email?: string | null): string {
  const source = (displayName || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function ProfileTabScreen() {
  const { user, apiBaseUrl, accessToken, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [infoSheet, setInfoSheet] = useState<{ title: string; message: string } | null>(null);

  const isPro = user?.subscriptionTier?.toLowerCase() === 'pro';
  const avatarUri = user?.avatarUrl
    ? user.avatarUrl.startsWith('/') && apiBaseUrl
      ? `${apiBaseUrl}${user.avatarUrl}`
      : user.avatarUrl
    : null;
  const avatarHeaders = avatarUri
    ? getAuthImageHeaders(avatarUri, apiBaseUrl, accessToken)
    : undefined;

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      setConfirmSignOutOpen(false);
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.identityCard}>
        <View style={styles.avatar}>
          {avatarUri ? (
            <AuthenticatedImage
              uri={avatarUri}
              headers={avatarHeaders}
              style={styles.avatarImg}
              resizeMode="cover"
            />
          ) : (
            <Text style={styles.avatarText}>
              {getInitials(user?.displayName, user?.email)}
            </Text>
          )}
        </View>
        <View style={styles.identityCopy}>
          <View style={styles.nameRow}>
            <Text numberOfLines={1} style={styles.displayName}>
              {user?.displayName || 'Student'}
            </Text>
            <Badge label={isPro ? 'PRO' : 'Free'} variant={isPro ? 'pro' : 'neutral'} />
          </View>
          <Text numberOfLines={1} style={styles.email}>
            {user?.email || ''}
          </Text>
        </View>
      </View>

      <Text style={styles.sectionLabel}>Account & Plan</Text>
      <View style={styles.groupList}>
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            setInfoSheet({
              title: 'Profile & Password',
              message:
                'Profile avatar, display name, and password editing will be available in the next update.',
            })
          }
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <View style={styles.iconTile}>
            <Shield size={18} color={colors.primary} strokeWidth={1.75} />
          </View>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Profile & Password</Text>
            <Text numberOfLines={1} style={styles.rowSub}>
              Manage avatar, display name & security
            </Text>
          </View>
          <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            setInfoSheet({
              title: isPro ? 'Pro Subscription' : 'Upgrade to Pro',
              message: isPro
                ? 'Your Pro plan is active with unlimited captures and higher AI quotas. Billing management via PayOS VietQR arrives in the next update.'
                : 'PayOS VietQR billing (49,000đ / month) is coming in the next update.',
            })
          }
          style={({ pressed }) => [styles.row, styles.rowLast, pressed && styles.rowPressed]}
        >
          <View style={styles.iconTile}>
            <Crown size={18} color={colors.primary} strokeWidth={1.75} />
          </View>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>{isPro ? 'Pro Subscription' : 'Upgrade to Pro'}</Text>
            <Text numberOfLines={1} style={styles.rowSub}>
              {isPro ? 'Active Pro plan' : 'Unlimited captures & higher AI quotas'}
            </Text>
          </View>
          <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={signingOut}
        onPress={() => setConfirmSignOutOpen(true)}
        style={({ pressed }) => [
          styles.signOutBtn,
          pressed && styles.signOutBtnPressed,
          signingOut && styles.disabled,
        ]}
      >
        {signingOut ? (
          <ActivityIndicator size="small" color={colors.danger} />
        ) : (
          <LogOut size={17} color={colors.danger} strokeWidth={1.75} />
        )}
        <Text style={styles.signOutText}>Sign Out</Text>
      </Pressable>

      <ConfirmSheet
        visible={Boolean(infoSheet)}
        title={infoSheet?.title ?? ''}
        message={infoSheet?.message ?? ''}
        confirmLabel="Got it"
        onClose={() => setInfoSheet(null)}
      />

      <ConfirmSheet
        visible={confirmSignOutOpen}
        title="Sign out"
        message="Sign out of your account on this device?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        destructive
        loading={signingOut}
        onConfirm={handleConfirmSignOut}
        onClose={() => setConfirmSignOutOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    color: colors.primary,
  },
  identityCopy: {
    flex: 1,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  displayName: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
    color: colors.ink,
    flexShrink: 1,
  },
  email: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  sectionLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: colors.inkMuted,
    marginTop: spacing.xs,
    marginLeft: 2,
  },
  groupList: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 60,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowPressed: {
    backgroundColor: colors.surfaceHover,
  },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  rowSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkMuted,
  },
  signOutBtn: {
    marginTop: spacing.sm,
    minHeight: 50,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.dangerSoft,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  signOutBtnPressed: {
    backgroundColor: colors.dangerSoft,
  },
  signOutText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.danger,
  },
  disabled: {
    opacity: 0.5,
  },
});
