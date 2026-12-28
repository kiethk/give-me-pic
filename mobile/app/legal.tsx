import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, ShieldCheck } from 'lucide-react-native';
import { useI18n } from '../src/context/I18nContext';
import { colors, fontFamilies, radii, spacing } from '../src/theme/tokens';

export default function LegalScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ doc?: string }>();
  const { t } = useI18n();

  const initialDoc = params.doc === 'privacy' ? 'privacy' : 'terms';
  const [activeDoc, setActiveDoc] = useState<'terms' | 'privacy'>(initialDoc);
  const isTerms = activeDoc === 'terms';

  const sections = isTerms
    ? [
        { title: t('legal.termsSection1Title'), body: t('legal.termsSection1Body') },
        { title: t('legal.termsSection2Title'), body: t('legal.termsSection2Body') },
        { title: t('legal.termsSection3Title'), body: t('legal.termsSection3Body') },
        { title: t('legal.termsSection4Title'), body: t('legal.termsSection4Body') },
        { title: t('legal.termsSection5Title'), body: t('legal.termsSection5Body') },
      ]
    : [
        { title: t('legal.privacySection1Title'), body: t('legal.privacySection1Body') },
        { title: t('legal.privacySection2Title'), body: t('legal.privacySection2Body') },
        { title: t('legal.privacySection3Title'), body: t('legal.privacySection3Body') },
        { title: t('legal.privacySection4Title'), body: t('legal.privacySection4Body') },
        { title: t('legal.privacySection5Title'), body: t('legal.privacySection5Body') },
      ];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          hitSlop={8}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
        </Pressable>
        <Text numberOfLines={1} style={styles.topTitle}>
          {isTerms ? t('legal.termsTitle') : t('legal.privacyTitle')}
        </Text>
      </View>

      <View style={styles.tabRow}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: isTerms }}
          onPress={() => setActiveDoc('terms')}
          style={[styles.tabPill, isTerms && styles.tabPillActive]}
        >
          <Text style={[styles.tabText, isTerms && styles.tabTextActive]}>
            {t('legal.termsTitle')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: !isTerms }}
          onPress={() => setActiveDoc('privacy')}
          style={[styles.tabPill, !isTerms && styles.tabPillActive]}
        >
          <Text style={[styles.tabText, !isTerms && styles.tabTextActive]}>
            {t('legal.privacyTitle')}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) },
        ]}
      >
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.iconTile}>
              <ShieldCheck size={20} color={colors.primary} strokeWidth={1.75} />
            </View>
            <View style={styles.headerCopy}>
              <Text style={styles.docTitle}>
                {isTerms ? t('legal.termsTitle') : t('legal.privacyTitle')}
              </Text>
              <Text style={styles.versionText}>
                {t('legal.lastUpdated', { version: '2026-12-28' })}
              </Text>
            </View>
          </View>

          <Text style={styles.intro}>
            {isTerms ? t('legal.termsIntro') : t('legal.privacyIntro')}
          </Text>

          <View style={styles.sections}>
            {sections.map((section) => (
              <View key={section.title} style={styles.sectionBlock}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                <Text style={styles.sectionBody}>{section.body}</Text>
              </View>
            ))}
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>{t('legal.contactNote')}</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  pressed: {
    backgroundColor: colors.surfaceHover,
  },
  topTitle: {
    flex: 1,
    fontFamily: fontFamilies.bold,
    fontSize: 17,
    color: colors.ink,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingTop: 14,
  },
  tabPill: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPillActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  tabText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  tabTextActive: {
    color: colors.surface,
  },
  scrollContent: {
    padding: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.card,
    gap: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  docTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 19,
    color: colors.ink,
  },
  versionText: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    color: colors.inkMuted,
  },
  intro: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSecondary,
  },
  sections: {
    gap: 16,
  },
  sectionBlock: {
    gap: 6,
  },
  sectionTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  sectionBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSecondary,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 12,
  },
  footerText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.inkMuted,
  },
});
