import { getVerifiedDomainFromDb, type VerifiedDomain } from "./security";

export type FedCmHandleAssistPayload = {
  v: 1;
  did: string;
  username: string;
};

const ALLOWED_PUBLIC_ORIGINS = new Map<string, string>([
  ["atpassport.net", "https://atpassport.net"],
  ["dev.atpassport.net", "https://dev.atpassport.net"],
  ["preview.atpassport.net", "https://preview.atpassport.net"],
]);
const LOOPBACK_HOSTS = new Map<string, string>([
  ["localhost", "localhost"],
  ["127.0.0.1", "127.0.0.1"],
  ["0.0.0.0", "0.0.0.0"],
  ["[::1]", "[::1]"],
]);
const LOOPBACK_HOST_PORT_PATTERN = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::(\d{1,5}))?$/;
// Official application origins also act as RPs for their own developer portal.
// Keep this exact: arbitrary subdomains still require domain verification.
const FIRST_PARTY_CLIENT_ORIGINS = new Set([
  'https://atpassport.net',
  'https://dev.atpassport.net',
  'https://preview.atpassport.net',
]);

export function isAllowedPublicHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (ALLOWED_PUBLIC_ORIGINS.has(normalized)) {
    return true;
  }
  if (process.env.NODE_ENV !== "production") {
    const match = LOOPBACK_HOST_PORT_PATTERN.exec(normalized);
    if (match) {
      const port = match[2] ? Number.parseInt(match[2], 10) : null;
      return port === null || (port >= 1 && port <= 65535);
    }
  }
  return false;
}

export function getPublicRequestOrigin(request: Request): string {
  const requestUrl = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const rawHost = (forwardedHost || request.headers.get("host") || requestUrl.host).trim().toLowerCase();

  const knownOrigin = ALLOWED_PUBLIC_ORIGINS.get(rawHost);
  if (knownOrigin) {
    return knownOrigin;
  }

  if (process.env.NODE_ENV !== "production") {
    const match = LOOPBACK_HOST_PORT_PATTERN.exec(rawHost);
    if (match) {
      const literalHost = LOOPBACK_HOSTS.get(match[1]);
      const port = match[2] ? Number.parseInt(match[2], 10) : null;
      if (literalHost && (port === null || (port >= 1 && port <= 65535))) {
        const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
        const protocol = forwardedProtocol || requestUrl.protocol.replace(":", "");
        const safeProtocol = protocol === "http" ? "http" : "https";
        return port !== null ? `${safeProtocol}://${literalHost}:${port}` : `${safeProtocol}://${literalHost}`;
      }
    }
  }

  return "https://atpassport.net";
}

export function isFedCmRequest(request: Request): boolean {
  return request.headers.get("sec-fetch-dest")?.toLowerCase() === "webidentity";
}

export function normalizeClientOrigin(value: string | null): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      return null;
    }

    const isLoopback =
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]" ||
      url.hostname.endsWith(".localhost");

    if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

export async function getFedCmClientRegistration(
  origin: string,
): Promise<VerifiedDomain | null> {
  const normalizedOrigin = normalizeClientOrigin(origin);
  if (!normalizedOrigin) return null;

  const { hostname } = new URL(normalizedOrigin);
  const lowerHostname = hostname.toLowerCase();
  const isLoopback =
    lowerHostname === "localhost" ||
    lowerHostname === "127.0.0.1" ||
    lowerHostname === "[::1]" ||
    lowerHostname.endsWith(".localhost");

  if (isLoopback || FIRST_PARTY_CLIENT_ORIGINS.has(normalizedOrigin)) return null;

  const parts = lowerHostname.split(".");
  for (let index = 0; index < parts.length - 1; index += 1) {
    const candidate = parts.slice(index).join(".");
    const verifiedDomain = await getVerifiedDomainFromDb(candidate);
    if (verifiedDomain && (index === 0 || verifiedDomain.method !== "file")) {
      return verifiedDomain;
    }
  }

  return null;
}

export async function isRegisteredFedCmClient(origin: string): Promise<boolean> {
  const normalizedOrigin = normalizeClientOrigin(origin);
  if (!normalizedOrigin) return false;

  const { hostname } = new URL(normalizedOrigin);
  const isLoopback =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost");

  if (isLoopback) return process.env.NODE_ENV !== "production";
  if (FIRST_PARTY_CLIENT_ORIGINS.has(normalizedOrigin)) return true;
  return (await getFedCmClientRegistration(normalizedOrigin)) !== null;
}

export async function validateFedCmClient(
  originHeader: string | null,
  clientId: string | null,
): Promise<{ origin: string; registration: VerifiedDomain | null } | null> {
  const origin = normalizeClientOrigin(originHeader);
  const normalizedClientId = normalizeClientOrigin(clientId);
  if (!origin || !normalizedClientId || origin !== normalizedClientId) {
    return null;
  }

  if (FIRST_PARTY_CLIENT_ORIGINS.has(origin)) {
    return { origin, registration: null };
  }

  const { hostname } = new URL(origin);
  const isLoopback =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost");
  if (isLoopback && process.env.NODE_ENV !== "production") {
    return { origin, registration: null };
  }

  const registration = await getFedCmClientRegistration(origin);
  return registration ? { origin, registration } : null;
}

export function createHandleAssistToken(did: string, username: string): string {
  return JSON.stringify({ v: 1, did, username } satisfies FedCmHandleAssistPayload);
}

export function fedCmCorsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Cache-Control": "private, no-store, max-age=0",
    Vary: "Origin, Cookie",
  };
}
