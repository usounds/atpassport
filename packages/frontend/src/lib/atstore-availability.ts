import { lookupAppInfoBySource } from './atstore';
import type { ExternalAppInfoSource } from './app-info-source';

export async function checkAppInfoSource(
  source: ExternalAppInfoSource,
  domain: string,
  method: 'oauth' | 'file' | 'dns',
): Promise<{ error: string | null; hasOAuth: boolean }> {
  try {
    const result = await lookupAppInfoBySource(source, domain, method, source === 'atstore');
    if (result.unavailable) return { error: 'app_info_lookup_failed', hasOAuth: false };
    if (!result.found || !result.data) return { error: 'app_info_not_found', hasOAuth: false };
    return {
      error: null,
      hasOAuth: source === 'atstore' && Boolean(result.data.oauthClientId),
    };
  } catch {
    return { error: 'app_info_lookup_failed', hasOAuth: false };
  }
}
