import { AtPassportError } from "./errors";

/**
 * Options for the atpstate cookie helpers.
 *
 * The default cookie name is `__Host-atpstate`. Browsers only accept a
 * `__Host-` cookie that is `Secure`, has `Path=/` and no `Domain`, so a
 * sibling subdomain cannot plant or overwrite it ("cookie tossing").
 * For plain-http local development, pass `name: "atpstate"` to every helper.
 *
 * `SameSite` is always `Lax`: the callback is a top-level navigation from
 * atpassport, so `Strict` would drop the cookie and `None` is unnecessary.
 */
export interface AtpstateCookieOptions {
  /** Cookie name. Defaults to `"__Host-atpstate"`. */
  name?: string;
  /** Cookie path. Defaults to `"/"`. Must be `"/"` for `__Host-` names. */
  path?: string;
  /** Cookie domain. Omitted by default. Not allowed for `__Host-` names. */
  domain?: string;
  /** Lifetime in seconds. Defaults to 600 (10 minutes). */
  maxAge?: number;
  /**
   * Adds the `Secure` attribute. Defaults to `true` for the server helpers,
   * and to "page is served over https" for {@link setAtpstateCookie}.
   * Must be `true` for `__Host-` and `__Secure-` names.
   */
  secure?: boolean;
}

/** Options for the server-side helpers. */
export interface AtpstateServerCookieOptions extends AtpstateCookieOptions {
  /** Adds the `HttpOnly` attribute. Defaults to `true`. */
  httpOnly?: boolean;
}

const DEFAULT_NAME = "__Host-atpstate";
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
  const secure = options.secure ?? defaults.secure;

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

  // Browsers silently drop prefixed cookies that break these rules, which
  // would surface later as a confusing `missing_state`. Fail loudly instead.
  const lowerName = name.toLowerCase();
  if ((lowerName.startsWith("__host-") || lowerName.startsWith("__secure-")) && !secure) {
    throw new AtPassportError(
      "invalid_options",
      `Cookie "${name}" requires Secure (https). For plain-http local development, use { name: "atpstate" }.`,
    );
  }
  if (lowerName.startsWith("__host-") && (path !== "/" || options.domain !== undefined)) {
    throw new AtPassportError(
      "invalid_options",
      `Cookie "${name}" requires Path=/ and no Domain. Use another name to customize them.`,
    );
  }

  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `Max-Age=${maxAge}`];
  if (options.domain !== undefined) parts.push(`Domain=${options.domain}`);
  if (options.httpOnly ?? defaults.httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  parts.push("SameSite=Lax");
  return parts.join("; ");
}

/**
 * Builds a `Set-Cookie` header value that stores `atpstate` on the server side.
 * Defaults: `__Host-atpstate=...; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`.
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
 * Builds a cookie string that deletes the atpstate cookie, so a state can
 * only be used once. Pass the same `name`, `path`, and `domain` you used when
 * setting it.
 *
 * - Server: send it as a `Set-Cookie` header. It also deletes cookies written
 *   by {@link setAtpstateCookie}.
 * - Browser: pass `httpOnly: false`, because browsers ignore `HttpOnly`
 *   cookies written via `document.cookie`.
 *
 * @example
 * headers.append("Set-Cookie", clearAtpstateCookie());          // server
 * document.cookie = clearAtpstateCookie({ httpOnly: false });   // browser
 */
export function clearAtpstateCookie(options: AtpstateServerCookieOptions = {}): string {
  return buildCookie("", { ...options, maxAge: 0 }, { secure: true, httpOnly: true });
}

/**
 * Reads `atpstate` from a `Cookie` request header, or from `document.cookie`
 * in the browser.
 * Returns `""` when it is absent, so the result can be passed straight to
 * `parseCallback`, which then fails with `missing_state`.
 *
 * With a non-`__Host-` name, a cookie planted by a sibling subdomain may be
 * returned instead of yours. Keep the default name in production.
 *
 * @example
 * passport.parseCallback(request, readAtpstateCookie(request.headers.get("cookie"))); // server
 * passport.parseCallback(location.href, readAtpstateCookie(document.cookie));        // browser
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
 * Browser-set cookies cannot be `HttpOnly`; if you redirect from a server,
 * {@link serializeAtpstateCookie} can set one that scripts cannot read.
 * On plain-http pages (local development), pass `{ name: "atpstate" }`.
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
