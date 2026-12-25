import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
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
  sm: { minHeight: 32, paddingHorizontal: 12, fontSize: 13 },
  md: { minHeight: 36, paddingHorizontal: 16, fontSize: 14 },
  lg: { minHeight: 44, paddingHorizontal: 20, fontSize: 14 },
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

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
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
            (variant === 'secondary' || variant === 'outline') && styles.labelOnLight,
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
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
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
    fontFamily: fontFamilies.medium,
  },
  labelOnDark: {
    color: colors.surface,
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
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryPressed: {
    backgroundColor: colors.surfaceHover,
    borderWidth: 1,
    borderColor: colors.border,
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
    opacity: 0.5,
  },
});
