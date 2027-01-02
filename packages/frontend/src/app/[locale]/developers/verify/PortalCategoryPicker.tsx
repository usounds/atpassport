'use client';

import { IconCheck, IconChevronDown, IconSearch, IconX } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  categoryPathLabel,
  getCategorySlugs,
  normalizeCategorySlugs,
} from '@/lib/atstore-category-types';
import type { NetAtpassportVerifyList } from '@/lexicons/index';

const MAX_SELECTED = 20;

const FOCUSABLE_SELECTOR =
  'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]';

function isHiddenOrDisabled(element: HTMLElement): boolean {
  if (element.hidden || element.closest('[hidden]')) return true;
  if (element.closest('[inert]')) return true;
  if (element.getAttribute('aria-hidden') === 'true') return true;
  if (element.hasAttribute('disabled')) return true;
  if ((element as HTMLButtonElement).disabled === true) return true;
  if (typeof window !== 'undefined') {
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return true;
  }
  return false;
}

function getTabStops(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => {
      if (element.tabIndex < 0) return false;
      return !isHiddenOrDisabled(element);
    },
  );
}

function findFocusableTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const candidate = target.closest<HTMLElement>(FOCUSABLE_SELECTOR);
  if (!candidate) return null;
  if (candidate.tabIndex < 0) return null;
  if (isHiddenOrDisabled(candidate)) return null;
  return candidate;
}

function isUsableFocusTarget(element: HTMLElement | null): element is HTMLElement {
  if (!element || !element.isConnected) return false;
  if (isHiddenOrDisabled(element)) return false;
  if (element.getAttribute('aria-disabled') === 'true') return false;
  return true;
}

function isInteractiveOutsidePanel(
  element: HTMLElement | null,
  panel: HTMLElement | null,
): boolean {
  if (!element || element === document.body) return false;
  if (panel && panel.contains(element)) return false;
  const focusable = findFocusableTarget(element);
  return Boolean(focusable);
}

export interface PortalCategoryPickerProps {
  categories: string[];
  allDomains: NetAtpassportVerifyList.Domain[];
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}

interface CategoryOption {
  value: string;
  label: string;
}

/**
 * カテゴリの複数選択 combobox。
 *
 * - Popover 内の listbox / option で実選択（aria-selected）と
 *   キーボードのハイライト（aria-activedescendant）を分けて伝える。
 * - 選択後も Popover を開いたまま検索欄をクリアする。
 * - Tab の境界では Radix の FocusScope の循環を止め、トリガーを起点に
 *   ブラウザ既定の Tab / Shift+Tab 移動へ委ねる。
 */
