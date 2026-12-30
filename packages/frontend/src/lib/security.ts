import { db, VERIFIED_DOMAINS_TABLE_NAME } from "./db";
import { GetCommand, PutCommand, QueryCommand, DeleteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { DomainCategory } from "./oauth-client-metadata-fetch";
import type { AppInfoSource, ExternalAppInfoSource } from "./app-info-source";

export class DomainUpdateConflictError extends Error {
  constructor(message = "Domain settings were modified concurrently.") {
    super(message);
    this.name = "DomainUpdateConflictError";
  }
}

/**
 * Computes the next optimistic-lock version for a verified domain record.
 * Shared by manual updates and background profile syncs so both advance
 * `verifiedAt` consistently.
 */
export function computeNextVerifiedAt(expectedVerifiedAt: string, nowMs: number = Date.now()): string {
  const expectedMs = Date.parse(expectedVerifiedAt);
  return Number.isFinite(expectedMs) && nowMs <= expectedMs
    ? new Date(expectedMs + 1).toISOString()
    : new Date(nowMs).toISOString();
}

export interface LocalizedAppMetadata {
  name?: string;
  description?: string;
  fullDescription?: string;
  source?: ExternalAppInfoSource;
}

export interface ExternalAppInfoFieldSources {
  name?: ExternalAppInfoSource;
  iconUrl?: ExternalAppInfoSource;
  description?: ExternalAppInfoSource;
  fullDescription?: ExternalAppInfoSource;
  heroImageUrl?: ExternalAppInfoSource;
  screenshotUrls?: ExternalAppInfoSource;
}

export interface VerifiedDomain {
  domain: string;
  verifiedByDid: string;
  status: 'approved';
  verifiedAt: string;
  isPublic?: string; // "true" or "false"
  method?: 'oauth' | 'file' | 'dns';
  privacyPolicyUrl?: string | null;
  termsOfServiceUrl?: string | null;
  oauthClientId?: string | null;
  appName?: string | null;
  appUrl?: string | null;
  description?: string | null;
  category?: DomainCategory | null;
  categorySlugs?: string[] | null;
  appInfoSources?: AppInfoSource[];
  externalAppInfoCheckedAt?: number;
  externalAppInfoSourcesKey?: string | null;
  atstoreOAuthClientId?: string | null;
  atstoreOAuthSyncedAt?: string | null;
  oauthMetadataRetryAt?: number | null;
  atstoreOAuthRetryAt?: number | null;
  externalAppInfoName?: string | null;
  externalAppInfoUrl?: string | null;
  atstorePrivacyPolicyUrl?: string | null;
  atstoreTermsOfServiceUrl?: string | null;
  externalAppInfoDescription?: string | null;
  externalAppInfoFullDescription?: string | null;
  externalAppInfoIconUrl?: string | null;
  externalAppInfoHeroImageUrl?: string | null;
  externalAppInfoScreenshotUrls?: string[] | null;
  externalAppInfoLocalized?: Record<string, LocalizedAppMetadata> | null;
  externalAppInfoFieldSources?: ExternalAppInfoFieldSources | null;
  atstorePublishedByDeveloper?: boolean | null;
  tokimekiVerifiedByDeveloper?: boolean | null;
  externalVerificationsCheckedAt?: number | null;
  externalAppInfoCategorySlugs?: string[] | null;
  externalAppInfoCategoriesCheckedAt?: number;
  boardingUrl?: string | null;
  metadataSyncedAt?: string | null;
}

export interface VerifiedDomainMetadata {
  appInfoSources?: AppInfoSource[];
  externalAppInfoCheckedAt?: number | null;
  externalAppInfoSourcesKey?: string | null;
  externalAppInfoCategoriesCheckedAt?: number | null;
  externalAppInfoCategorySlugs?: string[] | null;
  externalAppInfoName?: string | null;
  externalAppInfoUrl?: string | null;
  atstorePrivacyPolicyUrl?: string | null;
  atstoreTermsOfServiceUrl?: string | null;
  externalAppInfoDescription?: string | null;
  externalAppInfoFullDescription?: string | null;
  externalAppInfoIconUrl?: string | null;
  externalAppInfoHeroImageUrl?: string | null;
  externalAppInfoScreenshotUrls?: string[] | null;
  externalAppInfoLocalized?: Record<string, LocalizedAppMetadata> | null;
  externalAppInfoFieldSources?: ExternalAppInfoFieldSources | null;
  atstorePublishedByDeveloper?: boolean | null;
  tokimekiVerifiedByDeveloper?: boolean | null;
  externalVerificationsCheckedAt?: number | null;
  atstoreOAuthClientId?: string | null;
  atstoreOAuthSyncedAt?: string | null;
  oauthMetadataRetryAt?: number | null;
  atstoreOAuthRetryAt?: number | null;
  privacyPolicyUrl?: string | null;
  termsOfServiceUrl?: string | null;
  oauthClientId?: string | null;
  appName?: string | null;
  appUrl?: string | null;
  description?: string | null;
  category?: DomainCategory | null;
  categorySlugs?: string[] | null;
  boardingUrl?: string | null;
  metadataSyncedAt?: string | null;
}

// List of domains that are explicitly banned
const BANNED_DOMAINS = [
  'evil.example.com',
  // Add more as reported
];

// List of infrastructure domains that should not be used to verify ownership
const INFRASTRUCTURE_DOMAINS = [
  'bsky.social',
  'bsky.network',
  'atproto.com',
  'bluesky.app',
];

/**
 * Checks if a domain is already verified in DynamoDB
 */
export async function getVerifiedDomainFromDb(domain: string, consistentRead = false): Promise<VerifiedDomain | null> {
  try {
    const response = (await db.send(new GetCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      Key: { domain: domain.toLowerCase() },
      ConsistentRead: consistentRead,
    }))) as { Item: VerifiedDomain };
    return response.Item || null;
  } catch (error) {
    console.error("Error fetching domain verification from DB:", error);
    return null;
  }
}

