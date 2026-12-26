import { buildSuccessCallbackUrl, type CallbackIdentity } from './callback-url';

export type ExpressDelay = 'normal' | 'long';

export const EXPRESS_DELAY_MS: Record<ExpressDelay, number> = {
  normal: 2000,
  long: 4000,
};

export const DEPARTURE_DELAY_MS = 460;
export const EXPRESS_DEPARTURE_DELAY_MS = EXPRESS_DELAY_MS.normal;

export function getExpressDelayMs(delay?: ExpressDelay | null): number {
  return delay === 'long' ? EXPRESS_DELAY_MS.long : EXPRESS_DELAY_MS.normal;
}

export interface RedirectScheduleOptions {
  delayMs?: number;
  alwaysWait?: boolean;
}

/**
 * Schedules a replacement redirect to the verified app callback URL after the
 * departure delay (or immediately when reduced motion is preferred unless
 * `alwaysWait` is set to preserve an interactive grace period).
 * Returns a cleanup callback to cancel pending navigation on unmount.
 */
export function scheduleCallbackRedirect(
  callback: string,
  identity: CallbackIdentity,
  atpstate: string | null | undefined,
  options: RedirectScheduleOptions = {},
): () => void {
  const { delayMs = DEPARTURE_DELAY_MS, alwaysWait = false } = options;
  let cancelled = false;
  let timer: number | undefined;

  try {
    const url = buildSuccessCallbackUrl(callback, identity, atpstate);
    const shouldDelay =
      alwaysWait || Boolean(window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches);

    if (shouldDelay && delayMs > 0) {
      timer = window.setTimeout(() => {
        if (!cancelled) {
          window.location.replace(url);
        }
      }, delayMs);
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
