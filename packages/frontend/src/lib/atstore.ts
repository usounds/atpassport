import { z } from "zod";
import { fetchPinnedJson } from "./verification-fetch";
import {
  isHostnameAllowedForVerifiedDomain,
  MAX_APP_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_FULL_DESCRIPTION_LENGTH,
  normalizeAtStoreIconUrl,
  normalizeVerifiedDomainUrl,
  sanitizeMultilineText,
  sanitizePlainText,
} from "./oauth-client-metadata-fetch";
import { normalizeAppTags, normalizeCategorySlugs } from './atstore-category-types';
import {
  checkTokimekiVerification,
  lookupTokimekiAtmosphereByDomain,
  type TokimekiLookupResult,
} from "./tokimeki-atmosphere";
import type { ExternalAppInfoFieldSources, LocalizedAppMetadata } from "./security";
import type { ExternalAppInfoSource } from "./app-info-source";

export { MAX_FULL_DESCRIPTION_LENGTH, normalizeAtStoreIconUrl };

const ATSTORE_XRPC_BASE = "https://atstore.fyi/xrpc";
const MAX_DETAIL_LOOKUPS = 3;
const MAX_SCREENSHOTS = 20;
const KANA_PATTERN = /[\u3040-\u30FF]/;

const atStoreListingSchema = z.object({
  uri: z.string().optional(),
  name: z.string().optional(),
  tagline: z.string().optional(),
  description: z.string().optional(),
  iconUrl: z.string().nullish(),
  heroImageUrl: z.string().nullish(),
  screenshots: z.array(z.string()).nullish(),
  externalUrl: z.string().optional(),
  categorySlug: z.union([z.string(), z.array(z.string())]).optional(),
  categorySlugs: z.array(z.string()).optional(),
  appTags: z.array(z.string()).optional(),
});

const atStoreGetListingResponseSchema = z.object({
  listing: atStoreListingSchema.optional(),
  externalUrl: z.string().optional(),
  sourceFullDescription: z.string().optional(),
  screenshots: z.array(z.string()).nullish(),
  isStoreManaged: z.boolean().optional(),
}).passthrough();

const atStoreSearchResponseSchema = z.object({
  listings: z.array(atStoreListingSchema).optional(),
  items: z.array(atStoreListingSchema).optional(),
}).passthrough();

const atStoreAuthResponseSchema = z.object({
  clientMetadataUrl: z.string().optional(),
  authMethod: z.string().optional(),
}).passthrough();

type AtStoreListing = z.infer<typeof atStoreListingSchema> & { isStoreManaged?: boolean };

function getListingCategorySlugs(listing: AtStoreListing): string[] {
  const primary = listing.categorySlug === undefined
    ? []
    : Array.isArray(listing.categorySlug)
      ? listing.categorySlug
      : [listing.categorySlug];
  return normalizeCategorySlugs([...primary, ...(listing.categorySlugs ?? [])]);
}

function mergeListingFallback(candidate: AtStoreListing, resolved: AtStoreListing): AtStoreListing {
  return {
    ...candidate,
    ...resolved,
    description: resolved.description ?? candidate.description,
    screenshots: resolved.screenshots ?? candidate.screenshots,
    categorySlug: resolved.categorySlug ?? candidate.categorySlug,
    categorySlugs: resolved.categorySlugs?.length ? resolved.categorySlugs : candidate.categorySlugs,
    appTags: resolved.appTags?.length ? resolved.appTags : candidate.appTags,
  };
}

export interface AtStoreLookupData {
  uri: string | null;
  name: string | null;
  description: string | null;
  fullDescription: string | null;
  iconUrl: string | null;
  heroImageUrl?: string | null;
  screenshotUrls?: string[];
  localized: Record<string, LocalizedAppMetadata> | null;
  fieldSources?: ExternalAppInfoFieldSources;
  publishedByDeveloper: boolean | null;
  categorySlugs: string[];
  appTags: string[];
  oauthClientId: string | null;
  externalUrl: string;
}

export interface AtStoreLookupResult {
  unavailable?: boolean;
  found: boolean;
  data: AtStoreLookupData | null;
}

