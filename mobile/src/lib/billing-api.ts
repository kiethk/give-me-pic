import { Platform } from 'react-native';
import { apiFetch } from './api-client';
import { getInfoAsync, uploadAuthenticatedMultipart } from './fs-auth';
import {
  MAX_AVATAR_SIZE_BYTES,
  type BillingOrder,
  type BillingPlanCode,
  type BillingSummary,
  type SetPasswordInput,
  type UpdateProfileInput,
  type UserProfile,
} from '../types/api';

function assertAvatarSizeWithinLimit(sizeBytes: number | null | undefined): void {
  if (typeof sizeBytes === 'number' && sizeBytes > MAX_AVATAR_SIZE_BYTES) {
    throw new Error('Avatar image must be 5 MB or smaller.');
  }
}

export function getBillingSummary(): Promise<BillingSummary> {
  return apiFetch<BillingSummary>('/api/billing/summary', {
    method: 'GET',
  });
}

export function createBillingOrder(plan: BillingPlanCode): Promise<BillingOrder> {
  return apiFetch<BillingOrder>('/api/billing/orders', {
    method: 'POST',
    body: { plan },
  });
}

export function getBillingOrderStatus(orderCode: number): Promise<BillingOrder> {
  return apiFetch<BillingOrder>(`/api/billing/orders/${encodeURIComponent(String(orderCode))}`, {
    method: 'GET',
  });
}

export function updateProfileRequest(payload: UpdateProfileInput): Promise<UserProfile> {
  return apiFetch<UserProfile>('/api/auth/me', {
    method: 'PATCH',
    body: {
      displayName: payload.displayName,
      avatarUrl: payload.avatarUrl,
    },
  });
}

export async function uploadAvatarRequest(file: {
  uri: string;
  name: string;
  mimeType: string;
  sizeBytes?: number | null;
}): Promise<UserProfile> {
  assertAvatarSizeWithinLimit(file.sizeBytes);

  if (Platform.OS === 'web') {
    const response = await fetch(file.uri);
    if (!response.ok) {
      throw new Error('Unable to read selected image.');
    }
    const blob = await response.blob();
    assertAvatarSizeWithinLimit(blob.size);
    const formData = new FormData();
    formData.append('file', blob, file.name || 'avatar.jpg');
    return apiFetch<UserProfile>('/api/auth/avatar', {
      method: 'POST',
      body: formData,
    });
  }

  if (file.sizeBytes == null) {
    const info = await getInfoAsync(file.uri);
    if (info.exists && 'size' in info && typeof info.size === 'number') {
      assertAvatarSizeWithinLimit(info.size);
    }
  }

  const rawBody = await uploadAuthenticatedMultipart(
    '/api/auth/avatar',
    file.uri,
    'file',
    file.mimeType || 'image/jpeg',
  );
  return JSON.parse(rawBody) as UserProfile;
}

export function setOrChangePasswordRequest(payload: SetPasswordInput): Promise<UserProfile> {
  return apiFetch<UserProfile>('/api/auth/password', {
    method: 'POST',
    body: payload,
  });
}
