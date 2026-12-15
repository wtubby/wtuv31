/**
 * Validate redirect URL to prevent open redirect attacks.
 * Only allow same-origin relative paths starting with '/'.
 */
export function getSafeRedirectUrl(
  redirect: string | null | undefined,
  fallback = '/',
): string {
  if (!redirect?.startsWith('/')) return fallback;
  if (redirect.startsWith('//')) return fallback;

  try {
    const parsed = new URL(redirect, window.location.origin);
    if (parsed.origin !== window.location.origin) return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
