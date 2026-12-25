import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { resolveApiBaseUrl, type ApiBaseUrlResolution } from './env';

export function getRuntimeApiBaseUrlResolution(): ApiBaseUrlResolution {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as unknown as { manifest2?: { extra?: { expoClient?: { hostUri?: string } } } })
      .manifest2?.extra?.expoClient?.hostUri ??
    (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.host : undefined);

  return resolveApiBaseUrl({
    envUrl,
    hostUri,
    isDev: __DEV__,
    isWeb: Platform.OS === 'web',
  });
}

export function getRuntimeApiBaseUrl(): string | null {
  return getRuntimeApiBaseUrlResolution().url;
}
