import React from 'react';
import {
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../context/I18nContext';
import { colors, fontFamilies, radii, shadows, spacing } from '../theme/tokens';
import { LanguageToggleChip } from './LanguagePickerSheet';

const LOGIN_BG = require('../../assets/login-background.jpg');
const APP_ICON = require('../../assets/icon.png');

export interface AuthBackdropShellProps {
  children: React.ReactNode;
}

export function AuthBackdropShell({ children }: AuthBackdropShellProps) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <ImageBackground
        source={LOGIN_BG}
        resizeMode="cover"
        style={styles.background}
        imageStyle={styles.backgroundImage}
      >
        <View style={styles.scrim} />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              isWide && styles.scrollContentWide,
              {
                paddingTop: Math.max(insets.top + 64, 76),
                paddingBottom: Math.max(insets.bottom + 24, 36),
              },
            ]}
          >
            {isWide ? (
              <View style={styles.splitRow}>
                <View style={styles.leftHero}>
                  <View style={styles.heroPill}>
                    <Image source={APP_ICON} style={styles.heroPillLogo} />
                    <Text style={styles.heroPillText}>Give Me Pic</Text>
                  </View>

                  <View style={styles.heroCopy}>
                    <Text style={styles.heroTitle}>
                      {t('auth.heroTitleLine1')}{'\n'}
                      <Text style={styles.heroTitleAccent}>{t('auth.heroTitleAccent')}</Text>
                    </Text>
                    <Text style={styles.heroSub}>
                      {t('auth.heroSubtitle')}
                    </Text>
                  </View>

                  <View style={styles.heroFooter}>
                    <Text style={styles.heroFooterText}>
                      {t('auth.heroFooter')}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardColumn}>
                  <View style={[styles.authCard, shadows.overlay]}>{children}</View>
                </View>
              </View>
            ) : (
              <View style={styles.mobileColumn}>
                <View style={styles.mobileBrand}>
                  <View style={styles.mobileLogoFrame}>
                    <Image source={APP_ICON} style={styles.mobileLogo} />
                  </View>
                  <Text style={styles.mobileBrandName}>Give Me Pic</Text>
                </View>

                <View style={[styles.authCard, shadows.overlay]}>{children}</View>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>

        <View
          pointerEvents="box-none"
          style={[
            styles.languageToggleWrap,
            {
              top: Math.max(insets.top + 10, 16),
              right: Math.max(insets.right + 16, 20),
            },
          ]}
        >
          <LanguageToggleChip variant="dark" />
        </View>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.ink,
  },
  background: {
    flex: 1,
  },
  backgroundImage: {
    opacity: 0.92,
  },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 24, 39, 0.78)',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  scrollContentWide: {
    paddingHorizontal: 40,
  },
  mobileColumn: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    gap: 18,
  },
  mobileBrand: {
    alignItems: 'center',
    gap: 8,
  },
  mobileLogoFrame: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(17, 28, 45, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mobileLogo: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  mobileBrandName: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
    letterSpacing: -0.2,
    color: colors.surface,
  },
  splitRow: {
    width: '100%',
    maxWidth: 960,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 48,
  },
  leftHero: {
    flex: 1,
    maxWidth: 440,
    gap: 32,
  },
  heroPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.lg,
    backgroundColor: 'rgba(17, 28, 45, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  heroPillLogo: {
    width: 28,
    height: 28,
    borderRadius: 8,
  },
  heroPillText: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    color: colors.surface,
  },
  heroCopy: {
    gap: 14,
  },
  heroTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -0.9,
    color: colors.surface,
  },
  heroTitleAccent: {
    color: colors.primarySoft,
  },
  heroSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 23,
    color: 'rgba(231, 238, 255, 0.88)',
  },
  heroFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.18)',
    paddingTop: 14,
  },
  heroFooterText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: 'rgba(231, 238, 255, 0.72)',
  },
  cardColumn: {
    width: '100%',
    maxWidth: 400,
  },
  authCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: radii.modal,
    paddingHorizontal: 22,
    paddingVertical: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.6)',
  },
  languageToggleWrap: {
    position: 'absolute',
    zIndex: 10,
  },
});
