import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { deleteAsync, getInfoAsync } from './fs-auth';
import { inferDocumentSourceType } from './upload-queue';
import {
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_IMAGE_SIZE_BYTES,
  type MediaSourceType,
} from '../types/api';

export interface PickedPhotoAsset {
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface PickedDocumentAsset {
  uri: string;
  fileName: string;
  mimeType: string;
  sourceType: Exclude<MediaSourceType, 'image'>;
  sizeBytes: number;
}

export async function resolveFileSizeBytes(
  uri: string,
  knownSize?: number | null,
): Promise<number> {
  if (typeof knownSize === 'number' && knownSize > 0) {
    return knownSize;
  }
  const info = await getInfoAsync(uri);
  if (info.exists && typeof info.size === 'number') {
    return info.size;
  }
  return 0;
}

export async function pickGalleryPhotos(): Promise<{
  canceled: boolean;
  photos: PickedPhotoAsset[];
  oversizedCount: number;
}> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Photo library permission is required to choose lecture photos.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    quality: 0.9,
  });

  if (result.canceled || !result.assets?.length) {
    return { canceled: true, photos: [], oversizedCount: 0 };
  }

  const photos: PickedPhotoAsset[] = [];
  let oversizedCount = 0;

  for (let i = 0; i < result.assets.length; i += 1) {
    const asset = result.assets[i];
    const sizeBytes = await resolveFileSizeBytes(asset.uri, asset.fileSize);
    if (sizeBytes > MAX_IMAGE_SIZE_BYTES) {
      oversizedCount += 1;
      continue;
    }
    const fileName =
      asset.fileName ||
      asset.uri.split('/').pop() ||
      `photo_${Date.now()}_${i + 1}.jpg`;
    photos.push({
      uri: asset.uri,
      fileName,
      mimeType: asset.mimeType || 'image/jpeg',
      sizeBytes,
    });
  }

  return { canceled: false, photos, oversizedCount };
}

export async function pickDocumentAsset(): Promise<{
  canceled: boolean;
  document: PickedDocumentAsset | null;
}> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.length) {
    return { canceled: true, document: null };
  }

  const asset = result.assets[0];
  const sourceType = inferDocumentSourceType(asset.name, asset.mimeType);
  if (!sourceType) {
    await deleteAsync(asset.uri, { idempotent: true }).catch(() => {});
    throw new Error('Only PDF, DOCX, and PPTX documents are supported.');
  }

  const sizeBytes = await resolveFileSizeBytes(asset.uri, asset.size);
  if (sizeBytes > MAX_DOCUMENT_SIZE_BYTES) {
    await deleteAsync(asset.uri, { idempotent: true }).catch(() => {});
    throw new Error(`"${asset.name}" exceeds the 25 MB document limit.`);
  }

  return {
    canceled: false,
    document: {
      uri: asset.uri,
      fileName: asset.name,
      mimeType: asset.mimeType || 'application/octet-stream',
      sourceType,
      sizeBytes,
    },
  };
}
