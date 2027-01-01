'use client';

import {
  IconChevronDown,
  IconChevronRight,
  IconFolder,
  IconSearch,
} from '@tabler/icons-react';
import { cn } from 'cn';
import { useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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

type CloseReason = 'escape' | 'close' | 'trigger' | 'tab' | 'outside';
type PopoverContentProps = ComponentProps<typeof PopoverContent>;
type InteractOutsideEvent = Parameters<
  NonNullable<PopoverContentProps['onInteractOutside']>
>[0];

const TABBABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button',
  'input',
  'select',
  'textarea',
  'iframe',
  'object',
  'embed',
  'summary',
  '[tabindex]',
  '[contenteditable="true"]',
  'audio[controls]',
  'video[controls]',
].join(',');

const POPOVER_CONTENT_CLASS =
  'flex w-[360px] max-w-[min(360px,calc(100vw_-_24px),var(--radix-popover-content-available-width,calc(100vw_-_24px)))] max-h-[min(520px,calc(100dvh_-_24px),var(--radix-popover-content-available-height,calc(100dvh_-_24px)))] flex-col overflow-hidden rounded-lg border border-border bg-popover p-0 text-popover-foreground shadow-md outline-hidden';

const FOCUS_RING_POPOVER =
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover';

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

function isDisplayed(element: HTMLElement, boundary: HTMLElement): boolean {
  if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  const style = window.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  let ancestor = element.parentElement;
  while (ancestor && ancestor !== boundary) {
    if (
      ancestor.hidden
      || ancestor.hasAttribute('inert')
      || ancestor.getAttribute('aria-hidden') === 'true'
    ) {
      return false;
    }
    const ancestorStyle = window.getComputedStyle(ancestor);
    if (ancestorStyle.display === 'none' || ancestorStyle.visibility === 'hidden') {
      return false;
    }
    ancestor = ancestor.parentElement;
  }
  return true;
}

function isDisabled(element: HTMLElement): boolean {
  return element.hasAttribute('disabled')
    || ('disabled' in element && Boolean((element as HTMLButtonElement).disabled));
}

function getTabbableStops(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter((element) => {
    if (element.tabIndex < 0) return false;
    if (element instanceof HTMLInputElement && element.type === 'hidden') return false;
    if (isDisabled(element)) return false;
    return isDisplayed(element, container);
  });
}

function isFocusableElement(element: Element): element is HTMLElement {
  if (!(element instanceof HTMLElement) || !element.isConnected) return false;
  if (element === document.body || element === document.documentElement) return false;
  if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  if (isDisabled(element)) return false;
  return element.tabIndex >= 0 || element.isContentEditable;
}

