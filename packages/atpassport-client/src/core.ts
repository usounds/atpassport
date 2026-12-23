import { AtPassportError } from "./errors";

/**
 * Represents a Decentralized Identifier (DID).
 */
export type Did<Method extends string = string> = `did:${Method}:${string}`;

/**
 * Represents a Decentralized Identifier with methods supported in atproto (plc or web).
 */
export type AtprotoDid = Did<'plc' | 'web'>;

/**
 * Represents an account's handle (e.g., 'alice.bsky.social').
 */
export type Handle = `${string}.${string}`;

/**
 * The default production URL of the @passport service.
 */
export const AT_PASSPORT_MAINNET = "https://atpassport.net";

/**
 * Languages supported by the @passport UI.
 */
export type AtPassportLang = "en" | "ja" | "pt" | "de" | "fr" | "es";

const AT_PASSPORT_LANGS: readonly string[] = ["en", "ja", "pt", "de", "fr", "es"] satisfies AtPassportLang[];

export { AtPassportError, type AtPassportErrorCode } from "./errors";
export {
  serializeAtpstateCookie,
  clearAtpstateCookie,
  readAtpstateCookie,
  setAtpstateCookie,
  type AtpstateCookieOptions,
  type AtpstateServerCookieOptions,
} from "./cookie";
export { AtPassportUI } from "./brand";

/**
 * Handle-selection hints returned by FedCM.
 * These values are not authentication credentials and must not be used to
 * establish sessions or authorize requests. Complete atproto OAuth and rely
 * on its verified result.
 */
export interface HandleAssistResult {
  /** DID associated with the selected handle. Unverified until OAuth completes. */
  did: AtprotoDid | string;
  /** Selected handle to use as an input hint for atproto OAuth. */
  username: Handle | string;
  /** Serialized handle-assist payload. Not a bearer token or access token. */
  token: string;
}

export interface HandleAssistOptions {
  targetInput?: HTMLInputElement;
  clientId?: string;
  configURL?: string;
  fallback?: () => HandleAssistResult | null | Promise<HandleAssistResult | null>;
  onError?: (error: unknown) => void;
}

export interface AtPassportFedCmOptions {
  configURL?: string;
  clientId?: string;
}

export type AtPassportHandleAssistOptions = Pick<
  HandleAssistOptions,
  "targetInput" | "fallback" | "onError"
>;

type IdentityCredentialResult = Credential & {
  token?: unknown;
};

const DID_PATTERN = /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/;
const HANDLE_PATTERN = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

export function parseHandleAssistToken(token: string): HandleAssistResult {
  const invalid = () => new AtPassportError("invalid_token", "Invalid @passport handle assist token.");

  if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
    throw invalid();
  }

  let payload: unknown;
  try {
    payload = JSON.parse(token);
  } catch {
    throw invalid();
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("v" in payload) ||
    payload.v !== 1 ||
    !("did" in payload) ||
    typeof payload.did !== "string" ||
    !DID_PATTERN.test(payload.did) ||
    !("username" in payload) ||
    typeof payload.username !== "string" ||
    !HANDLE_PATTERN.test(payload.username)
  ) {
    throw invalid();
  }

  return {
    did: payload.did,
    username: payload.username.toLowerCase(),
    token,
  };
}

export function fillInputValue(input: HTMLInputElement, value: string) {
  const view = input.ownerDocument.defaultView;
  const nativeInputValueSetter = view
    ? Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, "value")?.set
    : undefined;

  if (nativeInputValueSetter) {
    nativeInputValueSetter.call(input, value);
  } else {
    input.value = value;
  }

  const EventConstructor = view?.Event ?? Event;
  input.dispatchEvent(new EventConstructor("input", { bubbles: true }));
  input.dispatchEvent(new EventConstructor("change", { bubbles: true }));
  input.focus();
}

