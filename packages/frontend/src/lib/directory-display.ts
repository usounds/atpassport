import type { LocalizedAppMetadata, VerifiedDomain } from './security';
import { resolveDomainDisplay } from './domain-display';

const KANA_PATTERN = /[\u3040-\u30FF]/;

function findLocalizedEntry(
  localizedMap: Record<string, LocalizedAppMetadata> | null | undefined,
  targetLocale: string,
): LocalizedAppMetadata | undefined {
  if (!localizedMap) return undefined;
  const lower = targetLocale.toLowerCase();
  if (localizedMap[lower]) return localizedMap[lower];
  const base = lower.split('-')[0];
  if (localizedMap[base]) return localizedMap[base];
  const prefixKey = Object.keys(localizedMap).find((key) => key.toLowerCase().startsWith(`${base}-`));
  return prefixKey ? localizedMap[prefixKey] : undefined;
}

export function resolveLocalizedCardText(domain: VerifiedDomain, locale: string): { title: string; description: string | null; fullDescription: string | null } {
  const display = resolveDomainDisplay(domain, { includeDeveloperApprovedAtStore: true });
  if (!display.usesExternal) {
    return {
      title: display.appName || domain.domain,
      description: domain.description || null,
      fullDescription: domain.description || null,
    };
  }
  const baseLocale = locale.toLowerCase().split('-')[0];
  let localized = findLocalizedEntry(domain.externalAppInfoLocalized, locale);
  if (!localized && baseLocale !== 'ja') {
    const defaultText = domain.externalAppInfoFullDescription ?? domain.externalAppInfoDescription ?? domain.description ?? '';
    if (KANA_PATTERN.test(defaultText)) {
      localized = findLocalizedEntry(domain.externalAppInfoLocalized, 'en');
    }
  }
  const title = localized?.name || display.appName || domain.domain;
  const description = localized?.description || domain.externalAppInfoDescription ||
    localized?.fullDescription || domain.externalAppInfoFullDescription || domain.description || null;
  const fullDescription = localized?.fullDescription || domain.externalAppInfoFullDescription || description;
  return { title, description, fullDescription };
}

