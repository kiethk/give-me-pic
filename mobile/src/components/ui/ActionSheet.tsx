import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useI18n } from '../../context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../../theme/tokens';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';

export interface ActionSheetOption {
  label: string;
  subtitle?: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  onPress: () => void;
}

export interface ActionSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: ActionSheetOption[];
  onClose: () => void;
}

export function ActionSheet({
  visible,
  title,
  subtitle,
  options,
  onClose,
}: ActionSheetProps) {
  const { t } = useI18n();
  const handleSelect = (option: ActionSheetOption) => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => {});
    }
    onClose();
    if (Platform.OS === 'ios') {
      setTimeout(option.onPress, 180);
    } else {
      option.onPress();
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} subtitle={subtitle}>
      <View style={styles.optionList}>
        {options.map((option, index) => {
          const isLast = index === options.length - 1;
          return (
            <Pressable
              key={option.label}
              accessibilityRole="button"
              android_ripple={{
                color: option.destructive
                  ? 'rgba(220, 38, 38, 0.08)'
                  : 'rgba(0, 80, 203, 0.06)',
              }}
              onPress={() => handleSelect(option)}
              style={({ pressed }) => [
                styles.optionRow,
                !isLast && styles.optionDivider,
                pressed &&
                  (option.destructive
                    ? styles.optionPressedDestructive
                    : styles.optionPressed),
              ]}
            >
              {option.icon ? (
                <View
                  style={[
                    styles.optionIcon,
                    option.destructive && styles.optionIconDestructive,
                  ]}
                >
                  {option.icon}
                </View>
              ) : null}
              <View style={styles.optionCopy}>
                <Text
                  style={[
                    styles.optionLabel,
                    option.destructive && styles.optionLabelDestructive,
                  ]}
                >
                  {option.label}
                </Text>
                {option.subtitle ? (
                  <Text style={styles.optionSubtitle}>{option.subtitle}</Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.cancelWrap}>
        <Button label={t('common.cancel')} variant="outline" fullWidth onPress={onClose} />
      </View>
    </BottomSheet>
  );
}

export interface ConfirmSheetProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm?: () => void | Promise<void>;
  onClose: () => void;
}

export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  loading = false,
  onConfirm,
  onClose,
}: ConfirmSheetProps) {
  const { t } = useI18n();
  const resolvedConfirmLabel = confirmLabel ?? t('common.ok');
  const handleConfirm = async () => {
    if (!onConfirm) {
      onClose();
      return;
    }
    await onConfirm();
  };

  return (
    <BottomSheet visible={visible} onClose={loading ? () => {} : onClose} title={title}>
      <View style={styles.confirmBody}>
        <Text style={styles.confirmMessage}>{message}</Text>
        <View style={styles.confirmActions}>
          {cancelLabel ? (
            <Button
              label={cancelLabel}
              variant="outline"
              disabled={loading}
              onPress={onClose}
              style={styles.confirmBtn}
            />
          ) : null}
          <Button
            label={resolvedConfirmLabel}
            variant={destructive ? 'danger' : 'primary'}
            loading={loading}
            onPress={() => void handleConfirm()}
            style={styles.confirmBtn}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  optionList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 54,
  },
  optionDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  optionPressed: {
    backgroundColor: colors.surfaceHover,
  },
  optionPressedDestructive: {
    backgroundColor: colors.dangerSoft,
  },
  optionIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIconDestructive: {
    backgroundColor: colors.dangerSoft,
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  optionLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  optionLabelDestructive: {
    color: colors.danger,
  },
  optionSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  cancelWrap: {
    marginTop: 12,
  },
  confirmBody: {
    gap: 18,
  },
  confirmMessage: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSecondary,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  confirmBtn: {
    flex: 1,
  },
});
