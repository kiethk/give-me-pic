import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  CameraView,
  type CameraOrientation,
  type FlashMode,
  useCameraPermissions,
} from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Camera,
  Check,
  Zap,
  ZapOff,
} from 'lucide-react-native';
import { Button, EmptyState } from '../src/components/ui';
import { useI18n } from '../src/context/I18nContext';
import { useUploadQueue } from '../src/context/UploadQueueContext';
import { localizeClientMediaError } from '../src/lib/i18n-errors';
import { resolveFileSizeBytes } from '../src/lib/media-picker';
import { colors, fontFamilies, radii, spacing } from '../src/theme/tokens';

const FLASH_CYCLE: FlashMode[] = ['off', 'on', 'auto'];
const MAX_CAMERA_ZOOM = 0.75;
const ZOOM_PRESETS = [
  { label: '1×', value: 0 },
  { label: '2×', value: 0.12 },
  { label: '3×', value: 0.25 },
] as const;

function clampZoom(value: number): number {
  return Math.min(MAX_CAMERA_ZOOM, Math.max(0, value));
}

function orientationToDegrees(orientation: CameraOrientation): string {
  switch (orientation) {
    case 'landscapeLeft':
      return '90deg';
    case 'landscapeRight':
      return '-90deg';
    case 'portraitUpsideDown':
      return '180deg';
    default:
      return '0deg';
  }
}

