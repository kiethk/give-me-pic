import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const colors = {
  primary: '#0050cb',
  primaryHover: '#0066ff',
  primarySoft: '#e7eeff',
  canvas: '#f9f9ff',
  surface: '#ffffff',
  surfaceSubtle: '#f0f3ff',
  surfaceTint: '#e7eeff',
  surfaceHover: '#eef2ff',
  border: '#e2e8f0',
  borderStrong: '#c2c6d8',
  ink: '#111c2d',
  inkSecondary: '#424656',
  inkMuted: '#64748b',
  placeholder: '#94a3b8',
  success: '#1e6e28',
  successSoft: '#e8f5e9',
  warning: '#b45309',
  warningSoft: '#fffbeb',
  danger: '#ba1a1a',
  dangerSoft: '#ffdad6',
  dangerInk: '#93000a',
  scrim: 'rgba(17, 28, 45, 0.4)',
  inputResting: 'rgba(249, 249, 255, 0.5)',
} as const;

export const fontFamilies = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  mono: 'JetBrainsMono_500Medium',
  monoBold: 'JetBrainsMono_700Bold',
} as const;

export const typography: Record<
  'display' | 'headline' | 'title' | 'body' | 'bodySm' | 'label' | 'mono',
  TextStyle
> = {
  display: {
    fontFamily: fontFamilies.bold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.56,
    color: colors.ink,
  },
  headline: {
    fontFamily: fontFamilies.bold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.36,
    color: colors.ink,
  },
  title: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.16,
    color: colors.ink,
  },
  body: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 22,
    letterSpacing: 0,
    color: colors.ink,
  },
  bodySm: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    letterSpacing: 0,
    color: colors.inkSecondary,
  },
  label: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.24,
    color: colors.inkSecondary,
  },
  mono: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
    color: colors.inkSecondary,
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  card: 20,
  lg: 24,
  xl: 32,
} as const;

export const radii = {
  sm: 6,
  md: 8,
  control: 10,
  lg: 12,
  xl: 16,
  modal: 20,
  sheet: 24,
  full: 9999,
} as const;

export const shadows: Record<'none' | 'floating' | 'overlay' | 'sheet', ViewStyle> = {
  none: {},
  floating: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#0050cb',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.24,
      shadowRadius: 12,
    },
    android: {
      elevation: 6,
    },
    default: {
      boxShadow: '0px 6px 14px rgba(0, 80, 203, 0.24)',
    } as ViewStyle,
  }) ?? {},
  overlay: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.12,
      shadowRadius: 15,
    },
    android: {
      elevation: 8,
    },
    default: {},
  }) ?? {},
  sheet: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.12,
      shadowRadius: 20,
    },
    android: {
      elevation: 16,
    },
    default: {},
  }) ?? {},
};
