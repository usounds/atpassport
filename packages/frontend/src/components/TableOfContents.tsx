'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { IconChevronDown } from '@tabler/icons-react';
import { cn } from 'cn';

export type TableOfContentsItem = {
  id: string;
  text: string;
  level: 2 | 3;
};

type TableOfContentsProps = {
  items: TableOfContentsItem[];
  title: string;
};

type PinnedState = {
  token: number;
  id: string;
  landingY: number | null;
  pending: boolean;
};

export const DEFAULT_ANCHOR_TOP = 96;

export const DESKTOP_MEDIA_QUERY = '(min-width: 64rem)';

export function getAnchorTop(): number {
  if (typeof document === 'undefined') {
    return DEFAULT_ANCHOR_TOP;
  }
  const fontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const rootFontSize = Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 16;
  return rootFontSize * 6;
}

export function isHeadingPinnable(
  top: number,
  viewportHeight: number,
  atBottom: boolean,
  anchorTop: number = DEFAULT_ANCHOR_TOP
): boolean {
  if (Math.abs(top - anchorTop) <= 32) {
    return true;
  }
  return atBottom && top >= -32 && top <= viewportHeight;
}

export function decodeHashFragment(hash: string): string | null {
  if (!hash.startsWith('#')) {
    return null;
  }
  const raw = hash.slice(1);
  if (raw.length === 0) {
    return null;
  }
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function pickActiveId({
  ids,
  tops,
  atBottom,
  threshold,
}: {
  ids: readonly string[];
  tops: readonly number[];
  atBottom: boolean;
  threshold: number;
}): string | null {
  if (ids.length === 0) {
    return null;
  }
  if (atBottom) {
    return ids[ids.length - 1] ?? null;
  }
  let active = ids[0] ?? null;
  for (let index = 0; index < ids.length; index += 1) {
    const top = tops[index];
    if (top !== undefined && top <= threshold) {
      active = ids[index] ?? active;
    }
  }
  return active;
}

export function shouldReleasePin(scrollY: number, landingY: number, tolerance = 8): boolean {
  return Math.abs(scrollY - landingY) > tolerance;
}

export function isAtBottom(): boolean {
  return window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
}

const TOC_LINK_BASE_CLASS =
  'block rounded-sm px-2 py-1 text-sm leading-[1.5] transition-colors duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const TOC_LINK_ACTIVE_CLASS =
  'bg-primary/10 font-medium text-primary hover:bg-primary/10 hover:text-primary';
const TOC_LINK_INACTIVE_CLASS =
  'text-muted-foreground hover:bg-accent hover:text-foreground';

type TocGroup = {
  item: TableOfContentsItem;
  children: TableOfContentsItem[];
};

function groupTocItems(items: TableOfContentsItem[]): TocGroup[] {
  const groups: TocGroup[] = [];
  for (const item of items) {
    if (item.level === 3 && groups.length > 0) {
      const last = groups[groups.length - 1];
      if (last && last.item.level === 2) {
        last.children.push(item);
        continue;
      }
    }
    groups.push({ item, children: [] });
  }
  return groups;
}

export function TableOfContents({ items, title }: TableOfContentsProps) {
  const [activeId, setActiveId] = useState<string | null>(() => items[0]?.id ?? null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const toggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const pinnedRef = useRef<PinnedState | null>(null);
  const pinSeqRef = useRef(0);
  const startPinRef = useRef<((id: string) => void) | null>(null);
  const mobileOpenRef = useRef(mobileOpen);
  const previousMobileOpenRef = useRef(mobileOpen);
  const syncMobileOpenRef = useRef<((open: boolean) => void) | null>(null);
  const titleId = useId();
  const listId = useId();

  const setActive = useCallback((id: string | null) => {
    setActiveId((previous) => (previous === id ? previous : id));
  }, []);

  useEffect(() => {
    if (items.length === 0) {
      return;
    }

    const ids = items.map((item) => item.id);
    const idSet = new Set(ids);
    const desktopMql = window.matchMedia(DESKTOP_MEDIA_QUERY);
    let isDesktop = desktopMql.matches;
    let scrollListenersAttached = false;
    let scrollRafId: number | null = null;
    let mountRafId: number | null = null;
    let landingRafIds: number[] = [];
    const supportsScrollEnd = 'onscrollend' in window;

    const cancelScrollRaf = () => {
      if (scrollRafId !== null) {
        cancelAnimationFrame(scrollRafId);
        scrollRafId = null;
      }
    };

    const cancelMountRaf = () => {
      if (mountRafId !== null) {
        cancelAnimationFrame(mountRafId);
        mountRafId = null;
      }
    };

    const cancelLandingRafs = () => {
      for (const rafId of landingRafIds) {
        cancelAnimationFrame(rafId);
      }
      landingRafIds = [];
    };

    const updateActiveFromScroll = () => {
      const tops = ids.map((id) => {
        const element = document.getElementById(id);
        return element ? element.getBoundingClientRect().top : Number.POSITIVE_INFINITY;
      });
      const nextId = pickActiveId({
        ids,
        tops,
        atBottom: isAtBottom(),
        threshold: getAnchorTop() + 16,
      });
      setActive(nextId);
    };

    const reevaluatePinAndSync = () => {
      const pinned = pinnedRef.current;
      if (pinned) {
        if (pinned.pending) {
          // ハッシュ遷移直後の 2-rAF / scrollend 着地確定待ちは finalizeLanding へ委ねる
          return;
        }
        const target = document.getElementById(pinned.id);
        if (target) {
          const top = target.getBoundingClientRect().top;
          const scrollUnchanged =
            pinned.landingY !== null && !shouldReleasePin(window.scrollY, pinned.landingY);
          const stillPinnable = isHeadingPinnable(
            top,
            window.innerHeight,
            isAtBottom(),
            getAnchorTop()
          );
          if (scrollUnchanged && stillPinnable) {
            return;
          }
        }
        // 対象見出し消失・scrollY 移動・または現在見出し座標がピン範囲外 → ピン解除
        pinnedRef.current = null;
      }
      updateActiveFromScroll();
    };

    const finalizeLanding = (token: number, source: 'raf' | 'scrollend') => {
      // rAF and scrollend share the same finalize path; the guard below keeps it single-shot.
      void source;
      const pinned = pinnedRef.current;
      if (!pinned || !pinned.pending || pinned.token !== token) {
        return;
      }
      // Clear pending first so the same pin can only be finalized once
      // (scrollend and rAF may both fire for a single click).
      pinned.pending = false;

      const target = document.getElementById(pinned.id);
      if (!target) {
        pinnedRef.current = null;
        updateActiveFromScroll();
        return;
      }

      const anchorTop = getAnchorTop();
      const top = target.getBoundingClientRect().top;
      if (isHeadingPinnable(top, window.innerHeight, isAtBottom(), anchorTop)) {
        // Page scrolling uses immediate scroll behavior (no `scroll-behavior: smooth`),
        // so the landing position is stable by the time this runs.
        pinned.landingY = window.scrollY;
        return;
      }

      pinnedRef.current = null;
      updateActiveFromScroll();
    };

    const scheduleLandingFinalize = (token: number) => {
      // Always reserve two animation frames so layout and native hash scrolling settle.
      const first = requestAnimationFrame(() => {
        landingRafIds = landingRafIds.filter((rafId) => rafId !== first);
        const second = requestAnimationFrame(() => {
          landingRafIds = landingRafIds.filter((rafId) => rafId !== second);
          finalizeLanding(token, 'raf');
        });
        landingRafIds.push(second);
      });
      landingRafIds.push(first);
    };

    const startPin = (id: string) => {
      pinSeqRef.current += 1;
      const token = pinSeqRef.current;
      pinnedRef.current = { token, id, landingY: null, pending: true };
      setActive(id);
      cancelLandingRafs();
      scheduleLandingFinalize(token);
    };
    startPinRef.current = startPin;

    const updateActiveForPageScroll = () => {
      const pinned = pinnedRef.current;
      if (pinned) {
        if (pinned.landingY === null) {
          // Pin is still pending; keep the pinned heading active.
          return;
        }
        if (!shouldReleasePin(window.scrollY, pinned.landingY)) {
          return;
        }
        pinnedRef.current = null;
      }
      updateActiveFromScroll();
    };

    const handleScroll = (event: Event) => {
      const container = scrollContainerRef.current;
      if (container && event.target instanceof Node && container.contains(event.target)) {
        return;
      }
      if (scrollRafId !== null) {
        return;
      }
      scrollRafId = requestAnimationFrame(() => {
        scrollRafId = null;
        updateActiveForPageScroll();
      });
    };

    const handleResize = () => {
      reevaluatePinAndSync();
    };

    const handleHashChange = () => {
      const hashId = decodeHashFragment(window.location.hash);
      if (hashId && idSet.has(hashId)) {
        startPin(hashId);
        return;
      }
      pinnedRef.current = null;
      cancelLandingRafs();
      updateActiveFromScroll();
    };

    const handleScrollEnd = (event: Event) => {
      const container = scrollContainerRef.current;
      if (container && event.target instanceof Node && container.contains(event.target)) {
        return;
      }
      const pinned = pinnedRef.current;
      if (!pinned || !pinned.pending) {
        return;
      }
      finalizeLanding(pinned.token, 'scrollend');
    };

    const attachScrollListeners = () => {
      if (scrollListenersAttached) {
        return;
      }
      scrollListenersAttached = true;
      window.addEventListener('scroll', handleScroll, { passive: true });
      window.addEventListener('resize', handleResize);
      if (supportsScrollEnd) {
        window.addEventListener('scrollend', handleScrollEnd);
      }
    };

    const detachScrollListeners = () => {
      if (!scrollListenersAttached) {
        return;
      }
      scrollListenersAttached = false;
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      if (supportsScrollEnd) {
        window.removeEventListener('scrollend', handleScrollEnd);
      }
    };

    const handleMobileOpenChange = (open: boolean) => {
      if (isDesktop) {
        if (!open) {
          // 幅切替直後のコミット済み DOM に対して現在の見出し座標でピンを再評価する
          reevaluatePinAndSync();
        }
        return;
      }
      if (open) {
        attachScrollListeners();
        // 展開 DOM コミット後に現在の見出し座標でピンを再評価して現在位置を同期する
        reevaluatePinAndSync();
        return;
      }
      cancelScrollRaf();
      detachScrollListeners();
    };
    syncMobileOpenRef.current = handleMobileOpenChange;

    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        isDesktop = true;
        cancelScrollRaf();
        cancelMountRaf();
        attachScrollListeners();
        if (mobileOpenRef.current) {
          setMobileOpen(false);
          return;
        }
        reevaluatePinAndSync();
        return;
      }
      isDesktop = false;
      cancelScrollRaf();
      cancelMountRaf();
      cancelLandingRafs();
      if (!mobileOpenRef.current) {
        detachScrollListeners();
        pinnedRef.current = null;
        return;
      }
      reevaluatePinAndSync();
    };

    desktopMql.addEventListener('change', handleMediaChange);
    window.addEventListener('hashchange', handleHashChange);

    if (isDesktop || mobileOpenRef.current) {
      attachScrollListeners();
    }

    const initialHashId = decodeHashFragment(window.location.hash);
    if (initialHashId && idSet.has(initialHashId)) {
      startPin(initialHashId);
    } else if (isDesktop) {
      mountRafId = requestAnimationFrame(() => {
        mountRafId = null;
        updateActiveFromScroll();
      });
    } else if (mobileOpenRef.current) {
      reevaluatePinAndSync();
    }

    return () => {
      desktopMql.removeEventListener('change', handleMediaChange);
      window.removeEventListener('hashchange', handleHashChange);
      detachScrollListeners();
      cancelScrollRaf();
      cancelMountRaf();
      cancelLandingRafs();
      if (startPinRef.current === startPin) {
        startPinRef.current = null;
      }
      if (syncMobileOpenRef.current === handleMobileOpenChange) {
        syncMobileOpenRef.current = null;
      }
    };
  }, [items, setActive]);

  useEffect(() => {
    mobileOpenRef.current = mobileOpen;
    if (previousMobileOpenRef.current === mobileOpen) {
      return;
    }
    previousMobileOpenRef.current = mobileOpen;
    syncMobileOpenRef.current?.(mobileOpen);
  }, [mobileOpen]);

  if (items.length === 0) {
    return null;
  }

  const groups = groupTocItems(items);

  const handleLinkClick = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    // Do not preventDefault: let the browser update the hash and scroll natively.
    const startPin = startPinRef.current;
    if (startPin) {
      startPin(id);
    } else {
      setActive(id);
    }

    if (!window.matchMedia(DESKTOP_MEDIA_QUERY).matches && mobileOpen) {
      setMobileOpen(false);
      requestAnimationFrame(() => {
        const target = document.getElementById(id);
        if (!target) {
          return;
        }
        if (typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ block: 'start' });
        }
        if (!target.hasAttribute('tabindex')) {
          target.setAttribute('tabindex', '-1');
        }
        target.focus({ preventScroll: true });
      });
    }
  };

  const handleNavKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.key === 'Escape' &&
      mobileOpen &&
      !window.matchMedia(DESKTOP_MEDIA_QUERY).matches
    ) {
      event.preventDefault();
      setMobileOpen(false);
      toggleButtonRef.current?.focus();
    }
  };

  const renderLink = (item: TableOfContentsItem) => {
    const isActive = activeId === item.id;
    return (
      <a
        href={`#${item.id}`}
        aria-current={isActive ? 'location' : undefined}
        className={`${TOC_LINK_BASE_CLASS} ${
          isActive ? TOC_LINK_ACTIVE_CLASS : TOC_LINK_INACTIVE_CLASS
        }`}
        onClick={(event) => handleLinkClick(event, item.id)}
      >
        {item.text}
      </a>
    );
  };

  return (
    <nav
      aria-labelledby={titleId}
      className="lg:sticky lg:top-24"
      onKeyDown={handleNavKeyDown}
    >
      <div
        ref={scrollContainerRef}
        className="max-h-[calc(100dvh-8rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-4 shadow-none"
      >
        <p
          id={titleId}
          className="hidden border-b border-border pb-2 text-sm leading-[1.4] font-semibold text-foreground lg:block"
        >
          {title}
        </p>
        <button
          ref={toggleButtonRef}
          type="button"
          aria-expanded={mobileOpen}
          aria-controls={listId}
          onClick={() => setMobileOpen((prev) => !prev)}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-sm text-left text-sm leading-[1.4] font-semibold text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:hidden"
        >
          <span>{title}</span>
          <IconChevronDown
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
              mobileOpen && 'rotate-180'
            )}
          />
        </button>
        <ol
          id={listId}
          className={
            mobileOpen
              ? 'mt-3 flex flex-col gap-0.5 border-t border-border pt-3 lg:border-t-0 lg:pt-0'
              : 'hidden flex-col gap-0.5 lg:mt-3 lg:flex'
          }
        >
          {groups.map((group) => (
            <li key={group.item.id}>
              {renderLink(group.item)}
              {group.children.length > 0 ? (
                <ol className="mt-0.5 flex flex-col gap-0.5 pl-4">
                  {group.children.map((child) => (
                    <li key={child.id}>{renderLink(child)}</li>
                  ))}
                </ol>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
