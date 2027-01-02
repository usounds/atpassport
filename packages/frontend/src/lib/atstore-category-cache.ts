import { getDirectoryExternalAppInfoSources } from './app-info-source';
import { after } from 'next/server';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import {
  lookupExternalDeveloperVerifications,
  mergeAppInfoResults,
  type AtStoreLookupResult,
} from './atstore';
import { lookupTokimekiAtmosphereByDomain } from './tokimeki-atmosphere';
import type { VerifiedDomain } from './security';
import { db, VERIFIED_DOMAINS_TABLE_NAME } from './db';

const CACHE_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_REFRESH_PER_REQUEST = 3;
const pending = new Set<string>();

function needsRichBackfill(domain: VerifiedDomain): boolean {
  return (
    domain.externalAppInfoIconUrl === undefined ||
    domain.externalAppInfoFullDescription === undefined ||
    domain.externalAppInfoLocalized === undefined ||
    domain.externalAppInfoFieldSources === undefined ||
    domain.externalAppInfoAppTags === undefined
  );
}

function needsAppInfoRefresh(domain: VerifiedDomain, now: number): boolean {
  const sources = getDirectoryExternalAppInfoSources(domain);
  return (
    sources.length > 0 &&
    (domain.externalAppInfoSourcesKey !== sources.join(',') ||
      now - (domain.externalAppInfoCategoriesCheckedAt ?? 0) >= CACHE_AGE_MS ||
      needsRichBackfill(domain) ||
      (sources.includes('atstore') && (domain.externalAppInfoHeroImageUrl === undefined || domain.externalAppInfoScreenshotUrls === undefined)))
  );
}

function needsVerificationRefresh(domain: VerifiedDomain, now: number): boolean {
  return (
    now - (domain.externalVerificationsCheckedAt ?? 0) >= CACHE_AGE_MS ||
    domain.atstorePublishedByDeveloper === undefined ||
    domain.tokimekiVerifiedByDeveloper === undefined
  );
}

export async function cacheAtStoreCategories(
  domain: VerifiedDomain,
  result: AtStoreLookupResult | null,
  verifications?: { atstore?: boolean; tokimeki?: boolean },
): Promise<void> {
  const sources = getDirectoryExternalAppInfoSources(domain);
  const shouldWriteAppInfo = sources.length > 0 && result !== null && !result.unavailable;
  if (!shouldWriteAppInfo && !verifications) return;

  const now = Date.now();
  const names: Record<string, string> = {
    '#domain': 'domain', '#owner': 'verifiedByDid', '#verifiedAt': 'verifiedAt',
  };
  const values: Record<string, unknown> = {
    ':expectedDid': domain.verifiedByDid, ':expectedVerifiedAt': domain.verifiedAt,
  };
  const set: string[] = [];

  if (shouldWriteAppInfo) {
    names['#checkedAt'] = 'externalAppInfoCategoriesCheckedAt';
    values[':checkedAt'] = now;
    set.push('#checkedAt = :checkedAt');

    names['#sourcesKey'] = 'externalAppInfoSourcesKey';
    values[':sourcesKey'] = sources.join(',');
    set.push('#sourcesKey = :sourcesKey');

    if (result && result.found && result.data) {
      if (domain.appInfoSources == null) {
        names['#appInfoSources'] = 'appInfoSources';
        values[':appInfoSources'] = sources;
        set.push('#appInfoSources = :appInfoSources');
      }
      names['#slugs'] = 'externalAppInfoCategorySlugs';
      values[':slugs'] = result.data.categorySlugs;
      set.push('#slugs = :slugs');

      names['#appTags'] = 'externalAppInfoAppTags';
      values[':appTags'] = result.data.appTags;
      set.push('#appTags = :appTags');

      names['#iconUrl'] = 'externalAppInfoIconUrl';
      values[':iconUrl'] = result.data.iconUrl ?? null;
      set.push('#iconUrl = :iconUrl');

      if (result.data.heroImageUrl !== undefined) {
        names['#heroImageUrl'] = 'externalAppInfoHeroImageUrl';
        values[':heroImageUrl'] = result.data.heroImageUrl;
        set.push('#heroImageUrl = :heroImageUrl');
      }

      if (result.data.screenshotUrls !== undefined) {
        names['#screenshots'] = 'externalAppInfoScreenshotUrls';
        values[':screenshots'] = result.data.screenshotUrls;
        set.push('#screenshots = :screenshots');
      }

      names['#fullDesc'] = 'externalAppInfoFullDescription';
      values[':fullDesc'] = result.data.fullDescription ?? null;
      set.push('#fullDesc = :fullDesc');

      names['#localized'] = 'externalAppInfoLocalized';
      values[':localized'] = result.data.localized ?? null;
      set.push('#localized = :localized');

      names['#fieldSources'] = 'externalAppInfoFieldSources';
      values[':fieldSources'] = result.data.fieldSources ?? null;
      set.push('#fieldSources = :fieldSources');

      if (result.data.name) {
        names['#externalAppInfoName'] = 'externalAppInfoName';
        values[':externalAppInfoName'] = result.data.name;
        set.push('#externalAppInfoName = :externalAppInfoName');
      }

      if (result.data.externalUrl) {
        names['#externalAppInfoUrl'] = 'externalAppInfoUrl';
        values[':externalAppInfoUrl'] = result.data.externalUrl;
        set.push('#externalAppInfoUrl = :externalAppInfoUrl');
      }

      if (result.data.description) {
        names['#externalAppInfoDesc'] = 'externalAppInfoDescription';
        values[':externalAppInfoDesc'] = result.data.description;
        set.push('#externalAppInfoDesc = :externalAppInfoDesc');
      }
    } else if (result && !result.unavailable) {
      if (domain.externalAppInfoIconUrl === undefined) {
        names['#iconUrl'] = 'externalAppInfoIconUrl';
        values[':iconUrl'] = null;
        set.push('#iconUrl = :iconUrl');
      }
      if (domain.externalAppInfoHeroImageUrl === undefined) {
        names['#heroImageUrl'] = 'externalAppInfoHeroImageUrl';
        values[':heroImageUrl'] = null;
        set.push('#heroImageUrl = :heroImageUrl');
      }
      if (domain.externalAppInfoScreenshotUrls === undefined) {
        names['#screenshots'] = 'externalAppInfoScreenshotUrls';
        values[':screenshots'] = [];
        set.push('#screenshots = :screenshots');
      }
      if (domain.externalAppInfoFullDescription === undefined) {
        names['#fullDesc'] = 'externalAppInfoFullDescription';
        values[':fullDesc'] = null;
        set.push('#fullDesc = :fullDesc');
      }
      if (domain.externalAppInfoLocalized === undefined) {
        names['#localized'] = 'externalAppInfoLocalized';
        values[':localized'] = null;
        set.push('#localized = :localized');
      }
      if (domain.externalAppInfoFieldSources === undefined) {
        names['#fieldSources'] = 'externalAppInfoFieldSources';
        values[':fieldSources'] = null;
        set.push('#fieldSources = :fieldSources');
      }
      if (domain.externalAppInfoAppTags === undefined) {
        names['#appTags'] = 'externalAppInfoAppTags';
        values[':appTags'] = [];
        set.push('#appTags = :appTags');
      }
    }
  }

  if (verifications) {
    names['#verCheckedAt'] = 'externalVerificationsCheckedAt';
    values[':verCheckedAt'] = now;
    set.push('#verCheckedAt = :verCheckedAt');

    if (verifications.atstore !== undefined) {
      names['#publishedByDev'] = 'atstorePublishedByDeveloper';
      values[':publishedByDev'] = verifications.atstore;
      set.push('#publishedByDev = :publishedByDev');
    }
    if (verifications.tokimeki !== undefined) {
      names['#tokimekiVerified'] = 'tokimekiVerifiedByDeveloper';
      values[':tokimekiVerified'] = verifications.tokimeki;
      set.push('#tokimekiVerified = :tokimekiVerified');
    }
  }

  if (!set.length) return;

  await db.send(new UpdateCommand({
    TableName: VERIFIED_DOMAINS_TABLE_NAME,
    Key: { domain: domain.domain },
    UpdateExpression: `SET ${set.join(', ')}`,
    ConditionExpression: 'attribute_exists(#domain) AND #owner = :expectedDid AND #verifiedAt = :expectedVerifiedAt',
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
  }));
}

