'use client';

import {
  IconChevronRight,
  IconFolder,
} from '@tabler/icons-react';
import { cn } from 'cn';
import { useTranslations } from 'next-intl';
import {
  useCallback,
  useId,
  useMemo,
  useState,
  type RefObject,
} from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import {
  countCategoryTreeNodes,
  flattenCategoryTree,
  formatCategoryTrail,
  matchesCategorySearch,
  normalizeSelectedCategories,
  type CategoryTreeNode,
  type CategoryTranslator,
} from './directory-filters';
import {
  FILTER_LIST_CLASS,
  FOCUS_RING_POPOVER,
  FilterNoResults,
  FilterPopoverShell,
  clearFilterSelection,
  useFilterPopover,
} from './filter-popover-shared';

interface CategoryFilterPopoverProps {
  tree: CategoryTreeNode[];
  selected: string[];
  onChange: (next: string[]) => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}

const INDETERMINATE_CHECKBOX_CLASS =
  "relative data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground dark:data-[state=indeterminate]:border-primary dark:data-[state=indeterminate]:bg-primary dark:data-[state=indeterminate]:text-primary-foreground [&[data-state=indeterminate]_svg]:hidden data-[state=indeterminate]:before:absolute data-[state=indeterminate]:before:top-1/2 data-[state=indeterminate]:before:left-1/2 data-[state=indeterminate]:before:h-0.5 data-[state=indeterminate]:before:w-2.5 data-[state=indeterminate]:before:-translate-x-1/2 data-[state=indeterminate]:before:-translate-y-1/2 data-[state=indeterminate]:before:rounded-full data-[state=indeterminate]:before:bg-primary-foreground data-[state=indeterminate]:before:content-[''] forced-colors:data-[state=indeterminate]:before:bg-[CanvasText]";

function computeExpanded(
  tree: readonly CategoryTreeNode[],
  selected: readonly string[],
  totalNodes: number,
): Set<string> {
  const result = new Set<string>();
  if (totalNodes <= 8) {
    for (const node of flattenCategoryTree(tree)) {
      if (node.children.length > 0) result.add(node.slug);
    }
    return result;
  }
  for (const slug of selected) {
    const parts = slug.split('/');
    for (let index = 1; index < parts.length; index += 1) {
      result.add(parts.slice(0, index).join('/'));
    }
  }
  return result;
}

