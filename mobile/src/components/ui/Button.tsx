import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, fontFamilies, radii, spacing } from '../../theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const SIZE_STYLES: Record<ButtonSize, { minHeight: number; paddingHorizontal: number; fontSize: number }> = {
  sm: { minHeight: 38, paddingHorizontal: 14, fontSize: 13 },
  md: { minHeight: 46, paddingHorizontal: 18, fontSize: 15 },
  lg: { minHeight: 52, paddingHorizontal: 22, fontSize: 15 },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  fullWidth = false,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const sizeSpec = SIZE_STYLES[size];

  const handlePress = () => {
    if (Platform.OS !== 'web' && (variant === 'primary' || variant === 'danger')) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onPress?.();
  };

  const rippleColor =
    variant === 'primary' || variant === 'danger'
      ? 'rgba(255, 255, 255, 0.22)'
      : 'rgba(0, 80, 203, 0.1)';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      hitSlop={size === 'sm' ? { top: 4, bottom: 4, left: 4, right: 4 } : undefined}
      android_ripple={{ color: rippleColor, borderless: false }}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: sizeSpec.minHeight,
          paddingHorizontal: sizeSpec.paddingHorizontal,
        },
        fullWidth && styles.fullWidth,
        variant === 'primary' && (pressed ? styles.primaryPressed : styles.primary),
        variant === 'secondary' && (pressed ? styles.secondaryPressed : styles.secondary),
        variant === 'outline' && (pressed ? styles.outlinePressed : styles.outline),
        variant === 'ghost' && (pressed ? styles.ghostPressed : styles.ghost),
        variant === 'danger' && (pressed ? styles.dangerPressed : styles.danger),
        isDisabled && styles.disabled,
        style,
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator
            size="small"
            color={
              variant === 'primary' || variant === 'danger'
                ? colors.surface
                : colors.primary
            }
          />
        ) : (
          icon
        )}
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            { fontSize: sizeSpec.fontSize },
            (variant === 'primary' || variant === 'danger') && styles.labelOnDark,
            variant === 'secondary' && styles.labelSecondary,
            variant === 'outline' && styles.labelOnLight,
            variant === 'ghost' && styles.labelGhost,
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    overflow: 'hidden',
  },
  fullWidth: {
    width: '100%',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  label: {
    fontFamily: fontFamilies.semibold,
    letterSpacing: -0.1,
  },
  labelOnDark: {
    color: colors.surface,
  },
  labelSecondary: {
    color: colors.primary,
  },
  labelOnLight: {
    color: colors.ink,
  },
  labelGhost: {
    color: colors.inkSecondary,
  },
  primary: {
    backgroundColor: colors.primary,
  },
  primaryPressed: {
    backgroundColor: colors.primaryHover,
  },
  secondary: {
    backgroundColor: colors.primarySoft,
  },
  secondaryPressed: {
    backgroundColor: '#d9e5ff',
  },
  outline: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  outlinePressed: {
    backgroundColor: colors.surfaceHover,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  ghostPressed: {
    backgroundColor: colors.surfaceHover,
  },
  danger: {
    backgroundColor: colors.danger,
  },
  dangerPressed: {
    backgroundColor: colors.dangerInk,
  },
  disabled: {
    opacity: 0.48,
  },
});
