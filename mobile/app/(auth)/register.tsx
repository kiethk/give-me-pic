import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertCircle, Check, Eye, EyeOff, Lock, Mail, User } from 'lucide-react-native';
import { AuthBackdropShell } from '../../src/components/AuthBackdropShell';
import { GoogleSignInButton } from '../../src/components/GoogleSignInButton';
import { Button, Input } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useI18n } from '../../src/context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';

export default function RegisterScreen() {
  const router = useRouter();
  const { register } = useAuth();
  const { t } = useI18n();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const handleRegister = async () => {
    setNameError(null);
    setEmailError(null);
    setPasswordError(null);
    setConfirmError(null);
    setServerError(null);

    const trimmedName = displayName.trim();
    const trimmedEmail = email.trim();
    let hasError = false;

    if (!trimmedName) {
      setNameError(t('auth.displayNameRequired'));
      hasError = true;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError(t('auth.invalidEmail'));
      hasError = true;
    }
    if (password.length < 8) {
      setPasswordError(t('auth.passwordTooShort'));
      hasError = true;
    }
    if (password !== confirmPassword) {
      setConfirmError(t('auth.passwordsMismatch'));
      hasError = true;
    }
    if (!termsAccepted) {
      setServerError(t('auth.consentRequired'));
      hasError = true;
    }
    if (hasError) return;

    setSubmitting(true);
    try {
      await register(trimmedEmail, password, trimmedName, true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : t('auth.registerFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthBackdropShell>
      <View style={styles.header}>
        <Text style={styles.heading}>{t('auth.registerTitle')}</Text>
        <Text style={styles.subheading}>{t('auth.registerSubtitle')}</Text>
      </View>

      {serverError ? (
        <View style={styles.errorBanner}>
          <AlertCircle size={16} color={colors.danger} strokeWidth={1.75} style={styles.bannerIcon} />
          <Text style={styles.errorText}>{serverError}</Text>
        </View>
      ) : null}

      <View style={styles.form}>
        <Input
          label={t('auth.displayNameLabel')}
          placeholder={t('auth.displayNamePlaceholder')}
          surfaceVariant="tinted"
          value={displayName}
          onChangeText={(value) => {
            setDisplayName(value);
            if (nameError) setNameError(null);
          }}
          error={nameError}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          leftAccessory={<User size={16} color={colors.inkMuted} strokeWidth={1.75} />}
        />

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
          leftAccessory={<Mail size={16} color={colors.inkMuted} strokeWidth={1.75} />}
        />

        <Input
          label={t('auth.passwordLabel')}
          placeholder={t('auth.passwordPlaceholder')}
          helperText={t('auth.newPasswordHelper')}
          surfaceVariant="tinted"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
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
          label={t('auth.confirmPasswordLabel')}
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
          onSubmitEditing={handleRegister}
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

        <View style={styles.consentRow}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: termsAccepted }}
            accessibilityLabel={`${t('legal.termsTitle')} ${t('legal.privacyTitle')}`}
            hitSlop={8}
            onPress={() => {
              setTermsAccepted((prev) => {
                const next = !prev;
                if (next && serverError === t('auth.consentRequired')) {
                  setServerError(null);
                }
                return next;
              });
            }}
            style={[styles.checkbox, termsAccepted && styles.checkboxChecked]}
          >
            {termsAccepted ? <Check size={13} color={colors.surface} strokeWidth={2.5} /> : null}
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

        <Button
          label={submitting ? t('auth.registering') : t('auth.registerButton')}
          size="lg"
          fullWidth
          loading={submitting}
          onPress={handleRegister}
          style={styles.submitBtn}
        />

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>{t('common.or').toUpperCase()}</Text>
          <View style={styles.dividerLine} />
        </View>

        <GoogleSignInButton
          disabled={submitting}
          termsAccepted={termsAccepted}
          requireConsentBeforeClick
          onConsentBlocked={() => setServerError(t('auth.consentRequired'))}
          onError={(msg) => setServerError(msg)}
        />
      </View>

      <View style={styles.footerRow}>
        <Text style={styles.footerLabel}>{t('auth.hasAccount')}</Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.back()}
        >
          <Text style={styles.footerLink}>{t('auth.signInLink')}</Text>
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
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 2,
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
  form: {
    gap: 13,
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
