import { apiFetch } from './api-client';
import type { CreateSubjectInput, Subject, UpdateSubjectInput } from '../types/api';

export function listSubjects(): Promise<Subject[]> {
  return apiFetch<Subject[]>('/api/subjects', { method: 'GET' });
}

export function getSubject(id: string): Promise<Subject> {
  return apiFetch<Subject>(`/api/subjects/${encodeURIComponent(id)}`, { method: 'GET' });
}

export function createSubject(input: CreateSubjectInput): Promise<Subject> {
  return apiFetch<Subject>('/api/subjects', {
    method: 'POST',
    body: input,
  });
}

export function updateSubject(id: string, input: UpdateSubjectInput): Promise<Subject> {
  return apiFetch<Subject>(`/api/subjects/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: input,
  });
}

export function archiveSubject(id: string): Promise<void> {
  return apiFetch<void>(`/api/subjects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
