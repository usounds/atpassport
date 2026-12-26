import { buildSuccessCallbackUrl, type CallbackIdentity } from './callback-url';

const DEPARTURE_DELAY_MS = 460;

/**
 * Schedules a replacement redirect to the verified app callback URL after the
 * departure animation (or immediately when reduced motion is preferred).
 * Returns a cleanup callback to cancel pending navigation on unmount.
 */
export function scheduleCallbackRedirect(
  callback: string,
  identity: CallbackIdentity,
  atpstate: string | null | undefined,
): () => void {
  let cancelled = false;
  let timer: number | undefined;

  try {
    const url = buildSuccessCallbackUrl(callback, identity, atpstate);
    if (window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      timer = window.setTimeout(() => {
        if (!cancelled) {
          window.location.replace(url);
        }
      }, DEPARTURE_DELAY_MS);
    } else {
      window.location.replace(url);
    }
  } catch (e) {
    console.error('Failed to construct redirect URL', e);
  }

  return () => {
    cancelled = true;
    if (timer !== undefined) {
      window.clearTimeout(timer);
    }
  };
}