export function scheduleAtStoreCategoryRefresh(domains: VerifiedDomain[]): void {
  const now = Date.now();
  const stale = domains
    .filter(
      (domain) =>
        (needsAppInfoRefresh(domain, now) || needsVerificationRefresh(domain, now)) &&
        !pending.has(domain.domain),
    )
    .sort((a, b) => (a.externalVerificationsCheckedAt ?? a.externalAppInfoCategoriesCheckedAt ?? 0) - (b.externalVerificationsCheckedAt ?? b.externalAppInfoCategoriesCheckedAt ?? 0))
    .slice(0, MAX_REFRESH_PER_REQUEST);
  if (!stale.length) return;

  after(async () => {
    await Promise.all(stale.map(async (domain) => {
      if (pending.has(domain.domain)) return;
      pending.add(domain.domain);
      try {
        const method = domain.method ?? 'oauth';
        const initialSources = getDirectoryExternalAppInfoSources(domain);
        const [verifications, initialTokimekiResult] = await Promise.all([
          lookupExternalDeveloperVerifications(domain.domain, method),
          needsAppInfoRefresh(domain, Date.now()) && initialSources.includes('tokimeki')
            ? lookupTokimekiAtmosphereByDomain(domain.domain, method)
            : Promise.resolve(null),
        ]);
        const effectiveDomain = {
          ...domain,
          atstorePublishedByDeveloper: verifications.atstore ?? domain.atstorePublishedByDeveloper,
          tokimekiVerifiedByDeveloper: verifications.tokimeki ?? domain.tokimekiVerifiedByDeveloper,
        };
        const sources = getDirectoryExternalAppInfoSources(effectiveDomain);
        const refreshApp = needsAppInfoRefresh(effectiveDomain, Date.now());
        const tokimekiResult = refreshApp && sources.includes('tokimeki')
          ? initialTokimekiResult ?? await lookupTokimekiAtmosphereByDomain(domain.domain, method)
          : null;
        const appResult = refreshApp
          ? mergeAppInfoResults(
              sources.includes('atstore') ? verifications.atStoreResult : null,
              sources.includes('tokimeki') ? tokimekiResult : null,
            )
          : null;
        await cacheAtStoreCategories(effectiveDomain, appResult, {
          atstore: verifications.atstore,
          tokimeki: verifications.tokimeki,
        });
      } catch {
        // Preserve the existing cache on network or concurrent update failures.
      } finally {
        pending.delete(domain.domain);
      }
    }));
  });
}
