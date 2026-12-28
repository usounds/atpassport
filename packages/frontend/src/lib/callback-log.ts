import { AtPassportError } from '@atpassport/client/core';

/**
 * Failures caused by the visitor or their browser, not by this server:
 * another login started in a different tab, an expired cookie, a forged or
 * edited callback. They are expected and need no stack trace.
 */
const VISITOR_CAUSED = new Set(['missing_state', 'state_mismatch', 'invalid_callback']);

/**
 * Logs a parseCallback failure at the right level, so real failures stay
 * visible in the error logs:
 * - `access_denied` (the user cancelled): not logged
 * - visitor-caused failures: one warning line with the code
 * - anything else (misconfiguration, bugs): error with the stack trace
 */
export function logCallbackError(context: string, error: unknown): void {
  if (error instanceof AtPassportError) {
    if (error.code === 'access_denied') return;
    if (VISITOR_CAUSED.has(error.code)) {
      console.warn('[%s] callback rejected: %s', context, error.code);
      return;
    }
  }
  console.error('[%s] parseCallback failed:', context, error);
}
