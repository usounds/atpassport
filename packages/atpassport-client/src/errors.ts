/**
 * Machine-readable error codes thrown by this library.
 * Branch on `error.code` rather than on `error.message`; messages may change.
 */
export type AtPassportErrorCode =
  /** Options are invalid (e.g. `callbackUrl` is not an absolute URL, unsupported `lang`, bad cookie option). */
  | "invalid_options"
  /** A reserved callback parameter name was used in `requiredParams` or custom parameters. */
  | "reserved_param"
  /** One or more `requiredParams` are missing or empty. */
  | "missing_params"
  /** The callback URL's origin or pathname does not match `callbackUrl`. */
  | "callback_mismatch"
  /** `atpstate` is missing from the callback URL, or no expected state was supplied. */
  | "missing_state"
  /** `atpstate` in the callback URL does not match the expected state (possible CSRF). */
  | "state_mismatch"
  /** The callback URL is not absolute, or lacks a valid `username`/`handle`, `did`, or `pdsurl`. */
  | "invalid_callback"
  /** The user cancelled on @passport (`error=access_denied` in the callback). */
  | "access_denied"
  /** @passport returned an error other than `access_denied`. See `error.serviceError`. */
  | "service_error"
  /** A FedCM handle-assist token could not be parsed. */
  | "invalid_token"
  /** The Web Crypto API needed to generate `atpstate` is unavailable. */
  | "crypto_unavailable"
  /** Boarding Gate handshake could not start (e.g. `window.opener` is missing or closed). */
  | "boarding_unavailable"
  /** Boarding Gate timed out waiting for the ticket message from @passport. */
  | "boarding_timeout"
  /** Boarding Gate ticket is missing, malformed, expired, already consumed, or invalid. */
  | "invalid_ticket"
  /** Request `Origin` or `Sec-Fetch-*` header did not match the configured @passport origin. */
  | "invalid_origin"
  /** Callback request used an HTTP method other than GET or POST. */
  | "method_not_allowed";

/**
 * Error thrown by @atpassport/client. Inspect `code` to handle specific failures.
 */
export class AtPassportError extends Error {
  readonly code: AtPassportErrorCode;
  /**
   * The `error` value from the callback, set for `access_denied` and
   * `service_error`. Only plain codes matching `/^[a-z0-9_]{1,64}$/` are
   * exposed; anything else leaves this undefined. Undefined for errors raised
   * by this library.
   */
  readonly serviceError?: string;

  constructor(
    code: AtPassportErrorCode,
    message: string,
    options?: { cause?: unknown; serviceError?: string },
  ) {
    super(message, options);
    this.name = "AtPassportError";
    this.code = code;
    if (options?.serviceError !== undefined) this.serviceError = options.serviceError;
  }
}
