import { hasReservedBoardingParam } from './boarding-url';
import { z } from "zod";
import { fetchPinnedJson } from "./verification-fetch";

import {
  DOMAIN_CATEGORIES,
  MAX_APP_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_FULL_DESCRIPTION_LENGTH,
  MAX_VERIFIED_URL_LENGTH,
  type DomainCategory,
} from "./domain-metadata-limits";

export {
  DOMAIN_CATEGORIES,
  MAX_APP_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_FULL_DESCRIPTION_LENGTH,
  MAX_VERIFIED_URL_LENGTH,
  type DomainCategory,
};

export function normalizeAtStoreIconUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_VERIFIED_URL_LENGTH) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== "https:" ||
      parsed.hostname.toLowerCase() !== "cdn.bsky.app" ||
      parsed.username ||
      parsed.password ||
      parsed.port !== "" ||
      parsed.hash !== ""
    ) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

const CONTROL_AND_BIDI_PATTERN = /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const MULTILINE_CONTROL_AND_BIDI_PATTERN = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

export function sanitizeMultilineText(value: string, maxLength: number): string {
  const cleaned = value
    .replace(/\r\n?/g, "\n")
    .replace(MULTILINE_CONTROL_AND_BIDI_PATTERN, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const chars = Array.from(cleaned);
  return chars.length > maxLength ? chars.slice(0, maxLength).join("").trimEnd() : cleaned;
}

const oauthClientMetadataSchema = z.object({
  client_id: z.string(),
  client_name: z.string().optional(),
  client_uri: z.string().optional(),
  policy_uri: z.string().optional(),
  tos_uri: z.string().optional(),
  // logo_uri is intentionally ignored to preserve strict CSP and privacy boundaries.
});

export interface SyncedOAuthClientMetadata {
  oauthClientId: string;
  appName: string | null;
  appUrl: string | null;
  privacyPolicyUrl: string | null;
  termsOfServiceUrl: string | null;
  metadataSyncedAt: string;
}

export type FetchOAuthClientMetadataResult =
  | { ok: true; metadata: SyncedOAuthClientMetadata }
  | {
      ok: false;
      error: "invalid_oauth_client_id" | "oauth_metadata_fetch_failed" | "oauth_metadata_invalid";
      message: string;
    };

export function sanitizePlainText(value: string, maxLength: number): string {
  const cleaned = value
    .replace(/\s+/g, " ")
    .replace(CONTROL_AND_BIDI_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();

  const chars = Array.from(cleaned);
  return chars.length > maxLength ? chars.slice(0, maxLength).join("").trim() : cleaned;
}

export function isHostnameAllowedForVerifiedDomain(
  hostname: string,
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
  options: { allowSubdomain?: boolean } = {},
): boolean {
  const lowerHost = hostname.toLowerCase();
  const lowerDomain = verifiedDomain.toLowerCase();
  if (method !== "oauth" && !options.allowSubdomain) {
    return lowerHost === lowerDomain;
  }
  return lowerHost === lowerDomain || lowerHost.endsWith(`.${lowerDomain}`);
}

export function normalizeVerifiedDomainUrl(
  value: string | null | undefined,
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
  options: {
    boarding?: boolean;
    disallowPort?: boolean;
    disallowHash?: boolean;
    requireNonRootPath?: boolean;
    allowSubdomain?: boolean;
  } = {},
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_VERIFIED_URL_LENGTH) {
    throw new Error("invalid_url");
  }
  if (options.disallowHash && trimmed.includes("#")) {
    throw new Error("invalid_url");
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("invalid_url");
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (options.disallowPort && url.port !== "") ||
    (options.boarding && hasReservedBoardingParam(url)) ||
    (options.disallowHash && url.hash !== "") ||
    (options.requireNonRootPath && (url.pathname === "/" || url.pathname.length <= 1)) ||
    !isHostnameAllowedForVerifiedDomain(url.hostname, verifiedDomain, method, {
      allowSubdomain: options.allowSubdomain,
    })
  ) {
    throw new Error("invalid_url");
  }

  return url.href;
}

function normalizeOptionalMetadataUri(
  value: string | undefined,
  verifiedDomain: string,
  method: "oauth" | "file" | "dns",
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = normalizeVerifiedDomainUrl(trimmed, verifiedDomain, method, {
    disallowPort: true,
    disallowHash: true,
  });
  return normalized ?? null;
}

export async function fetchAndValidateOAuthClientMetadata(
  oauthClientId: string,
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
): Promise<FetchOAuthClientMetadataResult> {
  let normalizedClientId: string | null | undefined;
  try {
    normalizedClientId = normalizeVerifiedDomainUrl(oauthClientId, verifiedDomain, method, {
      disallowPort: true,
      disallowHash: true,
      requireNonRootPath: true,
      allowSubdomain: true,
    });
  } catch {
    return {
      ok: false,
      error: "invalid_oauth_client_id",
      message: "OAuth client_id must be an HTTPS URL on the verified domain without port or fragment.",
    };
  }

  if (!normalizedClientId) {
    return {
      ok: false,
      error: "invalid_oauth_client_id",
      message: "OAuth client_id URL is required.",
    };
  }

  const fetchResult = await fetchPinnedJson(normalizedClientId);
  if (!fetchResult.ok) {
    return {
      ok: false,
      error: "oauth_metadata_fetch_failed",
      message: "Failed to fetch OAuth client metadata.",
    };
  }

  const parsed = oauthClientMetadataSchema.safeParse(fetchResult.data);
  if (!parsed.success) {
    return {
      ok: false,
      error: "oauth_metadata_invalid",
      message: "OAuth client metadata JSON is invalid.",
    };
  }

  if (parsed.data.client_id.trim() !== normalizedClientId) {
    return {
      ok: false,
      error: "oauth_metadata_invalid",
      message: "OAuth client metadata client_id does not match the requested URL.",
    };
  }

  let appUrl: string | null = null;
  let privacyPolicyUrl: string | null = null;
  let termsOfServiceUrl: string | null = null;
  try {
    appUrl = normalizeOptionalMetadataUri(parsed.data.client_uri, verifiedDomain, method);
    privacyPolicyUrl = normalizeOptionalMetadataUri(parsed.data.policy_uri, verifiedDomain, method);
    termsOfServiceUrl = normalizeOptionalMetadataUri(parsed.data.tos_uri, verifiedDomain, method);
  } catch {
    return {
      ok: false,
      error: "oauth_metadata_invalid",
      message: "Metadata URI must be an HTTPS URL on the verified domain.",
    };
  }

  const rawName = parsed.data.client_name ? sanitizePlainText(parsed.data.client_name, MAX_APP_NAME_LENGTH) : "";

  return {
    ok: true,
    metadata: {
      oauthClientId: normalizedClientId,
      appName: rawName || null,
      appUrl,
      privacyPolicyUrl,
      termsOfServiceUrl,
      metadataSyncedAt: new Date().toISOString(),
    },
  };
}
