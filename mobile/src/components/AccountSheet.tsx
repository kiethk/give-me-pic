import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, Crown, LogOut, UploadCloud, User } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import { Badge, BottomSheet, Button } from './ui';

export interface AccountSheetProps {
  visible: boolean;
  onClose: () => void;
  onOpenUploadQueue?: () => void;
}

export function AccountSheet({ visible, onClose, onOpenUploadQueue }: AccountSheetProps) {
  const { user, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [phaseNotice, setPhaseNotice] = useState<string | null>(null);

  const isPro = user?.subscriptionTier?.toLowerCase() === 'pro';

  const handleClose = () => {
    setPhaseNotice(null);
    onClose();
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      handleClose();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={handleClose} title="Account">
      <View style={styles.container}>
        <View style={styles.identityCard}>
          <View style={styles.identityText}>
            <Text numberOfLines={1} style={styles.displayName}>
              {user?.displayName || 'Student'}
            </Text>
            <Text numberOfLines={1} style={styles.email}>
              {user?.email || ''}
            </Text>
          </View>
          <Badge label={isPro ? 'PRO' : 'Free'} variant={isPro ? 'pro' : 'neutral'} />
        </View>

        {phaseNotice ? (
          <View style={styles.noticeBanner}>
            <Text style={styles.noticeText}>{phaseNotice}</Text>
          </View>
        ) : null}

        <View style={styles.menuList}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (onOpenUploadQueue) {
                handleClose();
                onOpenUploadQueue();
              } else {
                setPhaseNotice('Upload Queue screen connects in Task 6.');
              }
            }}
            style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}
          >
            <View style={styles.menuIconTile}>
              <UploadCloud size={18} color={colors.primary} strokeWidth={1.75} />
            </View>
            <View style={styles.menuCopy}>
              <Text style={styles.menuTitle}>Upload Queue</Text>
              <Text style={styles.menuSubtitle}>Manage pending captures & documents</Text>
            </View>
            <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setPhaseNotice('Profile editing & password settings arrive in Phase D3.')
            }
            style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}
          >
            <View style={styles.menuIconTile}>
              <User size={18} color={colors.primary} strokeWidth={1.75} />
            </View>
            <View style={styles.menuCopy}>
              <Text style={styles.menuTitle}>Profile & Security</Text>
              <Text style={styles.menuSubtitle}>Avatar, display name & password (D3)</Text>
            </View>
            <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setPhaseNotice('PayOS VietQR Pro billing arrives in Phase D3.')
            }
            style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}
          >
            <View style={styles.menuIconTile}>
              <Crown size={18} color={colors.primary} strokeWidth={1.75} />
            </View>
            <View style={styles.menuCopy}>
              <Text style={styles.menuTitle}>{isPro ? 'Pro Subscription' : 'Upgrade to Pro'}</Text>
              <Text style={styles.menuSubtitle}>
                {isPro ? 'Active Pro plan' : '49,000đ / month via VietQR (D3)'}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
          </Pressable>
        </View>

        <Button
          label="Sign Out"
          variant="outline"
          fullWidth
          loading={signingOut}
          onPress={handleSignOut}
          icon={<LogOut size={16} color={colors.danger} strokeWidth={1.75} />}
          style={styles.signOutBtn}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  displayName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  email: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  noticeBanner: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primary,
  },
  menuList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  menuRowPressed: {
    backgroundColor: colors.surfaceHover,
  },
  menuIconTile: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuCopy: {
    flex: 1,
    gap: 2,
  },
  menuTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  menuSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  signOutBtn: {
    marginTop: spacing.xs,
    borderColor: colors.dangerSoft,
  },
});
