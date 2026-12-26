import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import type { WebView as WebViewComponent, WebViewMessageEvent } from 'react-native-webview';
import { KATEX_OFFLINE_CSS } from '../lib/katex-offline-assets.ts';
import {
  DAYLIGHT_PAPER_MARKDOWN_CSS,
  buildOfflineKatexDocumentHtml,
  hasRichMarkdownOrMath,
  renderMarkdownMathToHtml,
  stripMarkdownImages,
} from '../lib/markdown-math.ts';
import { colors, fontFamilies, typography } from '../theme/tokens.ts';

const NativeWebView: typeof WebViewComponent | null =
  Platform.OS === 'web'
    ? null
    : (require('react-native-webview') as { WebView: typeof WebViewComponent }).WebView;

const LOCAL_BASE_URL = 'https://local.givemepic.invalid/';
const WEB_STYLE_ELEMENT_ID = 'gmp-katex-offline-css';
const DEFAULT_WEBVIEW_HEIGHT = 44;
const MAX_WEBVIEW_HEIGHT = 12_000;

export interface MathMarkdownViewProps {
  content: string;
  streaming?: boolean;
  compact?: boolean;
}

function deriveStableNonce(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    const code = seed.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `gmp${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

interface TextSegment {
  text: string;
  bold: boolean;
}

function parsePlainSegments(raw: string): TextSegment[] {
  const cleaned = stripMarkdownImages(raw.replace(/\r\n?/g, '\n'))
    .replace(/^[ \t]*[-*][ \t]+/gm, '• ');

  const segments: TextSegment[] = [];
  const regex = /\*\*([^*\n]+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: cleaned.slice(lastIndex, match.index), bold: false });
    }
    segments.push({ text: match[1], bold: true });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < cleaned.length) {
    segments.push({ text: cleaned.slice(lastIndex), bold: false });
  }

  return segments.length > 0 ? segments : [{ text: cleaned, bold: false }];
}

function ensureWebKatexStylesInjected(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return;
  }
  if (document.getElementById(WEB_STYLE_ELEMENT_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = WEB_STYLE_ELEMENT_ID;
  style.textContent = `${KATEX_OFFLINE_CSS}\n${DAYLIGHT_PAPER_MARKDOWN_CSS}`;
  document.head.appendChild(style);
}

function MathMarkdownViewInner({
  content,
  streaming = false,
  compact = false,
}: MathMarkdownViewProps) {
  const instanceId = useId();
  const isRich = useMemo(
    () => !streaming && hasRichMarkdownOrMath(content),
    [content, streaming],
  );

  const bodyHtml = useMemo(
    () => (isRich ? renderMarkdownMathToHtml(content) : ''),
    [content, isRich],
  );

  const nonce = useMemo(() => {
    if (!isRich) return '';
    const rand = `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    return deriveStableNonce(`${instanceId}:${rand}:${bodyHtml.length}`);
  }, [bodyHtml, instanceId, isRich]);

  const documentHtml = useMemo(
    () =>
      isRich && Platform.OS !== 'web'
        ? buildOfflineKatexDocumentHtml(bodyHtml, nonce, { compact })
        : '',
    [bodyHtml, compact, isRich, nonce],
  );

  const webViewSource = useMemo(
    () => ({ html: documentHtml, baseUrl: LOCAL_BASE_URL }),
    [documentHtml],
  );

  const [webViewHeight, setWebViewHeight] = useState(DEFAULT_WEBVIEW_HEIGHT);

  useEffect(() => {
    if (isRich && Platform.OS === 'web') {
      ensureWebKatexStylesInjected();
    }
  }, [isRich]);

  const handleWebViewMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        height?: unknown;
      };
      if (
        payload?.type === 'height' &&
        typeof payload.height === 'number' &&
        Number.isFinite(payload.height)
      ) {
        const nextHeight = Math.min(
          MAX_WEBVIEW_HEIGHT,
          Math.max(24, Math.ceil(payload.height) + 4),
        );
        setWebViewHeight((prev) => (Math.abs(prev - nextHeight) >= 1 ? nextHeight : prev));
      }
    } catch {
      // Ignore malformed messages from WebView
    }
  }, []);

  const handleShouldStartLoad = useCallback(
    (req: { url: string }) =>
      req.url === 'about:blank' || req.url.startsWith(LOCAL_BASE_URL),
    [],
  );

  const plainSegments = useMemo(
    () => (isRich ? [] : parsePlainSegments(content)),
    [content, isRich],
  );

  if (!isRich) {
    return (
      <Text
        selectable
        style={[styles.plainText, compact ? styles.plainTextCompact : null]}
      >
        {plainSegments.map((seg, idx) =>
          seg.bold ? (
            <Text key={idx} style={styles.boldText}>
              {seg.text}
            </Text>
          ) : (
            <React.Fragment key={idx}>{seg.text}</React.Fragment>
          ),
        )}
      </Text>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webContainer}>
        {React.createElement('div', {
          className: compact ? 'gmp-md-body gmp-md-compact' : 'gmp-md-body',
          style: compact ? { textAlign: 'left', width: '100%' } : { width: '100%' },
          dangerouslySetInnerHTML: { __html: bodyHtml },
        })}
      </View>
    );
  }

  if (!NativeWebView) {
    return null;
  }

  return (
    <View style={[styles.nativeContainer, { height: webViewHeight }]}>
      <NativeWebView
        originWhitelist={['*']}
        source={webViewSource}
        nestedScrollEnabled={false}
        scrollEnabled={false}
        javaScriptEnabled
        allowFileAccess={false}
        allowUniversalAccessFromFileURLs={false}
        mixedContentMode="never"
        setSupportMultipleWindows={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        onShouldStartLoadWithRequest={handleShouldStartLoad}
        onMessage={handleWebViewMessage}
        style={styles.webView}
      />
    </View>
  );
}

export const MathMarkdownView = React.memo(MathMarkdownViewInner);
export default MathMarkdownView;

const styles = StyleSheet.create({
  plainText: {
    ...typography.body,
    color: colors.ink,
  },
  plainTextCompact: {
    ...typography.bodySm,
    color: colors.ink,
  },
  boldText: {
    fontFamily: fontFamilies.bold,
    color: colors.ink,
  },
  webContainer: {
    width: '100%',
  },
  nativeContainer: {
    width: '100%',
    overflow: 'hidden',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
