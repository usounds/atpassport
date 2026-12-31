'use client';

import { Button, Checkbox, Popover, TextInput } from '@mantine/core';
import {
  IconChevronDown,
  IconChevronRight,
  IconFolder,
  IconSearch,
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { Fragment, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import styles from './Directory.module.css';
import {
  countCategoryTreeNodes,
  flattenCategoryTree,
  formatCategoryTrail,
  matchesCategorySearch,
  normalizeSelectedCategories,
  type CategoryTreeNode,
  type CategoryTranslator,
} from './directory-filters';

interface CategoryFilterPopoverProps {
  tree: CategoryTreeNode[];
  selected: string[];
  onChange: (next: string[]) => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}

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
  const translateRoot: CategoryTranslator = (key) => t(key);
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [opened, setOpened] = useState(false);
  const [search, setSearch] = useState('');
  const totalNodes = useMemo(() => countCategoryTreeNodes(tree), [tree]);
  const [expanded, setExpanded] = useState<Set<string>>(() => computeExpanded(tree, selected, totalNodes));
  const allNodesBySlug = useMemo(
    () => new Map(flattenCategoryTree(tree).map((node) => [node.slug, node])),
    [tree],
  );

  const flatNodes = useMemo(() => flattenCategoryTree(tree), [tree]);
  const searchActive = search.trim().length > 0;
  const searchResults = useMemo(
    () => (searchActive ? flatNodes.filter((node) => matchesCategorySearch(node, search, translateRoot)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flatNodes, search, searchActive, t],
  );

  useEffect(() => {
    if (opened) searchInputRef.current?.focus();
  }, [opened]);

  const openPopover = () => {
    setExpanded(computeExpanded(tree, selected, totalNodes));
    setSearch('');
    setOpened(true);
  };

  const closePopover = () => {
    setOpened(false);
    setSearch('');
    triggerRef.current?.focus();
  };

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
    const childrenId = `category-children-${node.slug.replace(/[^a-z0-9-]+/gi, '-')}`;
    const displayLabel = flat ? formatCategoryTrail(node.slug, translateRoot) : node.label;
    const coveredByNode = coveredBySlug ? allNodesBySlug.get(coveredBySlug) : undefined;
    const coveredByName = coveredByNode?.label
      ?? (coveredBySlug ? formatCategoryTrail(coveredBySlug, translateRoot) : '');
    const coveredTitle = coveredBySlug
      ? t('category_covered_by', { name: coveredByName })
      : undefined;
    const onToggle = () => {
      if (!disabled) toggleSlug(node.slug);
    };

    return (
      <Fragment key={node.slug}>
        <div
          role="treeitem"
          aria-selected={exact || disabled || indeterminate}
          aria-expanded={hasChildren ? isExpanded : undefined}
          className={styles.treeRow}
          style={{ paddingLeft: flat ? 8 : 8 + node.depth * 18 }}
          title={coveredTitle}
        >
          {!flat && (hasChildren ? (
            <button
              type="button"
              className={styles.treeToggle}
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
                aria-hidden
                className={isExpanded
                  ? `${styles.treeChevron} ${styles.treeChevronOpen}`
                  : styles.treeChevron}
              />
            </button>
          ) : (
            <span className={styles.treeToggleSpacer} aria-hidden="true" />
          ))}
          <span className={styles.treeCheckboxWrap} title={coveredTitle}>
            <Checkbox
              size="xs"
              checked={exact || Boolean(coveredBySlug)}
              indeterminate={indeterminate}
              disabled={disabled}
              title={coveredTitle}
              aria-label={displayLabel}
              onChange={onToggle}
            />
          </span>
          <button
            type="button"
            className={styles.treeLabel}
            disabled={disabled}
            title={coveredTitle}
            onClick={onToggle}
          >
            {displayLabel}
          </button>
          <span className={styles.treeCount} aria-hidden="true">{node.count}</span>
          <span className={styles.srOnly}>{t('option_count', { count: node.count })}</span>
        </div>
        {!flat && exact && hasChildren && (
          <div
            className={styles.treeHint}
            style={{ paddingLeft: 8 + (node.depth + 1) * 18 }}
          >
            {t('category_includes_descendants')}
          </div>
        )}
        {hasChildren && (
          <div id={childrenId} role="group" hidden={!isExpanded}>
            {node.children.map((child) => renderRow(child, false))}
          </div>
        )}
      </Fragment>
    );
  };

  return (
    <Popover
      opened={opened}
      onChange={(nextOpened) => {
        if (nextOpened) setOpened(true);
        else closePopover();
      }}
      position="bottom-start"
      withinPortal
      withRoles={false}
      width={360}
      middlewares={{ flip: true, shift: true }}
      returnFocus
    >
      <Popover.Target>
        <Button
          ref={triggerRef}
          className={styles.filterTrigger}
          classNames={{ inner: styles.filterTriggerInner }}
          variant={selected.length > 0 ? 'light' : 'default'}
          color={selected.length > 0 ? 'blue' : undefined}
          aria-label={triggerLabel}
          aria-haspopup="dialog"
          aria-expanded={opened}
          onClick={() => {
            if (opened) closePopover();
            else openPopover();
          }}
          leftSection={<IconFolder size={16} aria-hidden />}
          rightSection={(
            <span className={styles.filterTriggerRight}>
              {selected.length > 0 && (
                <span className={styles.filterCount} aria-hidden="true">{selected.length}</span>
              )}
              <IconChevronDown size={14} aria-hidden />
            </span>
          )}
        >
          {t('category_filter_button')}
        </Button>
      </Popover.Target>
      <Popover.Dropdown
        role="dialog"
        aria-label={t('category_filter_button')}
        className={`${styles.filterPopover} ${styles.categoryPopover}`}
      >
        <div className={styles.filterHeader}>
          <TextInput
            ref={searchInputRef}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder={t('category_search_placeholder')}
            aria-label={t('category_search_placeholder')}
            leftSection={<IconSearch size={14} aria-hidden />}
            size="sm"
          />
        </div>
        <div
          className={styles.filterList}
          role="tree"
          aria-multiselectable="true"
        >
          {searchActive ? (
            searchResults.length > 0 ? (
              searchResults.map((node) => renderRow(node, true))
            ) : (
              <div className={styles.filterEmpty}>{t('filter_no_results')}</div>
            )
          ) : (
            tree.map((node) => renderRow(node, false))
          )}
        </div>
        <div className={styles.filterFooter}>
          <span
            className={styles.filterFooterStatus}
            role="status"
            aria-live="polite"
          >
            {t('filter_selected_count', { count: selected.length })}
          </span>
          <div className={styles.filterFooterActions}>
            <Button
              variant="subtle"
              size="xs"
              disabled={selected.length === 0}
              onClick={() => onChange([])}
            >
              {t('filter_clear')}
            </Button>
            <Button variant="default" size="xs" onClick={closePopover}>
              {t('filter_close')}
            </Button>
          </div>
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
