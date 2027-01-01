'use client';

import {
  IconChevronDown,
  IconSearch,
  IconTag,
} from '@tabler/icons-react';
import { cn } from 'cn';
import { useTranslations } from 'next-intl';
import {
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
  matchesTagSearch,
  normalizeSelectedTags,
  type TagOption,
} from './directory-filters';

interface TagFilterPopoverProps {
  options: readonly TagOption[];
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
  'flex w-[300px] max-w-[min(300px,calc(100vw_-_24px),var(--radix-popover-content-available-width,calc(100vw_-_24px)))] max-h-[min(520px,calc(100dvh_-_24px),var(--radix-popover-content-available-height,calc(100dvh_-_24px)))] flex-col overflow-hidden rounded-lg border border-border bg-popover p-0 text-popover-foreground shadow-md outline-hidden';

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

export function TagFilterPopover({
  options,
  selected,
  onChange,
  triggerRef: externalTriggerRef,
}: TagFilterPopoverProps) {
  const t = useTranslations('Directory');
  const baseId = useId();
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  const closeReasonRef = useRef<CloseReason | null>(null);
  const outsideTargetRef = useRef<Element | null>(null);

  const [opened, setOpened] = useState(false);
  const [search, setSearch] = useState('');
  const searchActive = search.trim().length > 0;
  const visibleOptions = useMemo(
    () => (searchActive ? options.filter((option) => matchesTagSearch(option.tag, search)) : options),
    [options, search, searchActive],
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

  const toggleTag = (tag: string) => {
    const next = selected.includes(tag)
      ? selected.filter((item) => item !== tag)
      : [...selected, tag];
    onChange(normalizeSelectedTags(next));
  };

  const handleClear = () => {
    if (selected.length === 0) return;
    onChange([]);
    searchInputRef.current?.focus({ preventScroll: true });
  };

  const triggerLabel = selected.length > 0
    ? t('tag_filter_label_with_count', { count: selected.length })
    : t('tag_filter_label');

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
          <IconTag size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
          <span className="min-w-0 flex-1 text-left [overflow-wrap:anywhere]">
            {t('tag_filter_button')}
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
        aria-label={t('tag_filter_button')}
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
              placeholder={t('tag_search_placeholder')}
              aria-label={t('tag_search_placeholder')}
              className="h-9 pl-10 focus-visible:ring-offset-popover"
            />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pt-1 pb-2">
          {visibleOptions.length > 0 ? (
            <ul className="m-0 list-none p-0">
              {visibleOptions.map((option, index) => {
                const checked = selected.includes(option.tag);
                const checkboxId = `${baseId}-checkbox-${index}`;
                const countDescriptionId = `${baseId}-count-${index}`;
                return (
                  <li key={option.tag} className="list-none">
                    <div className="flex min-h-9 items-center gap-1.5 rounded-md pe-1.5 ps-2 hover:bg-accent [@media(max-width:40em)]:min-h-10">
                      <span className="inline-flex shrink-0 items-center">
                        <Checkbox
                          id={checkboxId}
                          checked={checked}
                          aria-describedby={countDescriptionId}
                          onCheckedChange={() => toggleTag(option.tag)}
                          className="focus-visible:ring-offset-popover"
                        />
                      </span>
                      <label
                        htmlFor={checkboxId}
                        className="min-w-0 flex-1 cursor-pointer text-left text-sm leading-[1.3] font-medium [overflow-wrap:anywhere]"
                      >
                        {option.tag}
                      </label>
                      <span className="ms-1 shrink-0 text-xs text-muted-foreground" aria-hidden="true">
                        {option.count}
                      </span>
                      <span id={countDescriptionId} className="sr-only">
                        {t('option_count', { count: option.count })}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="m-0 px-2 py-4 text-center text-sm text-muted-foreground">
              {t('filter_no_results')}
            </p>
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