function isExternalUrlAllowed(
  externalUrl: string | undefined,
  verifiedDomain: string,
  method: "oauth" | "file" | "dns",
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

function extractListingFromGetResponse(data: unknown): AtStoreListing | null {
  const wrapped = atStoreGetListingResponseSchema.safeParse(data);
  if (wrapped.success && wrapped.data.listing) {
    return {
      ...wrapped.data.listing,
      description: wrapped.data.listing.description ?? wrapped.data.sourceFullDescription,
      screenshots: wrapped.data.screenshots ?? wrapped.data.listing.screenshots,
      externalUrl: wrapped.data.externalUrl ?? wrapped.data.listing.externalUrl,
      ...(typeof wrapped.data.isStoreManaged === "boolean" ? { isStoreManaged: wrapped.data.isStoreManaged } : {}),
    };
  }
  const direct = atStoreListingSchema.safeParse(data);
  if (direct.success && (direct.data.externalUrl || direct.data.uri || direct.data.name)) {
    return direct.data;
  }
  return null;
}

async function lookupAtStoreOnly(
  lowerDomain: string,
  method: "oauth" | "file" | "dns",
  includeOAuth: boolean,
): Promise<AtStoreLookupResult> {
  const externalUrlParam = encodeURIComponent(`https://${lowerDomain}`);

  let unavailable = false;
  let matchedListing: AtStoreListing | null = null;
  let matchedExternalUrl: string | null = null;
  let fetchedDetail = false;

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
      fetchedDetail = true;
    }
  }

  // 2. Fallback to searchListings by domain if exact match was not found
  if (!matchedListing) {
    const searchRes = await fetchPinnedJson(
      `${ATSTORE_XRPC_BASE}/fyi.atstore.directory.searchListings?q=${encodeURIComponent(lowerDomain)}`,
      { timeoutMs: 5000 },
    );
    if (!searchRes.ok) unavailable = true;
    if (searchRes.ok) {
      const parsedSearch = atStoreSearchResponseSchema.safeParse(searchRes.data);
      if (!parsedSearch.success) unavailable = true;
      const candidates = parsedSearch.success
        ? (parsedSearch.data.listings ?? parsedSearch.data.items ?? [])
        : [];
      let detailLookups = 0;
      for (const candidate of candidates) {
        let listing = candidate;
        let candidateFetchedDetail = false;
        if (!listing.externalUrl && listing.uri?.startsWith("at://")) {
          if (detailLookups >= MAX_DETAIL_LOOKUPS) continue;
          detailLookups++;
          const detail = await fetchPinnedJson(
            `${ATSTORE_XRPC_BASE}/fyi.atstore.directory.getListing?uri=${encodeURIComponent(listing.uri)}`,
            { timeoutMs: 5000 },
          );
          if (!detail.ok) {
            if (detail.error === 'connection_failed') unavailable = true;
            continue;
          }
          const resolved = extractListingFromGetResponse(detail.data);
          if (!resolved) continue;
          candidateFetchedDetail = true;
          listing = mergeListingFallback(candidate, resolved);
        }
        const validExternal = isExternalUrlAllowed(listing.externalUrl, lowerDomain, method);
        if (validExternal) {
          matchedListing = listing;
          matchedExternalUrl = validExternal;
          fetchedDetail = candidateFetchedDetail;
          break;
        }
      }
    }
  }

  if (!matchedListing || !matchedExternalUrl) {
    return { found: false, data: null, ...(unavailable ? { unavailable: true } : {}) };
  }

  // If matched via searchListings without fetching detail, resolve isStoreManaged (and sourceFullDescription) once.
  if (!fetchedDetail && matchedListing.isStoreManaged === undefined && matchedListing.uri?.startsWith("at://")) {
    const detailRes = await fetchPinnedJson(
      `${ATSTORE_XRPC_BASE}/fyi.atstore.directory.getListing?uri=${encodeURIComponent(matchedListing.uri)}`,
      { timeoutMs: 5000 },
    );
    if (detailRes.ok) {
      const resolved = extractListingFromGetResponse(detailRes.data);
      if (resolved) {
        fetchedDetail = true;
        matchedListing = mergeListingFallback(matchedListing, resolved);
      }
    }
  }

  const rawTagline = matchedListing.tagline?.trim() || "";
  const rawFullDesc = matchedListing.description?.trim() || "";
  const rawDesc = rawTagline || rawFullDesc;
  const description = rawDesc ? sanitizeMultilineText(rawDesc, MAX_DESCRIPTION_LENGTH) || null : null;
  const fullDescription = rawFullDesc ? sanitizeMultilineText(rawFullDesc, MAX_FULL_DESCRIPTION_LENGTH) || null : null;
  const iconUrl = normalizeAtStoreIconUrl(matchedListing.iconUrl);
  const heroImageUrl = normalizeAtStoreIconUrl(matchedListing.heroImageUrl);
  const screenshotUrls = fetchedDetail || matchedListing.screenshots
    ? [...new Set((matchedListing.screenshots ?? [])
      .slice(0, MAX_SCREENSHOTS)
      .map(normalizeAtStoreIconUrl)
      .filter((url): url is string => url !== null))]
    : undefined;
  const name = matchedListing.name ? sanitizePlainText(matchedListing.name, MAX_APP_NAME_LENGTH) : null;
  const uri = matchedListing.uri && matchedListing.uri.startsWith("at://") ? matchedListing.uri : null;
  const publishedByDeveloper =
    matchedListing.isStoreManaged === false
      ? true
      : matchedListing.isStoreManaged === true
        ? false
        : null;

  // 3. Optionally fetch OAuth clientMetadataUrl candidate from getListingAuth
  let oauthClientId: string | null = null;
  if (uri && includeOAuth) {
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
            allowSubdomain: true,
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
      description,
      fullDescription,
      iconUrl,
      heroImageUrl,
      screenshotUrls,
      localized: null,
      publishedByDeveloper,
      categorySlugs: getListingCategorySlugs(matchedListing),
      appTags: normalizeAppTags(matchedListing.appTags),
      oauthClientId,
      externalUrl: matchedExternalUrl,
    },
  };
}

