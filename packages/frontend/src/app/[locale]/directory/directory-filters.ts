import {
  getAppTags,
  getCategorySlugs,
  isAtStoreCategorySlug,
  matchesCategoryPath,
  normalizeAppTags,
} from '@/lib/atstore-category-types';

export type CategoryRootKey = 'category_root_apps' | 'category_root_protocol';
export type CategoryTranslator = (key: CategoryRootKey) => string;

const defaultTranslator: CategoryTranslator = (key) =>
  key === 'category_root_apps' ? 'Apps' : 'Protocol';

const SEGMENT_ACRONYMS: Record<string, string> = {
  pds: 'PDS',
  rss: 'RSS',
  api: 'API',
  oauth: 'OAuth',
  atproto: 'ATProto',
  cli: 'CLI',
  sdk: 'SDK',
};

export interface CategoryFilterDomain {
  domain?: string;
  appInfoSources?: readonly string[] | null;
  atstorePublishedByDeveloper?: boolean | null;
  tokimekiVerifiedByDeveloper?: boolean | null;
  categorySlugs?: string[] | null;
  externalAppInfoCategorySlugs?: string[] | null;
}

export interface TagFilterDomain {
  domain?: string;
  externalAppInfoAppTags?: string[] | null;
}

export interface CategoryTreeNode {
  slug: string;
  segment: string;
  label: string;
  depth: number;
  count: number;
  children: CategoryTreeNode[];
}

export interface TagOption {
  tag: string;
  count: number;
}

interface TempCategoryNode {
  slug: string;
  segment: string;
  label: string;
  parentSlug: string | null;
  childSlugs: Set<string>;
  domainIndexes: Set<number>;
}

export function formatCategorySegment(segment: string): string {
  return segment
    .split('-')
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      return SEGMENT_ACRONYMS[lower] ?? `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
    })
    .join(' ');
}

function rootLabel(segment: string, t: CategoryTranslator): string {
  if (segment === 'apps') return t('category_root_apps');
  if (segment === 'protocol') return t('category_root_protocol');
  return formatCategorySegment(segment);
}

export function formatCategoryTrail(slug: string, t: CategoryTranslator = defaultTranslator): string {
  if (!isAtStoreCategorySlug(slug)) return slug;
  const parts = slug.split('/');
  if (parts[0] === 'apps') {
    if (parts.length === 1) return t('category_root_apps');
    return parts.slice(1).map(formatCategorySegment).join(' / ');
  }
  if (parts[0] === 'protocol') {
    if (parts.length === 1) return t('category_root_protocol');
    return [t('category_root_protocol'), ...parts.slice(1).map(formatCategorySegment)].join(' / ');
  }
  return parts.map(formatCategorySegment).join(' / ');
}

function compareLabels(a: string, b: string): number {
  return a.localeCompare(b);
}

function compareRootNodes(a: TempCategoryNode, b: TempCategoryNode): number {
  const rootOrder = (slug: string) => (slug === 'apps' ? 0 : slug === 'protocol' ? 1 : 2);
  const orderDiff = rootOrder(a.slug) - rootOrder(b.slug);
  if (orderDiff !== 0) return orderDiff;
  return compareLabels(a.label, b.label);
}

function compareChildNodes(a: TempCategoryNode, b: TempCategoryNode): number {
  const countDiff = b.domainIndexes.size - a.domainIndexes.size;
  if (countDiff !== 0) return countDiff;
  return compareLabels(a.label, b.label);
}

function toCategoryTreeNodes(
  parentSlug: string | null,
  entries: Map<string, TempCategoryNode>,
  depth: number,
): CategoryTreeNode[] {
  const nodes = [...entries.values()]
    .filter((entry) => entry.parentSlug === parentSlug)
    .sort(parentSlug === null ? compareRootNodes : compareChildNodes);

  return nodes.map((entry) => ({
    slug: entry.slug,
    segment: entry.segment,
    label: entry.label,
    depth,
    count: entry.domainIndexes.size,
    children: toCategoryTreeNodes(entry.slug, entries, depth + 1),
  }));
}

export function buildCategoryTree(
  domains: readonly CategoryFilterDomain[],
  t: CategoryTranslator = defaultTranslator,
): CategoryTreeNode[] {
  const entries = new Map<string, TempCategoryNode>();

  domains.forEach((domain, domainIndex) => {
    for (const slug of getCategorySlugs(domain)) {
      const parts = slug.split('/');
      for (let index = 0; index < parts.length; index += 1) {
        const prefixParts = parts.slice(0, index + 1);
        const prefix = prefixParts.join('/');
        const parentSlug = index === 0 ? null : prefixParts.slice(0, -1).join('/');
        let entry = entries.get(prefix);
        if (!entry) {
          const segment = prefixParts[index];
          entry = {
            slug: prefix,
            segment,
            label: index === 0 ? rootLabel(segment, t) : formatCategorySegment(segment),
            parentSlug,
            childSlugs: new Set(),
            domainIndexes: new Set(),
          };
          entries.set(prefix, entry);
          if (parentSlug) entries.get(parentSlug)?.childSlugs.add(prefix);
        }
        entry.domainIndexes.add(domainIndex);
        if (parentSlug) entries.get(parentSlug)?.childSlugs.add(prefix);
      }
    }
  });

  return toCategoryTreeNodes(null, entries, 0);
}

export function flattenCategoryTree(tree: readonly CategoryTreeNode[]): CategoryTreeNode[] {
  const result: CategoryTreeNode[] = [];
  const visit = (node: CategoryTreeNode) => {
    result.push(node);
    node.children.forEach(visit);
  };
  tree.forEach(visit);
  return result;
}

export function countCategoryTreeNodes(tree: readonly CategoryTreeNode[]): number {
  return flattenCategoryTree(tree).length;
}

export function buildTagOptions(domains: readonly TagFilterDomain[]): TagOption[] {
  const counts = new Map<string, number>();
  for (const domain of domains) {
    for (const tag of new Set(getAppTags(domain))) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function normalizeSelectedCategories(values: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(values)) return [];
  const valid = [...new Set(values.filter((value) => isAtStoreCategorySlug(value)))];
  return valid
    .filter((value) => !valid.some((other) => other !== value && value.startsWith(`${other}/`)))
    .sort((a, b) => a.localeCompare(b));
}

export function normalizeSelectedTags(values: readonly string[] | null | undefined): string[] {
  return normalizeAppTags(values).sort((a, b) => a.localeCompare(b));
}

export function matchesCategory(selectedPath: string, slug: string): boolean {
  return matchesCategoryPath(slug, selectedPath);
}

export function matchesTag(selectedTag: string, tag: string): boolean {
  return selectedTag === tag;
}

export function matchesCategorySearch(
  node: CategoryTreeNode,
  query: string,
  t: CategoryTranslator = defaultTranslator,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  const root = node.slug.split('/')[0];
  const haystack = [
    node.segment,
    node.label,
    node.slug,
    formatCategoryTrail(node.slug, t),
    ...node.slug.split('/').map(formatCategorySegment),
    root === 'apps' ? t('category_root_apps') : '',
    root === 'protocol' ? t('category_root_protocol') : '',
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(normalized);
}

export function matchesTagSearch(tag: string, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  return tag.toLowerCase().includes(normalized);
}
