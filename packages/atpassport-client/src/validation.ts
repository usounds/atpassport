/**
 * Validation rules shared by every entry point that accepts handles, DIDs or
 * URLs (parseCallback, the FedCM token parser, URL generators, options), so
 * the same input is never accepted by one path and rejected by another.
 *
 * @internal Not exported from the package.
 */
import { AtPassportError } from "./errors";

const HANDLE_SYNTAX = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

/**
 * TLDs the atproto handle spec disallows. Several of them name internal or
 * special-purpose hosts, so a handle under them would make the OAuth
 * library's handle resolution (`https://<handle>/.well-known/atproto-did`)
 * hit something other than the public internet. `.test` stays allowed for
 * local development, as the spec permits.
 */
const DISALLOWED_HANDLE_TLDS = new Set(["alt", "arpa", "example", "internal", "invalid", "local", "localhost", "onion"]);

const DID_SYNTAX = /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/;
const DID_PLC = /^did:plc:[a-zA-Z0-9._-]+$/;
const DID_WEB = /^did:web:([a-zA-Z0-9._%-]+)$/;

/** True for loopback hosts as returned by `URL#hostname`. */
export function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === "localhost" || h.endsWith(".localhost") || h === "[::1]" || /^127(\.\d{1,3}){3}$/.test(h);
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
 * Special-use TLDs that name internal or non-internet hosts
 * (e.g. `metadata.google.internal`, `printer.local`, `*.in-addr.arpa`).
 */
const NON_PUBLIC_HOST_TLDS = new Set(["alt", "arpa", "internal", "invalid", "local", "localhost", "onion"]);

/**
 * Whether a host (from `URL#hostname`) may be contacted.
 * Loopback hosts pass only with `allowLoopback`. IPv6 literals, non-public
 * IPv4 literals, single-label names (`intranet`) and special-use TLDs never
 * pass. A public hostname may still resolve to an internal address; this
 * check cannot see DNS.
 */
function isAllowedHost(host: string, allowLoopback: boolean): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (isLoopbackHost(h)) return allowLoopback;
  if (h.startsWith("[")) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return !isNonPublicIpv4(h);
  if (!h.includes(".")) return false;
  return !NON_PUBLIC_HOST_TLDS.has(h.slice(h.lastIndexOf(".") + 1));
}

/** A public `https:` URL, or a loopback `http(s):` URL when `allowLoopback`. No credentials. */
export function isAllowedRemoteUrl(value: string, allowLoopback: boolean): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (isLoopbackHost(url.hostname.replace(/\.$/, ""))) {
    return allowLoopback && (url.protocol === "https:" || url.protocol === "http:");
  }
  return url.protocol === "https:" && isAllowedHost(url.hostname, false);
}

/** A syntactically valid atproto handle outside the TLDs the spec disallows. */
export function isAllowedHandle(value: string): boolean {
  if (!HANDLE_SYNTAX.test(value)) return false;
  const tld = value.slice(value.lastIndexOf(".") + 1).toLowerCase();
  return !DISALLOWED_HANDLE_TLDS.has(tld);
}

/**
 * An atproto DID: `did:plc:…`, or `did:web:<host>` whose host passes the same
 * rules as a PDS URL. Ports (`%3A`) are only accepted for loopback hosts, and
 * path-based did:web (more `:` segments) is rejected, as in atproto.
 */
export function isAllowedDid(value: string, allowLoopback: boolean): boolean {
  if (!DID_SYNTAX.test(value)) return false;
  if (DID_PLC.test(value)) return true;

  const web = DID_WEB.exec(value);
  if (!web) return false;

  let authority: string;
  try {
    authority = decodeURIComponent(web[1]);
  } catch {
    return false;
  }
  let url: URL;
  try {
    url = new URL(`https://${authority}`);
  } catch {
    return false;
  }
  // The authority must be exactly host[:port]; anything else was smuggled in.
  if (url.host.toLowerCase() !== authority.toLowerCase() || url.username || url.password) return false;
  if (url.port && !isLoopbackHost(url.hostname)) return false;
  return isAllowedHost(url.hostname, allowLoopback);
}

/**
 * Validates a URL the developer configures (callbackUrl, baseUrl, FedCM
 * configURL): `https:`, or `http:` on loopback for local development.
 * @throws {AtPassportError} `invalid_options`
 */
export function parseServiceUrl(name: string, value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch (cause) {
    throw new AtPassportError("invalid_options", `${name} must be an absolute URL.`, { cause });
  }
  const httpLoopback = url.protocol === "http:" && isLoopbackHost(url.hostname);
  if (url.protocol !== "https:" && !httpLoopback) {
    throw new AtPassportError(
      "invalid_options",
      `${name} must use https: (http: is allowed only on localhost for development).`,
    );
  }
  if (url.username || url.password) {
    throw new AtPassportError("invalid_options", `${name} must not contain credentials.`);
  }
  return url;
}
