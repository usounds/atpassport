import { getDirectoryExternalAppInfoSources, type ExternalAppInfoSource } from './app-info-source';
import type { LocalizedAppMetadata, VerifiedDomain } from './security';
import { resolveDomainDisplay } from './domain-display';

export type AppInfoFieldSource = ExternalAppInfoSource | 'manual';

export interface LocalizedCardFieldSources {
  name: AppInfoFieldSource;
  icon: AppInfoFieldSource | null;
  shortDescription: AppInfoFieldSource | null;
  longDescription: AppInfoFieldSource | null;
}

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

function resolveDefaultExternalSource(
  domain: VerifiedDomain,
  field: 'name' | 'iconUrl' | 'description' | 'fullDescription',
): ExternalAppInfoSource | undefined {
  const recorded = domain.externalAppInfoFieldSources?.[field];
  if (recorded) return recorded;
  const externalSources = getDirectoryExternalAppInfoSources(domain);
  if (externalSources.includes('tokimeki')) return 'tokimeki';
  if (externalSources.includes('atstore')) return 'atstore';
  return undefined;
}

export function resolveLocalizedCardText(domain: VerifiedDomain, locale: string): {
  title: string;
  description: string | null;
  fullDescription: string | null;
  sources: LocalizedCardFieldSources;
} {
  const display = resolveDomainDisplay(domain, { includeDeveloperApprovedAtStore: true });
  if (!display.usesExternal) {
    return {
      title: display.appName || domain.domain,
      description: domain.description || null,
      fullDescription: domain.description || null,
      sources: {
        name: 'manual',
        icon: null,
        shortDescription: domain.description ? 'manual' : null,
        longDescription: domain.description ? 'manual' : null,
      },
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
  const localizedSource: ExternalAppInfoSource | undefined = localized?.source;
  const defaultExternal = resolveDefaultExternalSource(domain, 'name') ?? 'atstore';

  let title = domain.domain;
  let nameSource: AppInfoFieldSource = 'manual';
  if (localized?.name) {
    title = localized.name;
    nameSource = localizedSource ?? defaultExternal;
  } else if (display.appName) {
    title = display.appName;
    if (domain.oauthClientId && domain.appName) {
      nameSource = 'manual';
    } else if (domain.externalAppInfoName) {
      nameSource = resolveDefaultExternalSource(domain, 'name') ?? defaultExternal;
    } else {
      nameSource = 'manual';
    }
  }

  let description: string | null = null;
  let shortDescriptionSource: AppInfoFieldSource | null = null;
  if (localized?.description) {
    description = localized.description;
    shortDescriptionSource = localizedSource ?? resolveDefaultExternalSource(domain, 'description') ?? defaultExternal;
  } else if (domain.externalAppInfoDescription) {
    description = domain.externalAppInfoDescription;
    shortDescriptionSource = resolveDefaultExternalSource(domain, 'description') ?? defaultExternal;
  } else if (localized?.fullDescription) {
    description = localized.fullDescription;
    shortDescriptionSource = localizedSource ?? resolveDefaultExternalSource(domain, 'fullDescription') ?? defaultExternal;
  } else if (domain.externalAppInfoFullDescription) {
    description = domain.externalAppInfoFullDescription;
    shortDescriptionSource = resolveDefaultExternalSource(domain, 'fullDescription') ?? defaultExternal;
  } else if (domain.description) {
    description = domain.description;
    shortDescriptionSource = 'manual';
  }

  let fullDescription: string | null = null;
  let longDescriptionSource: AppInfoFieldSource | null = null;
  if (localized?.fullDescription) {
    fullDescription = localized.fullDescription;
    longDescriptionSource = localizedSource ?? resolveDefaultExternalSource(domain, 'fullDescription') ?? defaultExternal;
  } else if (domain.externalAppInfoFullDescription) {
    fullDescription = domain.externalAppInfoFullDescription;
    longDescriptionSource = resolveDefaultExternalSource(domain, 'fullDescription') ?? defaultExternal;
  } else if (description) {
    fullDescription = description;
    longDescriptionSource = shortDescriptionSource;
  }

  const iconSource: AppInfoFieldSource | null = display.iconUrl
    ? (resolveDefaultExternalSource(domain, 'iconUrl') ?? defaultExternal)
    : null;

  return {
    title,
    description,
    fullDescription,
    sources: {
      name: nameSource,
      icon: iconSource,
      shortDescription: shortDescriptionSource,
      longDescription: longDescriptionSource,
    },
  };
}
