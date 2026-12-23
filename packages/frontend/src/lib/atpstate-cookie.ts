export const ATPSTATE_COOKIE = 'atpstate';

/**
 * Stores the @passport atpstate so the callback page can verify it.
 * Client-side only; the callback reads it on the server via `cookies()`.
 */
export function saveAtpstateCookie(atpstate: string) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${ATPSTATE_COOKIE}=${encodeURIComponent(atpstate)}; Path=/; Max-Age=600; SameSite=Lax${secure}`;
}