export function PortalCategoryPicker({
  categories,
  allDomains,
  value,
  onChange,
  disabled = false,
}: PortalCategoryPickerProps) {
  const t = useTranslations('Developers');
  const tDirectory = useTranslations('Directory');

  const baseId = useId();
  const labelId = `${baseId}-label`;
  const triggerId = `${baseId}-trigger`;
  const listboxId = `${baseId}-listbox`;
  const optionId = useCallback(
    (slug: string) => `${baseId}-option-${slug.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
    [baseId],
  );

  const selectedValues = useMemo(() => normalizeCategorySlugs(value), [value]);
  const selectionKey = selectedValues.join('\u0000');

  const options = useMemo<CategoryOption[]>(() => {
    const slugs = normalizeCategorySlugs([
      ...normalizeCategorySlugs(categories),
      ...allDomains.flatMap((domain) => getCategorySlugs(domain)),
      ...selectedValues,
    ]).sort((a, b) => a.localeCompare(b));
    return slugs.map((slug) => ({ value: slug, label: categoryPathLabel(slug) }));
  }, [categories, allDomains, selectedValues]);

  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [closingInert, setClosingInert] = useState(false);
  const composingRef = useRef(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const closeReasonRef = useRef<'tab-leave' | 'outside' | null>(null);
  const outsideOriginRef = useRef<HTMLElement | null>(null);
  const removeButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingRemoveFocusRef = useRef<number | null>(null);

  useEffect(() => {
    const pendingIndex = pendingRemoveFocusRef.current;
    if (pendingIndex === null) return;
    pendingRemoveFocusRef.current = null;
    if (selectedValues.length === 0) {
      if (isUsableFocusTarget(triggerRef.current)) {
        triggerRef.current.focus({ preventScroll: true });
      }
      return;
    }
    const nextIndex = Math.min(pendingIndex, selectedValues.length - 1);
    const nextButton = removeButtonRefs.current[nextIndex];
    if (isUsableFocusTarget(nextButton)) {
      nextButton.focus({ preventScroll: true });
    }
  }, [selectionKey, selectedValues.length]);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return options;
    return options.filter(
      (option) =>
        option.label.toLocaleLowerCase().includes(normalizedQuery)
        || option.value.toLocaleLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery, options]);

  const resolvedActiveIndex =
    filteredOptions.length === 0
      ? -1
      : Math.min(Math.max(activeIndex, 0), filteredOptions.length - 1);
  const activeOption = resolvedActiveIndex >= 0 ? filteredOptions[resolvedActiveIndex] : null;
  const limitReached = selectedValues.length >= MAX_SELECTED;

  const selectOption = (option: CategoryOption) => {
    if (disabled) return;
    const isSelected = selectedValues.includes(option.value);
    if (!isSelected && limitReached) return;
    const next = isSelected
      ? selectedValues.filter((item) => item !== option.value)
      : [...selectedValues, option.value];
    onChange(normalizeCategorySlugs(next));
    setQuery('');
    setActiveIndex(0);
    searchInputRef.current?.focus({ preventScroll: true });
  };

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    setActiveIndex(0);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (filteredOptions.length === 0) return;
      event.preventDefault();
      setActiveIndex((current) => {
        const base = Math.min(Math.max(current, 0), filteredOptions.length - 1);
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        return (base + delta + filteredOptions.length) % filteredOptions.length;
      });
      return;
    }
    if (event.key === 'Enter') {
      if (!activeOption) return;
      event.preventDefault();
      selectOption(activeOption);
    }
  };

  const handleCompositionStart = () => {
    composingRef.current = true;
  };

  const handleCompositionEnd = () => {
    composingRef.current = false;
  };

  const handleRemoveAt = (index: number) => {
    if (disabled) return;
    const next = selectedValues.filter((_, itemIndex) => itemIndex !== index);
    pendingRemoveFocusRef.current = Math.min(index, next.length - 1);
    onChange(normalizeCategorySlugs(next));
  };

  const handleClearAll = () => {
    if (disabled) return;
    pendingRemoveFocusRef.current = null;
    onChange([]);
    if (isUsableFocusTarget(triggerRef.current)) {
      triggerRef.current.focus({ preventScroll: true });
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      if (disabled) return;
      openRef.current = true;
      closeReasonRef.current = null;
      outsideOriginRef.current = null;
      setClosingInert(false);
      setQuery('');
      setActiveIndex(0);
      setOpen(true);
      return;
    }
    openRef.current = false;
    setOpen(false);
  };

  const handleContentKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    const container = event.currentTarget;
    const stops = getTabStops(container);
    if (stops.length === 0) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const atBoundary =
      stops.length === 1
        ? true
        : event.shiftKey
          ? active === first
          : active === last;
    if (!atBoundary) return;

    event.stopPropagation();
    closeReasonRef.current = 'tab-leave';
    openRef.current = false;
    flushSync(() => {
      setClosingInert(true);
      setOpen(false);
    });
    if (isUsableFocusTarget(triggerRef.current)) {
      triggerRef.current.focus({ preventScroll: true });
    }
  };

  const handleInteractOutside = (
    event: { target: EventTarget | null },
  ) => {
    if (!openRef.current) return;
    if (closeReasonRef.current === 'tab-leave') return;
    const target = event.target;
    if (target instanceof Node && triggerRef.current?.contains(target)) return;
    const origin = target instanceof Element ? findFocusableTarget(target) : null;
    outsideOriginRef.current = origin;
    closeReasonRef.current = 'outside';
  };

  const handleCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    if (openRef.current) return;
    const reason = closeReasonRef.current;
    closeReasonRef.current = null;
    if (reason === 'tab-leave') return;
    if (reason === 'outside') {
      const origin = outsideOriginRef.current;
      outsideOriginRef.current = null;
      const active = document.activeElement as HTMLElement | null;
      if (isInteractiveOutsidePanel(active, contentRef.current)) return;
      if (isUsableFocusTarget(origin)) {
        origin.focus({ preventScroll: true });
        return;
      }
      if (isUsableFocusTarget(triggerRef.current)) {
        triggerRef.current.focus({ preventScroll: true });
      }
      return;
    }
    if (isUsableFocusTarget(triggerRef.current)) {
      triggerRef.current.focus({ preventScroll: true });
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label id={labelId} htmlFor={triggerId}>
        {t('category_label')}
      </Label>
      <div
        role="group"
        aria-labelledby={labelId}
        className="flex min-w-0 flex-wrap items-center gap-2"
      >
        <Popover open={open} onOpenChange={handleOpenChange} modal={false}>
          <PopoverTrigger asChild>
            <Button
              ref={triggerRef}
              id={triggerId}
              type="button"
              variant="outline"
              disabled={disabled}
              className="h-auto min-h-9 max-w-full justify-start gap-1.5 whitespace-normal text-left font-normal"
              aria-haspopup="listbox"
              aria-expanded={open}
            >
              <IconChevronDown
                size={16}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {t('category_placeholder')}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent
            ref={contentRef}
            side="bottom"
            align="start"
            sideOffset={4}
            collisionPadding={12}
            aria-label={t('category_label')}
            inert={closingInert ? true : undefined}
            className="flex w-[min(22.5rem,var(--radix-popover-content-available-width))] max-h-[min(32.5rem,var(--radix-popover-content-available-height))] flex-col overflow-hidden p-0 motion-reduce:animate-none"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              searchInputRef.current?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={handleCloseAutoFocus}
            onInteractOutside={handleInteractOutside}
            onKeyDownCapture={handleContentKeyDownCapture}
          >
            <div className="shrink-0 border-b border-border p-2">
              <div className="relative">
                <IconSearch
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-2.5 my-auto size-4 text-muted-foreground"
                />
                <Input
                  ref={searchInputRef}
                  role="combobox"
                  aria-label={tDirectory('category_search_placeholder')}
                  aria-expanded={open}
                  aria-controls={listboxId}
                  aria-autocomplete="list"
                  aria-activedescendant={activeOption ? optionId(activeOption.value) : undefined}
                  aria-disabled={disabled || undefined}
                  className="pl-8"
                  placeholder={tDirectory('category_search_placeholder')}
                  value={query}
                  disabled={disabled}
                  onChange={(event) => handleQueryChange(event.currentTarget.value)}
                  onKeyDown={handleInputKeyDown}
                  onCompositionStart={handleCompositionStart}
                  onCompositionEnd={handleCompositionEnd}
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
              <ul
                id={listboxId}
                role="listbox"
                aria-multiselectable="true"
                aria-label={t('category_label')}
                className="m-0 flex list-none flex-col gap-0.5 p-0"
              >
                {filteredOptions.map((option, index) => {
                  const selected = selectedValues.includes(option.value);
                  const optionDisabled = !selected && limitReached;
                  const highlighted = index === resolvedActiveIndex;
                  return (
                    <li
                      key={option.value}
                      id={optionId(option.value)}
                      role="option"
                      aria-selected={selected}
                      aria-disabled={optionDisabled || undefined}
                      data-highlighted={highlighted ? '' : undefined}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-hidden select-none',
                        'data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[highlighted]:outline-2 data-[highlighted]:outline-offset-[-2px] data-[highlighted]:outline-ring',
                        'aria-disabled:cursor-not-allowed aria-disabled:opacity-60 forced-colors:data-[highlighted]:outline',
                      )}
                      onMouseDown={(event) => {
                        event.preventDefault();
                      }}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectOption(option)}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input',
                          selected && 'border-primary bg-primary text-primary-foreground',
                        )}
                      >
                        {selected ? <IconCheck size={12} strokeWidth={1.75} /> : null}
                      </span>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
                    </li>
                  );
                })}
              </ul>
              {filteredOptions.length === 0 ? (
                <p
                  role="status"
                  className="m-0 px-2 py-3 text-center text-sm text-muted-foreground"
                >
                  {tDirectory('filter_no_results')}
                </p>
              ) : null}
            </div>
          </PopoverContent>
        </Popover>
        {selectedValues.map((slug, index) => {
          const label = categoryPathLabel(slug) || slug;
          return (
            <span
              key={slug}
              className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-secondary py-0.5 ps-2.5 pe-1 text-sm text-secondary-foreground"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
              <Button
                ref={(node) => {
                  removeButtonRefs.current[index] = node;
                }}
                type="button"
                variant="ghost"
                size="sm"
                className="size-6 min-h-0 shrink-0 p-0 text-secondary-foreground hover:bg-secondary-foreground/10 has-[>svg]:px-0"
                aria-label={tDirectory('remove_category_filter', { name: label })}
                disabled={disabled}
                onClick={() => handleRemoveAt(index)}
              >
                <IconX size={14} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </span>
          );
        })}
        {selectedValues.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={handleClearAll}
          >
            {t('clear')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
