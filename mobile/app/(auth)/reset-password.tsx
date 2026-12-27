import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock } from 'lucide-react-native';
import { AuthBackdropShell } from '../../src/components/AuthBackdropShell';
import { Button, Input } from '../../src/components/ui';
import { useI18n } from '../../src/context/I18nContext';
import { resetPasswordRequest } from '../../src/lib/auth-api';
import { extractResetToken } from '../../src/lib/reset-token';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ token?: string }>();

  const [rawTokenInput, setRawTokenInput] = useState(
    typeof params.token === 'string' ? params.token : '',
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof params.token === 'string' && params.token) {
      setRawTokenInput((current) => current || params.token!);
    }
  }, [params.token]);

  const handleReset = async () => {
    setTokenError(null);
    setPasswordError(null);
    setConfirmError(null);
    setServerError(null);
    setSuccessMsg(null);

    const token = extractResetToken(rawTokenInput);
    let hasError = false;

    if (!token) {
      setTokenError(t('auth.resetTokenRequired'));
      hasError = true;
    }
    if (newPassword.length < 8) {
      setPasswordError(t('auth.passwordTooShort'));
      hasError = true;
    }
    if (newPassword !== confirmPassword) {
      setConfirmError(t('auth.passwordsMismatch'));
      hasError = true;
    }
    if (hasError) return;

    setSubmitting(true);
    try {
      const res = await resetPasswordRequest(token, newPassword);
      setSuccessMsg(res.message);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : t('auth.resetFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthBackdropShell>
      <View style={styles.header}>
        <Text style={styles.heading}>{t('auth.resetTitle')}</Text>
        <Text style={styles.subheading}>
          {t('auth.resetSubtitle')}
        </Text>
      </View>

      {serverError ? (
        <View style={styles.errorBanner}>
          <AlertCircle size={16} color={colors.danger} strokeWidth={1.75} style={styles.bannerIcon} />
          <Text style={styles.errorText}>{serverError}</Text>
        </View>
      ) : null}

      {successMsg ? (
        <View style={styles.successBanner}>
          <CheckCircle2 size={16} color={colors.success} strokeWidth={1.75} style={styles.bannerIcon} />
          <Text style={styles.successText}>{successMsg}</Text>
        </View>
      ) : null}

      <View style={styles.form}>
        <Input
          label={t('auth.resetTokenLabel')}
          placeholder={t('auth.resetTokenPlaceholder')}
          surfaceVariant="tinted"
          value={rawTokenInput}
          onChangeText={(value) => {
            setRawTokenInput(value);
            if (tokenError) setTokenError(null);
          }}
          error={tokenError}
          autoCapitalize="none"
          autoCorrect={false}
          helperText={t('auth.resetTokenHelper')}
          leftAccessory={<KeyRound size={16} color={colors.inkMuted} strokeWidth={1.75} />}
        />

        <Input
          label={t('auth.newPasswordLabel')}
          placeholder={t('auth.newPasswordPlaceholder')}
          helperText={t('auth.newPasswordHelper')}
          surfaceVariant="tinted"
          value={newPassword}
          onChangeText={(value) => {
            setNewPassword(value);
            if (passwordError) setPasswordError(null);
          }}
          error={passwordError}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          leftAccessory={<Lock size={16} color={colors.inkMuted} strokeWidth={1.75} />}
          rightAccessory={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              onPress={() => setShowPassword((prev) => !prev)}
              hitSlop={10}
            >
              {showPassword ? (
                <EyeOff size={17} color={colors.inkMuted} strokeWidth={1.75} />
              ) : (
                <Eye size={17} color={colors.inkMuted} strokeWidth={1.75} />
              )}
            </Pressable>
          }
        />

        <Input
          label={t('auth.confirmNewPasswordLabel')}
          placeholder={t('auth.confirmPasswordPlaceholder')}
          surfaceVariant="tinted"
          value={confirmPassword}
          onChangeText={(value) => {
            setConfirmPassword(value);
            if (confirmError) setConfirmError(null);
          }}
          error={confirmError}
          secureTextEntry={!showConfirmPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={handleReset}
          leftAccessory={<Lock size={16} color={colors.inkMuted} strokeWidth={1.75} />}
          rightAccessory={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                showConfirmPassword
                  ? t('auth.hideConfirmPassword')
                  : t('auth.showConfirmPassword')
              }
              onPress={() => setShowConfirmPassword((prev) => !prev)}
              hitSlop={10}
            >
              {showConfirmPassword ? (
                <EyeOff size={17} color={colors.inkMuted} strokeWidth={1.75} />
              ) : (
                <Eye size={17} color={colors.inkMuted} strokeWidth={1.75} />
              )}
            </Pressable>
          }
        />

        {successMsg ? (
          <Button
            label={t('auth.continueToSignIn')}
            size="lg"
            fullWidth
            onPress={() => router.replace('/(auth)/login')}
            style={styles.submitBtn}
          />
        ) : (
          <Button
            label={submitting ? t('auth.resetting') : t('auth.resetButton')}
            size="lg"
            fullWidth
            loading={submitting}
            onPress={handleReset}
            style={styles.submitBtn}
          />
        )}
      </View>

      <View style={styles.footerRow}>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.replace('/(auth)/login')}
        >
          <Text style={styles.footerLink}>{t('auth.backToSignIn')}</Text>
        </Pressable>
      </View>
    </AuthBackdropShell>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    gap: 4,
    marginBottom: 18,
  },
  heading: {
    fontFamily: fontFamilies.bold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    color: colors.ink,
  },
  subheading: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSecondary,
    textAlign: 'center',
  },
  bannerIcon: {
    marginTop: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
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
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  successText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.success,
  },
  form: {
    gap: 13,
  },
  submitBtn: {
    marginTop: 4,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  footerLink: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.primary,
  },
});
