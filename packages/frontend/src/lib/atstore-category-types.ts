import { getDirectoryExternalAppInfoSources } from './app-info-source';

const MAX_APP_TAG_LENGTH = 50;
const MAX_APP_TAGS = 30;

export function isAtStoreCategorySlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 200 && /^[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*$/.test(value);
}

export function normalizeCategorySlugs(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isAtStoreCategorySlug))] : [];
}

export function normalizeAppTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const tags: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().toLowerCase();
    if (!tag || tag.length > MAX_APP_TAG_LENGTH || tags.includes(tag)) continue;
    tags.push(tag);
    if (tags.length >= MAX_APP_TAGS) break;
  }
  return tags;
}

export function categoryPathLabel(slug: unknown): string {
  if (!isAtStoreCategorySlug(slug)) return '';
  return slug.split('/').map((part) => part.split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')).join(' / ');
}

interface CategorySlugSource {
  appInfoSources?: readonly string[] | null;
  atstorePublishedByDeveloper?: boolean | null;
  tokimekiVerifiedByDeveloper?: boolean | null;
  categorySlugs?: string[] | null;
  externalAppInfoCategorySlugs?: string[] | null;
}

export function getCategorySlugs(domain: CategorySlugSource): string[] {
  const explicitlyManual =
    domain.appInfoSources !== undefined && getDirectoryExternalAppInfoSources(domain).length === 0;
  if (!explicitlyManual) {
    const imported = normalizeCategorySlugs(domain.externalAppInfoCategorySlugs);
    if (imported.length) return imported;
  }
  return normalizeCategorySlugs(domain.categorySlugs);
}

export function getAppTags(domain: { externalAppInfoAppTags?: string[] | null }): string[] {
  return normalizeAppTags(domain.externalAppInfoAppTags);
}

export function matchesCategoryPath(slug: string, selectedPath: string): boolean {
  if (!isAtStoreCategorySlug(slug) || !isAtStoreCategorySlug(selectedPath)) return false;
  return slug === selectedPath || slug.startsWith(`${selectedPath}/`);
}

export function domainMatchesCategoryFilters(
  domain: CategorySlugSource,
  selectedPaths: readonly string[] | null | undefined,
): boolean {
  const normalized = Array.isArray(selectedPaths) ? selectedPaths.filter(isAtStoreCategorySlug) : [];
  if (normalized.length === 0) return true;
  const slugs = getCategorySlugs(domain);
  return normalized.some((selectedPath) => slugs.some((slug) => matchesCategoryPath(slug, selectedPath)));
}

export function domainMatchesAppTags(
  domain: { externalAppInfoAppTags?: string[] | null },
  selectedTags: readonly string[] | null | undefined,
): boolean {
  const normalized = normalizeAppTags(selectedTags);
  if (normalized.length === 0) return true;
  const tags = getAppTags(domain);
  return normalized.some((tag) => tags.includes(tag));
}
