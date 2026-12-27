import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react-native';
import { AuthBackdropShell } from '../../src/components/AuthBackdropShell';
import { Button, Input } from '../../src/components/ui';
import { useI18n } from '../../src/context/I18nContext';
import { forgotPasswordRequest } from '../../src/lib/auth-api';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { t } = useI18n();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    setEmailError(null);
    setServerError(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError(t('auth.invalidEmail'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await forgotPasswordRequest(trimmedEmail);
      setSuccessMsg(res.message);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : t('auth.forgotFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthBackdropShell>
      <View style={styles.header}>
        <Text style={styles.heading}>{t('auth.forgotTitle')}</Text>
        <Text style={styles.subheading}>
          {t('auth.forgotSubtitle')}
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
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
          leftAccessory={<Mail size={16} color={colors.inkMuted} strokeWidth={1.75} />}
        />

        <Button
          label={submitting ? t('auth.sendingResetLink') : t('auth.sendResetLink')}
          size="lg"
          fullWidth
          loading={submitting}
          onPress={handleSubmit}
          style={styles.submitBtn}
        />

        <Button
          label={t('auth.haveResetToken')}
          variant="secondary"
          size="lg"
          fullWidth
          onPress={() => router.push('/(auth)/reset-password')}
        />
      </View>

      <View style={styles.footerRow}>
        <Text style={styles.footerLabel}>{t('auth.rememberedPassword')}</Text>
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
    gap: 14,
  },
  submitBtn: {
    marginTop: 4,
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
