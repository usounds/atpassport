import { z } from "zod";
import { fetchPinnedJson } from "./verification-fetch";
import {
  isHostnameAllowedForVerifiedDomain,
  MAX_APP_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  normalizeVerifiedDomainUrl,
  sanitizePlainText,
  type DomainCategory,
} from "./oauth-client-metadata-fetch";

const ATSTORE_XRPC_BASE = "https://atstore.fyi/xrpc";

const atStoreListingSchema = z.object({
  uri: z.string().optional(),
  name: z.string().optional(),
  tagline: z.string().optional(),
  description: z.string().optional(),
  externalUrl: z.string().optional(),
  categorySlug: z.union([z.string(), z.array(z.string())]).optional(),
  appTags: z.array(z.string()).optional(),
});

const atStoreGetListingResponseSchema = z.object({
  listing: atStoreListingSchema.optional(),
  externalUrl: z.string().optional(),
}).passthrough();

const atStoreSearchResponseSchema = z.object({
  listings: z.array(atStoreListingSchema).optional(),
  items: z.array(atStoreListingSchema).optional(),
}).passthrough();

const atStoreAuthResponseSchema = z.object({
  clientMetadataUrl: z.string().optional(),
  authMethod: z.string().optional(),
}).passthrough();

type AtStoreListing = z.infer<typeof atStoreListingSchema>;

export interface AtStoreLookupData {
  uri: string | null;
  name: string | null;
  description: string | null;
  category: DomainCategory | null;
  oauthClientId: string | null;
  externalUrl: string;
}

export interface AtStoreLookupResult {
  found: boolean;
  data: AtStoreLookupData | null;
}

function isExternalUrlAllowed(
  externalUrl: string | undefined,
  verifiedDomain: string,
  method: "oauth" | "file",
): string | null {
  if (!externalUrl) return null;
  try {
    const parsed = new URL(externalUrl.trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      return null;
    }
    if (!isHostnameAllowedForVerifiedDomain(parsed.hostname, verifiedDomain, method)) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function inferCategory(listing: AtStoreListing): DomainCategory | null {
  const tokens: string[] = [];
  if (typeof listing.categorySlug === "string") {
    tokens.push(listing.categorySlug.toLowerCase());
  } else if (Array.isArray(listing.categorySlug)) {
    tokens.push(...listing.categorySlug.map((s) => s.toLowerCase()));
  }
  if (Array.isArray(listing.appTags)) {
    tokens.push(...listing.appTags.map((s) => s.toLowerCase()));
  }
  const joined = tokens.join(" ");
  if (!joined) return null;
  if (/(social|client|community|feed|chat|microblog|forum)/.test(joined)) return "social";
  if (/(blog|publish|writing|newsletter|longform|reader|note)/.test(joined)) return "blog";
  if (/(media|photo|image|video|audio|music|podcast|art|gallery)/.test(joined)) return "media";
  if (/(tool|dev|util|schedul|analytic|monitor|admin|manage|search|client)/.test(joined)) return "tools";
  return "other";
}

function extractListingFromGetResponse(data: unknown): AtStoreListing | null {
  const wrapped = atStoreGetListingResponseSchema.safeParse(data);
  if (wrapped.success && wrapped.data.listing) {
    return {
      ...wrapped.data.listing,
      externalUrl: wrapped.data.externalUrl ?? wrapped.data.listing.externalUrl,
    };
  }
  const direct = atStoreListingSchema.safeParse(data);
  if (direct.success && (direct.data.externalUrl || direct.data.uri || direct.data.name)) {
    return direct.data;
  }
  return null;
}

export async function lookupAtStoreByDomain(
  verifiedDomain: string,
  method: "oauth" | "file" = "oauth",
): Promise<AtStoreLookupResult> {
  const lowerDomain = verifiedDomain.trim().toLowerCase();
  const externalUrlParam = encodeURIComponent(`https://${lowerDomain}`);

  let matchedListing: AtStoreListing | null = null;
  let matchedExternalUrl: string | null = null;

  // 1. Try exact externalUrl lookup first
  const getRes = await fetchPinnedJson(
    `${ATSTORE_XRPC_BASE}/fyi.atstore.directory.getListing?externalUrl=${externalUrlParam}`,
    { timeoutMs: 5000 },
  );
  if (getRes.ok) {
    const candidate = extractListingFromGetResponse(getRes.data);
    const validExternal = candidate ? isExternalUrlAllowed(candidate.externalUrl, lowerDomain, method) : null;
    if (candidate && validExternal) {
      matchedListing = candidate;
      matchedExternalUrl = validExternal;
    }
  }

  // 2. Fallback to searchListings by domain if exact match was not found
  if (!matchedListing) {
    const searchRes = await fetchPinnedJson(
      `${ATSTORE_XRPC_BASE}/fyi.atstore.directory.searchListings?q=${encodeURIComponent(lowerDomain)}`,
      { timeoutMs: 5000 },
    );
    if (searchRes.ok) {
      const parsedSearch = atStoreSearchResponseSchema.safeParse(searchRes.data);
      const candidates = parsedSearch.success
        ? (parsedSearch.data.listings ?? parsedSearch.data.items ?? [])
        : [];
      for (const candidate of candidates) {
        let listing = candidate;
        if (!listing.externalUrl && listing.uri?.startsWith("at://")) {
          const detail = await fetchPinnedJson(
            `${ATSTORE_XRPC_BASE}/fyi.atstore.directory.getListing?uri=${encodeURIComponent(listing.uri)}`,
            { timeoutMs: 5000 },
          );
          if (!detail.ok) continue;
          const resolved = extractListingFromGetResponse(detail.data);
          if (!resolved) continue;
          listing = resolved;
        }
        const validExternal = isExternalUrlAllowed(listing.externalUrl, lowerDomain, method);
        if (validExternal) {
          matchedListing = listing;
          matchedExternalUrl = validExternal;
          break;
        }
      }
    }
  }

  if (!matchedListing || !matchedExternalUrl) {
    return { found: false, data: null };
  }

  const rawDesc = matchedListing.tagline?.trim() || matchedListing.description?.trim() || "";
  const description = rawDesc ? sanitizePlainText(rawDesc, MAX_DESCRIPTION_LENGTH) : null;
  const name = matchedListing.name ? sanitizePlainText(matchedListing.name, MAX_APP_NAME_LENGTH) : null;
  const uri = matchedListing.uri && matchedListing.uri.startsWith("at://") ? matchedListing.uri : null;

  // 3. Optionally fetch OAuth clientMetadataUrl candidate from getListingAuth
  let oauthClientId: string | null = null;
  if (uri) {
    const authRes = await fetchPinnedJson(
      `${ATSTORE_XRPC_BASE}/fyi.atstore.directory.getListingAuth?uri=${encodeURIComponent(uri)}`,
      { timeoutMs: 5000 },
    );
    if (authRes.ok) {
      const parsedAuth = atStoreAuthResponseSchema.safeParse(authRes.data);
      const candidateClientId = parsedAuth.success ? parsedAuth.data.clientMetadataUrl : undefined;
      if (candidateClientId) {
        try {
          const normalized = normalizeVerifiedDomainUrl(candidateClientId, lowerDomain, method, {
            disallowHash: true,
            disallowPort: true,
            requireNonRootPath: true,
          });
          oauthClientId = normalized ?? null;
        } catch {
          oauthClientId = null;
        }
      }
    }
  }

  return {
    found: true,
    data: {
      uri,
      name: name || null,
      description: description || null,
      category: inferCategory(matchedListing),
      oauthClientId,
      externalUrl: matchedExternalUrl,
    },
  };
}