/** Exact host first; parent coverage is available only to OAuth/handle verification. */
export async function findVerifiedDomainForHostname(hostname: string): Promise<VerifiedDomain | null> {
  const domainParts = hostname.toLowerCase().split(".");
  for (let index = 0; index < domainParts.length - 1; index += 1) {
    const candidate = domainParts.slice(index).join(".");
    const entry = await getVerifiedDomainFromDb(candidate, true);
    if (entry && (index === 0 || (entry.method ?? "oauth") === "oauth")) {
      return entry;
    }
  }
  return null;
}

/**
 * Fetches all publicly listed verified domains
 */
export async function getPublicVerifiedDomains(): Promise<VerifiedDomain[]> {
  try {
    const response = (await db.send(new QueryCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      IndexName: "PublicVerifiedIndex",
      KeyConditionExpression: "isPublic = :true",
      ExpressionAttributeValues: {
        ":true": "true"
      },
      ScanIndexForward: false // Newest first
    }))) as { Items: VerifiedDomain[] };
    return response.Items || [];
  } catch (error) {
    console.error("Error fetching public verified domains:", error);
    return [];
  }
}

/**
 * Fetches all verified domains belonging to a specific DID
 */
export async function getVerifiedDomainsByDid(did: string): Promise<VerifiedDomain[]> {
  try {
    const response = (await db.send(new QueryCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      IndexName: "VerifiedByDidIndex",
      KeyConditionExpression: "verifiedByDid = :did",
      ExpressionAttributeValues: {
        ":did": did
      },
      ScanIndexForward: false
    }))) as { Items: VerifiedDomain[] };
    return response.Items || [];
  } catch (error) {
    console.error("Error fetching verified domains by DID:", error);
    return [];
  }
}

/**
 * Marks a domain as verified in DynamoDB by a specific DID
 */
export async function verifyDomainInDb(
  domain: string, 
  did: string, 
  isPublic: boolean = false,
  method: 'oauth' | 'file' | 'dns' = 'oauth',
  metadata: VerifiedDomainMetadata = {},
): Promise<void> {
  const item: Record<string, unknown> = {
    domain: domain.toLowerCase(),
    verifiedByDid: did,
    status: 'approved',
    isPublic: isPublic ? "true" : "false",
    verifiedAt: new Date().toISOString(),
    method: method,
    appInfoSources: metadata.appInfoSources ?? ['manual'],
  };

  // Omit null/undefined optional attributes so DynamoDB PutItem deletes cleared fields.
  if (metadata.privacyPolicyUrl != null) item.privacyPolicyUrl = metadata.privacyPolicyUrl;
  if (metadata.termsOfServiceUrl != null) item.termsOfServiceUrl = metadata.termsOfServiceUrl;
  if (metadata.oauthClientId != null) item.oauthClientId = metadata.oauthClientId;
  if (metadata.appName != null) item.appName = metadata.appName;
  if (metadata.appUrl != null) item.appUrl = metadata.appUrl;
  if (metadata.description != null) item.description = metadata.description;
  if (metadata.category != null) item.category = metadata.category;
  if (metadata.categorySlugs != null) item.categorySlugs = metadata.categorySlugs;
  if (metadata.boardingUrl != null) item.boardingUrl = metadata.boardingUrl;
  if (metadata.metadataSyncedAt != null) item.metadataSyncedAt = metadata.metadataSyncedAt;

  await db.send(new PutCommand({
    TableName: VERIFIED_DOMAINS_TABLE_NAME,
    Item: item,
  }));
}

