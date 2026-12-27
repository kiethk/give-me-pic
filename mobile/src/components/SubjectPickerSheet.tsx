import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, FolderOpen, Sparkles } from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { Subject } from '../types/api';
import { BottomSheet } from './ui';

export interface SubjectPickerSheetProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  subjects: Subject[];
  selectedSubjectId: string | null;
  allowNullOption?: boolean;
  nullOptionLabel?: string;
  nullOptionSubtitle?: string;
  onSelect: (subjectId: string | null) => void;
  onClose: () => void;
}

export function SubjectPickerSheet({
  visible,
  title,
  subtitle,
  subjects,
  selectedSubjectId,
  allowNullOption = true,
  nullOptionLabel,
  nullOptionSubtitle,
  onSelect,
  onClose,
}: SubjectPickerSheetProps) {
  const { t } = useI18n();
  const resolvedTitle = title ?? t('subjects.pickSubject');
  const resolvedNullLabel = nullOptionLabel ?? t('subjects.unsortedTitle');
  const resolvedNullSubtitle = nullOptionSubtitle ?? t('subjects.unsortedSubtitleDefault');

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={resolvedTitle}
      subtitle={subtitle}
      scrollable
    >
      <View style={styles.list}>
        {allowNullOption ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onSelect(null);
              onClose();
            }}
            style={({ pressed }) => [
              styles.row,
              selectedSubjectId === null && styles.rowActive,
              pressed && styles.rowPressed,
            ]}
          >
            <View style={styles.iconTile}>
              <Sparkles size={16} color={colors.primary} strokeWidth={1.75} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.rowTitle}>{resolvedNullLabel}</Text>
              <Text style={styles.rowSub}>{resolvedNullSubtitle}</Text>
            </View>
            {selectedSubjectId === null ? (
              <Check size={18} color={colors.primary} strokeWidth={1.75} />
            ) : null}
          </Pressable>
        ) : null}

        {subjects.map((subject) => {
          const isSelected = selectedSubjectId === subject.id;
          return (
            <Pressable
              key={subject.id}
              accessibilityRole="button"
              onPress={() => {
                onSelect(subject.id);
                onClose();
              }}
              style={({ pressed }) => [
                styles.row,
                isSelected && styles.rowActive,
                pressed && styles.rowPressed,
              ]}
            >
              <View style={styles.iconTile}>
                <FolderOpen size={16} color={colors.primary} strokeWidth={1.75} />
              </View>
              <View style={styles.copy}>
                <Text numberOfLines={1} style={styles.rowTitle}>
                  {subject.name}
                </Text>
                {subject.semester ? (
                  <Text numberOfLines={1} style={styles.rowSub}>
                    {subject.semester}
                  </Text>
                ) : null}
              </View>
              {isSelected ? (
                <Check size={18} color={colors.primary} strokeWidth={1.75} />
              ) : null}
            </Pressable>
          );
        })}

        {subjects.length === 0 && !allowNullOption ? (
          <Text style={styles.emptyText}>{t('subjects.noSubjectsCreated')}</Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  rowPressed: {
    backgroundColor: colors.surfaceHover,
  },
  iconTile: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  rowSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.inkMuted,
  },
  emptyText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.inkMuted,
    textAlign: 'center',
    paddingVertical: spacing.md,
  },
});