function findPressedFocusable(target: Element | null, container: HTMLElement | null): HTMLElement | null {
  let current: Element | null = target;
  while (current && current !== document.body && current !== document.documentElement) {
    if (container?.contains(current)) return null;
    if (isFocusableElement(current)) return current;
    current = current.parentElement;
  }
  return null;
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
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  const closeReasonRef = useRef<CloseReason | null>(null);
  const outsideTargetRef = useRef<Element | null>(null);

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
    [flatNodes, search, searchActive, translateRoot],
  );

  useEffect(() => {
    if (opened) searchInputRef.current?.focus({ preventScroll: true });
  }, [opened]);

  useEffect(() => {
    if (!opened) return;
    const handlePointerDownOutside = (event: PointerEvent) => {
      if (!openRef.current) return;
      if (closeReasonRef.current === 'tab') return;
      const target = event.target instanceof Element ? event.target : null;
      if (target && contentRef.current?.contains(target)) return;
      if (target && triggerRef.current?.contains(target)) return;
      outsideTargetRef.current = target;
      closeReasonRef.current = 'outside';
      openRef.current = false;
      setOpened(false);
      setSearch('');
    };
    document.addEventListener('pointerdown', handlePointerDownOutside, true);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside, true);
  }, [opened, triggerRef]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      openRef.current = true;
      closeReasonRef.current = null;
      outsideTargetRef.current = null;
      setExpanded(computeExpanded(tree, selected, totalNodes));
      setSearch('');
      setOpened(true);
      return;
    }
    openRef.current = false;
    if (closeReasonRef.current === null) closeReasonRef.current = 'trigger';
    setOpened(false);
    setSearch('');
  };

  const closeWithReason = (reason: CloseReason) => {
    closeReasonRef.current = reason;
    openRef.current = false;
    outsideTargetRef.current = null;
    setOpened(false);
    setSearch('');
  };

  const handleOpenAutoFocus = (event: Event) => {
    event.preventDefault();
    searchInputRef.current?.focus({ preventScroll: true });
  };

  const handleCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    if (openRef.current) return;
    const reason = closeReasonRef.current;
    const outsideTarget = outsideTargetRef.current;
    closeReasonRef.current = null;
    outsideTargetRef.current = null;
    if (!reason || reason === 'tab') return;
    if (reason === 'outside') {
      const active = document.activeElement;
      const content = contentRef.current;
      if (
        active instanceof HTMLElement
        && !(content?.contains(active))
        && isFocusableElement(active)
      ) {
        return;
      }
      const pressedTarget = findPressedFocusable(outsideTarget, content);
      if (pressedTarget) {
        pressedTarget.focus({ preventScroll: true });
        return;
      }
      triggerRef.current?.focus({ preventScroll: true });
      return;
    }
    triggerRef.current?.focus({ preventScroll: true });
  };

  const handleEscapeKeyDown = () => {
    if (!openRef.current) return;
    closeReasonRef.current = 'escape';
  };

  const handleInteractOutside: NonNullable<PopoverContentProps['onInteractOutside']> = (
    event: InteractOutsideEvent,
  ) => {
    if (!openRef.current) return;
    if (closeReasonRef.current === 'tab') return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && triggerRef.current?.contains(target)) return;
    outsideTargetRef.current = target;
    closeReasonRef.current = 'outside';
  };

  const handleKeyDownCapture = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const content = event.currentTarget;
    const stops = getTabbableStops(content);
    if (stops.length === 0) return;
    const active = document.activeElement;
    const atBoundary = event.shiftKey
      ? active === stops[0]
      : active === stops[stops.length - 1];
    if (!atBoundary) return;
    event.stopPropagation();
    closeReasonRef.current = 'tab';
    openRef.current = false;
    outsideTargetRef.current = null;
    flushSync(() => {
      setOpened(false);
      setSearch('');
    });
    triggerRef.current?.focus({ preventScroll: true });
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

  const handleClear = () => {
    if (selected.length === 0) return;
    onChange([]);
    searchInputRef.current?.focus({ preventScroll: true });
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
          <ul id={childrenId} hidden={!isExpanded} className="m-0 list-none p-0">
            {node.children.map((child) => renderRow(child, false))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <Popover modal={false} open={opened} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className={cn(
            'h-auto min-h-9 min-w-[148px] max-w-full flex-none items-center justify-between gap-1.5 rounded-md px-3 py-1.5 text-left text-sm leading-tight whitespace-normal [@media(max-width:40em)]:min-h-11 [@media(max-width:40em)]:min-w-0 [@media(max-width:40em)]:flex-1 [@media(max-width:40em)]:shrink',
            selected.length > 0
              && 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary active:bg-primary/20',
          )}
          aria-label={triggerLabel}
        >
          <IconFolder size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
          <span className="min-w-0 flex-1 text-left [overflow-wrap:anywhere]">
            {t('category_filter_button')}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5">
            {selected.length > 0 && (
              <span
                className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs leading-none font-bold text-primary-foreground"
                aria-hidden="true"
              >
                {selected.length}
              </span>
            )}
            <IconChevronDown size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        side="bottom"
        align="start"
        collisionPadding={12}
        role="dialog"
        aria-label={t('category_filter_button')}
        inert={!opened}
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={handleCloseAutoFocus}
        onEscapeKeyDown={handleEscapeKeyDown}
        onInteractOutside={handleInteractOutside}
        onKeyDownCapture={handleKeyDownCapture}
        className={POPOVER_CONTENT_CLASS}
      >
        <div className="shrink-0 p-3 pb-2">
          <div className="relative min-w-0">
            <IconSearch
              size={16}
              strokeWidth={1.75}
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={searchInputRef}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              placeholder={t('category_search_placeholder')}
              aria-label={t('category_search_placeholder')}
              className="h-9 pl-10 focus-visible:ring-offset-popover"
            />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pt-1 pb-2">
          {searchActive ? (
            searchResults.length > 0 ? (
              <ul className="m-0 list-none p-0">
                {searchResults.map((node) => renderRow(node, true))}
              </ul>
            ) : (
              <p className="m-0 px-2 py-4 text-center text-sm text-muted-foreground">
                {t('filter_no_results')}
              </p>
            )
          ) : (
            <ul className="m-0 list-none p-0">
              {tree.map((node) => renderRow(node, false))}
            </ul>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2">
          <span
            className="min-w-0 text-xs text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            {t('filter_selected_count', { count: selected.length })}
          </span>
          <div className="flex flex-none items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={selected.length === 0}
              onClick={handleClear}
              className="focus-visible:ring-offset-popover"
            >
              {t('filter_clear')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => closeWithReason('close')}
              className="focus-visible:ring-offset-popover"
            >
              {t('filter_close')}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
