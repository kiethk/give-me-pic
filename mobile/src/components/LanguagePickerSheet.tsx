import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Check, Globe } from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { SUPPORTED_LOCALES } from '../lib/i18n';
import { colors, fontFamilies, radii } from '../theme/tokens';
import { BottomSheet } from './ui/BottomSheet';

export interface LanguagePickerSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function LanguagePickerSheet({ visible, onClose }: LanguagePickerSheetProps) {
  const { locale, setLocale, t } = useI18n();

  const handleSelect = (code: (typeof SUPPORTED_LOCALES)[number]['code']) => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => {});
    }
    onClose();
    if (code !== locale) {
      void setLocale(code);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t('language.chooseLanguage')}
      scrollable
    >
      <View style={styles.list}>
        {SUPPORTED_LOCALES.map((item, index) => {
          const selected = item.code === locale;
          const isLast = index === SUPPORTED_LOCALES.length - 1;
          const showEnglishSubtitle = item.englishLabel !== item.nativeLabel;

          return (
            <Pressable
              key={item.code}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={item.nativeLabel}
              android_ripple={{ color: 'rgba(0, 80, 203, 0.06)' }}
              onPress={() => handleSelect(item.code)}
              style={({ pressed }) => [
                styles.row,
                !isLast && styles.rowDivider,
                selected && styles.rowSelected,
                pressed && styles.rowPressed,
              ]}
            >
              <View style={styles.copy}>
                <Text style={[styles.nativeLabel, selected && styles.nativeLabelSelected]}>
                  {item.nativeLabel}
                </Text>
                {showEnglishSubtitle ? (
                  <Text style={styles.englishLabel}>{item.englishLabel}</Text>
                ) : null}
              </View>
              <View style={[styles.radio, selected && styles.radioSelected]}>
                {selected ? (
                  <Check size={14} color={colors.surface} strokeWidth={2.5} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}

export interface LanguageToggleChipProps {
  variant?: 'dark' | 'light';
}

export function LanguageToggleChip({ variant = 'dark' }: LanguageToggleChipProps) {
  const { locale, setLocale, t } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => {});
    }
    if (SUPPORTED_LOCALES.length > 2) {
      setPickerOpen(true);
      return;
    }
    const currentIndex = SUPPORTED_LOCALES.findIndex((item) => item.code === locale);
    const nextIndex = (currentIndex + 1) % SUPPORTED_LOCALES.length;
    const nextLocale = SUPPORTED_LOCALES[nextIndex]?.code;
    if (nextLocale) {
      void setLocale(nextLocale);
    }
  };

  const isDark = variant === 'dark';
  const iconColor = isDark ? colors.surface : colors.ink;
  const codeLabel = locale.toUpperCase();

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('language.chooseLanguage')}
        onPress={handlePress}
        style={({ pressed }) => [
          styles.chip,
          isDark ? styles.chipDark : styles.chipLight,
          pressed && (isDark ? styles.chipDarkPressed : styles.chipLightPressed),
        ]}
      >
        <Globe size={16} color={iconColor} strokeWidth={1.75} />
        <Text style={[styles.chipText, isDark ? styles.chipTextDark : styles.chipTextLight]}>
          {codeLabel}
        </Text>
      </Pressable>

      {SUPPORTED_LOCALES.length > 2 ? (
        <LanguagePickerSheet visible={pickerOpen} onClose={() => setPickerOpen(false)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  list: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 56,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowSelected: {
    backgroundColor: colors.primarySoft,
  },
  rowPressed: {
    backgroundColor: colors.surfaceHover,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  nativeLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  nativeLabelSelected: {
    color: colors.primary,
  },
  englishLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: radii.full,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  radioSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  chip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
  },
  chipDark: {
    backgroundColor: 'rgba(17, 28, 45, 0.72)',
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  chipDarkPressed: {
    backgroundColor: 'rgba(17, 28, 45, 0.9)',
  },
  chipLight: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  chipLightPressed: {
    backgroundColor: colors.surfaceHover,
  },
  chipText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    letterSpacing: 0.4,
  },
  chipTextDark: {
    color: colors.surface,
  },
  chipTextLight: {
    color: colors.ink,
  },
});