export function isHandleAssistSupported(): boolean {
  const policy = typeof document !== "undefined"
    ? (document as Document & {
        permissionsPolicy?: { allowsFeature: (feature: string) => boolean };
        featurePolicy?: { allowsFeature: (feature: string) => boolean };
      }).permissionsPolicy ?? (document as Document & {
        featurePolicy?: { allowsFeature: (feature: string) => boolean };
      }).featurePolicy
    : undefined;

  let policyAllowsFedCm = true;
  try {
    policyAllowsFedCm = policy?.allowsFeature("identity-credentials-get") ?? true;
  } catch {
    policyAllowsFedCm = false;
  }

  return (
    policyAllowsFedCm &&
    typeof window !== "undefined" &&
    "IdentityCredential" in window &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials?.get === "function"
  );
}

/**
 * Requests a browser-mediated handle-selection hint.
 * A successful result does not authenticate the user.
 */
export async function requestHandleAssist(
  options: HandleAssistOptions = {},
): Promise<HandleAssistResult | null> {
  if (!isHandleAssistSupported()) {
    return options.fallback ? await options.fallback() : null;
  }

  try {
    const credential = (await navigator.credentials.get({
      identity: {
        context: "use",
        providers: [
          {
            configURL: options.configURL ?? `${AT_PASSPORT_MAINNET}/fedcm/config.json`,
            clientId: options.clientId ?? window.location.origin,
            fields: ["username", "picture"],
          },
        ],
        mode: "active",
      },
    } as CredentialRequestOptions)) as IdentityCredentialResult | null;

    if (!credential || typeof credential.token !== "string") {
      return null;
    }

    const result = parseHandleAssistToken(credential.token);
    if (options.targetInput) {
      fillInputValue(options.targetInput, result.username);
    }
    return result;
  } catch (error) {
    options.onError?.(error);
    const errorName = typeof error === "object" && error !== null && "name" in error
      ? String(error.name)
      : "";
    const shouldFallback =
      error instanceof TypeError ||
      errorName === "NotSupportedError" ||
      errorName === "NetworkError" ||
      errorName === "IdentityCredentialError";
    if (shouldFallback && options.fallback) {
      return await options.fallback();
    }
    return null;
  }
}

/** `error` values exposed via `AtPassportError#serviceError`: lowercase codes like `server_error`. */
const SERVICE_ERROR_PATTERN = /^[a-z0-9_]{1,64}$/;

const RESERVED_CALLBACK_PARAM_KEYS = ["username", "handle", "did", "pdsurl", "atpstate", "error"] as const;

type ReservedCallbackParamKey = typeof RESERVED_CALLBACK_PARAM_KEYS[number];

type ReservedCallbackParamTypeError<Key extends ReservedCallbackParamKey> =
  `Reserved callback parameter "${Key}" cannot be used here`;

/**
 * Key-value pairs to pass through the callback.
 * @passport-owned callback parameters are reserved and must not be supplied here.
 */
export type AtPassportCustomParams = Record<string, string> & {
  [Key in ReservedCallbackParamKey]?: ReservedCallbackParamTypeError<Key>;
};

/**
 * Custom-parameter argument for URL generators.
 * Optional when no `requiredParams` are configured; otherwise an object that
 * must contain every required key.
 */
export type AtPassportCustomParamsArg<R extends string> = [R] extends [never]
  ? [customParams?: AtPassportCustomParams]
  : [customParams: AtPassportCustomParams & Record<R, string>];

/**
 * Options for initializing the AtPassport client.
 *
 * @template R Names of custom parameters that must always be supplied.
 */
export interface AtPassportOptions<R extends string = never> {
  /**
   * The absolute URL of your application where @passport redirects back after handle selection.
   * This URL will receive `username`, `handle`, `did`, `pdsurl`, and `atpstate`.
   */
  callbackUrl: string;

  /**
   * The base URL of the @passport service.
   * Defaults to "https://atpassport.net" if not provided.
   */
  baseUrl?: string;

  /**
   * Preferred language for the @passport UI.
   * If not specified, the service uses its default (usually 'en').
   */
  lang?: AtPassportLang;

  /**
   * Enables FedCM handle input assistance for this client.
   * Pass true to use the configured baseUrl, or override FedCM URLs explicitly.
   */
  fedcm?: boolean | AtPassportFedCmOptions;

  /**
   * Names of custom parameters that must be present when generating URLs and
   * when parsing the callback. Enforced at compile time and at runtime.
   *
   * @example requiredParams: ["returnTo"]
   */
  requiredParams?: readonly R[];
}

