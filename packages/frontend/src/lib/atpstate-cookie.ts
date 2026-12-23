import type { AtpstateCookieOptions } from '@atpassport/client/core';

/**
 * Cookie options for the atpstate helpers of @atpassport/client.
 * Production (https) keeps the SDK default `__Host-atpstate`, which sibling
 * subdomains cannot overwrite. `__Host-` cookies require https, so plain-http
 * development and E2E (http://localhost) fall back to `atpstate`.
 *
 * @param protocol `"https:"`/`"http:"` (location.protocol) or `"https"`/`"http"`.
 */
export function atpstateCookieOptions(protocol: string): AtpstateCookieOptions {
  return protocol.replace(/:$/, '') === 'https' ? {} : { name: 'atpstate' };
}
