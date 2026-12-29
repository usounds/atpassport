import { AtPassportError } from "./errors";
import {
  clearAtpstateCookie,
  readAtpstateCookie,
  serializeAtpstateCookie,
  setAtpstateCookie,
  type AtpstateCookieOptions,
} from "./cookie";
import {
  isAllowedDid,
  isAllowedHandle,
  isAllowedRemoteUrl,
  isLoopbackHost,
  parseServiceUrl,
} from "./validation";

const BOARDING_READY_MESSAGE_TYPE = "atpassport:boarding-ready";
const BOARDING_TICKET_MESSAGE_TYPE = "atpassport:boarding-ticket";
const DEFAULT_BOARDING_TIMEOUT_MS = 10_000;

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

const RESERVED_CALLBACK_PARAM_KEYS = ["username", "handle", "did", "pdsurl", "atpstate", "error", "atpboarding"] as const;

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

  /**
   * Default `atpstate` cookie options shared by `start`, `resolveCallback`,
   * `createLoginRedirect`, and `handleCallbackRequest`.
   */
  cookie?: AtpstateCookieOptions;
}

/**
 * Result returned when a user arrives through the @passport Boarding Gate
 * (`/directory` 1-click launch).
 *
 * **Not authentication.** Use `username` only as an input hint for atproto
 * OAuth and trust only the identity OAuth returns.
 */
export interface AtPassportBoardingResult<R extends string = never> {
  /** Indicates the result came from the Boarding Gate rather than a redirect callback. */
  source: "boarding";
  /** Selected handle, lowercased (e.g. `alice.bsky.social`). */
  username: string;
  /** Alias of `username`. */
  handle: string;
  /** DID associated with the handle. Unverified until OAuth completes. */
  did: string;
  /** Boarding Gate does not pass a PDS URL; OAuth resolves the PDS directly. */
  pdsUrl: null;
  /** Boarding Gate uses one-time tickets instead of `atpstate`. */
  atpstate: null;
  /** Boarding Gate launches do not carry RP-supplied custom parameters. */
  customParams: Partial<Record<R, string>>;
}

/**
 * Discriminated union returned by {@link AtPassport.resolveCallback} and
 * {@link AtPassport.handleCallbackRequest}.
 *
 * Narrow on `result.source === "callback"` when accessing `requiredParams` or
 * `pdsUrl`, or provide a fallback (e.g. `result.customParams.returnTo ?? "/"`).
 */
export type AtPassportResolvedResult<R extends string = never> =
  | ({ source: "callback" } & AtPassportCallbackResult<R>)
  | AtPassportBoardingResult<R>;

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
 * Options for {@link AtPassport.resolveCallback}.
 */
export interface AtPassportResolveCallbackOptions {
  /** Override the current callback URL (defaults to `window.location.href`). */
  currentUrl?: string | URL;
  /** Timeout in milliseconds while waiting for the Boarding Gate `postMessage`. Defaults to 10000. */
  timeoutMs?: number;
  /** Custom `fetch` implementation (useful for testing). */
  fetch?: typeof globalThis.fetch;
}

/**
 * Options for {@link AtPassport.handleCallbackRequest}.
 */
export interface AtPassportHandleCallbackOptions {
  /** Custom `fetch` implementation (useful for testing). */
  fetch?: typeof globalThis.fetch;
}

/**
 * Return value of {@link AtPassport.handleCallbackRequest}.
 */
export interface AtPassportHandleCallbackResult<R extends string = never> {
  result: AtPassportResolvedResult<R>;
  /** `Set-Cookie` header to clear `atpstate` on GET callbacks, or `null` for POST boarding. */
  setCookie: string | null;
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

/**
 * AtPassport Client
 * Facilitates the integration of @passport handle selection into
 * atproto-compatible applications.
 *
 * @template R Names of required custom parameters, inferred from `requiredParams`.
 */
export class AtPassport<R extends string = never> {
  private readonly baseUrl: string;
  private readonly baseUrlOrigin: string;
  private readonly callbackUrl: URL;
  readonly lang?: AtPassportLang;
  private readonly requiredKeys: readonly string[];
  private readonly fedCm: AtPassportFedCmOptions | null;
  private readonly cookieOptions?: AtpstateCookieOptions;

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

