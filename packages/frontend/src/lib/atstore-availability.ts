import { lookupAppInfoBySource } from './atstore';
import type { ExternalAppInfoSource } from './app-info-source';

// Reuse a successful source check on submission. Cold instances verify again.
const confirmed = new Map<string, number>();

export async function checkAppInfoSource(
  source: ExternalAppInfoSource,
  domain: string,
  method: 'oauth' | 'file',
) {
  const key = source + ':' + method + ':' + domain;
  if ((confirmed.get(key) ?? 0) > Date.now()) return null;
  try {
    const result = await lookupAppInfoBySource(source, domain, method, false);
    if (result.unavailable) return 'app_info_lookup_failed';
    if (!result.found || !result.data) return 'app_info_not_found';
    if (confirmed.size >= 256) confirmed.delete(confirmed.keys().next().value!);
    confirmed.set(key, Date.now() + 60_000);
    return null;
  } catch {
    return 'app_info_lookup_failed';
  }
}
