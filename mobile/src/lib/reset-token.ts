export function extractResetToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  // Handle pasted full web or custom-scheme reset URLs (?token=...)
  if (trimmed.includes('://') || trimmed.includes('token=')) {
    try {
      const normalized = trimmed.includes('://')
        ? trimmed
        : `https://local.invalid/?${trimmed.replace(/^\?/, '')}`;
      const parsed = new URL(normalized);
      const tokenParam = parsed.searchParams.get('token');
      if (tokenParam) {
        return tokenParam.trim();
      }
    } catch {
      const match = trimmed.match(/[?&]token=([^&\s]+)/);
      if (match?.[1]) {
        return decodeURIComponent(match[1]).trim();
      }
    }
  }

  return trimmed;
}
