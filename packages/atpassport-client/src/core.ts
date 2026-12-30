import { AtPassportError } from "./errors";
import {
  clearAtpstateCookie,
  readAtpstateCookie,
  serializeAtpstateCookie,
  setAtpstateCookie,
  type AtpstateCookieOptions,
  type AtpstateServerCookieOptions,
} from "./cookie";
import {
  isAllowedDid,
  isAllowedHandle,
  isAllowedRemoteUrl,
  isLoopbackHost,
  parseServiceUrl,
} from "./validation";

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
 * The default production URL of the atpassport service.
 */
export const AT_PASSPORT_MAINNET = "https://atpassport.net";

/**
 * Languages supported by the atpassport UI.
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


export function parseHandleAssistToken(token: string): HandleAssistResult {
  const invalid = () => new AtPassportError("invalid_token", "Invalid atpassport handle assist token.");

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
    !isAllowedDid(payload.did, false) ||
    !("username" in payload) ||
    typeof payload.username !== "string" ||
    !isAllowedHandle(payload.username)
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
  const configURL = parseServiceUrl(
    "configURL",
    options.configURL ?? `${AT_PASSPORT_MAINNET}/fedcm/config.json`,
  ).toString();

  if (!isHandleAssistSupported()) {
    return options.fallback ? await options.fallback() : null;
  }

  try {
    const credential = (await navigator.credentials.get({
      identity: {
        context: "use",
        providers: [
          {
            configURL,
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

const CALLBACK_PAYLOAD_PARAM_KEYS = ["username", "handle", "did", "pdsurl", "atpstate", "error"] as const;

const RESERVED_CALLBACK_PARAM_KEYS = [...CALLBACK_PAYLOAD_PARAM_KEYS, "iss", "login_hint", "boarding_token"] as const;
const BOARDING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

type ReservedCallbackParamKey = typeof RESERVED_CALLBACK_PARAM_KEYS[number];

type ReservedCallbackParamTypeError<Key extends ReservedCallbackParamKey> =
  `Reserved callback parameter "${Key}" cannot be used here`;

/**
 * Key-value pairs to pass through the callback.
 * atpassport-owned callback parameters are reserved and must not be supplied here.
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
   * The absolute URL of your application where atpassport redirects back after handle selection.
   * This URL will receive `username`, `handle`, `did`, `pdsurl`, and `atpstate`.
   */
  callbackUrl: string;

  /**
   * The base URL of the atpassport service.
   * Defaults to "https://atpassport.net" if not provided.
   */
  baseUrl?: string;

  /**
   * Preferred language for the atpassport UI.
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

  /**
   * Default `atpstate` cookie options shared by `start`, `startIfRequested`,
   * `resolveCallback`, `createLoginRedirect`, `createStartRedirectIfRequested`,
   * `handleCallbackRequest`, and `clearAtpstateCookie`.
   */
  cookie?: AtpstateCookieOptions;

  /**
   * Opt-in (default `false`) for reverse-proxy deployments (Next.js standalone,
   * Docker, Cloud Run) where `req.url` reflects an internal bind address such as
   * `http://0.0.0.0:3000`.
   *
   * When `true`, `createStartRedirectIfRequested` and `handleCallbackRequest`
   * resolve `req.url`'s `pathname` and `search` against the configured
   * `callbackUrl`'s origin instead of reading untrusted `Host` /
   * `X-Forwarded-Host` headers. `pathname` is still strictly validated.
   */
  trustCallbackOrigin?: boolean;
}

/**
 * Options for {@link AtPassport.start}.
 */
export type AtPassportStartOptions<R extends string = never> = [R] extends [never]
  ? {
      customParams?: AtPassportCustomParams;
      fallbackUrl?: string;
      targetInput?: HTMLInputElement;
      onError?: (error: unknown) => void;
    }
  :
      | {
          customParams: AtPassportCustomParams & Record<R, string>;
          fallbackUrl?: string;
          targetInput?: HTMLInputElement;
          onError?: (error: unknown) => void;
        }
      | {
          fallbackUrl: string;
          customParams?: AtPassportCustomParams;
          targetInput?: HTMLInputElement;
          onError?: (error: unknown) => void;
        };

