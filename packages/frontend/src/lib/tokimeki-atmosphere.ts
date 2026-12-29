import { z } from "zod";
import { fetchPinnedJson } from "./verification-fetch";
import {
  isHostnameAllowedForVerifiedDomain,
  MAX_APP_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_FULL_DESCRIPTION_LENGTH,
  normalizeAtStoreIconUrl,
  sanitizeMultilineText,
  sanitizePlainText,
} from "./oauth-client-metadata-fetch";
import { isAtStoreCategorySlug } from "./atstore-category-types";
import type { LocalizedAppMetadata } from "./security";

const TOKIMEKI_SERVICES_URL = "https://api.tokimeki.tech/xrpc/tech.tokimeki.atmosphere.getServices";
const SERVICE_COLLECTION = "tech.tokimeki.atmosphere.service";
const MAX_PAGES = 5;
const CACHE_TTL_MS = 60_000;
const MAX_LOCALIZED_ENTRIES = 20;

const DID_PATTERN = /^did:(plc|web):[a-zA-Z0-9._:%-]+$/;
const RKEY_PATTERN = /^[A-Za-z0-9._:~-]{1,512}$/;
const CID_PATTERN = /^[a-zA-Z0-9]{10,128}$/;
const LANG_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i;

const tokimekiServiceSummarySchema = z.object({
  uri: z.string().optional(),
  did: z.string(),
  rkey: z.string(),
  host: z.string(),
  pds: z.string(),
  verifiedBy: z.string().nullable().optional(),
  visible: z.boolean().optional(),
});

const tokimekiGetServicesResponseSchema = z.object({
  services: z.array(tokimekiServiceSummarySchema).optional(),
  cursor: z.string().optional(),
}).passthrough();

const tokimekiLocalizedEntrySchema = z.object({
  lang: z.string(),
  name: z.string().optional(),
  tagline: z.string().optional(),
  description: z.string().optional(),
});

const tokimekiBlobSchema = z.object({
  ref: z.object({
    $link: z.string(),
  }).optional(),
}).passthrough();

const tokimekiServiceRecordValueSchema = z.object({
  url: z.string().optional(),
  name: z.string().optional(),
  tagline: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  icon: tokimekiBlobSchema.optional(),
  localized: z.array(tokimekiLocalizedEntrySchema).optional(),
}).passthrough();

const tokimekiGetRecordResponseSchema = z.object({
  uri: z.string().optional(),
  value: tokimekiServiceRecordValueSchema.optional(),
}).passthrough();

type TokimekiServiceSummary = z.infer<typeof tokimekiServiceSummarySchema>;

export interface TokimekiLookupData {
  uri: string | null;
  name: string | null;
  description: string | null;
  fullDescription: string | null;
  localized: Record<string, LocalizedAppMetadata> | null;
  iconUrl: string | null;
  categorySlugs: string[];
  externalUrl: string;
  verifiedByDeveloper: boolean;
}

export interface TokimekiLookupResult {
  unavailable?: boolean;
  found: boolean;
  data: TokimekiLookupData | null;
}

let cachedServices: { fetchedAt: number; services: TokimekiServiceSummary[] } | null = null;
let inFlightServices: Promise<{ ok: true; services: TokimekiServiceSummary[] } | { ok: false }> | null = null;

export function clearTokimekiServicesCache(): void {
  cachedServices = null;
  inFlightServices = null;
}

async function fetchAllServices(): Promise<{ ok: true; services: TokimekiServiceSummary[] } | { ok: false }> {
  if (cachedServices && Date.now() - cachedServices.fetchedAt < CACHE_TTL_MS) {
    return { ok: true, services: cachedServices.services };
  }
  if (inFlightServices) return inFlightServices;

  const task = (async (): Promise<{ ok: true; services: TokimekiServiceSummary[] } | { ok: false }> => {
    const services: TokimekiServiceSummary[] = [];
    let cursor: string | undefined;

    for (let page = 0; page < MAX_PAGES; page++) {
      const url = cursor
        ? `${TOKIMEKI_SERVICES_URL}?limit=100&cursor=${encodeURIComponent(cursor)}`
        : `${TOKIMEKI_SERVICES_URL}?limit=100`;
      const res = await fetchPinnedJson(url, { timeoutMs: 5000 });
      if (!res.ok) {
        return { ok: false };
      }
      const parsed = tokimekiGetServicesResponseSchema.safeParse(res.data);
      if (!parsed.success) {
        return { ok: false };
      }
      if (parsed.data.services) {
        services.push(...parsed.data.services);
      }
      const nextCursor = parsed.data.cursor?.trim();
      if (!nextCursor || nextCursor === cursor) break;
      cursor = nextCursor;
    }

    cachedServices = { fetchedAt: Date.now(), services };
    return { ok: true, services };
  })();

  inFlightServices = task.finally(() => {
    inFlightServices = null;
  });
  return inFlightServices;
}

function parseSafePdsOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.port !== "" ||
      parsed.hash !== ""
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function resolveExternalUrl(
  rawUrl: string | undefined,
  serviceHost: string,
  verifiedDomain: string,
  method: "oauth" | "file" | "dns",
): string | null {
  if (!rawUrl || !rawUrl.trim()) {
    return `https://${serviceHost.toLowerCase()}/`;
  }
  try {
    const parsed = new URL(rawUrl.trim());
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

function parseLocalizedMap(
  entries: z.infer<typeof tokimekiLocalizedEntrySchema>[] | undefined,
): Record<string, LocalizedAppMetadata> | null {
  if (!entries?.length) return null;
  const result: Record<string, LocalizedAppMetadata> = {};
  let count = 0;

  for (const entry of entries) {
    if (count >= MAX_LOCALIZED_ENTRIES) break;
    const lang = entry.lang.trim().toLowerCase();
    if (!LANG_PATTERN.test(lang)) continue;

    const localized: LocalizedAppMetadata = {};
    if (entry.name) {
      const cleaned = sanitizePlainText(entry.name, MAX_APP_NAME_LENGTH);
      if (cleaned) localized.name = cleaned;
    }
    if (entry.tagline) {
      const cleaned = sanitizeMultilineText(entry.tagline, MAX_DESCRIPTION_LENGTH);
      if (cleaned) localized.description = cleaned;
    }
    if (entry.description) {
      const cleaned = sanitizeMultilineText(entry.description, MAX_FULL_DESCRIPTION_LENGTH);
      if (cleaned) localized.fullDescription = cleaned;
    }
    if (Object.keys(localized).length === 0) continue;

    if (!(lang in result)) count++;
    result[lang] = localized;
  }

  return Object.keys(result).length > 0 ? result : null;
}

function findMatchingServices(
  services: TokimekiServiceSummary[],
  lowerDomain: string,
  method: "oauth" | "file" | "dns",
): TokimekiServiceSummary[] {
  return services
    .filter((service) => {
      if (service.visible === false) return false;
      const host = service.host.trim().toLowerCase();
      return isHostnameAllowedForVerifiedDomain(host, lowerDomain, method);
    })
    .sort((a, b) => {
      const aExact = a.host.trim().toLowerCase() === lowerDomain ? 0 : 1;
      const bExact = b.host.trim().toLowerCase() === lowerDomain ? 0 : 1;
      return aExact - bExact;
    });
}

function isServiceVerified(service: TokimekiServiceSummary): boolean {
  return typeof service.verifiedBy === "string" && service.verifiedBy.trim().length > 0;
}

export async function checkTokimekiVerification(
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
): Promise<{ checked: boolean; verified: boolean }> {
  const lowerDomain = verifiedDomain.trim().toLowerCase();
  const listRes = await fetchAllServices();
  if (!listRes.ok) {
    return { checked: false, verified: false };
  }
  const matches = findMatchingServices(listRes.services, lowerDomain, method);
  return {
    checked: true,
    verified: matches.some(isServiceVerified),
  };
}

export async function lookupTokimekiAtmosphereByDomain(
  verifiedDomain: string,
  method: "oauth" | "file" | "dns" = "oauth",
): Promise<TokimekiLookupResult> {
  const lowerDomain = verifiedDomain.trim().toLowerCase();
  const listRes = await fetchAllServices();
  if (!listRes.ok) {
    return { found: false, unavailable: true, data: null };
  }

  const candidates = findMatchingServices(listRes.services, lowerDomain, method);

  let unavailable = false;

  for (const service of candidates) {
    const did = service.did.trim();
    const rkey = service.rkey.trim();
    const pdsOrigin = parseSafePdsOrigin(service.pds);
    if (!DID_PATTERN.test(did) || !RKEY_PATTERN.test(rkey) || !pdsOrigin) {
      continue;
    }

    const recordUrl = `${pdsOrigin}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(did)}&collection=${SERVICE_COLLECTION}&rkey=${encodeURIComponent(rkey)}`;
    const recordRes = await fetchPinnedJson(recordUrl, { timeoutMs: 5000 });
    if (!recordRes.ok) {
      if (recordRes.error === "connection_failed") unavailable = true;
      continue;
    }

    const parsedRecord = tokimekiGetRecordResponseSchema.safeParse(recordRes.data);
    if (!parsedRecord.success || !parsedRecord.data.value) {
      continue;
    }

    const value = parsedRecord.data.value;
    const externalUrl = resolveExternalUrl(value.url, service.host.trim(), lowerDomain, method);
    if (!externalUrl) {
      continue;
    }

    const name = value.name ? sanitizePlainText(value.name, MAX_APP_NAME_LENGTH) || null : null;
    const rawTagline = value.tagline?.trim() || "";
    const rawFullDesc = value.description?.trim() || "";
    const description = (rawTagline || rawFullDesc)
      ? sanitizeMultilineText(rawTagline || rawFullDesc, MAX_DESCRIPTION_LENGTH) || null
      : null;
    const fullDescription = rawFullDesc
      ? sanitizeMultilineText(rawFullDesc, MAX_FULL_DESCRIPTION_LENGTH) || null
      : null;

    const iconCid = value.icon?.ref?.$link?.trim();
    const iconUrl = iconCid && CID_PATTERN.test(iconCid)
      ? normalizeAtStoreIconUrl(`https://cdn.bsky.app/img/feed_thumbnail/plain/${did}/${iconCid}@jpeg`)
      : null;

    const categorySlug = value.category?.trim().toLowerCase();
    const categorySlugs = categorySlug && isAtStoreCategorySlug(categorySlug) ? [categorySlug] : [];
    const localized = parseLocalizedMap(value.localized);
    const rawUri = parsedRecord.data.uri ?? service.uri;
    const uri = rawUri && rawUri.startsWith("at://") ? rawUri : null;

    return {
      found: true,
      data: {
        uri,
        name,
        description,
        fullDescription,
        localized,
        iconUrl,
        categorySlugs,
        externalUrl,
        verifiedByDeveloper: isServiceVerified(service),
      },
    };
  }

  return { found: false, data: null, ...(unavailable ? { unavailable: true } : {}) };
}