const METADATA_FIELDS = [
  "appInfoSources",
  "externalAppInfoCheckedAt",
  "externalAppInfoSourcesKey",
  "externalAppInfoCategoriesCheckedAt",
  "externalAppInfoCategorySlugs",
  "externalAppInfoName",
  "externalAppInfoUrl",
  "atstorePrivacyPolicyUrl",
  "atstoreTermsOfServiceUrl",
  "externalAppInfoDescription",
  "externalAppInfoFullDescription",
  "externalAppInfoIconUrl",
  "externalAppInfoHeroImageUrl",
  "externalAppInfoScreenshotUrls",
  "externalAppInfoLocalized",
  "externalAppInfoFieldSources",
  "atstorePublishedByDeveloper",
  "tokimekiVerifiedByDeveloper",
  "externalVerificationsCheckedAt",
  "atstoreOAuthClientId",
  "atstoreOAuthSyncedAt",
  "oauthMetadataRetryAt",
  "atstoreOAuthRetryAt",
  "privacyPolicyUrl",
  "termsOfServiceUrl",
  "oauthClientId",
  "appName",
  "appUrl",
  "description",
  "category",
  "categorySlugs",
  "boardingUrl",
  "metadataSyncedAt",
] as const satisfies readonly (keyof VerifiedDomainMetadata)[];

/**
 * Partially updates a verified domain using DynamoDB UpdateItem (SET / REMOVE)
 * with optimistic locking on verifiedAt to prevent concurrent overwrites.
 */
export async function updateVerifiedDomainInDb(
  domain: string,
  did: string,
  isPublic: boolean | undefined,
  metadata: VerifiedDomainMetadata,
  expectedVerifiedAt: string,
): Promise<VerifiedDomain> {
  const nextVerifiedAt = computeNextVerifiedAt(expectedVerifiedAt);

  const expressionAttributeNames: Record<string, string> = {
    "#domain": "domain",
    "#verifiedByDid": "verifiedByDid",
    "#verifiedAt": "verifiedAt",
  };
  const expressionAttributeValues: Record<string, unknown> = {
    ":expectedDid": did,
    ":expectedVerifiedAt": expectedVerifiedAt,
    ":nextVerifiedAt": nextVerifiedAt,
  };

  const setClauses: string[] = [
    "#verifiedAt = :nextVerifiedAt",
  ];
  const removeClauses: string[] = [];
  if (isPublic !== undefined) {
    expressionAttributeNames["#isPublic"] = "isPublic";
    expressionAttributeValues[":isPublic"] = isPublic ? "true" : "false";
    setClauses.push("#isPublic = :isPublic");
  }

  for (const field of METADATA_FIELDS) {
    const value = metadata[field];
    if (value === undefined) continue;
    const nameKey = `#f_${field}`;
    expressionAttributeNames[nameKey] = field;
    if (value === null) {
      removeClauses.push(nameKey);
    } else {
      const valueKey = `:v_${field}`;
      expressionAttributeValues[valueKey] = value;
      setClauses.push(`${nameKey} = ${valueKey}`);
    }
  }

  const updateParts: string[] = [`SET ${setClauses.join(", ")}`];
  if (removeClauses.length > 0) {
    updateParts.push(`REMOVE ${removeClauses.join(", ")}`);
  }

  try {
    const result = await db.send(new UpdateCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      Key: { domain: domain.toLowerCase() },
      UpdateExpression: updateParts.join(" "),
      ConditionExpression:
        "attribute_exists(#domain) AND #verifiedByDid = :expectedDid AND #verifiedAt = :expectedVerifiedAt",
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
      ReturnValues: 'ALL_NEW',
    })) as { Attributes?: VerifiedDomain };
    if (!result.Attributes) throw new Error('Updated domain was not returned');
    return result.Attributes;
  } catch (error: unknown) {
    const name =
      typeof error === "object" && error !== null && "name" in error
        ? String((error as { name?: unknown }).name)
        : "";
    if (name === "ConditionalCheckFailedException") {
      throw new DomainUpdateConflictError();
    }
    throw error;
  }
}

/**
 * Removes a domain verification from DynamoDB
 */
export async function deleteVerifiedDomainFromDb(domain: string): Promise<void> {
  try {
    await db.send(new DeleteCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      Key: { domain: domain.toLowerCase() }
    }));
  } catch (error) {
    console.error("Error deleting domain verification from DB:", error);
  }
}

/**
 * Checks if a domain is verified by the list of handles the user owns.
 */
export function verifyDomain(domain: string, handles: string[]): { verified: boolean; reason?: 'banned' | 'unverified' | 'infrastructure' | 'localhost' | 'match' } {
  const lowerDomain = domain.toLowerCase();

  // 1. Check Blacklist
  if (BANNED_DOMAINS.includes(lowerDomain)) {
    return { verified: false, reason: 'banned' };
  }

  // 2. Allow localhost
  if (lowerDomain === 'localhost' || lowerDomain === '127.0.0.1' || lowerDomain.endsWith('.localhost')) {
    return { verified: true, reason: 'localhost' };
  }

  // 3. Match against current handles (immediate verification)
  for (const handle of handles.map(h => h.toLowerCase())) {
    // Skip infrastructure domains
    if (INFRASTRUCTURE_DOMAINS.some(infra => handle === infra || handle.endsWith('.' + infra))) {
      continue;
    }

    // Verify: exact match, or one is a subdomain of another
    // Handle "skyblur.uk" verifies "skyblur.uk" and "*.skyblur.uk"
    if (lowerDomain === handle || lowerDomain.endsWith('.' + handle)) {
      return { verified: true, reason: 'match' };
    }
  }

  return { verified: false, reason: 'unverified' };
}