export type AtPassportStartArg<R extends string> = [R] extends [never]
  ? [options?: AtPassportStartOptions<R>]
  : [options: AtPassportStartOptions<R>];

/**
 * Options for {@link AtPassport.startIfRequested}.
 */
export type AtPassportStartIfRequestedOptions<R extends string = never> = [R] extends [never]
  ? {
      currentUrl?: string | URL;
      customParams?: AtPassportCustomParams;
      fallbackUrl?: string;
    }
  :
      | {
          currentUrl?: string | URL;
          customParams: AtPassportCustomParams & Record<R, string>;
          fallbackUrl?: string;
        }
      | {
          currentUrl?: string | URL;
          fallbackUrl: string;
          customParams?: AtPassportCustomParams;
        };

export type AtPassportStartIfRequestedArg<R extends string> = [R] extends [never]
  ? [options?: AtPassportStartIfRequestedOptions<R>]
  : [options: AtPassportStartIfRequestedOptions<R>];

/**
 * Options for {@link AtPassport.resolveCallback}.
 */
export interface AtPassportResolveCallbackOptions {
  /** Override the current callback URL (defaults to `window.location.href`). */
  currentUrl?: string | URL;
}

/**
 * Return value of {@link AtPassport.handleCallbackRequest}.
 */
export interface AtPassportHandleCallbackResult<R extends string = never> {
  result: AtPassportCallbackResult<R>;
  /** `Set-Cookie` header to clear the one-time `atpstate` cookie. */
  setCookie: string;
}

const EMBEDDED_FETCH_DESTINATIONS = new Set([
  "iframe",
  "frame",
  "fencedframe",
  "embed",
  "object",
]);

function assertNotEmbeddedRequest(req: Request): void {
  const dest = req.headers.get("sec-fetch-dest")?.trim().toLowerCase();
  if (dest && EMBEDDED_FETCH_DESTINATIONS.has(dest)) {
    throw new AtPassportError(
      "embedded_context",
      "Embedded frame requests are not allowed.",
    );
  }
}

function assertTopLevelWindow(): void {
  let isEmbedded = false;
  try {
    isEmbedded = window.self !== window.top;
  } catch {
    isEmbedded = true;
  }
  if (isEmbedded) {
    throw new AtPassportError(
      "embedded_context",
      "atpassport login cannot run inside an embedded frame.",
    );
  }
}

