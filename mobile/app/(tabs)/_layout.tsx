import React, { useState, type ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Camera, FolderOpen, MessageSquare, Sparkles, User } from 'lucide-react-native';
import { CaptureSheet } from '../../src/components/CaptureSheet';
import { HeaderBar } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useI18n } from '../../src/context/I18nContext';
import { useUploadQueue } from '../../src/context/UploadQueueContext';
import { colors, fontFamilies, radii, shadows } from '../../src/theme/tokens';

type ExpoTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

type CustomTabBarProps = ExpoTabBarProps & {
  onPressCameraFab: () => void;
};

function QuietStudyTabBar({ state, emitter, navigateToTab, onPressCameraFab }: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  const renderTabButton = (routeName: string, label: string, Icon: typeof MessageSquare) => {
    const routeIndex = state.routes.findIndex((r) => r.name === routeName);
    if (routeIndex < 0) return null;
    const route = state.routes[routeIndex];
    const isFocused = state.index === routeIndex;

    const onPress = () => {
      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !event.defaultPrevented) {
        if (Platform.OS !== 'web') {
          void Haptics.selectionAsync().catch(() => {});
        }
        navigateToTab(route.key);
      }
    };

    const tint = isFocused ? colors.primary : colors.inkMuted;

    return (
      <Pressable
        key={route.key}
        accessibilityRole="button"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={label}
        android_ripple={{ color: 'rgba(0, 80, 203, 0.08)', borderless: true }}
        onPress={onPress}
        style={styles.tabItem}
      >
        <View style={[styles.iconPill, isFocused && styles.iconPillActive]}>
          <Icon size={20} color={tint} strokeWidth={1.75} />
        </View>
        <Text numberOfLines={1} style={[styles.tabLabel, isFocused && styles.tabLabelActive]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  const handleFabPress = () => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    onPressCameraFab();
  };

  return (
    <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {renderTabButton('chat', t('nav.chat'), MessageSquare)}
      {renderTabButton('subjects', t('nav.subjects'), FolderOpen)}

      <View style={styles.fabSlot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('nav.captureFabLabel')}
          hitSlop={6}
          onPress={handleFabPress}
          style={({ pressed }) => [
            styles.cameraFab,
            shadows.floating,
            pressed && styles.cameraFabPressed,
          ]}
        >
          <Camera size={24} color={colors.surface} strokeWidth={1.75} />
        </Pressable>
      </View>

      {renderTabButton('studio', t('nav.studio'), Sparkles)}
      {renderTabButton('profile', t('nav.profile'), User)}
    </View>
  );
}

export default function TabsLayout() {
  const { user, accessToken } = useAuth();
  const { t } = useI18n();
  const { setDestinationSubjectId } = useUploadQueue();
  const pathname = usePathname();
  const router = useRouter();
  const [captureOpen, setCaptureOpen] = useState(false);

  const tabTitles = {
    chat: t('chat.title'),
    subjects: t('subjects.title'),
    studio: t('studio.title'),
    profile: t('profile.title'),
  };

  const headerTitle = pathname.includes('/chat')
    ? tabTitles.chat
    : pathname.includes('/studio')
      ? tabTitles.studio
      : pathname.includes('/profile')
        ? tabTitles.profile
        : tabTitles.subjects;
  const isProfileTab = pathname.includes('/profile');

  const handleOpenRootCapture = () => {
    setDestinationSubjectId(null);
    setCaptureOpen(true);
  };

  return (
    <View style={styles.container}>
      <HeaderBar
        title={headerTitle}
        user={user}
        accessToken={accessToken}
        hideAccountAvatar={isProfileTab}
        onPressAccount={() => router.navigate('/(tabs)/profile')}
      />

      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.canvas },
        }}
        tabBar={(props) => (
          <QuietStudyTabBar
            {...props}
            onPressCameraFab={handleOpenRootCapture}
          />
        )}
      >
        <Tabs.Screen name="chat" options={{ title: t('nav.chat') }} />
        <Tabs.Screen name="subjects" options={{ title: t('nav.subjects') }} />
        <Tabs.Screen name="studio" options={{ title: t('nav.studio') }} />
        <Tabs.Screen name="profile" options={{ title: t('nav.profile') }} />
      </Tabs>

      <CaptureSheet
        visible={captureOpen}
        onClose={() => setCaptureOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 8,
    paddingHorizontal: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 48,
  },
  iconPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: colors.primarySoft,
  },
  tabLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.inkMuted,
  },
  tabLabelActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  fabSlot: {
    width: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraFab: {
    width: 54,
    height: 54,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -22,
    borderWidth: 3,
    borderColor: colors.surface,
  },
  cameraFabPressed: {
    backgroundColor: colors.primaryHover,
    transform: [{ scale: 0.96 }],
  },
});