    this.baseUrl = parseServiceUrl("baseUrl", options.baseUrl || AT_PASSPORT_MAINNET).toString().replace(/\/$/, "");
    this.baseUrlOrigin = new URL(this.baseUrl).origin;
    this.callbackUrl = callbackUrl;
    this.lang = options.lang;
    this.requiredKeys = [...requiredKeys];
    this.cookieOptions = options.cookie;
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
    if (typeof handle !== "string" || !(isAllowedHandle(handle) || isAllowedDid(handle, false))) {
      throw new AtPassportError("invalid_options", "generateAddUrl needs a valid atproto handle or DID.");
    }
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
        `Callback URL origin mismatch. Expected: ${this.callbackUrl.origin}`
      );
    }

    if (url.pathname !== this.callbackUrl.pathname) {
      throw new AtPassportError(
        "callback_mismatch",
        `Callback URL pathname mismatch. Expected: ${this.callbackUrl.pathname}`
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

  private async _redeemBoardingTicket(
    ticket: string,
    serverOrigin: string | undefined,
    fetchImpl?: typeof globalThis.fetch,
  ): Promise<AtPassportBoardingResult<R>> {
    const trimmedTicket = typeof ticket === "string" ? ticket.trim() : "";
    if (!trimmedTicket) {
      throw new AtPassportError("invalid_ticket", "Missing boarding ticket.");
    }

    const doFetch = fetchImpl ?? globalThis.fetch;
    if (typeof doFetch !== "function") {
      throw new AtPassportError("invalid_ticket", "fetch API is required to redeem boarding tickets.");
    }

    let response: Response;
    try {
      const init: RequestInit = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          serverOrigin === undefined
            ? { ticket: trimmedTicket }
            : { ticket: trimmedTicket, origin: serverOrigin },
        ),
      };
      if (serverOrigin === undefined) {
        init.credentials = "omit";
      }
      response = await doFetch(`${this.baseUrl}/api/boarding/redeem`, init);
    } catch (cause) {
      throw new AtPassportError("invalid_ticket", "Failed to redeem boarding ticket.", { cause });
    }

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const errorCode =
        typeof payload === "object" && payload !== null && "error" in payload
          ? String((payload as { error?: unknown }).error)
          : "";
      if (response.status === 403 && errorCode === "invalid_origin") {
        throw new AtPassportError("invalid_origin", "Boarding ticket origin was rejected by @passport.");
      }
      throw new AtPassportError("invalid_ticket", "Boarding ticket was rejected or already used.");
    }

    const devLoopback = isLoopbackHost(this.callbackUrl.hostname);
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("username" in payload) ||
      typeof payload.username !== "string" ||
      !isAllowedHandle(payload.username) ||
      !("did" in payload) ||
      typeof payload.did !== "string" ||
      !isAllowedDid(payload.did, devLoopback)
    ) {
      throw new AtPassportError("invalid_ticket", "Boarding redeem response was malformed.");
    }

    const username = payload.username.toLowerCase();
    return {
      source: "boarding",
      username,
      handle: username,
      did: payload.did,
      pdsUrl: null,
      atpstate: null,
      customParams: {} as Partial<Record<R, string>>,
    };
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

  /**
   * Resolves a browser callback page from either:
   * - the @passport Boarding Gate (`?atpboarding=1` via `window.opener` `postMessage` + ticket redeem), or
   * - a standard redirect callback (reading and clearing the `atpstate` cookie, then calling `parseCallback`).
   */
  async resolveCallback(
    options: AtPassportResolveCallbackOptions = {},
  ): Promise<AtPassportResolvedResult<R>> {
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

    if (url.searchParams.get("atpboarding") === "1") {
      if (url.origin !== this.callbackUrl.origin || url.pathname !== this.callbackUrl.pathname) {
        throw new AtPassportError(
          "callback_mismatch",
          `Callback URL mismatch. Expected: ${this.callbackUrl.origin}${this.callbackUrl.pathname}`,
        );
      }

      const timeoutMs = options.timeoutMs ?? DEFAULT_BOARDING_TIMEOUT_MS;
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        throw new AtPassportError("invalid_options", "timeoutMs must be a positive finite number.");
      }

      if (typeof window === "undefined" || !window.opener || window.opener.closed) {
        throw new AtPassportError(
          "boarding_unavailable",
          "Boarding Gate requires an open window.opener reference from @passport.",
        );
      }

      const opener = window.opener as Window;
      const nonce = generateUuid();

      const ticket = await new Promise<string>((resolve, reject) => {
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;

        const cleanup = () => {
          window.removeEventListener("message", onMessage);
          if (timer !== undefined) {
            clearTimeout(timer);
            timer = undefined;
          }
        };

        const finishResolve = (value: string) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(value);
        };

        const finishReject = (err: unknown) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };

        const onMessage = (event: MessageEvent) => {
          if (event.source !== opener || event.origin !== this.baseUrlOrigin) {
            return;
          }
          const data: unknown = event.data;
          if (
            typeof data !== "object" ||
            data === null ||
            !("type" in data) ||
            data.type !== BOARDING_TICKET_MESSAGE_TYPE ||
            !("nonce" in data) ||
            data.nonce !== nonce ||
            !("ticket" in data) ||
            typeof data.ticket !== "string" ||
            data.ticket.trim() === ""
          ) {
            return;
          }
          finishResolve(data.ticket);
        };

        // Register listener and timer BEFORE signaling ready to avoid racing the response.
        window.addEventListener("message", onMessage);
        timer = setTimeout(() => {
          finishReject(
            new AtPassportError("boarding_timeout", "Timed out waiting for Boarding Gate ticket."),
          );
        }, timeoutMs);

        try {
          opener.postMessage({ type: BOARDING_READY_MESSAGE_TYPE, nonce }, this.baseUrlOrigin);
        } catch (cause) {
          finishReject(
            new AtPassportError("boarding_unavailable", "Failed to notify @passport opener window.", { cause }),
          );
        }
      });

      return await this._redeemBoardingTicket(ticket, undefined, options.fetch);
    }

    if (typeof document === "undefined") {
      throw new AtPassportError("invalid_options", "resolveCallback requires document for standard callbacks.");
    }

    const expectedState = readAtpstateCookie(document.cookie, this.cookieOptions);
    if (expectedState !== "") {
      const secure = this.cookieOptions?.secure ?? (typeof location !== "undefined" && location.protocol === "https:");
      document.cookie = clearAtpstateCookie({ ...this.cookieOptions, httpOnly: false, secure });
    }
    const parsed = this.parseCallback(url, expectedState);
    return { source: "callback", ...parsed };
  }

  /**
   * Builds a `302` redirect `Response` to @passport with an `HttpOnly` `atpstate` cookie.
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
      },
    });
  }

  /**
   * Handles both standard `GET` redirect callbacks and server-side `POST`
   * Boarding Gate launches from a single route handler.
   */
  async handleCallbackRequest(
    req: Request,
    options: AtPassportHandleCallbackOptions = {},
  ): Promise<AtPassportHandleCallbackResult<R>> {
    const method = req.method.toUpperCase();

    if (method === "GET") {
      const expectedState = readAtpstateCookie(req.headers.get("cookie"), this.cookieOptions);
      const parsed = this.parseCallback(req, expectedState);
      return {
        result: { source: "callback", ...parsed },
        setCookie: clearAtpstateCookie(this.cookieOptions),
      };
    }

    if (method === "POST") {
      let url: URL;
      try {
        url = new URL(req.url);
      } catch (cause) {
        throw new AtPassportError("invalid_callback", "handleCallbackRequest needs an absolute request URL.", { cause });
      }

      if (url.origin !== this.callbackUrl.origin || url.pathname !== this.callbackUrl.pathname) {
        throw new AtPassportError(
          "callback_mismatch",
          `Callback URL mismatch. Expected: ${this.callbackUrl.origin}${this.callbackUrl.pathname}`,
        );
      }

      const originHeader = req.headers.get("origin");
      if (originHeader !== this.baseUrlOrigin) {
        throw new AtPassportError("invalid_origin", `POST boarding Origin must match ${this.baseUrlOrigin}.`);
      }

      const fetchMode = req.headers.get("sec-fetch-mode");
      if (fetchMode !== null && fetchMode.toLowerCase() !== "navigate") {
        throw new AtPassportError("invalid_origin", "Invalid Sec-Fetch-Mode header for POST boarding.");
      }

      const fetchDest = req.headers.get("sec-fetch-dest");
      if (fetchDest !== null && fetchDest.toLowerCase() !== "document") {
        throw new AtPassportError("invalid_origin", "Invalid Sec-Fetch-Dest header for POST boarding.");
      }

      let formData: FormData;
      try {
        formData = await req.formData();
      } catch (cause) {
        throw new AtPassportError("invalid_ticket", "Failed to parse boarding POST form body.", { cause });
      }

      const rawTicket = formData.get("atpticket");
      const ticket = typeof rawTicket === "string" ? rawTicket.trim() : "";
      if (!ticket) {
        throw new AtPassportError("invalid_ticket", "Missing atpticket in boarding POST body.");
      }

      const result = await this._redeemBoardingTicket(ticket, this.callbackUrl.origin, options.fetch);
      return { result, setCookie: null };
    }

    throw new AtPassportError(
      "method_not_allowed",
      `Unsupported callback HTTP method: ${method}. Use GET or POST.`,
    );
  }
}