export function CategoryFilterPopover({
  tree,
  selected,
  onChange,
  triggerRef: externalTriggerRef,
}: CategoryFilterPopoverProps) {
  const t = useTranslations('Directory');
  const baseId = useId();
  const translateRoot = useCallback<CategoryTranslator>((key) => t(key), [t]);
  const totalNodes = useMemo(() => countCategoryTreeNodes(tree), [tree]);
  const [expanded, setExpanded] = useState<Set<string>>(() => computeExpanded(tree, selected, totalNodes));
  const allNodesBySlug = useMemo(
    () => new Map(flattenCategoryTree(tree).map((node) => [node.slug, node])),
    [tree],
  );

  const flatNodes = useMemo(() => flattenCategoryTree(tree), [tree]);
  const popover = useFilterPopover({
    externalTriggerRef,
    onOpen: () => setExpanded(computeExpanded(tree, selected, totalNodes)),
  });
  const { search } = popover;
  const searchActive = search.trim().length > 0;
  const searchResults = useMemo(
    () => (searchActive ? flatNodes.filter((node) => matchesCategorySearch(node, search, translateRoot)) : []),
    [flatNodes, search, searchActive, translateRoot],
  );

  const toggleExpanded = (slug: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  const toggleSlug = (slug: string) => {
    const current = selected.includes(slug)
      ? selected.filter((item) => item !== slug)
      : [
          ...selected.filter((item) => !(slug.startsWith(`${item}/`) || item.startsWith(`${slug}/`))),
          slug,
        ];
    onChange(normalizeSelectedCategories(current));
  };

  const handleClear = () => clearFilterSelection(selected, onChange, popover.searchInputRef);

  const triggerLabel = selected.length > 0
    ? t('category_filter_label_with_count', { count: selected.length })
    : t('category_filter_label');

  const renderRow = (node: CategoryTreeNode, flat: boolean) => {
    const exact = selected.includes(node.slug);
    const coveredBySlug = selected.find(
      (item) => item !== node.slug && node.slug.startsWith(`${item}/`),
    );
    const indeterminate = !exact && !coveredBySlug
      && selected.some((item) => item !== node.slug && item.startsWith(`${node.slug}/`));
    const disabled = Boolean(coveredBySlug);
    const hasChildren = !flat && node.children.length > 0;
    const isExpanded = expanded.has(node.slug);
    const sanitizedSlug = node.slug.replace(/[^a-z0-9-]+/gi, '-');
    const checkboxId = `${baseId}-checkbox-${sanitizedSlug}`;
    const childrenId = `${baseId}-children-${sanitizedSlug}`;
    const countDescriptionId = `${baseId}-count-${sanitizedSlug}`;
    const coveredDescriptionId = `${baseId}-covered-${sanitizedSlug}`;
    const displayLabel = flat ? formatCategoryTrail(node.slug, translateRoot) : node.label;
    const coveredByNode = coveredBySlug ? allNodesBySlug.get(coveredBySlug) : undefined;
    const coveredByName = coveredByNode?.label
      ?? (coveredBySlug ? formatCategoryTrail(coveredBySlug, translateRoot) : '');
    const coveredTitle = coveredBySlug
      ? t('category_covered_by', { name: coveredByName })
      : undefined;
    const describedBy = coveredTitle
      ? `${countDescriptionId} ${coveredDescriptionId}`
      : countDescriptionId;
    const checked = exact || Boolean(coveredBySlug)
      ? true
      : indeterminate
        ? 'indeterminate' as const
        : false;

    return (
      <li key={node.slug} className="list-none">
        <div
          className="flex min-h-9 items-center gap-1.5 rounded-md pe-1.5 hover:bg-accent [@media(max-width:40em)]:min-h-10"
          style={{ paddingLeft: flat ? 8 : 8 + node.depth * 18 }}
          title={coveredTitle}
        >
          {!flat && (hasChildren ? (
            <button
              type="button"
              className={cn(
                'inline-grid size-6 shrink-0 cursor-pointer place-items-center rounded-md p-0 text-muted-foreground transition-colors duration-150 hover:bg-background hover:text-foreground motion-reduce:transition-none',
                FOCUS_RING_POPOVER,
              )}
              aria-expanded={isExpanded}
              aria-controls={childrenId}
              aria-label={isExpanded
                ? t('tree_collapse', { name: node.label })
                : t('tree_expand', { name: node.label })}
              onClick={(event) => {
                event.stopPropagation();
                toggleExpanded(node.slug);
              }}
            >
              <IconChevronRight
                size={16}
                strokeWidth={1.75}
                aria-hidden
                className={cn(
                  'block transition-transform duration-150 motion-reduce:transition-none',
                  isExpanded && 'rotate-90',
                )}
              />
            </button>
          ) : (
            <span className="size-6 shrink-0" aria-hidden="true" />
          ))}
          <span className="inline-flex shrink-0 items-center">
            <Checkbox
              id={checkboxId}
              checked={checked}
              disabled={disabled}
              title={coveredTitle}
              aria-describedby={describedBy}
              onCheckedChange={() => {
                if (!disabled) toggleSlug(node.slug);
              }}
              className={cn(
                'focus-visible:ring-offset-popover',
                INDETERMINATE_CHECKBOX_CLASS,
              )}
            />
          </span>
          <label
            htmlFor={checkboxId}
            title={coveredTitle}
            className={cn(
              'min-w-0 flex-1 cursor-pointer text-left text-sm leading-[1.3] font-medium [overflow-wrap:anywhere]',
              disabled && 'cursor-not-allowed text-muted-foreground',
            )}
          >
            {displayLabel}
          </label>
          <span className="ms-1 shrink-0 text-xs text-muted-foreground" aria-hidden="true">
            {node.count}
          </span>
          <span id={countDescriptionId} className="sr-only">
            {t('option_count', { count: node.count })}
          </span>
          {coveredTitle && (
            <span id={coveredDescriptionId} className="sr-only">
              {coveredTitle}
            </span>
          )}
        </div>
        {!flat && exact && hasChildren && (
          <p
            className="m-0 pe-2 pb-1 text-xs text-muted-foreground"
            style={{ paddingLeft: 8 + (node.depth + 1) * 18 }}
          >
            {t('category_includes_descendants')}
          </p>
        )}
        {!flat && hasChildren && (
          <ul id={childrenId} hidden={!isExpanded} className={FILTER_LIST_CLASS}>
            {node.children.map((child) => renderRow(child, false))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <FilterPopoverShell
      state={popover}
      width={360}
      selected={selected}
      onClear={handleClear}
      buttonLabel={t('category_filter_button')}
      triggerLabel={triggerLabel}
      triggerIcon={<IconFolder size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />}
      searchPlaceholder={t('category_search_placeholder')}
    >
      {searchActive ? (
        searchResults.length > 0 ? (
          <ul className={FILTER_LIST_CLASS}>
            {searchResults.map((node) => renderRow(node, true))}
          </ul>
        ) : (
          <FilterNoResults>{t('filter_no_results')}</FilterNoResults>
        )
      ) : (
        <ul className={FILTER_LIST_CLASS}>
          {tree.map((node) => renderRow(node, false))}
        </ul>
      )}
    </FilterPopoverShell>
  );
}
