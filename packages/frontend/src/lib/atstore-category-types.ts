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

export function getCategorySlugs(domain: { categorySlugs?: string[] | null; atstoreCategorySlugs?: string[] | null; category?: string | null }): string[] {
  const imported = normalizeCategorySlugs(domain.atstoreCategorySlugs);
  if (imported.length) return imported;
  if (Array.isArray(domain.categorySlugs)) return normalizeCategorySlugs(domain.categorySlugs);
  return normalizeCategorySlugs([domain.category]);
}