/**
 * Result returned by {@link AtPassport.parseCallback}.
 *
 * **Not authentication.** Every field arrives as a URL parameter that the user
 * can edit; `atpstate` only proves the callback belongs to this browser's
 * login attempt. Use `username` as the input to atproto OAuth and trust only
 * the identity OAuth returns. Never create a session from `did` or `username`,
 * and never fetch `pdsUrl` from a server.
 */
export interface AtPassportCallbackResult<R extends string = never> {
  /** Selected handle, lowercased (e.g. `alice.bsky.social`). */
  username: string;
  /** Alias of `username`. */
  handle: string;
  /** DID associated with the handle. Unverified and user-editable; do not use it as an identity. */
  did: string;
  /**
   * PDS URL reported by @passport. Unverified and user-editable. Do not fetch
   * it from a server (SSRF); use the PDS resolved by OAuth.
   */
  pdsUrl: string;
  /** The `atpstate` value that was verified. */
  atpstate: string;
  /**
   * Custom parameters passed through the callback. Not integrity-protected:
   * validate them (e.g. allow only same-site relative paths for `returnTo`).
   */
  customParams: Record<string, string> & Record<R, string>;
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0"));
    return [
      hex.slice(0, 4).join(""),
      hex.slice(4, 6).join(""),
      hex.slice(6, 8).join(""),
      hex.slice(8, 10).join(""),
      hex.slice(10, 16).join(""),
    ].join("-");
  }

  throw new AtPassportError("crypto_unavailable", "Web Crypto API is required to generate atpstate.");
}

function isLoopbackHost(host: string): boolean {
  return host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127(\.\d{1,3}){3}$/.test(host);
}

/** IPv4 literals in private, loopback, link-local, CGNAT, benchmark, multicast or reserved ranges. */
function isNonPublicIpv4(host: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const [a, b] = [Number(match[1]), Number(match[2])];
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && Number(match[3]) === 0) ||
    (a === 198 && (b === 18 || b === 19));
}

/**
 * Accepts only URLs that plausibly point at a public PDS. This narrows, but
 * cannot remove, SSRF risk: a public hostname may still resolve to an
 * internal address. Never fetch `pdsUrl` from a server; use the PDS that
 * atproto OAuth resolves instead.
 *
 * @param allowLoopback Allow loopback hosts (including over http) because the
 *                      app itself runs on loopback, i.e. local development.
 */
function isAllowedPdsUrl(value: string, allowLoopback: boolean): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;

  const host = url.hostname.toLowerCase();
  if (isLoopbackHost(host)) {
    return allowLoopback && (url.protocol === "https:" || url.protocol === "http:");
  }
  if (url.protocol !== "https:") return false;
  if (host.startsWith("[")) return false; // IPv6 literals (link-local, ULA, mapped, ...)
  return !isNonPublicIpv4(host);
}

/**
 * AtPassport Client
 * Facilitates the integration of @passport handle selection into
 * atproto-compatible applications.
 *
 * @template R Names of required custom parameters, inferred from `requiredParams`.
 */
export class AtPassport<R extends string = never> {
  private readonly baseUrl: string;
  private readonly callbackUrl: URL;
  private readonly lang?: AtPassportLang;
  private readonly requiredKeys: readonly string[];
  private readonly fedCm: AtPassportFedCmOptions | null;

  /**
   * Creates a new instance of the AtPassport client.
   * @param options Configuration options for the client.
   * @throws {AtPassportError} `invalid_options` if `callbackUrl` is not an absolute URL,
   *         `reserved_param` if `requiredParams` contains a reserved name.
   */
  constructor(options: AtPassportOptions<R>) {
    let callbackUrl: URL;
    try {
      callbackUrl = new URL(options.callbackUrl);
    } catch (cause) {
      throw new AtPassportError("invalid_options", "callbackUrl must be an absolute URL.", { cause });
    }

    const requiredKeys = options.requiredParams ?? [];
    const reserved = requiredKeys.filter(key =>
      (RESERVED_CALLBACK_PARAM_KEYS as readonly string[]).includes(key)
    );
    if (reserved.length > 0) {
      throw new AtPassportError(
        "reserved_param",
        `Reserved callback parameters cannot be used in requiredParams: ${reserved.join(", ")}`
      );
    }

    if (options.lang !== undefined && !AT_PASSPORT_LANGS.includes(options.lang)) {
      throw new AtPassportError(
        "invalid_options",
        `Unsupported lang: ${JSON.stringify(options.lang)}. Use one of ${AT_PASSPORT_LANGS.join(", ")}.`,
      );
    }

    this.baseUrl = (options.baseUrl || AT_PASSPORT_MAINNET).replace(/\/$/, "");
    this.callbackUrl = callbackUrl;
    this.lang = options.lang;
    this.requiredKeys = [...requiredKeys];
    this.fedCm = options.fedcm === true
      ? {}
      : options.fedcm && typeof options.fedcm === "object"
        ? options.fedcm
        : null;
  }