export async function lookupAtStoreByDomain(
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
  includeOAuth = true,
): Promise<AtStoreLookupResult> {
  const lowerDomain = verifiedDomain.trim().toLowerCase();
  return lookupAtStoreOnly(lowerDomain, method, includeOAuth);
}

export function mergeAppInfoResults(
  atStoreRes: AtStoreLookupResult | null,
  tokimekiRes: TokimekiLookupResult | null,
): AtStoreLookupResult {
  const atStore = atStoreRes?.found ? atStoreRes.data : null;
  const tokimeki = tokimekiRes?.found ? tokimekiRes.data : null;

  if (!atStore && !tokimeki) {
    const unavailable = Boolean(atStoreRes?.unavailable || tokimekiRes?.unavailable);
    return { found: false, data: null, ...(unavailable ? { unavailable: true } : {}) };
  }

  let localized: Record<string, LocalizedAppMetadata> | null = tokimeki?.localized
    ? Object.fromEntries(
        Object.entries(tokimeki.localized).map(([lang, entry]) => [
          lang,
          { ...entry, source: "tokimeki" as const },
        ]),
      )
    : null;
  const hasEn = localized
    ? Object.keys(localized).some((lang) => lang === "en" || lang.startsWith("en-"))
    : false;

  if (
    tokimeki &&
    atStore &&
    !hasEn &&
    KANA_PATTERN.test(tokimeki.fullDescription ?? tokimeki.description ?? "")
  ) {
    const enEntry: LocalizedAppMetadata = {};
    if (atStore.name && !KANA_PATTERN.test(atStore.name)) enEntry.name = atStore.name;
    if (atStore.description && !KANA_PATTERN.test(atStore.description)) enEntry.description = atStore.description;
    if (atStore.fullDescription && !KANA_PATTERN.test(atStore.fullDescription)) enEntry.fullDescription = atStore.fullDescription;
    if (enEntry.description || enEntry.fullDescription) {
      localized = { ...(localized ?? {}), en: { ...enEntry, source: "atstore" } };
    }
  }

  const categorySlugs = atStore?.categorySlugs.length
    ? normalizeCategorySlugs(atStore.categorySlugs)
    : normalizeCategorySlugs(tokimeki?.categorySlugs ?? []);

  const fieldSources: ExternalAppInfoFieldSources = {};
  if (tokimeki?.name) fieldSources.name = "tokimeki";
  else if (atStore?.name) fieldSources.name = "atstore";
  if (tokimeki?.description) fieldSources.description = "tokimeki";
  else if (atStore?.description) fieldSources.description = "atstore";
  if (tokimeki?.fullDescription) fieldSources.fullDescription = "tokimeki";
  else if (atStore?.fullDescription) fieldSources.fullDescription = "atstore";
  if (tokimeki?.iconUrl) fieldSources.iconUrl = "tokimeki";
  else if (atStore?.iconUrl) fieldSources.iconUrl = "atstore";
  if (!atStoreRes?.unavailable && atStore?.heroImageUrl) fieldSources.heroImageUrl = "atstore";
  if (!atStoreRes?.unavailable && atStore?.screenshotUrls?.length) fieldSources.screenshotUrls = "atstore";

  return {
    found: true,
    data: {
      uri: atStore?.uri ?? tokimeki?.uri ?? null,
      name: tokimeki?.name ?? atStore?.name ?? null,
      description: tokimeki?.description ?? atStore?.description ?? null,
      fullDescription: tokimeki?.fullDescription ?? atStore?.fullDescription ?? null,
      iconUrl: tokimeki?.iconUrl ?? atStore?.iconUrl ?? null,
      heroImageUrl: atStoreRes?.unavailable ? undefined : atStore?.heroImageUrl ?? null,
      screenshotUrls: atStoreRes?.unavailable ? undefined : atStore ? atStore.screenshotUrls : [],
      localized,
      fieldSources,
      publishedByDeveloper: atStore?.publishedByDeveloper ?? null,
      categorySlugs,
      appTags: normalizeAppTags(atStore?.appTags),
      oauthClientId: atStore?.oauthClientId ?? null,
      externalUrl: (atStore?.externalUrl ?? tokimeki?.externalUrl)!,
    },
  };
}

