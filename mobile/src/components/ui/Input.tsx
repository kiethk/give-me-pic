import React, { useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors, fontFamilies, radii, spacing } from '../../theme/tokens';

export interface InputProps extends TextInputProps {
  label?: string;
  labelRightAccessory?: React.ReactNode;
  error?: string | null;
  helperText?: string;
  leftAccessory?: React.ReactNode;
  rightAccessory?: React.ReactNode;
  surfaceVariant?: 'default' | 'tinted';
  containerStyle?: StyleProp<ViewStyle>;
}

export function Input({
  label,
  labelRightAccessory,
  error,
  helperText,
  leftAccessory,
  rightAccessory,
  surfaceVariant = 'default',
  containerStyle,
  style,
  editable = true,
  onFocus,
  onBlur,
  ...rest
}: InputProps) {
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? colors.danger
    : focused
      ? colors.primary
      : colors.borderStrong;

  const restingBackground =
    surfaceVariant === 'tinted' ? colors.surfaceSubtle : colors.surface;

  return (
    <View style={[styles.container, containerStyle]}>
      {label || labelRightAccessory ? (
        <View style={styles.labelRow}>
          {label ? <Text style={styles.label}>{label}</Text> : <View />}
          {labelRightAccessory}
        </View>
      ) : null}
      <View
        style={[
          styles.fieldWrapper,
          {
            borderColor,
            borderWidth: focused || Boolean(error) ? 1.5 : 1,
            backgroundColor: focused ? colors.surface : restingBackground,
          },
          !editable && styles.disabled,
        ]}
      >
        {leftAccessory ? <View style={styles.leftAccessory}>{leftAccessory}</View> : null}
        <TextInput
          {...rest}
          editable={editable}
          placeholderTextColor={colors.placeholder}
          selectionColor={colors.primary}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as never) : undefined,
            style,
          ]}
        />
        {rightAccessory ? <View style={styles.rightAccessory}>{rightAccessory}</View> : null}
      </View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  label: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: -0.05,
    color: colors.ink,
  },
  fieldWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.control,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  leftAccessory: {
    marginRight: spacing.sm,
  },
  input: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
  },
  rightAccessory: {
    marginLeft: spacing.sm,
  },
  disabled: {
    opacity: 0.5,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.danger,
  },
  helperText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkMuted,
  },
});
