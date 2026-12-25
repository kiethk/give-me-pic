import Constants from 'expo-constants';
import { resolveApiBaseUrl, type ApiBaseUrlResolution } from './env';

export function getRuntimeApiBaseUrlResolution(): ApiBaseUrlResolution {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as unknown as { manifest2?: { extra?: { expoClient?: { hostUri?: string } } } })
      .manifest2?.extra?.expoClient?.hostUri ??
    undefined;

  return resolveApiBaseUrl({
    envUrl,
    hostUri,
    isDev: __DEV__,
  });
}

export function getRuntimeApiBaseUrl(): string | null {
  return getRuntimeApiBaseUrlResolution().url;
}
