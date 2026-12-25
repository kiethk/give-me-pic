import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react-native';
import { Button, Card, Input } from '../../src/components/ui';
import { resetPasswordRequest } from '../../src/lib/auth-api';
import { extractResetToken } from '../../src/lib/reset-token';
import { colors, fontFamilies, radii, spacing } from '../../src/theme/tokens';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ token?: string }>();

  const [rawTokenInput, setRawTokenInput] = useState(
    typeof params.token === 'string' ? params.token : '',
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof params.token === 'string' && params.token) {
      setRawTokenInput((current) => current || params.token!);
    }
  }, [params.token]);

  const handleReset = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const token = extractResetToken(rawTokenInput);
    if (!token) {
      setErrorMsg('Paste the reset token or link from your email.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPasswordRequest(token, newPassword);
      setSuccessMsg(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + spacing.md, spacing.lg),
            paddingBottom: Math.max(insets.bottom + spacing.lg, spacing.xl),
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/(auth)/login')}
          style={styles.backBtn}
        >
          <ArrowLeft size={18} color={colors.inkSecondary} strokeWidth={1.75} />
          <Text style={styles.backText}>Back to Sign In</Text>
        </Pressable>

        <View style={styles.headerBlock}>
          <Text style={styles.heading}>Set a new password</Text>
          <Text style={styles.subheading}>
            Paste the full reset link or token from your email, then choose a new password.
          </Text>
        </View>

        <Card>
          <View style={styles.form}>
            {errorMsg ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            {successMsg ? (
              <View style={styles.successBanner}>
                <Text style={styles.successText}>{successMsg}</Text>
              </View>
            ) : null}

            <Input
              label="Paste reset link or token"
              placeholder="https://.../reset-password?token=..."
              value={rawTokenInput}
              onChangeText={setRawTokenInput}
              autoCapitalize="none"
              autoCorrect={false}
              helperText="Accepts either the full web URL or the raw token."
            />

            <Input
              label="New password"
              placeholder="Minimum 8 characters"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              textContentType="newPassword"
              rightAccessory={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={8}
                >
                  {showPassword ? (
                    <EyeOff size={18} color={colors.inkMuted} strokeWidth={1.75} />
                  ) : (
                    <Eye size={18} color={colors.inkMuted} strokeWidth={1.75} />
                  )}
                </Pressable>
              }
            />

            <Input
              label="Confirm new password"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={handleReset}
            />

            {successMsg ? (
              <Button
                label="Continue to Sign In"
                size="lg"
                fullWidth
                onPress={() => router.replace('/(auth)/login')}
              />
            ) : (
              <Button
                label="Reset Password"
                size="lg"
                fullWidth
                loading={submitting}
                onPress={handleReset}
              />
            )}
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    gap: spacing.md,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  backText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  headerBlock: {
    gap: spacing.xs,
  },
  heading: {
    fontFamily: fontFamilies.bold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.36,
    color: colors.ink,
  },
  subheading: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSecondary,
  },
  form: {
    gap: spacing.md,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dangerInk,
  },
  successBanner: {
    backgroundColor: colors.successSoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  successText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.success,
  },
});
