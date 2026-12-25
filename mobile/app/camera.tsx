import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, type FlashMode, useCameraPermissions } from 'expo-camera';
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
import { useUploadQueue } from '../src/context/UploadQueueContext';
import { resolveFileSizeBytes } from '../src/lib/media-picker';
import { colors, fontFamilies, radii, spacing } from '../src/theme/tokens';

const FLASH_CYCLE: FlashMode[] = ['off', 'on', 'auto'];

export default function CameraCaptureScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const { destinationSubjectId, enqueuePhoto } = useUploadQueue();

  const [cameraReady, setCameraReady] = useState(false);
  const [flash, setFlash] = useState<FlashMode>('off');
  const [capturing, setCapturing] = useState(false);
  const [capturedCount, setCapturedCount] = useState(0);
  const [captureError, setCaptureError] = useState<string | null>(null);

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
        throw new Error('Camera did not return a photo.');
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
      setCaptureError(
        err instanceof Error ? err.message : 'Unable to capture photo.',
      );
    } finally {
      setCapturing(false);
    }
  };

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
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={styles.lightBackBtn}
          >
            <ArrowLeft size={20} color={colors.ink} strokeWidth={1.75} />
          </Pressable>
        </View>
        <View style={styles.permissionCenter}>
          <EmptyState
            icon={<Camera size={24} color={colors.primary} strokeWidth={1.75} />}
            title="Camera access needed"
            description="Allow camera permission to capture lecture whiteboards and slides directly into your study queue."
            actionLabel="Allow camera"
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
      <CameraView
        ref={cameraRef}
        facing="back"
        flash={flash}
        onCameraReady={() => setCameraReady(true)}
        style={StyleSheet.absoluteFill}
      />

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
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.hudBtn, pressed && styles.hudBtnPressed]}
          >
            <ArrowLeft size={20} color={colors.surface} strokeWidth={1.75} />
          </Pressable>

          <View style={styles.topRightGroup}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Flash ${flash}`}
              onPress={cycleFlash}
              style={({ pressed }) => [styles.flashPill, pressed && styles.hudBtnPressed]}
            >
              {flash === 'off' ? (
                <ZapOff size={16} color={colors.surface} strokeWidth={1.75} />
              ) : (
                <Zap size={16} color={colors.surface} strokeWidth={1.75} />
              )}
              <Text style={styles.flashText}>
                {flash === 'off' ? 'Flash Off' : flash === 'on' ? 'Flash On' : 'Auto'}
              </Text>
            </Pressable>

            {capturedCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.replace('/upload')}
                style={({ pressed }) => [styles.counterPill, pressed && styles.counterPillPressed]}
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

          <View style={styles.modeBanner}>
            <Text style={styles.modeText}>Tap shutter to capture &amp; upload</Text>
          </View>

          <View style={styles.shutterRow}>
            <View style={styles.sideSlot}>
              {capturedCount > 0 ? (
                <Button
                  label="Queue"
                  size="sm"
                  variant="secondary"
                  onPress={() => router.replace('/upload')}
                />
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Take photo"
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