export async function lookupAppInfoBySources(
  sources: readonly ExternalAppInfoSource[],
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
  includeOAuth = true,
): Promise<AtStoreLookupResult> {
  const wantAtStore = sources.includes("atstore");
  const wantTokimeki = sources.includes("tokimeki");
  if (!wantAtStore && !wantTokimeki) {
    return { found: false, data: null };
  }
  const [atStoreRes, tokimekiRes] = await Promise.all([
    wantAtStore ? lookupAtStoreByDomain(verifiedDomain, method, includeOAuth) : Promise.resolve(null),
    wantTokimeki ? lookupTokimekiAtmosphereByDomain(verifiedDomain, method) : Promise.resolve(null),
  ]);
  return mergeAppInfoResults(atStoreRes, tokimekiRes);
}

export async function lookupAppInfoBySource(
  source: ExternalAppInfoSource,
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
  includeOAuth = true,
): Promise<AtStoreLookupResult> {
  return lookupAppInfoBySources([source], verifiedDomain, method, includeOAuth);
}

export async function lookupExternalDeveloperVerifications(
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
): Promise<{
  atstore: boolean | undefined;
  tokimeki: boolean | undefined;
  atStoreResult: AtStoreLookupResult;
}> {
  const [atStoreResult, tokimekiResult] = await Promise.all([
    lookupAtStoreByDomain(verifiedDomain, method, false),
    checkTokimekiVerification(verifiedDomain, method),
  ]);

  const atstore = atStoreResult.unavailable
    ? undefined
    : atStoreResult.found
      ? atStoreResult.data?.publishedByDeveloper ?? false
      : false;
  const tokimeki = tokimekiResult.checked ? tokimekiResult.verified : undefined;

  return { atstore, tokimeki, atStoreResult };
}
