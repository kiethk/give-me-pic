import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronRight,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  User as UserIcon,
} from 'lucide-react-native';
import {
  AuthenticatedImage,
  Badge,
  BottomSheet,
  Button,
  ConfirmSheet,
  Input,
} from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useBilling } from '../../src/context/BillingContext';
import { getAuthImageHeaders } from '../../src/lib/auth-headers';
import {
  setOrChangePasswordRequest,
  updateProfileRequest,
  uploadAvatarRequest,
} from '../../src/lib/billing-api';
import {
  calcUsagePercent,
  formatExpiryDate,
  formatPlanLabel,
  formatStorageBytes,
  getUsageTone,
  shouldForceReLoginAfterPasswordUpdate,
} from '../../src/lib/billing-helpers';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';
import {
  MAX_AVATAR_SIZE_BYTES,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_PASSWORD_LENGTH,
} from '../../src/types/api';

function getInitials(displayName?: string | null, email?: string | null): string {
  const source = (displayName || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

interface UsageMeterProps {
  label: string;
  used: number;
  limit: number;
  valueLabel: string;
}

function UsageMeter({ label, used, limit, valueLabel }: UsageMeterProps) {
  const percent = calcUsagePercent(used, limit);
  const rawPercent = limit > 0 ? (used / limit) * 100 : 0;
  const tone = getUsageTone(rawPercent);
  const fillColor =
    tone === 'danger'
      ? colors.danger
      : tone === 'warning'
        ? colors.warning
        : colors.primary;

  return (
    <View style={styles.meterBlock}>
      <View style={styles.meterHeader}>
        <Text style={styles.meterLabel}>{label}</Text>
        <Text
          style={[
            styles.meterValue,
            tone === 'danger' && styles.meterValueDanger,
            tone === 'warning' && styles.meterValueWarning,
          ]}
        >
          {valueLabel}
        </Text>
      </View>
      <View style={styles.meterTrack}>
        <View
          style={[
            styles.meterFill,
            {
              width: `${percent}%`,
              minWidth: used > 0 ? 6 : 0,
              backgroundColor: fillColor,
            },
          ]}
        />
      </View>
    </View>
  );
}

export default function ProfileTabScreen() {
  const {
    user,
    apiBaseUrl,
    accessToken,
    logout,
    refreshProfile,
    invalidateLocalSession,
  } = useAuth();
  const {
    summary,
    isLoading: billingLoading,
    refreshBilling,
    openUpgradeModal,
  } = useBilling();

  // Account info form state
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [isNameDirty, setIsNameDirty] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  // Security password sheet & form state
  const [passwordSheetOpen, setPasswordSheetOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const resetPasswordForm = useCallback(() => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordError(null);
  }, []);

  const handleOpenPasswordSheet = useCallback(() => {
    resetPasswordForm();
    setPasswordSuccess(null);
    setPasswordSheetOpen(true);
  }, [resetPasswordForm]);

  const handleClosePasswordSheet = useCallback(() => {
    setPasswordSheetOpen(false);
    resetPasswordForm();
  }, [resetPasswordForm]);

  // Sign out confirmation
  const [signingOut, setSigningOut] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshBilling();
    }, [refreshBilling]),
  );

  // Sync displayName input when user profile updates externally (when not actively dirty).
  useEffect(() => {
    if (!isNameDirty) {
      setDisplayName(user?.displayName ?? '');
    }
  }, [isNameDirty, user?.displayName]);

  const isPro = (summary?.tier ?? user?.subscriptionTier)?.toLowerCase() === 'pro';
  const planLabel = formatPlanLabel(
    summary ?? { tier: user?.subscriptionTier ?? 'free', activePlan: null },
  );
  const expiryLabel = formatExpiryDate(summary?.expiresAt);
  const avatarUri = user?.avatarUrl
    ? user.avatarUrl.startsWith('/') && apiBaseUrl
      ? `${apiBaseUrl}${user.avatarUrl}`
      : user.avatarUrl
    : null;
  const avatarHeaders = avatarUri
    ? getAuthImageHeaders(avatarUri, apiBaseUrl, accessToken)
    : undefined;

  const trimmedName = displayName.trim();
  const hasNameChanges = trimmedName !== (user?.displayName ?? '').trim();

  const handlePickAvatar = async () => {
    if (uploadingAvatar || !user) return;
    setProfileError(null);
    setProfileSuccess(null);

    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setProfileError('Photo library permission is required to upload an avatar.');
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const asset = result.assets[0];
      if (
        typeof asset.fileSize === 'number' &&
        asset.fileSize > MAX_AVATAR_SIZE_BYTES
      ) {
        setProfileError('Avatar image must be 5 MB or smaller.');
        return;
      }

      setUploadingAvatar(true);
      const fileName =
        asset.fileName ||
        asset.uri.split('/').pop() ||
        'avatar.jpg';

      await uploadAvatarRequest({
        uri: asset.uri,
        name: fileName,
        mimeType: asset.mimeType || 'image/jpeg',
        sizeBytes: asset.fileSize ?? null,
      });
      await refreshProfile();
      setProfileSuccess('Avatar updated.');
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Unable to upload avatar.',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!user || savingProfile) return;
    setProfileError(null);
    setProfileSuccess(null);

    if (!trimmedName) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
      setProfileError(`Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`);
      return;
    }

    setSavingProfile(true);
    try {
      // Always echo avatarUrl so saving displayName never clears the existing avatar.
      await updateProfileRequest({
        displayName: trimmedName,
        avatarUrl: user.avatarUrl ?? null,
      });
      await refreshProfile();
      setIsNameDirty(false);
      setProfileSuccess('Profile updated.');
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Unable to update profile.',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!user || savingPassword) return;
    setPasswordError(null);
    setPasswordSuccess(null);

    const hadExistingPassword = Boolean(user.hasPassword);

    if (hadExistingPassword && !currentPassword) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword.length > MAX_PASSWORD_LENGTH) {
      setPasswordError(`Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    if (hadExistingPassword && newPassword === currentPassword) {
      setPasswordError('New password must be different from your current password.');
      return;
    }

    setSavingPassword(true);
    try {
      await setOrChangePasswordRequest(
        hadExistingPassword
          ? { currentPassword, newPassword }
          : { newPassword },
      );

      if (shouldForceReLoginAfterPasswordUpdate(hadExistingPassword)) {
        handleClosePasswordSheet();
        await invalidateLocalSession('Password updated — please sign in again');
        return;
      }

      await refreshProfile();
      handleClosePasswordSheet();
      setPasswordSuccess(
        'Password set! You can now sign in with email and password.',
      );
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Unable to update password.',
      );
    } finally {
      setSavingPassword(false);
    }
  };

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
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <View style={styles.identityHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              disabled={uploadingAvatar}
              onPress={() => void handlePickAvatar()}
              style={({ pressed }) => [
                styles.avatarWrapper,
                pressed && styles.avatarPressed,
              ]}
            >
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
                {uploadingAvatar ? (
                  <View style={styles.avatarOverlay}>
                    <ActivityIndicator size="small" color={colors.surface} />
                  </View>
                ) : null}
              </View>
              <View style={styles.cameraBadge}>
                <Camera size={12} color={colors.surface} strokeWidth={2} />
              </View>
            </Pressable>

            <View style={styles.identityCopy}>
              <View style={styles.nameRow}>
                <Text numberOfLines={1} style={styles.displayName}>
                  {user?.displayName || 'Student'}
                </Text>
              </View>
              <Text numberOfLines={1} style={styles.email}>
                {user?.email || ''}
              </Text>
              <Text style={styles.avatarHint}>Tap avatar to upload photo (max 5 MB)</Text>
            </View>
          </View>

          {profileError ? (
            <View style={styles.errorBanner}>
              <AlertCircle size={15} color={colors.danger} strokeWidth={1.75} />
              <Text style={styles.errorText}>{profileError}</Text>
            </View>
          ) : null}

          {profileSuccess ? (
            <View style={styles.successBanner}>
              <CheckCircle2 size={15} color={colors.success} strokeWidth={1.75} />
              <Text style={styles.successText}>{profileSuccess}</Text>
            </View>
          ) : null}

          <View style={styles.formStack}>
            <Input
              label="Display name"
              value={displayName}
              onChangeText={(value) => {
                setDisplayName(value);
                setIsNameDirty(value !== (user?.displayName ?? ''));
                if (profileError) setProfileError(null);
                if (profileSuccess) setProfileSuccess(null);
              }}
              placeholder="Your name"
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              autoCapitalize="words"
              returnKeyType="done"
              onSubmitEditing={() => {
                if (hasNameChanges) void handleSaveProfile();
              }}
              leftAccessory={<UserIcon size={16} color={colors.inkMuted} strokeWidth={1.75} />}
            />

            <Input
              label="Email"
              value={user?.email ?? ''}
              editable={false}
              autoCapitalize="none"
            />

            <Button
              label={savingProfile ? 'Saving...' : 'Save changes'}
              fullWidth
              loading={savingProfile}
              disabled={!hasNameChanges || !trimmedName}
              onPress={() => void handleSaveProfile()}
            />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleGroup}>
              <View style={styles.iconTile}>
                <Crown size={18} color={colors.primary} strokeWidth={1.75} />
              </View>
              <View style={styles.sectionHeaderCopy}>
                <Text style={styles.cardTitle}>Billing & Usage</Text>
                <Text style={styles.cardSubtitle}>
                  {isPro
                    ? expiryLabel
                      ? `Valid until ${expiryLabel}`
                      : 'Active Pro subscription'
                    : 'Monthly quotas reset on the 1st of each month'}
                </Text>
              </View>
            </View>
            <Badge label={planLabel} variant={isPro ? 'pro' : 'neutral'} />
          </View>

          {billingLoading && !summary ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>Loading usage summary...</Text>
            </View>
          ) : summary ? (
            <View style={styles.metersList}>
              <UsageMeter
                label="Photos this month"
                used={summary.photosUsed}
                limit={summary.photosLimit}
                valueLabel={`${summary.photosUsed} / ${summary.photosLimit}`}
              />
              <UsageMeter
                label="Documents this month"
                used={summary.documentsUsed}
                limit={summary.documentsLimit}
                valueLabel={`${summary.documentsUsed} / ${summary.documentsLimit}`}
              />
              <UsageMeter
                label="AI questions this month"
                used={summary.questionsUsed}
                limit={summary.questionsLimit}
                valueLabel={`${summary.questionsUsed} / ${summary.questionsLimit}`}
              />
              <UsageMeter
                label="Study Studio this month"
                used={summary.studioGenerationsUsed}
                limit={summary.studioGenerationsLimit}
                valueLabel={`${summary.studioGenerationsUsed} / ${summary.studioGenerationsLimit}`}
              />
              <UsageMeter
                label="Storage"
                used={summary.storageUsedBytes}
                limit={summary.storageQuotaBytes}
                valueLabel={`${formatStorageBytes(summary.storageUsedBytes)} / ${formatStorageBytes(summary.storageQuotaBytes)}`}
              />
            </View>
          ) : (
            <View style={styles.unavailableBlock}>
              <Text style={styles.loadingText}>
                Usage details are temporarily unavailable. Tap Retry to try again.
              </Text>
              <Button
                label="Retry"
                variant="outline"
                size="sm"
                onPress={() => void refreshBilling()}
                style={styles.retryBillingBtn}
              />
            </View>
          )}

          <Button
            label={isPro ? 'Renew / Extend Pro' : 'Upgrade to Pro'}
            fullWidth
            icon={<Crown size={16} color={colors.surface} strokeWidth={1.75} />}
            onPress={() => openUpgradeModal()}
          />
        </View>

        {passwordSuccess ? (
          <View style={styles.successBanner}>
            <CheckCircle2 size={15} color={colors.success} strokeWidth={1.75} />
            <Text style={styles.successText}>{passwordSuccess}</Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={user?.hasPassword ? 'Change password' : 'Set password'}
          onPress={handleOpenPasswordSheet}
          style={({ pressed }) => [
            styles.settingsRow,
            pressed && styles.settingsRowPressed,
          ]}
        >
          <View style={styles.iconTile}>
            <KeyRound size={18} color={colors.primary} strokeWidth={1.75} />
          </View>
          <View style={styles.settingsRowCopy}>
            <Text style={styles.settingsRowTitle}>
              {user?.hasPassword ? 'Change password' : 'Set password'}
            </Text>
          </View>
          {!user?.hasPassword ? (
            <Badge label="Google Sign-In" variant="primary" />
          ) : null}
          <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.75} />
        </Pressable>

        <BottomSheet
          visible={passwordSheetOpen}
          onClose={handleClosePasswordSheet}
          title={user?.hasPassword ? 'Change password' : 'Set password'}
          scrollable
        >
          <View style={styles.formStack}>
            {passwordError ? (
              <View style={styles.errorBanner}>
                <AlertCircle size={15} color={colors.danger} strokeWidth={1.75} />
                <Text style={styles.errorText}>{passwordError}</Text>
              </View>
            ) : null}

            {user?.hasPassword ? (
              <Input
                label="Current password"
                value={currentPassword}
                onChangeText={(value) => {
                  setCurrentPassword(value);
                  if (passwordError) setPasswordError(null);
                }}
                placeholder="Enter current password"
                maxLength={MAX_PASSWORD_LENGTH}
                secureTextEntry={!showCurrentPassword}
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
                leftAccessory={<Lock size={16} color={colors.inkMuted} strokeWidth={1.75} />}
                rightAccessory={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      showCurrentPassword ? 'Hide current password' : 'Show current password'
                    }
                    onPress={() => setShowCurrentPassword((prev) => !prev)}
                    style={styles.eyeToggleBtn}
                  >
                    {showCurrentPassword ? (
                      <EyeOff size={17} color={colors.inkMuted} strokeWidth={1.75} />
                    ) : (
                      <Eye size={17} color={colors.inkMuted} strokeWidth={1.75} />
                    )}
                  </Pressable>
                }
              />
            ) : null}

            <Input
              label="New password"
              value={newPassword}
              onChangeText={(value) => {
                setNewPassword(value);
                if (passwordError) setPasswordError(null);
              }}
              placeholder="At least 8 characters"
              maxLength={MAX_PASSWORD_LENGTH}
              secureTextEntry={!showNewPassword}
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              leftAccessory={<Lock size={16} color={colors.inkMuted} strokeWidth={1.75} />}
              rightAccessory={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showNewPassword ? 'Hide new password' : 'Show new password'
                  }
                  onPress={() => setShowNewPassword((prev) => !prev)}
                  style={styles.eyeToggleBtn}
                >
                  {showNewPassword ? (
                    <EyeOff size={17} color={colors.inkMuted} strokeWidth={1.75} />
                  ) : (
                    <Eye size={17} color={colors.inkMuted} strokeWidth={1.75} />
                  )}
                </Pressable>
              }
            />

            <Input
              label="Confirm new password"
              value={confirmPassword}
              onChangeText={(value) => {
                setConfirmPassword(value);
                if (passwordError) setPasswordError(null);
              }}
              placeholder="Re-enter new password"
              maxLength={MAX_PASSWORD_LENGTH}
              secureTextEntry={!showConfirmPassword}
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={() => void handleUpdatePassword()}
              leftAccessory={<Lock size={16} color={colors.inkMuted} strokeWidth={1.75} />}
              rightAccessory={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showConfirmPassword ? 'Hide confirmed password' : 'Show confirmed password'
                  }
                  onPress={() => setShowConfirmPassword((prev) => !prev)}
                  style={styles.eyeToggleBtn}
                >
                  {showConfirmPassword ? (
                    <EyeOff size={17} color={colors.inkMuted} strokeWidth={1.75} />
                  ) : (
                    <Eye size={17} color={colors.inkMuted} strokeWidth={1.75} />
                  )}
                </Pressable>
              }
            />

            <Button
              label={
                savingPassword
                  ? 'Updating...'
                  : user?.hasPassword
                    ? 'Update password'
                    : 'Set password'
              }
              variant="primary"
              fullWidth
              loading={savingPassword}
              onPress={() => void handleUpdatePassword()}
            />
          </View>
        </BottomSheet>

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
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 14,
  },
  identityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarWrapper: {
    width: 64,
    height: 64,
    position: 'relative',
  },
  avatarPressed: {
    opacity: 0.85,
  },
  avatar: {
    width: 64,
    height: 64,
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
    fontSize: 20,
    color: colors.primary,
  },
  avatarOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(17, 28, 45, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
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
  avatarHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
    color: colors.inkMuted,
    marginTop: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitleGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  sectionHeaderCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  cardSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkMuted,
  },
  formStack: {
    gap: 12,
  },
  metersList: {
    gap: 12,
  },
  meterBlock: {
    gap: 6,
  },
  meterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  meterLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.ink,
    flexShrink: 1,
  },
  meterValue: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
  meterValueWarning: {
    color: colors.warning,
  },
  meterValueDanger: {
    color: colors.danger,
  },
  meterTrack: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceSubtle,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  loadingBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  loadingText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkMuted,
  },
  unavailableBlock: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  retryBillingBtn: {
    alignSelf: 'flex-start',
  },
  eyeToggleBtn: {
    width: 44,
    height: 44,
    marginRight: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.dangerInk,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  successText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.success,
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  settingsRowPressed: {
    backgroundColor: colors.surfaceHover,
  },
  settingsRowCopy: {
    flex: 1,
    minWidth: 0,
  },
  settingsRowTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  signOutBtn: {
    marginTop: spacing.xs,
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
