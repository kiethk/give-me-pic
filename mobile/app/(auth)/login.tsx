import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  AlertTriangle,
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
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';

export default function LoginScreen() {
  const router = useRouter();
  const { login, apiWarning, authNotice, clearAuthNotice } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const handleLogin = async () => {
    setEmailError(null);
    setPasswordError(null);
    setServerError(null);
    clearAuthNotice();

    const trimmedEmail = email.trim();
    let hasFieldError = false;

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError('Enter a valid email address.');
      hasFieldError = true;
    }
    if (!password) {
      setPasswordError('Enter your password.');
      hasFieldError = true;
    }
    if (hasFieldError) return;

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthBackdropShell>
      <View style={styles.header}>
        <Text style={styles.heading}>Welcome back</Text>
        <Text style={styles.subheading}>Sign in to access your notes</Text>
      </View>

      {authNotice ? (
        <View style={styles.noticeBanner}>
          <CheckCircle2
            size={16}
            color={colors.success}
            strokeWidth={1.75}
            style={styles.bannerIcon}
          />
          <Text style={styles.noticeText}>{authNotice}</Text>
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
          label="Email"
          placeholder="name@email.com"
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
          label="Password"
          labelRightAccessory={
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.push('/(auth)/forgot-password')}
            >
              <Text style={styles.forgotText}>Forgot?</Text>
            </Pressable>
          }
          placeholder="Password"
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
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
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
          label={submitting ? 'Signing in...' : 'Sign in'}
          size="lg"
          fullWidth
          loading={submitting}
          onPress={handleLogin}
          style={styles.submitBtn}
        />

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>OR</Text>
          <View style={styles.dividerLine} />
        </View>

        <GoogleSignInButton
          disabled={submitting}
          onError={(msg) => setServerError(msg)}
        />
      </View>

      <View style={styles.footerRow}>
        <Text style={styles.footerLabel}>Don&apos;t have an account?</Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.push('/(auth)/register')}
        >
          <Text style={styles.footerLink}>Sign up</Text>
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