function resolveSameOriginFallbackUrl(fallbackUrl: string): string {
  if (typeof fallbackUrl !== "string" || fallbackUrl.trim() === "") {
    throw new AtPassportError("invalid_options", "fallbackUrl must be a non-empty same-origin URL or path.");
  }

  const currentOrigin = window.location.origin;

  if (fallbackUrl.startsWith("/")) {
    if (fallbackUrl.startsWith("//") || fallbackUrl.includes("\\")) {
      throw new AtPassportError("invalid_options", "fallbackUrl must stay on the current origin.");
    }
    try {
      const parsed = new URL(fallbackUrl, currentOrigin);
      if (parsed.origin !== currentOrigin || parsed.pathname.startsWith("//")) {
        throw new Error("origin mismatch");
      }
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      throw new AtPassportError("invalid_options", "fallbackUrl must stay on the current origin.");
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(fallbackUrl);
  } catch {
    throw new AtPassportError("invalid_options", "fallbackUrl must be a same-origin relative path or absolute URL.");
  }

  const httpLoopback = parsed.protocol === "http:" && isLoopbackHost(parsed.hostname);
  if (
    parsed.username ||
    parsed.password ||
    (parsed.protocol !== "https:" && !httpLoopback) ||
    parsed.origin !== currentOrigin
  ) {
    throw new AtPassportError("invalid_options", "fallbackUrl must stay on the current origin.");
  }

  return parsed.toString();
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
   * PDS URL reported by atpassport. Unverified and user-editable. Do not fetch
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

/**
 * AtPassport Client
 * Facilitates the integration of atpassport handle selection into
 * atproto-compatible applications.
 *
 * @template R Names of required custom parameters, inferred from `requiredParams`.
 */
export class AtPassport<R extends string = never> {
  private readonly baseUrl: string;
  private readonly callbackUrl: URL;
  readonly lang?: AtPassportLang;
  private readonly requiredKeys: readonly string[];
  private readonly fedCm: AtPassportFedCmOptions | null;
  private readonly cookieOptions?: AtpstateCookieOptions;
  private readonly trustCallbackOrigin: boolean;

  /**
   * Creates a new instance of the AtPassport client.
   * @param options Configuration options for the client.
   * @throws {AtPassportError} `invalid_options` if `callbackUrl` is not an absolute URL,
   *         `reserved_param` if `requiredParams` contains a reserved name.
   */
  constructor(options: AtPassportOptions<R>) {
    const callbackUrl = parseServiceUrl("callbackUrl", options.callbackUrl);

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

    if (options.trustCallbackOrigin !== undefined && typeof options.trustCallbackOrigin !== "boolean") {
      throw new AtPassportError(
        "invalid_options",
        "trustCallbackOrigin must be a boolean.",
      );
    }

    this.baseUrl = parseServiceUrl("baseUrl", options.baseUrl || AT_PASSPORT_MAINNET).toString().replace(/\/$/, "");
    this.callbackUrl = callbackUrl;
    this.lang = options.lang;
    this.requiredKeys = [...requiredKeys];
    this.trustCallbackOrigin = options.trustCallbackOrigin === true;

    const isHttpLoopback =
      callbackUrl.protocol === "http:" && isLoopbackHost(callbackUrl.hostname);
    if (isHttpLoopback) {
      this.cookieOptions = {
        ...options.cookie,
        name: options.cookie?.name ?? "atpstate",
        secure: options.cookie?.secure ?? false,
      };
    } else {
      this.cookieOptions = options.cookie ? { ...options.cookie } : undefined;
    }

    this.fedCm = options.fedcm === true
      ? {}
      : options.fedcm && typeof options.fedcm === "object"
        ? options.fedcm
        : null;
    if (this.fedCm?.configURL !== undefined) {
      parseServiceUrl("fedcm.configURL", this.fedCm.configURL);
    }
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
    for (const key of ["iss", "login_hint", "boarding_token"]) callback.searchParams.delete(key);
    for (const [key, value] of Object.entries(customParams ?? {})) {
      callback.searchParams.set(key, value);
    }

    for (const [key, value] of Object.entries(extra ?? {})) {
      url.searchParams.set(key, value);
    }
    url.searchParams.set("callback", callback.toString());
    url.searchParams.set("atpstate", atpstate);
    // Tells atpassport this client understands `error=` callbacks, so it may
    // offer a "cancel and return" action. Older clients never receive them.
    url.searchParams.set("return_errors", "1");

    return { url: url.toString(), atpstate };
  }

  /**
   * Generates a URL to redirect the user to the atpassport handle selection screen.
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
   * Generates a URL to redirect the user directly to the atpassport handle registration screen.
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
    if (typeof handle !== "string" || !(isAllowedHandle(handle) || isAllowedDid(handle, false))) {
      throw new AtPassportError("invalid_options", "generateAddUrl needs a valid atproto handle or DID.");
    }
    return this._buildUrl("add", customParams, { handle });
  }

  /**
   * Parses and validates the callback from atpassport.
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
        `Callback URL origin mismatch. Expected: ${this.callbackUrl.origin}`
      );
    }

    if (url.pathname !== this.callbackUrl.pathname) {
      throw new AtPassportError(
        "callback_mismatch",
        `Callback URL pathname mismatch. Expected: ${this.callbackUrl.pathname}`
      );
    }

    if (["iss", "login_hint", "boarding_token"].some(key => url.searchParams.has(key))) {
      throw new AtPassportError(
        "invalid_callback",
        "Invalid callback: Login initiation cannot be processed as a callback result.",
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
        throw new AtPassportError("access_denied", "The user cancelled on atpassport.", { serviceError: rawError });
      }
      // Never echo the raw value in the message: apps sometimes render
      // messages as HTML. Expose it only if it is a plain OAuth-style code.
      const serviceError = SERVICE_ERROR_PATTERN.test(rawError) ? rawError : undefined;
      throw new AtPassportError("service_error", "atpassport returned an error.", { serviceError });
    }

    const rawUsername = url.searchParams.get("username") ?? url.searchParams.get("handle");
    const devLoopback = isLoopbackHost(this.callbackUrl.hostname);

    if (!rawUsername || !isAllowedHandle(rawUsername)) {
      throw new AtPassportError("invalid_callback", "Callback is missing a valid username.");
    }

    const did = url.searchParams.get("did");
    if (!did || !isAllowedDid(did, devLoopback)) {
      throw new AtPassportError("invalid_callback", "Callback is missing a valid did.");
    }

    const pdsUrl = url.searchParams.get("pdsurl");
    if (!pdsUrl || !isAllowedRemoteUrl(pdsUrl, devLoopback)) {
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

  /**
   * Builds a `Set-Cookie` header value that clears this client's `atpstate` cookie,
   * matching its resolved cookie options (including HTTP loopback defaults).
   */
  clearAtpstateCookie(
    options?: Pick<AtpstateServerCookieOptions, "httpOnly">,
  ): string {
    return clearAtpstateCookie({
      ...this.cookieOptions,
      ...(options?.httpOnly !== undefined ? { httpOnly: options.httpOnly } : {}),
    });
  }

  private _resolveServerRequestUrl(req: Request, methodName: string): URL {
    let rawUrl: URL;
    try {
      rawUrl = new URL(req.url);
    } catch (cause) {
      throw new AtPassportError(
        "invalid_callback",
        `${methodName} needs an absolute request URL.`,
        { cause },
      );
    }
    if (!this.trustCallbackOrigin) {
      return rawUrl;
    }
    const resolved = new URL(this.callbackUrl.origin);
    resolved.pathname = rawUrl.pathname;
    resolved.search = rawUrl.search;
    return resolved;
  }

  /**
   * Starts handle selection in the browser.
   *
   * If `fedcm` is enabled, attempts FedCM first:
   * - Returning `null` without redirecting when the user dismisses the dialog.
   * - Redirecting to `fallbackUrl` (if supplied) or generating an auth URL,
   *   saving `atpstate` in a cookie, and redirecting when FedCM is unsupported
   *   or fails with a recoverable error.
   *
   * If `fedcm` is disabled, redirects immediately.
   */
  async start(...[options]: AtPassportStartArg<R>): Promise<HandleAssistResult | null> {
    if (typeof window === "undefined") {
      throw new AtPassportError("invalid_options", "start() can only be called in the browser.");
    }
    assertTopLevelWindow();

    const resolvedFallback = options?.fallbackUrl !== undefined
      ? resolveSameOriginFallbackUrl(options.fallbackUrl)
      : undefined;

    if (resolvedFallback === undefined) {
      this._validateCustomParams(options?.customParams);
    }

    const redirect = async (): Promise<null> => {
      if (resolvedFallback !== undefined) {
        window.location.assign(resolvedFallback);
        return null;
      }
      const { url, atpstate } = this._buildUrl("authentication", options?.customParams);
      setAtpstateCookie(atpstate, this.cookieOptions);
      window.location.assign(url);
      return null;
    };

    if (this.fedCm !== null) {
      return this.requestHandleAssist({
        targetInput: options?.targetInput,
        onError: options?.onError,
        fallback: redirect,
      });
    }

    return redirect();
  }

  private _classifyStartRequest(url: URL): "start" | "none" {
    if (!["iss", "login_hint"].some(key => url.searchParams.has(key))) {
      return "none";
    }

    if (url.origin !== this.callbackUrl.origin) {
      throw new AtPassportError(
        "callback_mismatch",
        `Callback URL origin mismatch. Expected: ${this.callbackUrl.origin}`,
      );
    }

    if (url.pathname !== this.callbackUrl.pathname) {
      throw new AtPassportError(
        "callback_mismatch",
        `Callback URL pathname mismatch. Expected: ${this.callbackUrl.pathname}`,
      );
    }

    const issuers = url.searchParams.getAll("iss");
    const hints = url.searchParams.getAll("login_hint");
    const boardingTokens = url.searchParams.getAll("boarding_token");
    if (issuers.length !== 1 || issuers[0] !== this.baseUrl || hints.length > 1 ||
        (hints.length === 1 && (!hints[0].trim() || hints[0].length > 253)) ||
        boardingTokens.length > 1 ||
        (boardingTokens.length === 1 && !BOARDING_TOKEN_PATTERN.test(boardingTokens[0]))) {
      throw new AtPassportError("invalid_callback", "Invalid login initiation parameters.");
    }

    const conflicting = CALLBACK_PAYLOAD_PARAM_KEYS.filter(key => url.searchParams.has(key));
    if (conflicting.length > 0) {
      throw new AtPassportError(
        "invalid_callback",
        `Login initiation cannot be combined with callback parameters: ${conflicting.join(", ")}`,
      );
    }

    return "start";
  }

  /**
   * Starts a redirect login flow when the current callback URL carries `?iss=<issuer>&login_hint=<handle>`.
   *
   * Call this before {@link resolveCallback} or {@link parseCallback} on your callback page
   * to support direct sign-in from the atpassport Apps directory without changing existing
   * callback return types.
   *
   * @returns `true` if a redirect was initiated, `false` if initiation parameters are absent.
   * @throws {AtPassportError} `invalid_options`, `callback_mismatch`, `invalid_callback`,
   *         `reserved_param`, or `missing_params`.
   */
  startIfRequested(...[options]: AtPassportStartIfRequestedArg<R>): boolean {
    if (typeof window === "undefined") {
      throw new AtPassportError("invalid_options", "startIfRequested() can only be called in the browser.");
    }
    assertTopLevelWindow();

    const rawUrl = options?.currentUrl ?? window.location.href;
    let url: URL;
    try {
      url = new URL(rawUrl as string | URL);
    } catch (cause) {
      throw new AtPassportError(
        "invalid_callback",
        "startIfRequested needs an absolute URL.",
        { cause },
      );
    }

    if (this._classifyStartRequest(url) === "none") {
      return false;
    }

    const startParams: Record<string, string> = {};
    for (const key of ["login_hint", "boarding_token"]) {
      const value = url.searchParams.get(key);
      if (value !== null) startParams[key] = value;
    }
    if (options?.fallbackUrl !== undefined) {
      const fallback = new URL(resolveSameOriginFallbackUrl(options.fallbackUrl), window.location.origin);
      fallback.searchParams.set("iss", this.baseUrl);
      for (const [key, value] of Object.entries(startParams)) fallback.searchParams.set(key, value);
      window.location.replace(fallback.href);
      return true;
    }

    const { url: authUrl, atpstate } = this._buildUrl("authentication", options?.customParams, startParams);
    setAtpstateCookie(atpstate, this.cookieOptions);
    window.location.replace(authUrl);
    return true;
  }

  /**
   * Server-side counterpart to {@link startIfRequested}.
   *
   * When a `GET` request to your callback endpoint carries `?iss=<issuer>&login_hint=<handle>`,
   * returns a `302` redirect `Response` to atpassport with an `HttpOnly` `atpstate` cookie.
   * Otherwise returns `null` so you can proceed with {@link handleCallbackRequest} or
   * {@link parseCallback}.
   *
   * @throws {AtPassportError} `method_not_allowed`, `callback_mismatch`, `invalid_callback`,
   *         `reserved_param`, or `missing_params`.
   */
  createStartRedirectIfRequested(
    req: Request,
    ...[customParams]: AtPassportCustomParamsArg<R>
  ): Response | null {
    const method = req.method.toUpperCase();
    if (method !== "GET") {
      throw new AtPassportError(
        "method_not_allowed",
        `Unsupported callback HTTP method: ${method}. Use GET.`,
      );
    }
    assertNotEmbeddedRequest(req);

    const url = this._resolveServerRequestUrl(req, "createStartRedirectIfRequested");

    if (this._classifyStartRequest(url) === "none") {
      return null;
    }

    const redirect = this.createLoginRedirect(...([customParams] as AtPassportCustomParamsArg<R>));
    const location = new URL(redirect.headers.get("Location")!);
    for (const key of ["login_hint", "boarding_token"]) {
      const value = url.searchParams.get(key);
      if (value !== null) location.searchParams.set(key, value);
    }
    redirect.headers.set("Location", location.href);
    return redirect;
  }

  /**
   * Convenience helper for browser callback pages: reads and clears the
   * `atpstate` cookie, then validates the callback with {@link parseCallback}.
   */
  resolveCallback(
    options: AtPassportResolveCallbackOptions = {},
  ): AtPassportCallbackResult<R> {
    if (typeof document === "undefined") {
      throw new AtPassportError("invalid_options", "resolveCallback requires document.");
    }
    if (typeof window !== "undefined") {
      assertTopLevelWindow();
    }

    const rawUrl = options.currentUrl ?? (typeof window !== "undefined" ? window.location.href : undefined);
    let url: URL;
    try {
      url = new URL(rawUrl as string | URL);
    } catch (cause) {
      throw new AtPassportError(
        "invalid_callback",
        "resolveCallback needs an absolute callback URL.",
        { cause },
      );
    }

    const expectedState = readAtpstateCookie(document.cookie, this.cookieOptions);
    if (expectedState !== "") {
      const secure = this.cookieOptions?.secure ?? (typeof location !== "undefined" && location.protocol === "https:");
      document.cookie = clearAtpstateCookie({ ...this.cookieOptions, httpOnly: false, secure });
    }
    return this.parseCallback(url, expectedState);
  }

  /**
   * Builds a `302` redirect `Response` to atpassport with an `HttpOnly` `atpstate` cookie.
   */
  createLoginRedirect(...[customParams]: AtPassportCustomParamsArg<R>): Response {
    const { url, atpstate } = this._buildUrl("authentication", customParams);
    const setCookie = serializeAtpstateCookie(atpstate, this.cookieOptions);
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        "Set-Cookie": setCookie,
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy": "frame-ancestors 'none'",
      },
    });
  }

  /**
   * Handles a standard `GET` redirect callback on the server, returning the
   * parsed result and a `Set-Cookie` header that clears the one-time `atpstate` cookie.
   */
  handleCallbackRequest(req: Request): AtPassportHandleCallbackResult<R> {
    const method = req.method.toUpperCase();
    if (method !== "GET") {
      throw new AtPassportError(
        "method_not_allowed",
        `Unsupported callback HTTP method: ${method}. Use GET.`,
      );
    }
    assertNotEmbeddedRequest(req);

    const url = this._resolveServerRequestUrl(req, "handleCallbackRequest");
    const expectedState = readAtpstateCookie(req.headers.get("cookie"), this.cookieOptions);
    const result = this.parseCallback(url, expectedState);
    return {
      result,
      setCookie: this.clearAtpstateCookie(),
    };
  }
}
