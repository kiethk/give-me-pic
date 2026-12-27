import { Platform } from 'react-native';
import {
  EncodingType,
  cacheDirectory,
  deleteAsync,
  makeDirectoryAsync,
  shareCachedFile,
  writeAsStringAsync,
} from './fs-auth';
import { buildGuidePrintHtml } from './guide-markdown';

function toSafeExportSlug(title: string): string {
  const slug = (title ?? '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  return slug || 'study-guide';
}

export async function exportGuideAsMarkdown(
  title: string,
  markdown: string,
): Promise<void> {
  const safeName = toSafeExportSlug(title);
  const fileName = `${safeName}.md`;

  if (Platform.OS === 'web') {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      throw new Error('Markdown export is unavailable in this environment.');
    }
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 60_000);
    return;
  }

  if (!cacheDirectory) {
    throw new Error('Device cache directory is unavailable.');
  }

  const exportsDir = `${cacheDirectory}exports/`;
  await makeDirectoryAsync(exportsDir, { intermediates: true });
  const uri = `${exportsDir}${fileName}`;

  try {
    await writeAsStringAsync(uri, markdown, { encoding: EncodingType.UTF8 });
    await shareCachedFile(uri, 'text/markdown', 'net.daringfireball.markdown');
  } finally {
    await deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}

export async function exportGuideAsPdf(
  title: string,
  markdown: string,
  cropDataUris: Record<string, string>,
  lang: string = 'en',
): Promise<void> {
  const html = buildGuidePrintHtml(title, markdown, cropDataUris, lang);

  if (Platform.OS === 'web') {
    if (typeof document === 'undefined') {
      throw new Error('PDF export is unavailable in this environment.');
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let cleanedUp = false;

    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      try {
        win.addEventListener('afterprint', cleanup, { once: true });
        win.focus();
        win.print();
      } catch {
        cleanup();
        return;
      }
      fallbackTimer = setTimeout(cleanup, 60_000);
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
    return;
  }

  const Print = require('expo-print') as typeof import('expo-print');
  let uri: string | null = null;
  try {
    const result = await Print.printToFileAsync({ html });
    uri = result.uri;
    await shareCachedFile(uri, 'application/pdf', 'com.adobe.pdf');
  } finally {
    if (uri) {
      await deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}
