import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
} from 'lucide-react-native';
import { AuthBackdropShell } from '../../src/components/AuthBackdropShell';
import { GoogleSignInButton } from '../../src/components/GoogleSignInButton';
import { Button, Input } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useI18n } from '../../src/context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';

export default function LoginScreen() {
  const router = useRouter();
  const { login, loginWithGoogle, apiWarning, authNotice, clearAuthNotice } = useAuth();
  const { t } = useI18n();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pendingGoogleToken, setPendingGoogleToken] = useState<string | null>(null);
  const [googleConsentChecked, setGoogleConsentChecked] = useState(false);
  const [confirmingGoogle, setConfirmingGoogle] = useState(false);

  const handleConfirmGoogleConsent = async () => {
    if (!pendingGoogleToken) return;
    if (!googleConsentChecked) {
      setServerError(t('auth.consentRequired'));
      return;
    }
    setConfirmingGoogle(true);
    setServerError(null);
    try {
      await loginWithGoogle(pendingGoogleToken, true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : t('auth.googleFailed'));
    } finally {
      setConfirmingGoogle(false);
    }
  };

  const handleLogin = async () => {
    setEmailError(null);
    setPasswordError(null);
    setServerError(null);
    clearAuthNotice();

    const trimmedEmail = email.trim();
    let hasFieldError = false;

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError(t('auth.invalidEmail'));
      hasFieldError = true;
    }
    if (!password) {
      setPasswordError(t('auth.passwordRequired'));
      hasFieldError = true;
    }
    if (hasFieldError) return;

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : t('auth.signInFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthBackdropShell>
      <View style={styles.header}>
        <Text style={styles.heading}>{t('auth.signInTitle')}</Text>
        <Text style={styles.subheading}>{t('auth.signInSubtitle')}</Text>
      </View>

      {authNotice ? (
        <View style={styles.noticeBanner}>
          <CheckCircle2
            size={16}
            color={colors.success}
            strokeWidth={1.75}
            style={styles.bannerIcon}
          />
          <Text style={styles.noticeText}>{t(authNotice)}</Text>
        </View>
      ) : null}

      {apiWarning ? (
        <View style={styles.warningBanner}>
          <AlertTriangle size={16} color={colors.warning} strokeWidth={1.75} style={styles.bannerIcon} />
          <Text style={styles.warningText}>{apiWarning}</Text>
        </View>
      ) : null}

      {serverError ? (
        <View style={styles.errorBanner}>
          <AlertCircle size={16} color={colors.danger} strokeWidth={1.75} style={styles.bannerIcon} />
          <Text style={styles.errorText}>{serverError}</Text>
        </View>
      ) : null}

      <View style={styles.form}>
        <Input
          label={t('auth.emailLabel')}
          placeholder={t('auth.emailPlaceholder')}
          surfaceVariant="tinted"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (emailError) setEmailError(null);
          }}
          error={emailError}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          leftAccessory={<Mail size={16} color={colors.inkMuted} strokeWidth={1.75} />}
        />

        <Input
          label={t('auth.passwordLabel')}
          labelRightAccessory={
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.push('/(auth)/forgot-password')}
            >
              <Text style={styles.forgotText}>{t('auth.forgotShort')}</Text>
            </Pressable>
          }
          placeholder={t('auth.passwordPlaceholder')}
          surfaceVariant="tinted"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            if (passwordError) setPasswordError(null);
          }}
          error={passwordError}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={handleLogin}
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

        <Button
          label={submitting ? t('auth.signingIn') : t('auth.signInButton')}
          size="lg"
          fullWidth
          loading={submitting}
          onPress={handleLogin}
          style={styles.submitBtn}
        />

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>{t('common.or').toUpperCase()}</Text>
          <View style={styles.dividerLine} />
        </View>

        {pendingGoogleToken ? (
          <View style={styles.consentCard}>
            <Text style={styles.consentCardTitle}>{t('auth.googleConsentHeading')}</Text>
            <View style={styles.consentRow}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: googleConsentChecked }}
                hitSlop={8}
                onPress={() => {
                  setGoogleConsentChecked((prev) => {
                    const next = !prev;
                    if (next && serverError === t('auth.consentRequired')) {
                      setServerError(null);
                    }
                    return next;
                  });
                }}
                style={[styles.checkbox, googleConsentChecked && styles.checkboxChecked]}
              >
                {googleConsentChecked ? (
                  <Check size={13} color={colors.surface} strokeWidth={2.5} />
                ) : null}
              </Pressable>
              <Text style={styles.consentText}>
                {t('auth.consentPrefix')}{' '}
                <Text
                  onPress={() => router.push('/legal?doc=terms')}
                  style={styles.consentLink}
                >
                  {t('legal.termsTitle')}
                </Text>{' '}
                {t('auth.consentAnd')}{' '}
                <Text
                  onPress={() => router.push('/legal?doc=privacy')}
                  style={styles.consentLink}
                >
                  {t('legal.privacyTitle')}
                </Text>
                {t('auth.consentSuffix')}
              </Text>
            </View>
            <View style={styles.consentActions}>
              <Button
                label={t('common.cancel')}
                variant="outline"
                size="sm"
                disabled={confirmingGoogle}
                onPress={() => {
                  setPendingGoogleToken(null);
                  setGoogleConsentChecked(false);
                }}
                style={styles.consentCancelBtn}
              />
              <Button
                label={t('auth.googleConsentAcceptButton')}
                size="sm"
                loading={confirmingGoogle}
                onPress={() => void handleConfirmGoogleConsent()}
                style={styles.consentAcceptBtn}
              />
            </View>
          </View>
        ) : (
          <GoogleSignInButton
            disabled={submitting}
            onConsentRequired={(idToken) => {
              setPendingGoogleToken(idToken);
              setGoogleConsentChecked(false);
              setServerError(null);
            }}
            onError={(msg) => setServerError(msg)}
          />
        )}
      </View>

      <View style={styles.footerRow}>
        <Text style={styles.footerLabel}>{t('auth.noAccount')}</Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.push('/(auth)/register')}
        >
          <Text style={styles.footerLink}>{t('auth.signUpLink')}</Text>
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
  },
  consentCard: {
    gap: 12,
    padding: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  consentCardTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  checkbox: {
    width: 20,
    height: 20,
    marginTop: 1,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  consentText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.inkSecondary,
  },
  consentLink: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  consentActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  consentCancelBtn: {
    flex: 0.9,
  },
  consentAcceptBtn: {
    flex: 1.6,
  },
  bannerIcon: {
    marginTop: 1,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: radii.md,
    padding: 10,
    marginBottom: 14,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: radii.md,
    padding: 10,
    marginBottom: 14,
  },
  noticeText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.success,
  },
  warningText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.warning,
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
  form: {
    gap: 14,
  },
  forgotText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.primary,
  },
  submitBtn: {
    marginTop: 4,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 2,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  dividerText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: colors.inkMuted,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  footerLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    color: colors.inkSecondary,
  },
  footerLink: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.primary,
  },
});