  isHandleAssistSupported(): boolean {
    return this.fedCm !== null && isHandleAssistSupported();
  }

  async requestHandleAssist(
    options: AtPassportHandleAssistOptions = {},
  ): Promise<HandleAssistResult | null> {
    if (!this.fedCm) return null;

    return requestHandleAssist({
      ...options,
      configURL: this.fedCm.configURL ?? `${this.baseUrl}/fedcm/config.json`,
      clientId: this.fedCm.clientId,
    });
  }

  private _validateCustomParams(customParams?: Record<string, string>) {
    if (customParams) {
      const reservedKeys = RESERVED_CALLBACK_PARAM_KEYS.filter(key =>
        Object.prototype.hasOwnProperty.call(customParams, key)
      );
      if (reservedKeys.length > 0) {
        throw new AtPassportError(
          "reserved_param",
          `Reserved callback parameters cannot be used in customParams: ${reservedKeys.join(", ")}`
        );
      }
    }

    const missing = this.requiredKeys.filter(key => {
      const value = customParams?.[key];
      return typeof value !== "string" || value.trim() === "";
    });

    if (missing.length > 0) {
      throw new AtPassportError(
        "missing_params",
        `Missing required custom parameters: ${missing.join(", ")}`
      );
    }
  }

  private _buildUrl(
    path: "authentication" | "add",
    customParams: Record<string, string> | undefined,
    extra?: Record<string, string>,
  ): { url: string; atpstate: string } {
    this._validateCustomParams(customParams);

    const atpstate = `atpstate-${generateUuid()}`;
    const url = new URL(`${this.baseUrl}/${this.lang ? `${this.lang}/` : ""}${path}`);

    const callback = new URL(this.callbackUrl);
    for (const [key, value] of Object.entries(customParams ?? {})) {
      callback.searchParams.set(key, value);
    }

    for (const [key, value] of Object.entries(extra ?? {})) {
      url.searchParams.set(key, value);
    }
    url.searchParams.set("callback", callback.toString());
    url.searchParams.set("atpstate", atpstate);
    // Tells @passport this client understands `error=` callbacks, so it may
    // offer a "cancel and return" action. Older clients never receive them.
    url.searchParams.set("return_errors", "1");

    return { url: url.toString(), atpstate };
  }

  /**
   * Generates a URL to redirect the user to the @passport handle selection screen.
   *
   * Store the returned `atpstate` (e.g. in an HttpOnly cookie) and pass it to
   * {@link parseCallback} when the user returns.
   *
   * @param customParams Key-value pairs passed through to the callback.
   *                     Required when `requiredParams` is configured.
   * @throws {AtPassportError} `reserved_param` or `missing_params`.
   */
  generateAuthUrl(...[customParams]: AtPassportCustomParamsArg<R>): { url: string; atpstate: string } {
    return this._buildUrl("authentication", customParams);
  }

  /**
   * Generates a URL to redirect the user directly to the @passport handle registration screen.
   *
   * @param handle The handle to register.
   * @param customParams Key-value pairs passed through to the callback.
   *                     Required when `requiredParams` is configured.
   * @throws {AtPassportError} `reserved_param` or `missing_params`.
   */
  generateAddUrl(
    handle: string,
    ...[customParams]: AtPassportCustomParamsArg<R>
  ): { url: string; atpstate: string } {
    return this._buildUrl("add", customParams, { handle });
  }