export default function CameraCaptureScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const { destinationSubjectId, enqueuePhoto } = useUploadQueue();

  const [cameraReady, setCameraReady] = useState(false);
  const [flash, setFlash] = useState<FlashMode>('off');
  const [zoom, setZoom] = useState(0);
  const [deviceOrientation, setDeviceOrientation] =
    useState<CameraOrientation>('portrait');
  const [capturing, setCapturing] = useState(false);
  const [capturedCount, setCapturedCount] = useState(0);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const zoomRef = useRef(0);
  zoomRef.current = zoom;
  const pinchBaseZoomRef = useRef(0);

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .runOnJS(true)
        .onBegin(() => {
          pinchBaseZoomRef.current = zoomRef.current;
        })
        .onUpdate((event) => {
          const safeScale = Math.max(0.25, event.scale);
          const nextZoom = clampZoom(
            pinchBaseZoomRef.current + Math.log2(safeScale) * 0.16,
          );
          setZoom(nextZoom);
        }),
    [],
  );

  const hudRotateStyle = useMemo(
    () => ({ transform: [{ rotate: orientationToDegrees(deviceOrientation) }] }),
    [deviceOrientation],
  );

  const handleSelectZoomPreset = (value: number) => {
    void Haptics.selectionAsync().catch(() => {});
    setZoom(value);
  };

  const cycleFlash = () => {
    const nextIndex = (FLASH_CYCLE.indexOf(flash) + 1) % FLASH_CYCLE.length;
    setFlash(FLASH_CYCLE[nextIndex]);
  };

  const handleCapture = async () => {
    if (!cameraRef.current || !cameraReady || capturing) return;
    setCapturing(true);
    setCaptureError(null);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const picture = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        skipProcessing: false,
      });
      if (!picture?.uri) {
        throw new Error(t('upload.cameraNoPhoto'));
      }

      const sizeBytes = await resolveFileSizeBytes(picture.uri);
      const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-')
        .slice(0, 19);

      await enqueuePhoto({
        sourceUri: picture.uri,
        fileName: `board_${timestamp}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: sizeBytes > 0 ? sizeBytes : 1024,
        subjectId: destinationSubjectId,
        caption: null,
        staged: false,
      });

      setCapturedCount((prev) => prev + 1);
    } catch (err) {
      setCaptureError(localizeClientMediaError(err, t, 'upload.captureFailed'));
    } finally {
      setCapturing(false);
    }
  };

  const flashLabel =
    flash === 'off'
      ? t('upload.flashOff')
      : flash === 'on'
        ? t('upload.flashOn')
        : t('upload.flashAuto');

  if (!permission) {
    return (
      <View style={styles.permissionScreen}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View
        style={[
          styles.permissionScreen,
          { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.md },
        ]}
      >
        <View style={styles.permissionBackRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
            style={styles.lightBackBtn}
          >
            <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
          </Pressable>
        </View>
        <View style={styles.permissionCenter}>
          <EmptyState
            icon={<Camera size={24} color={colors.primary} strokeWidth={1.75} />}
            title={t('upload.permissionTitle')}
            description={t('upload.permissionBody')}
            actionLabel={t('upload.grantPermission')}
            onAction={() => {
              void requestPermission();
            }}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <GestureDetector gesture={pinchGesture}>
        <View style={StyleSheet.absoluteFill}>
          <CameraView
            ref={cameraRef}
            facing="back"
            flash={flash}
            zoom={zoom}
            responsiveOrientationWhenOrientationLocked
            onResponsiveOrientationChanged={({ orientation }) =>
              setDeviceOrientation(orientation)
            }
            onCameraReady={() => setCameraReady(true)}
            style={StyleSheet.absoluteFill}
          />
        </View>
      </GestureDetector>

      <View
        pointerEvents="box-none"
        style={[
          styles.overlay,
          {
            paddingTop: Math.max(insets.top, spacing.md),
            paddingBottom: Math.max(insets.bottom, spacing.lg),
          },
        ]}
      >
        <View style={styles.topControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.hudBtn,
              hudRotateStyle,
              pressed && styles.hudBtnPressed,
            ]}
          >
            <ArrowLeft size={20} color={colors.surface} strokeWidth={1.75} />
          </Pressable>

          <View style={styles.topRightGroup}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('upload.flashAria', { mode: flashLabel })}
              onPress={cycleFlash}
              style={({ pressed }) => [
                styles.flashPill,
                hudRotateStyle,
                pressed && styles.hudBtnPressed,
              ]}
            >
              {flash === 'off' ? (
                <ZapOff size={16} color={colors.surface} strokeWidth={1.75} />
              ) : (
                <Zap size={16} color={colors.surface} strokeWidth={1.75} />
              )}
              <Text style={styles.flashText}>{flashLabel}</Text>
            </Pressable>

            {capturedCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.replace('/upload')}
                style={({ pressed }) => [
                  styles.counterPill,
                  hudRotateStyle,
                  pressed && styles.counterPillPressed,
                ]}
              >
                <Text style={styles.counterText}>{capturedCount}</Text>
                <Check size={15} color={colors.surface} strokeWidth={1.75} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.bottomControls}>
          {captureError ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setCaptureError(null)}
              style={styles.errorPill}
            >
              <Text style={styles.errorPillText}>{captureError}</Text>
            </Pressable>
          ) : null}

          <View style={styles.zoomBar}>
            {ZOOM_PRESETS.map((preset) => {
              const isActive = Math.abs(zoom - preset.value) < 0.04;
              return (
                <Pressable
                  key={preset.label}
                  accessibilityRole="button"
                  accessibilityLabel={t('upload.zoomAria', { label: preset.label })}
                  onPress={() => handleSelectZoomPreset(preset.value)}
                  style={({ pressed }) => [
                    styles.zoomPill,
                    isActive && styles.zoomPillActive,
                    hudRotateStyle,
                    pressed && styles.hudBtnPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.zoomPillText,
                      isActive && styles.zoomPillTextActive,
                    ]}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.modeBanner}>
            <Text style={styles.modeText}>{t('upload.cameraHint')}</Text>
          </View>

          <View style={styles.shutterRow}>
            <View style={styles.sideSlot}>
              {capturedCount > 0 ? (
                <Button
                  label={t('upload.queueButton')}
                  size="sm"
                  variant="secondary"
                  onPress={() => router.replace('/upload')}
                />
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('upload.takePhoto')}
              disabled={!cameraReady || capturing}
              onPress={handleCapture}
              style={({ pressed }) => [
                styles.shutterOuter,
                pressed && styles.shutterPressed,
                (!cameraReady || capturing) && styles.shutterBusy,
              ]}
            >
              <View style={styles.shutterInner} />
            </Pressable>

            <View style={styles.sideSlot} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  permissionScreen: {
    flex: 1,
    backgroundColor: colors.canvas,
    paddingHorizontal: spacing.md,
  },
  permissionBackRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  lightBackBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionCenter: {
    flex: 1,
    justifyContent: 'center',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
  },
  topControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  hudBtn: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    backgroundColor: 'rgba(17, 28, 45, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudBtnPressed: {
    backgroundColor: 'rgba(17, 28, 45, 0.85)',
  },
  flashPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    backgroundColor: 'rgba(17, 28, 45, 0.65)',
  },
  flashText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.surface,
  },
  counterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  counterPillPressed: {
    backgroundColor: colors.primaryHover,
  },
  counterText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    color: colors.surface,
  },
  bottomControls: {
    gap: spacing.md,
    alignItems: 'center',
  },
  zoomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: 'rgba(17, 28, 45, 0.65)',
  },
  zoomPill: {
    width: 38,
    height: 38,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomPillActive: {
    backgroundColor: colors.primary,
  },
  zoomPillText: {
    fontFamily: fontFamilies.monoBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: colors.surface,
  },
  zoomPillTextActive: {
    color: colors.surface,
  },
  errorPill: {
    backgroundColor: 'rgba(220, 38, 38, 0.9)',
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxWidth: '90%',
  },
  errorPillText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.surface,
    textAlign: 'center',
  },
  modeBanner: {
    backgroundColor: 'rgba(17, 28, 45, 0.68)',
    borderRadius: radii.full,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  modeText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.surface,
    textAlign: 'center',
  },
  shutterRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sideSlot: {
    width: 80,
    alignItems: 'flex-start',
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: radii.full,
    borderWidth: 4,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  shutterPressed: {
    transform: [{ scale: 0.94 }],
  },
  shutterBusy: {
    opacity: 0.6,
  },
  shutterInner: {
    width: '100%',
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
});
