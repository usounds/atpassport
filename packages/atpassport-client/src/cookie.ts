import { AtPassportError } from "./errors";

/**
 * Options for the atpstate cookie helpers.
 *
 * `SameSite` is always `Lax`: the callback is a top-level navigation from
 * @passport, so `Strict` would drop the cookie and `None` is unnecessary.
 */
export interface AtpstateCookieOptions {
  /** Cookie name. Defaults to `"atpstate"`. */
  name?: string;
  /** Cookie path. Defaults to `"/"`. Narrow it to your callback path if you like. */
  path?: string;
  /** Cookie domain. Omitted by default (host-only cookie). */
  domain?: string;
  /** Lifetime in seconds. Defaults to 600 (10 minutes). */
  maxAge?: number;
  /**
   * Adds the `Secure` attribute. Defaults to `true` for
   * {@link serializeAtpstateCookie}, and to "page is served over https" for
   * {@link setAtpstateCookie}.
   */
  secure?: boolean;
}

/** Options for {@link serializeAtpstateCookie}, which runs on the server. */
export interface AtpstateServerCookieOptions extends AtpstateCookieOptions {
  /** Adds the `HttpOnly` attribute. Defaults to `true`. */
  httpOnly?: boolean;
}

const DEFAULT_NAME = "atpstate";
const COOKIE_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const ATTRIBUTE_VALUE_PATTERN = /^[\x21-\x3a\x3c-\x7e]+$/; // visible ASCII except ";"

function buildCookie(
  value: string,
  options: AtpstateServerCookieOptions,
  defaults: { secure: boolean; httpOnly: boolean },
): string {
  const name = options.name ?? DEFAULT_NAME;
  const path = options.path ?? "/";
  const maxAge = options.maxAge ?? 600;

  if (!COOKIE_NAME_PATTERN.test(name)) {
    throw new AtPassportError("invalid_options", `Invalid cookie name: ${JSON.stringify(name)}`);
  }
  if (!ATTRIBUTE_VALUE_PATTERN.test(path)) {
    throw new AtPassportError("invalid_options", `Invalid cookie path: ${JSON.stringify(path)}`);
  }
  if (options.domain !== undefined && !ATTRIBUTE_VALUE_PATTERN.test(options.domain)) {
    throw new AtPassportError("invalid_options", `Invalid cookie domain: ${JSON.stringify(options.domain)}`);
  }
  if (!Number.isInteger(maxAge) || maxAge < 0) {
    throw new AtPassportError("invalid_options", "Cookie maxAge must be a non-negative integer.");
  }

  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `Max-Age=${maxAge}`];
  if (options.domain !== undefined) parts.push(`Domain=${options.domain}`);
  if (options.httpOnly ?? defaults.httpOnly) parts.push("HttpOnly");
  if (options.secure ?? defaults.secure) parts.push("Secure");
  parts.push("SameSite=Lax");
  return parts.join("; ");
}

/**
 * Builds a `Set-Cookie` header value that stores `atpstate` on the server side.
 * Defaults: `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`.
 *
 * @example
 * const { url, atpstate } = passport.generateAuthUrl();
 * return new Response(null, {
 *   status: 302,
 *   headers: { Location: url, "Set-Cookie": serializeAtpstateCookie(atpstate) },
 * });
 */
export function serializeAtpstateCookie(
  atpstate: string,
  options: AtpstateServerCookieOptions = {},
): string {
  if (typeof atpstate !== "string" || atpstate === "") {
    throw new AtPassportError("invalid_options", "atpstate must be a non-empty string.");
  }
  return buildCookie(atpstate, options, { secure: true, httpOnly: true });
}

/**
 * Builds a `Set-Cookie` header value that deletes the atpstate cookie.
 * Send it after {@link AtPassport.parseCallback} so a state can only be used once.
 * Pass the same `name`, `path`, and `domain` you used when setting it.
 */
export function clearAtpstateCookie(options: AtpstateServerCookieOptions = {}): string {
  return buildCookie("", { ...options, maxAge: 0 }, { secure: true, httpOnly: true });
}

/**
 * Reads `atpstate` from a `Cookie` request header.
 * Returns `""` when it is absent, so the result can be passed straight to
 * `parseCallback`, which then fails with `missing_state`.
 *
 * @example
 * passport.parseCallback(request, readAtpstateCookie(request.headers.get("cookie")));
 */
export function readAtpstateCookie(
  cookieHeader: string | null | undefined,
  options: Pick<AtpstateCookieOptions, "name"> = {},
): string {
  if (!cookieHeader) return "";
  const name = options.name ?? DEFAULT_NAME;

  for (const pair of cookieHeader.split(";")) {
    const index = pair.indexOf("=");
    if (index === -1) continue;
    if (pair.slice(0, index).trim() !== name) continue;

    const raw = pair.slice(index + 1).trim().replace(/^"(.*)"$/, "$1");
    try {
      return decodeURIComponent(raw);
    } catch {
      return "";
    }
  }
  return "";
}

/**
 * Stores `atpstate` from the browser via `document.cookie`.
 *
 * Browser-set cookies cannot be `HttpOnly`. Prefer
 * {@link serializeAtpstateCookie} when you redirect from the server.
 */
export function setAtpstateCookie(atpstate: string, options: AtpstateCookieOptions = {}): void {
  if (typeof document === "undefined") {
    throw new AtPassportError(
      "invalid_options",
      "setAtpstateCookie runs in the browser. Use serializeAtpstateCookie on the server.",
    );
  }
  if (typeof atpstate !== "string" || atpstate === "") {
    throw new AtPassportError("invalid_options", "atpstate must be a non-empty string.");
  }
  const secure = typeof location !== "undefined" && location.protocol === "https:";
  document.cookie = buildCookie(atpstate, { ...options, httpOnly: false }, { secure, httpOnly: false });
}