  /**
   * Parses and validates the callback from @passport.
   *
   * Verifies that the URL matches `callbackUrl`, that `atpstate` matches
   * `expectedState`, that the user did not cancel, that `username`/`handle`,
   * `did`, and `pdsurl` are present and well-formed, and that all required
   * custom parameters are present.
   *
   * @param currentUrl The full, absolute callback URL: a string, a `URL`, or a
   *                   `Request`-like object with an absolute `url` (Fetch API,
   *                   Next.js, Hono, ...).
   * @param expectedState The `atpstate` returned by `generateAuthUrl`/`generateAddUrl`
   *                      and stored before redirecting. Required.
   * @throws {AtPassportError} `callback_mismatch`, `missing_state`, `state_mismatch`,
   *         `access_denied`, `service_error`, `invalid_callback`, `reserved_param`,
   *         or `missing_params`.
   */
  parseCallback(
    currentUrl: string | URL | { readonly url: string },
    expectedState: string,
  ): AtPassportCallbackResult<R> {
    const href = typeof currentUrl === "string" || currentUrl instanceof URL
      ? currentUrl
      : currentUrl?.url;
    let url: URL;
    try {
      url = new URL(href as string | URL);
    } catch (cause) {
      throw new AtPassportError(
        "invalid_callback",
        "parseCallback needs the absolute callback URL (e.g. https://myapp.example/callback?...).",
        { cause },
      );
    }

    if (url.origin !== this.callbackUrl.origin) {
      throw new AtPassportError(
        "callback_mismatch",
        `Callback URL origin mismatch. Expected: ${this.callbackUrl.origin}, Got: ${url.origin}`
      );
    }

    if (url.pathname !== this.callbackUrl.pathname) {
      throw new AtPassportError(
        "callback_mismatch",
        `Callback URL pathname mismatch. Expected: ${this.callbackUrl.pathname}, Got: ${url.pathname}`
      );
    }

    const atpstate = url.searchParams.get("atpstate");
    if (!atpstate) {
      throw new AtPassportError("missing_state", "Missing atpstate: CSRF token is required.");
    }

    if (typeof expectedState !== "string" || expectedState === "") {
      throw new AtPassportError(
        "missing_state",
        "Missing expected atpstate: pass the value stored before redirecting."
      );
    }

    if (atpstate !== expectedState) {
      throw new AtPassportError("state_mismatch", "Invalid atpstate: CSRF validation failed.");
    }

    // Checked after the state, so a forged error redirect cannot be told apart
    // from any other forged callback.
    const rawError = url.searchParams.get("error");
    if (rawError !== null) {
      if (rawError === "access_denied") {
        throw new AtPassportError("access_denied", "The user cancelled on @passport.", { serviceError: rawError });
      }
      // Never echo the raw value in the message: apps sometimes render
      // messages as HTML. Expose it only if it is a plain OAuth-style code.
      const serviceError = SERVICE_ERROR_PATTERN.test(rawError) ? rawError : undefined;
      throw new AtPassportError("service_error", "@passport returned an error.", { serviceError });
    }

    const rawUsername = url.searchParams.get("username") ?? url.searchParams.get("handle");
    if (!rawUsername || !HANDLE_PATTERN.test(rawUsername)) {
      throw new AtPassportError("invalid_callback", "Callback is missing a valid username.");
    }

    const did = url.searchParams.get("did");
    if (!did || !DID_PATTERN.test(did)) {
      throw new AtPassportError("invalid_callback", "Callback is missing a valid did.");
    }

    const pdsUrl = url.searchParams.get("pdsurl");
    if (!pdsUrl || !isAllowedPdsUrl(pdsUrl, isLoopbackHost(this.callbackUrl.hostname.toLowerCase()))) {
      throw new AtPassportError("invalid_callback", "Callback is missing a valid pdsurl.");
    }

    const customParams: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      if (!(RESERVED_CALLBACK_PARAM_KEYS as readonly string[]).includes(key)) {
        customParams[key] = value;
      }
    });

    this._validateCustomParams(customParams);

    const username = rawUsername.toLowerCase();
    return {
      username,
      handle: username,
      did,
      pdsUrl,
      atpstate,
      customParams: customParams as Record<string, string> & Record<R, string>,
    };
  }
}
