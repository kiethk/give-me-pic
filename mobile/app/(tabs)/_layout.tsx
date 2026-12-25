import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, FolderOpen, MessageSquare, Sparkles } from 'lucide-react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { AccountSheet } from '../../src/components/AccountSheet';
import { CaptureSheet } from '../../src/components/CaptureSheet';
import { HeaderBar } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { colors, fontFamilies, radii, shadows } from '../../src/theme/tokens';

const TAB_TITLES: Record<string, string> = {
  chat: 'Ask AI',
  studio: 'Study Studio',
  subjects: 'Subjects',
};

function resolveTitleFromPathname(pathname: string): string {
  if (pathname.includes('/chat')) return TAB_TITLES.chat;
  if (pathname.includes('/studio')) return TAB_TITLES.studio;
  return TAB_TITLES.subjects;
}

interface CustomTabBarProps extends BottomTabBarProps {
  onPressCameraFab: () => void;
}

function QuietStudyTabBar({ state, navigation, onPressCameraFab }: CustomTabBarProps) {
  const insets = useSafeAreaInsets();

  const renderTabButton = (routeName: string, label: string, Icon: typeof MessageSquare) => {
    const routeIndex = state.routes.findIndex((r) => r.name === routeName);
    if (routeIndex < 0) return null;
    const route = state.routes[routeIndex];
    const isFocused = state.index === routeIndex;

    const onPress = () => {
      const event = navigation.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !event.defaultPrevented) {
        navigation.navigate(route.name);
      }
    };

    const tint = isFocused ? colors.primary : colors.inkMuted;

    return (
      <Pressable
        key={route.key}
        accessibilityRole="button"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={label}
        onPress={onPress}
        style={styles.tabItem}
      >
        <Icon size={20} color={tint} strokeWidth={1.75} />
        <Text style={[styles.tabLabel, isFocused && styles.tabLabelActive]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {renderTabButton('chat', 'Ask AI', MessageSquare)}
      {renderTabButton('studio', 'Studio', Sparkles)}

      <View style={styles.fabSlot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Capture photo or upload document"
          onPress={onPressCameraFab}
          style={({ pressed }) => [
            styles.cameraFab,
            shadows.floating,
            pressed && styles.cameraFabPressed,
          ]}
        >
          <Camera size={24} color={colors.surface} strokeWidth={1.75} />
        </Pressable>
      </View>

      {renderTabButton('subjects', 'Subjects', FolderOpen)}
    </View>
  );
}

export default function TabsLayout() {
  const { user, accessToken } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [accountOpen, setAccountOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);

  const headerTitle = resolveTitleFromPathname(pathname);

  return (
    <View style={styles.container}>
      <HeaderBar
        title={headerTitle}
        user={user}
        accessToken={accessToken}
        onPressAccount={() => setAccountOpen(true)}
      />

      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.canvas },
        }}
        tabBar={(props) => (
          <QuietStudyTabBar
            {...props}
            onPressCameraFab={() => setCaptureOpen(true)}
          />
        )}
      >
        <Tabs.Screen name="chat" options={{ title: 'Ask AI' }} />
        <Tabs.Screen name="studio" options={{ title: 'Studio' }} />
        <Tabs.Screen name="subjects" options={{ title: 'Subjects' }} />
      </Tabs>

      <AccountSheet
        visible={accountOpen}
        onClose={() => setAccountOpen(false)}
        onOpenUploadQueue={() => router.push('/upload')}
      />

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
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    minHeight: 68,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 4,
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
    width: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraFab: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -24,
  },
  cameraFabPressed: {
    backgroundColor: colors.primaryHover,
    transform: [{ scale: 0.95 }],
  },
});
