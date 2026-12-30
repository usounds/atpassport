import { getDirectoryExternalAppInfoSources } from './app-info-source';

export function isAtStoreCategorySlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 200 && /^[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*$/.test(value);
}

export function normalizeCategorySlugs(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isAtStoreCategorySlug))] : [];
}

export function categoryPathLabel(slug: unknown): string {
  if (!isAtStoreCategorySlug(slug)) return '';
  return slug.split('/').map((part) => part.split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')).join(' / ');
}

export function getCategorySlugs(domain: {
  appInfoSources?: readonly string[] | null;
  atstorePublishedByDeveloper?: boolean | null;
  tokimekiVerifiedByDeveloper?: boolean | null;
  categorySlugs?: string[] | null;
  externalAppInfoCategorySlugs?: string[] | null;
  category?: string | null;
}): string[] {
  const explicitlyManual =
    domain.appInfoSources !== undefined && getDirectoryExternalAppInfoSources(domain).length === 0;
  if (!explicitlyManual) {
    const imported = normalizeCategorySlugs(domain.externalAppInfoCategorySlugs);
    if (imported.length) return imported;
  }
  if (Array.isArray(domain.categorySlugs)) return normalizeCategorySlugs(domain.categorySlugs);
  return normalizeCategorySlugs([domain.category]);
}

export function categoryTagLabel(tag: string): string {
  return tag
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function getCategoryTags(domain: {
  appInfoSources?: readonly string[] | null;
  atstorePublishedByDeveloper?: boolean | null;
  tokimekiVerifiedByDeveloper?: boolean | null;
  categorySlugs?: string[] | null;
  externalAppInfoCategorySlugs?: string[] | null;
  category?: string | null;
}): string[] {
  const tags: string[] = [];
  for (const slug of getCategorySlugs(domain)) {
    const parts = slug.split('/');
    const meaningful = parts.length > 1 && parts[0] === 'apps' ? parts.slice(1) : parts;
    for (const part of meaningful) {
      if (part && !tags.includes(part)) {
        tags.push(part);
      }
    }
  }
  return tags;
}
