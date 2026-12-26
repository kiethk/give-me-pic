import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fontFamilies, radii } from '../../theme/tokens';

export type BadgeVariant = 'neutral' | 'primary' | 'pro' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  dot?: boolean;
  style?: StyleProp<ViewStyle>;
}

const VARIANT_COLORS: Record<
  BadgeVariant,
  { bg: string; text: string; border?: string; dotColor: string }
> = {
  neutral: {
    bg: colors.surfaceSubtle,
    text: colors.inkSecondary,
    border: colors.border,
    dotColor: colors.inkMuted,
  },
  primary: {
    bg: colors.primarySoft,
    text: colors.primary,
    dotColor: colors.primary,
  },
  pro: {
    bg: colors.primary,
    text: colors.surface,
    dotColor: colors.surface,
  },
  success: {
    bg: colors.successSoft,
    text: colors.success,
    dotColor: colors.success,
  },
  warning: {
    bg: colors.warningSoft,
    text: colors.warning,
    dotColor: colors.warning,
  },
  danger: {
    bg: colors.dangerSoft,
    text: colors.dangerInk,
    dotColor: colors.danger,
  },
};

export function Badge({ label, variant = 'neutral', dot = false, style }: BadgeProps) {
  const palette = VARIANT_COLORS[variant];
  const isPro = variant === 'pro';

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border ?? 'transparent',
          borderWidth: palette.border ? 1 : 0,
        },
        style,
      ]}
    >
      {dot ? <View style={[styles.dot, { backgroundColor: palette.dotColor }]} /> : null}
      <Text
        numberOfLines={1}
        style={[
          styles.text,
          { color: palette.text },
          isPro && styles.proText,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 1,
    maxWidth: '100%',
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 2,
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radii.full,
    flexShrink: 0,
  },
  text: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.24,
    flexShrink: 1,
  },
  proText: {
    fontFamily: fontFamilies.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
});
