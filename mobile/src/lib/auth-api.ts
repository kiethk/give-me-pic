import { apiFetch } from './api-client';
import type { UiLocale } from './i18n-engine';
import type { AuthResponse, MessageResponse, UserProfile } from '../types/api';

export function loginRequest(email: string, password: string): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/login', {
    method: 'POST',
    skipAuth: true,
    body: { email, password },
  });
}

export function googleLoginRequest(
  idToken: string,
  termsAccepted?: boolean,
): Promise<AuthResponse> {
  const body = termsAccepted === undefined ? { idToken } : { idToken, termsAccepted };
  return apiFetch<AuthResponse>('/api/auth/google', {
    method: 'POST',
    skipAuth: true,
    body,
  });
}

export function registerRequest(
  email: string,
  password: string,
  displayName: string,
  termsAccepted: boolean,
): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/register', {
    method: 'POST',
    skipAuth: true,
    body: { email, password, displayName, termsAccepted },
  });
}

export function deleteAccountRequest(payload: {
  currentPassword?: string;
  googleIdToken?: string;
  confirmationText: string;
}): Promise<void> {
  return apiFetch<void>('/api/auth/account', {
    method: 'DELETE',
    body: payload,
  });
}

export function forgotPasswordRequest(email: string): Promise<MessageResponse> {
  return apiFetch<MessageResponse>('/api/auth/forgot-password', {
    method: 'POST',
    skipAuth: true,
    body: { email },
  });
}

export function resetPasswordRequest(
  token: string,
  newPassword: string,
): Promise<MessageResponse> {
  return apiFetch<MessageResponse>('/api/auth/reset-password', {
    method: 'POST',
    skipAuth: true,
    body: { token, newPassword },
  });
}

export function getMeRequest(): Promise<UserProfile> {
  return apiFetch<UserProfile>('/api/auth/me', {
    method: 'GET',
  });
}

export function logoutRequest(refreshToken: string | null): Promise<void> {
  return apiFetch<void>('/api/auth/logout', {
    method: 'POST',
    skipAuth: true,
    body: refreshToken ? { refreshToken } : undefined,
  });
}

export function updateLanguageRequest(language: UiLocale): Promise<UserProfile> {
  return apiFetch<UserProfile>('/api/auth/language', {
    method: 'PATCH',
    body: { language },
  });
}
