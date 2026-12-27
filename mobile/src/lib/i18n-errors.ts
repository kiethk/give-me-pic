import type { TranslateFn, TranslationKey } from './i18n';

export function localizeClientMediaError(
  err: unknown,
  t: TranslateFn,
  fallbackKey: TranslationKey,
): string {
  if (!(err instanceof Error)) return t(fallbackKey);
  const msg = err.message;
  if (msg === 'Photo library permission is required to choose lecture photos.') {
    return t('upload.photoPermissionRequired');
  }
  if (msg === 'Only PDF, DOCX, and PPTX documents are supported.') {
    return t('upload.onlySupportedDocs');
  }
  if (
    msg.includes('exceeds the 25 MB document limit') ||
    msg === 'Document exceeds the 25 MB maximum size limit.'
  ) {
    return t('upload.docTooLarge');
  }
  if (msg === 'Photo exceeds the 20 MB maximum size limit.') {
    return t('upload.photoTooLarge');
  }
  if (msg === 'Document uploads require an internet connection.') {
    return t('upload.docRequiresOnline');
  }
  if (msg === 'Device persistent document directory is unavailable.') {
    return t('upload.storageUnavailable');
  }
  return msg || t(fallbackKey);
}
