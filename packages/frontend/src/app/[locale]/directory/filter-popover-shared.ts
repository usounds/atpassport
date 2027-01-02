'use client';

import { IconChevronDown, IconSearch } from '@tabler/icons-react';
import { cn } from 'cn';
import { useTranslations } from 'next-intl';
import {
  createElement,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export type CloseReason = 'escape' | 'close' | 'trigger' | 'tab' | 'outside';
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

export const FOCUS_RING_POPOVER =
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover';

const POPOVER_CONTENT_CLASS_300 =
  'flex w-[300px] max-w-[min(300px,calc(100vw_-_24px),var(--radix-popover-content-available-width,calc(100vw_-_24px)))] max-h-[min(520px,calc(100dvh_-_24px),var(--radix-popover-content-available-height,calc(100dvh_-_24px)))] flex-col overflow-hidden rounded-lg border border-border bg-popover p-0 text-popover-foreground shadow-md outline-hidden';

const POPOVER_CONTENT_CLASS_360 =
  'flex w-[360px] max-w-[min(360px,calc(100vw_-_24px),var(--radix-popover-content-available-width,calc(100vw_-_24px)))] max-h-[min(520px,calc(100dvh_-_24px),var(--radix-popover-content-available-height,calc(100dvh_-_24px)))] flex-col overflow-hidden rounded-lg border border-border bg-popover p-0 text-popover-foreground shadow-md outline-hidden';

const POPOVER_CONTENT_CLASS_BY_WIDTH = {
  300: POPOVER_CONTENT_CLASS_300,
  360: POPOVER_CONTENT_CLASS_360,
} as const;

const FILTER_TRIGGER_CLASS =
  'h-auto min-h-9 min-w-[148px] max-w-full flex-none items-center justify-between gap-1.5 rounded-md px-3 py-1.5 text-left text-sm leading-tight whitespace-normal [@media(max-width:40em)]:min-h-11 [@media(max-width:40em)]:min-w-0 [@media(max-width:40em)]:flex-1 [@media(max-width:40em)]:shrink';

const FILTER_TRIGGER_ACTIVE_CLASS =
  'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary active:bg-primary/20';

export const FILTER_LIST_CLASS = 'm-0 list-none p-0';

export function FilterNoResults({ children }: { children: ReactNode }) {
  return createElement(
    'p',
    { className: 'm-0 px-2 py-4 text-center text-sm text-muted-foreground' },
    children,
  );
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

export interface FilterPopoverState {
  opened: boolean;
  search: string;
  setSearch: (value: string) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  searchInputRef: RefObject<HTMLInputElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  handleOpenChange: (nextOpen: boolean) => void;
  handleOpenAutoFocus: (event: Event) => void;
  handleCloseAutoFocus: (event: Event) => void;
  handleEscapeKeyDown: () => void;
  handleInteractOutside: NonNullable<PopoverContentProps['onInteractOutside']>;
  handleKeyDownCapture: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  closeWithReason: (reason: CloseReason) => void;
}

export function useFilterPopover({
  externalTriggerRef,
  onOpen,
}: {
  externalTriggerRef?: RefObject<HTMLButtonElement | null>;
  onOpen?: () => void;
} = {}): FilterPopoverState {
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  const closeReasonRef = useRef<CloseReason | null>(null);
  const outsideTargetRef = useRef<Element | null>(null);

  const [opened, setOpened] = useState(false);
  const [search, setSearch] = useState('');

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
      onOpen?.();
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

  return {
    opened,
    search,
    setSearch,
    triggerRef,
    searchInputRef,
    contentRef,
    handleOpenChange,
    handleOpenAutoFocus,
    handleCloseAutoFocus,
    handleEscapeKeyDown,
    handleInteractOutside,
    handleKeyDownCapture,
    closeWithReason,
  };
}

export function clearFilterSelection(
  selected: readonly string[],
  onChange: (next: string[]) => void,
  searchInputRef: RefObject<HTMLInputElement | null>,
) {
  if (selected.length === 0) return;
  onChange([]);
  searchInputRef.current?.focus({ preventScroll: true });
}

export interface FilterPopoverShellProps {
  state: FilterPopoverState;
  width: keyof typeof POPOVER_CONTENT_CLASS_BY_WIDTH;
  selected: readonly string[];
  onClear: () => void;
  buttonLabel: string;
  triggerLabel: string;
  triggerIcon: ReactNode;
  searchPlaceholder: string;
  children: ReactNode;
}

export function FilterPopoverShell({
  state,
  width,
  selected,
  onClear,
  buttonLabel,
  triggerLabel,
  triggerIcon,
  searchPlaceholder,
  children,
}: FilterPopoverShellProps) {
  const t = useTranslations('Directory');
  const selectedCount = selected.length;
  const {
    opened,
    search,
    setSearch,
    triggerRef,
    searchInputRef,
    contentRef,
    handleOpenChange,
    handleOpenAutoFocus,
    handleCloseAutoFocus,
    handleEscapeKeyDown,
    handleInteractOutside,
    handleKeyDownCapture,
    closeWithReason,
  } = state;

  return createElement(
    Popover,
    { modal: false, open: opened, onOpenChange: handleOpenChange },
    createElement(
      PopoverTrigger,
      { asChild: true },
      createElement(
        Button,
        {
          ref: triggerRef,
          type: 'button',
          variant: 'outline',
          className: cn(
            FILTER_TRIGGER_CLASS,
            selectedCount > 0 && FILTER_TRIGGER_ACTIVE_CLASS,
          ),
          'aria-label': triggerLabel,
        },
        triggerIcon,
        createElement(
          'span',
          { className: 'min-w-0 flex-1 text-left [overflow-wrap:anywhere]' },
          buttonLabel,
        ),
        createElement(
          'span',
          { className: 'inline-flex shrink-0 items-center gap-1.5' },
          selectedCount > 0
            && createElement(
              'span',
              {
                className: 'inline-grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs leading-none font-bold text-primary-foreground',
                'aria-hidden': true,
              },
              selectedCount,
            ),
          createElement(IconChevronDown, {
            size: 16,
            strokeWidth: 1.75,
            'aria-hidden': true,
            className: 'shrink-0',
          }),
        ),
      ),
    ),
    createElement(
      PopoverContent,
      {
        ref: contentRef,
        side: 'bottom',
        align: 'start',
        collisionPadding: 12,
        role: 'dialog',
        'aria-label': buttonLabel,
        inert: !opened,
        onOpenAutoFocus: handleOpenAutoFocus,
        onCloseAutoFocus: handleCloseAutoFocus,
        onEscapeKeyDown: handleEscapeKeyDown,
        onInteractOutside: handleInteractOutside,
        onKeyDownCapture: handleKeyDownCapture,
        className: POPOVER_CONTENT_CLASS_BY_WIDTH[width],
      },
      createElement(
        'div',
        { className: 'shrink-0 p-3 pb-2' },
        createElement(
          'div',
          { className: 'relative min-w-0' },
          createElement(IconSearch, {
            size: 16,
            strokeWidth: 1.75,
            'aria-hidden': true,
            className: 'pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground',
          }),
          createElement(Input, {
            ref: searchInputRef,
            value: search,
            onChange: (event: ChangeEvent<HTMLInputElement>) => setSearch(event.currentTarget.value),
            placeholder: searchPlaceholder,
            'aria-label': searchPlaceholder,
            className: 'h-9 pl-10 focus-visible:ring-offset-popover',
          }),
        ),
      ),
      createElement(
        'div',
        { className: 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pt-1 pb-2' },
        children,
      ),
      createElement(
        'div',
        { className: 'flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2' },
        createElement(
          'span',
          {
            className: 'min-w-0 text-xs text-muted-foreground',
            role: 'status',
            'aria-live': 'polite',
          },
          t('filter_selected_count', { count: selectedCount }),
        ),
        createElement(
          'div',
          { className: 'flex flex-none items-center gap-1' },
          createElement(
            Button,
            {
              type: 'button',
              variant: 'ghost',
              size: 'sm',
              disabled: selectedCount === 0,
              onClick: onClear,
              className: 'focus-visible:ring-offset-popover',
            },
            t('filter_clear'),
          ),
          createElement(
            Button,
            {
              type: 'button',
              variant: 'outline',
              size: 'sm',
              onClick: () => closeWithReason('close'),
              className: 'focus-visible:ring-offset-popover',
            },
            t('filter_close'),
          ),
        ),
      ),
    ),
  );
}
