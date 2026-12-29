import { isAtStoreLinked } from './atstore-link';
import { after } from 'next/server';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { lookupAtStoreByDomain, type AtStoreLookupResult } from './atstore';
import type { VerifiedDomain } from './security';
import { db, VERIFIED_DOMAINS_TABLE_NAME } from './db';

const CACHE_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_REFRESH_PER_REQUEST = 3;
const pending = new Set<string>();

export async function cacheAtStoreCategories(domain: VerifiedDomain, result: AtStoreLookupResult): Promise<void> {
  if (!isAtStoreLinked(domain)) return;
  const names: Record<string, string> = {
    '#domain': 'domain', '#owner': 'verifiedByDid', '#verifiedAt': 'verifiedAt', '#checkedAt': 'atstoreCategoriesCheckedAt',
  };
  const values: Record<string, unknown> = {
    ':expectedDid': domain.verifiedByDid, ':expectedVerifiedAt': domain.verifiedAt, ':checkedAt': Date.now(),
  };
  const set = ['#checkedAt = :checkedAt'];
  if (result.found && result.data) {
    names['#slugs'] = 'atstoreCategorySlugs';
    values[':slugs'] = result.data.categorySlugs;
    set.push('#slugs = :slugs');
  }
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
  const stale = domains.filter((domain) => isAtStoreLinked(domain) && Date.now() - (domain.atstoreCategoriesCheckedAt ?? 0) >= CACHE_AGE_MS && !pending.has(domain.domain))
    .sort((a, b) => (a.atstoreCategoriesCheckedAt ?? 0) - (b.atstoreCategoriesCheckedAt ?? 0))
    .slice(0, MAX_REFRESH_PER_REQUEST);
  if (!stale.length) return;

  after(async () => {
    await Promise.all(stale.map(async (domain) => {
      if (pending.has(domain.domain)) return;
      pending.add(domain.domain);
      try {
        const result = await lookupAtStoreByDomain(domain.domain, domain.method ?? 'oauth', false);
        await cacheAtStoreCategories(domain, result);
      } catch {
        // Preserve the existing category cache on network or concurrent update failures.
      } finally {
        pending.delete(domain.domain);
      }
    }));
  });
}
