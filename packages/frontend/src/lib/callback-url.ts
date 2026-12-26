export function isAllowedCallbackUrl(callback: string): boolean {
  try {
    const url = new URL(callback);
    const hostname = url.hostname.toLowerCase();
    const isLoopback =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname.endsWith(".localhost");

    return url.protocol === "https:" || (url.protocol === "http:" && isLoopback);
  } catch {
    return false;
  }
}

export function getCallbackUrlError(callback: string): string | null {
  try {
    const url = new URL(callback);
    const hostname = url.hostname.toLowerCase();
    const isLoopback =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname.endsWith(".localhost");

    if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) {
      return "Invalid callback URL: HTTPS is required";
    }

    return null;
  } catch {
    return "Invalid callback URL";
  }
}

/**
 * Builds the callback URL that tells the app the user cancelled.
 * Returns null unless the client opted in (`return_errors=1`, sent by
 * @atpassport/client >= 1.0) and supplied an atpstate, so older clients never
 * receive a callback without a handle.
 */
export function getCancelCallbackUrl(
  callback: string | undefined,
  atpstate: string | undefined,
  returnErrors: string | undefined,
): string | null {
  if (!callback || !atpstate || returnErrors !== '1') return null;
  if (!isAllowedCallbackUrl(callback)) return null;

  const url = new URL(callback);
  url.searchParams.set('error', 'access_denied');
  url.searchParams.set('atpstate', atpstate);
  return url.toString();
}

export interface CallbackIdentity {
  handle: string;
  did: string;
  pdsUrl: string;
}

/**
 * Builds the success callback URL. The parameter set (`username`, `handle`,
 * `did`, `pdsurl`, `atpstate`) is the public protocol read by every
 * @atpassport/client release, including 0.2.x, so do not rename or remove
 * any of them. Query parameters already on `callback` (the app's custom
 * parameters) are kept.
 */
export function buildSuccessCallbackUrl(
  callback: string,
  identity: CallbackIdentity,
  atpstate: string | null | undefined,
): string {
  if (!isAllowedCallbackUrl(callback)) {
    throw new Error('Invalid callback URL');
  }
  const url = new URL(callback);
  url.searchParams.set('username', identity.handle);
  url.searchParams.set('handle', identity.handle);
  url.searchParams.set('did', identity.did);
  url.searchParams.set('pdsurl', identity.pdsUrl);
  if (atpstate) {
    url.searchParams.set('atpstate', atpstate);
  }
  return url.toString();
}
