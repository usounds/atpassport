// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import {
  DEFAULT_ANCHOR_TOP,
  DESKTOP_MEDIA_QUERY,
  TableOfContents,
  decodeHashFragment,
  getAnchorTop,
  isAtBottom,
  isHeadingPinnable,
  pickActiveId,
  shouldReleasePin,
  type TableOfContentsItem,
} from '../TableOfContents';

type RafController = {
  flushFrame: () => void;
  pendingCallbacks: () => FrameRequestCallback[];
};

type MediaController = {
  matchMedia: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  emitChange: (matches: boolean) => void;
};

let rafCounter = 0;
let rafQueue = new Map<number, FrameRequestCallback>();
let rafController: RafController;
let mediaController: MediaController;

const ITEMS: TableOfContentsItem[] = [
  { id: 'section-a', text: 'セクションA', level: 2 },
  { id: 'section-a-1', text: 'サブA1', level: 3 },
  { id: 'section-b', text: 'セクションB', level: 2 },
];

function stubAnimationFrames(): RafController {
  rafCounter = 0;
  rafQueue = new Map();
  const request = vi.fn((callback: FrameRequestCallback) => {
    rafCounter += 1;
    rafQueue.set(rafCounter, callback);
    return rafCounter;
  });
  const cancel = vi.fn((id: number) => {
    rafQueue.delete(id);
  });
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  return {
    flushFrame: () => {
      const callbacks = [...rafQueue.values()];
      rafQueue.clear();
      for (const callback of callbacks) {
        callback(0);
      }
    },
    pendingCallbacks: () => [...rafQueue.values()],
  };
}

function stubMatchMedia(initialMatches: boolean): MediaController {
  let matches = initialMatches;
  const changeListeners = new Set<(event: MediaQueryListEvent) => void>();
  const addEventListener = vi.fn(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'change' && typeof listener === 'function') {
        changeListeners.add(listener as (event: MediaQueryListEvent) => void);
      }
    },
  );
  const removeEventListener = vi.fn(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'change' && typeof listener === 'function') {
        changeListeners.delete(listener as (event: MediaQueryListEvent) => void);
      }
    },
  );
  const mql = {
    get matches() {
      return matches;
    },
    media: DESKTOP_MEDIA_QUERY,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener,
    removeEventListener,
    dispatchEvent: vi.fn(() => true),
  };
  const matchMedia = vi.fn((_query: string) => mql as unknown as MediaQueryList);
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    matchMedia,
    addEventListener,
    removeEventListener,
    emitChange: (nextMatches: boolean) => {
      matches = nextMatches;
      const event = {
        matches: nextMatches,
        media: DESKTOP_MEDIA_QUERY,
      } as MediaQueryListEvent;
      for (const listener of [...changeListeners]) {
        listener(event);
      }
    },
  };
}

function setWindowMetrics(scrollY: number, innerHeight = 720, scrollHeight = 2000) {
  Object.defineProperty(window, 'scrollY', {
    configurable: true,
    writable: true,
    value: scrollY,
  });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    writable: true,
    value: innerHeight,
  });
  Object.defineProperty(document.documentElement, 'scrollHeight', {
    configurable: true,
    writable: true,
    value: scrollHeight,
  });
}

function createRect(top: number): DOMRect {
  return {
    top,
    bottom: top + 100,
    left: 0,
    right: 100,
    width: 100,
    height: 100,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function addHeading(id: string, initialTop: number) {
  const element = document.createElement('div');
  element.id = id;
  let top = initialTop;
  const getBoundingClientRect = vi.fn(() => createRect(top));
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: getBoundingClientRect,
  });
  document.body.appendChild(element);
  return {
    element,
    setTop(nextTop: number) {
      top = nextTop;
    },
    getBoundingClientRect,
  };
}

function enableScrollEndSupport() {
  Object.defineProperty(window, 'onscrollend', {
    configurable: true,
    writable: true,
    value: null,
  });
}

function getLinks(container: HTMLElement): HTMLAnchorElement[] {
  return Array.from(container.querySelectorAll<HTMLAnchorElement>('nav a'));
}

function getLink(container: HTMLElement, href: string): HTMLAnchorElement {
  const link = getLinks(container).find((anchor) => anchor.getAttribute('href') === href);
  if (!link) {
    throw new Error(`Link not found: ${href}`);
  }
  return link;
}

function getToggleButton(container: HTMLElement): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>('nav button[aria-expanded]');
  if (!button) {
    throw new Error('Toggle button not found');
  }
  return button;
}

function openMobileToc(container: HTMLElement): HTMLButtonElement {
  const toggle = getToggleButton(container);
  if (toggle.getAttribute('aria-expanded') !== 'true') {
    fireEvent.click(toggle);
  }
  return toggle;
}

function pinMobileHeadingByClick(container: HTMLElement, href: string) {
  const toggle = openMobileToc(container);
  const notCanceled = clickLink(getLink(container, href));
  expect(notCanceled).toBe(true);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  act(() => {
    rafController.flushFrame();
  });
  act(() => {
    rafController.flushFrame();
  });
}

function getActiveLinks(container: HTMLElement): HTMLAnchorElement[] {
  return Array.from(
    container.querySelectorAll<HTMLAnchorElement>('nav a[aria-current="location"]'),
  );
}

function getActiveTexts(container: HTMLElement): string[] {
  return getActiveLinks(container).map((anchor) => anchor.textContent ?? '');
}

function clickLink(link: HTMLAnchorElement) {
  const href = link.getAttribute('href');
  if (href) {
    // Keep the URL hash aligned so jsdom does not emit an extra hashchange during the click.
    window.history.replaceState(null, '', href);
  }
  return fireEvent.click(link);
}

beforeEach(() => {
  mediaController = stubMatchMedia(false);
  rafController = stubAnimationFrames();
  setWindowMetrics(0, 720, 2000);
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  delete (window as unknown as Record<string, unknown>).onscrollend;
  window.history.replaceState(null, '', '/');
});

describe('TableOfContents pure functions', () => {
  describe('isHeadingPinnable', () => {
    it.each([
      ['anchor position exactly', 96, 720, false, 96, true],
      ['32px below anchor', 128, 720, false, 96, true],
      ['32px above anchor', 64, 720, false, 96, true],
      ['far below anchor, not at bottom', 300, 720, false, 96, false],
      ['far below anchor, at bottom', 300, 720, true, 96, true],
      ['above viewport, at bottom', -100, 720, true, 96, false],
      ['below viewport, at bottom', 800, 720, true, 96, false],
      ['top boundary -32, at bottom', -32, 720, true, 96, true],
      ['top boundary viewportHeight, at bottom', 720, 720, true, 96, true],
      ['top boundary viewportHeight + 1, at bottom', 721, 720, true, 96, false],
      ['custom anchor exact', 120, 720, false, 120, true],
      ['custom anchor 30px below', 150, 720, false, 120, true],
      ['custom anchor 40px below', 160, 720, false, 120, false],
    ])('%s', (_label, top, viewportHeight, atBottom, anchorTop, expected) => {
      expect(isHeadingPinnable(top, viewportHeight, atBottom, anchorTop)).toBe(expected);
    });
  });

  describe('getAnchorTop', () => {
    it.each([
      ['16px', 96],
      ['20px', 120],
      ['', 96],
      ['NaN', 96],
      ['0px', 96],
    ])('maps root font size %s to %d', (fontSize, expected) => {
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({
        fontSize,
      } as CSSStyleDeclaration);
      expect(getAnchorTop()).toBe(expected);
    });

    it('falls back to DEFAULT_ANCHOR_TOP when document is undefined', () => {
      vi.stubGlobal('document', undefined);
      expect(getAnchorTop()).toBe(DEFAULT_ANCHOR_TOP);
      vi.unstubAllGlobals();
    });
  });

  describe('decodeHashFragment', () => {
    it('returns null when there is no fragment', () => {
      expect(decodeHashFragment('')).toBeNull();
      expect(decodeHashFragment('#')).toBeNull();
      expect(decodeHashFragment('foo')).toBeNull();
    });

    it('strips the leading hash', () => {
      expect(decodeHashFragment('#foo')).toBe('foo');
    });

    it('decodes percent-encoded Japanese fragments', () => {
      expect(decodeHashFragment('#2-2-sdk%E3%82%92%E4%BD%BF%E3%81%86%E5%A0%B4%E5%90%88')).toBe(
        '2-2-sdkを使う場合',
      );
    });

    it('falls back to the raw string for malformed percent sequences', () => {
      expect(decodeHashFragment('#%')).toBe('%');
      expect(decodeHashFragment('#%E0%A4%A')).toBe('%E0%A4%A');
    });
  });

  describe('isAtBottom', () => {
    it('is true when the viewport reaches the bottom within 2px', () => {
      setWindowMetrics(100, 720, 822);
      expect(isAtBottom()).toBe(true);
    });

    it('is false when the viewport is more than 2px from the bottom', () => {
      setWindowMetrics(100, 720, 823);
      expect(isAtBottom()).toBe(false);
    });
  });

  describe('pickActiveId', () => {
    it('returns null for no items', () => {
      expect(pickActiveId({ ids: [], tops: [], atBottom: false, threshold: 112 })).toBeNull();
    });

    it('returns the last item when at the bottom', () => {
      expect(
        pickActiveId({
          ids: ['a', 'b', 'c'],
          tops: [900, 1000, 1200],
          atBottom: true,
          threshold: 112,
        }),
      ).toBe('c');
    });

    it('returns the first item when every heading is below the threshold', () => {
      expect(
        pickActiveId({
          ids: ['a', 'b', 'c'],
          tops: [200, 300, 400],
          atBottom: false,
          threshold: 112,
        }),
      ).toBe('a');
    });

    it('returns the last heading at or above the threshold, including the boundary', () => {
      expect(
        pickActiveId({
          ids: ['a', 'b', 'c', 'd'],
          tops: [0, 100, 112, 113],
          atBottom: false,
          threshold: 112,
        }),
      ).toBe('c');
    });

    it('returns the first item when the only matching heading is the first one', () => {
      expect(
        pickActiveId({
          ids: ['a', 'b', 'c'],
          tops: [50, 150, 250],
          atBottom: false,
          threshold: 112,
        }),
      ).toBe('a');
    });
  });

  describe('shouldReleasePin', () => {
    it.each([
      [100, 100, false],
      [108, 100, false],
      [92, 100, false],
      [109, 100, true],
      [91, 100, true],
    ])('scrollY %d vs landingY %d release=%s', (scrollY, landingY, expected) => {
      expect(shouldReleasePin(scrollY, landingY)).toBe(expected);
    });
  });
});

describe('TableOfContents component', () => {
  it('renders nothing when items is empty', () => {
    const { container } = render(<TableOfContents items={[]} title="目次" />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nested ordered lists and links in heading order', () => {
    const items: TableOfContentsItem[] = [
      { id: 'intro-h3', text: '導入H3', level: 3 },
      { id: 'sec-1', text: '見出し1', level: 2 },
      { id: 'sec-1-1', text: '小見出し1-1', level: 3 },
      { id: 'sec-1-2', text: '小見出し1-2', level: 3 },
      { id: 'sec-2', text: '見出し2', level: 2 },
    ];
    const { container } = render(<TableOfContents items={items} title="目次" />);

    const rootList = container.querySelector('nav > div > ol');
    expect(rootList).not.toBeNull();
    const rootItems = Array.from(rootList?.children ?? []);
    expect(rootItems).toHaveLength(3);

    // A leading H3 becomes a root item with no nested list.
    const leadingLink = rootItems[0]?.querySelector('a');
    expect(leadingLink?.textContent).toBe('導入H3');
    expect(leadingLink?.getAttribute('href')).toBe('#intro-h3');
    expect(rootItems[0]?.querySelector('ol')).toBeNull();

    // An H2 owns a nested <ol> directly beneath its <li> for following H3s.
    const h2Item = rootItems[1];
    const h2Link = h2Item?.querySelector('a');
    expect(h2Link?.textContent).toBe('見出し1');
    expect(h2Link?.getAttribute('href')).toBe('#sec-1');
    const nestedList = h2Item?.querySelector('ol');
    expect(nestedList).not.toBeNull();
    const nestedItems = Array.from(nestedList?.children ?? []);
    expect(nestedItems).toHaveLength(2);
    expect(nestedItems[0]?.querySelector('a')?.getAttribute('href')).toBe('#sec-1-1');
    expect(nestedItems[0]?.querySelector('a')?.textContent).toBe('小見出し1-1');
    expect(nestedItems[1]?.querySelector('a')?.getAttribute('href')).toBe('#sec-1-2');
    expect(nestedItems[1]?.querySelector('a')?.textContent).toBe('小見出し1-2');

    const trailingLink = rootItems[2]?.querySelector('a');
    expect(trailingLink?.textContent).toBe('見出し2');
    expect(trailingLink?.getAttribute('href')).toBe('#sec-2');
    expect(rootItems[2]?.querySelector('ol')).toBeNull();

    expect(getLinks(container).map((anchor) => anchor.textContent)).toEqual([
      '導入H3',
      '見出し1',
      '小見出し1-1',
      '小見出し1-2',
      '見出し2',
    ]);
  });

  it('marks only the first item as current in the initial SSR output even with a hash', () => {
    window.history.replaceState(null, '', '#section-b');
    const html = renderToString(<TableOfContents items={ITEMS} title="目次" />);
    const parsed = document.createElement('div');
    parsed.innerHTML = html;
    const active = getActiveLinks(parsed);
    expect(active).toHaveLength(1);
    expect(active[0]?.textContent).toBe('セクションA');
    expect(active[0]?.getAttribute('href')).toBe('#section-a');
  });

  it('moves aria-current to the matching heading after mount when the hash is valid', () => {
    window.history.replaceState(null, '', '#section-b');
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    expect(getActiveTexts(container)).toEqual(['セクションB']);
  });

  it('matches an encoded Japanese hash after mount', () => {
    window.history.replaceState(
      null,
      '',
      '#2-2-sdk%E3%82%92%E4%BD%BF%E3%81%86%E5%A0%B4%E5%90%88',
    );
    const items: TableOfContentsItem[] = [
      { id: '2-2-sdkを使う場合', text: 'SDKを使う場合', level: 2 },
      { id: 'other', text: 'その他', level: 2 },
    ];
    const { container } = render(<TableOfContents items={items} title="目次" />);
    expect(getActiveTexts(container)).toEqual(['SDKを使う場合']);
  });

  it('does not prevent default on click and updates active immediately', () => {
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    const linkB = getLink(container, '#section-b');

    const notCanceled = clickLink(linkB);

    expect(notCanceled).toBe(true);
    expect(getActiveTexts(container)).toEqual(['セクションB']);
    expect(linkB).toHaveAttribute('aria-current', 'location');
  });

  it('queries the desktop media query, attaches scroll listeners on desktop, and removes them on unmount', () => {
    const media = stubMatchMedia(true);
    mediaController = media;
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const { unmount } = render(<TableOfContents items={ITEMS} title="目次" />);

    expect(media.matchMedia).toHaveBeenCalledWith(DESKTOP_MEDIA_QUERY);
    const scrollAdd = addSpy.mock.calls.find(([type]) => type === 'scroll');
    expect(scrollAdd).toBeDefined();
    const scrollHandler = scrollAdd?.[1];
    expect(typeof scrollHandler).toBe('function');

    unmount();

    const scrollRemove = removeSpy.mock.calls.find(
      ([type, handler]) => type === 'scroll' && handler === scrollHandler,
    );
    expect(scrollRemove).toBeDefined();
    expect(media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('subscribes only to hashchange while mobile and closed, and attaches/detaches scroll listeners on open/close', () => {
    enableScrollEndSupport();
    const media = stubMatchMedia(false);
    mediaController = media;
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const { container, unmount } = render(<TableOfContents items={ITEMS} title="目次" />);

    expect(media.matchMedia).toHaveBeenCalledWith(DESKTOP_MEDIA_QUERY);
    const addedTypes = () => addSpy.mock.calls.map(([type]) => type);
    expect(addedTypes()).toContain('hashchange');
    expect(addedTypes()).not.toContain('scroll');
    expect(addedTypes()).not.toContain('resize');
    expect(addedTypes()).not.toContain('scrollend');
    const hashChangeHandler = addSpy.mock.calls.find(([type]) => type === 'hashchange')?.[1];
    expect(typeof hashChangeHandler).toBe('function');

    const toggle = getToggleButton(container);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const scrollHandler = addSpy.mock.calls.find(([type]) => type === 'scroll')?.[1];
    const resizeHandler = addSpy.mock.calls.find(([type]) => type === 'resize')?.[1];
    const scrollEndHandler = addSpy.mock.calls.find(([type]) => type === 'scrollend')?.[1];
    expect(typeof scrollHandler).toBe('function');
    expect(typeof resizeHandler).toBe('function');
    expect(typeof scrollEndHandler).toBe('function');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    expect(
      removeSpy.mock.calls.find(([type, handler]) => type === 'scroll' && handler === scrollHandler)
    ).toBeDefined();
    expect(
      removeSpy.mock.calls.find(([type, handler]) => type === 'resize' && handler === resizeHandler)
    ).toBeDefined();
    expect(
      removeSpy.mock.calls.find(
        ([type, handler]) => type === 'scrollend' && handler === scrollEndHandler
      )
    ).toBeDefined();
    expect(removeSpy.mock.calls.some(([type]) => type === 'hashchange')).toBe(false);

    unmount();

    expect(
      removeSpy.mock.calls.find(
        ([type, handler]) => type === 'hashchange' && handler === hashChangeHandler
      )
    ).toBeDefined();
    expect(media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('attaches scroll listeners when the media query changes from mobile to desktop', () => {
    const media = stubMatchMedia(false);
    mediaController = media;
    const addSpy = vi.spyOn(window, 'addEventListener');

    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    expect(addSpy.mock.calls.some(([type]) => type === 'scroll')).toBe(false);

    act(() => {
      media.emitChange(true);
    });

    expect(addSpy.mock.calls.some(([type]) => type === 'scroll')).toBe(true);
    expect(getActiveTexts(container).length).toBe(1);
  });

  it('resets mobileOpen when switching from mobile to desktop and detaches scroll listeners when switching back', () => {
    enableScrollEndSupport();
    const media = stubMatchMedia(false);
    mediaController = media;
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const { container, unmount } = render(<TableOfContents items={ITEMS} title="目次" />);
    const toggle = getToggleButton(container);
    const list = container.querySelector('nav ol');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(list?.className).not.toContain('hidden');

    act(() => {
      media.emitChange(true);
    });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(list?.className).toContain('hidden');
    expect(addSpy.mock.calls.some(([type]) => type === 'scroll')).toBe(true);
    expect(addSpy.mock.calls.some(([type]) => type === 'resize')).toBe(true);
    expect(addSpy.mock.calls.some(([type]) => type === 'scrollend')).toBe(true);

    act(() => {
      media.emitChange(false);
    });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(removeSpy.mock.calls.some(([type]) => type === 'scroll')).toBe(true);
    expect(removeSpy.mock.calls.some(([type]) => type === 'resize')).toBe(true);
    expect(removeSpy.mock.calls.some(([type]) => type === 'scrollend')).toBe(true);
    expect(removeSpy.mock.calls.some(([type]) => type === 'hashchange')).toBe(false);

    unmount();

    expect(removeSpy.mock.calls.some(([type]) => type === 'hashchange')).toBe(true);
  });

  it('synchronizes the active heading after reopening the mobile TOC following a manual scroll', () => {
    stubMatchMedia(false);
    setWindowMetrics(0, 720, 2000);
    const headingA = addHeading('section-a', 0);
    const headingB = addHeading('section-b', 300);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    const toggle = getToggleButton(container);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(getActiveTexts(container)).toEqual(['セクションA']);

    // Manual page scroll while closed: scroll listeners are detached so the active heading stays.
    setWindowMetrics(500, 720, 2000);
    headingA.setTop(-400);
    headingB.setTop(100);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      rafController.flushFrame();
    });
    expect(getActiveTexts(container)).toEqual(['セクションA']);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    // Once open, the scroll listener is active and updates the current heading.
    headingA.setTop(0);
    headingB.setTop(300);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      rafController.flushFrame();
    });
    expect(getActiveTexts(container)).toEqual(['セクションA']);
  });

  it('updates the active heading on hashchange back/forward while mobile and closed', () => {
    stubMatchMedia(false);
    setWindowMetrics(400, 720, 2000);
    const headingA = addHeading('section-a', 0);
    const headingB = addHeading('section-b', 96);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    expect(getToggleButton(container)).toHaveAttribute('aria-expanded', 'false');
    expect(getActiveTexts(container)).toEqual(['セクションA']);

    // Forward navigation to #section-b.
    window.history.replaceState(null, '', '#section-b');
    act(() => {
      window.dispatchEvent(new Event('hashchange'));
    });
    expect(getActiveTexts(container)).toEqual(['セクションB']);
    act(() => {
      rafController.flushFrame();
    });
    act(() => {
      rafController.flushFrame();
    });
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    // Back navigation to a URL without a TOC hash falls back to scrollspy.
    window.history.replaceState(null, '', '/');
    headingA.setTop(0);
    headingB.setTop(300);
    act(() => {
      window.dispatchEvent(new Event('hashchange'));
    });
    expect(getActiveTexts(container)).toEqual(['セクションA']);
  });

  it('finalizes the landing once after two animation frames and ignores a delayed scrollend', () => {
    enableScrollEndSupport();
    stubMatchMedia(true);
    const headingB = addHeading('section-b', 96);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);

    // Flush the desktop mount-time active heading calculation.
    act(() => {
      rafController.flushFrame();
    });
    headingB.getBoundingClientRect.mockClear();

    const linkB = getLink(container, '#section-b');
    clickLink(linkB);
    expect(headingB.getBoundingClientRect).not.toHaveBeenCalled();

    act(() => {
      rafController.flushFrame();
    });
    expect(headingB.getBoundingClientRect).not.toHaveBeenCalled();

    act(() => {
      rafController.flushFrame();
    });
    expect(headingB.getBoundingClientRect).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new Event('scrollend'));
    });
    expect(headingB.getBoundingClientRect).toHaveBeenCalledTimes(1);
  });

  it('ignores a stale landing callback from a previous pin', () => {
    enableScrollEndSupport();
    stubMatchMedia(true);
    const headingA = addHeading('section-a', 96);
    const headingB = addHeading('section-b', 96);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);

    act(() => {
      rafController.flushFrame();
    });
    headingA.getBoundingClientRect.mockClear();
    headingB.getBoundingClientRect.mockClear();

    clickLink(getLink(container, '#section-a'));
    act(() => {
      rafController.flushFrame();
    });
    const staleCallback = rafController.pendingCallbacks()[0];
    expect(staleCallback).toBeDefined();

    clickLink(getLink(container, '#section-b'));
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    // The old pin's second animation-frame callback arrives after the new pin started.
    act(() => {
      staleCallback?.(0);
    });
    expect(headingA.getBoundingClientRect).not.toHaveBeenCalled();
    expect(headingB.getBoundingClientRect).not.toHaveBeenCalled();

    act(() => {
      rafController.flushFrame();
    });
    act(() => {
      rafController.flushFrame();
    });
    expect(headingA.getBoundingClientRect).not.toHaveBeenCalled();
    expect(headingB.getBoundingClientRect).toHaveBeenCalledTimes(1);
    expect(getActiveTexts(container)).toEqual(['セクションB']);
  });

  it('releases the pin without crashing when the heading element is missing', () => {
    stubMatchMedia(false);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);

    clickLink(getLink(container, '#section-b'));
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    act(() => {
      rafController.flushFrame();
    });
    act(() => {
      rafController.flushFrame();
    });

    expect(getActiveTexts(container)).toEqual(['セクションA']);
  });

  it('releases a pin when the page scroll leaves landingY and ignores TOC-internal scroll events', () => {
    stubMatchMedia(true);
    setWindowMetrics(400, 720, 2000);
    const headingA = addHeading('section-a', 0);
    const headingB = addHeading('section-b', 96);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);

    act(() => {
      rafController.flushFrame();
    });
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    clickLink(getLink(container, '#section-b'));
    act(() => {
      rafController.flushFrame();
    });
    act(() => {
      rafController.flushFrame();
    });

    // After landing, ordinary scrollspy would pick heading A if the pin were released.
    headingB.setTop(200);
    void headingA;

    const tocScrollContainer = container.querySelector('nav > div');
    expect(tocScrollContainer).not.toBeNull();

    setWindowMetrics(500, 720, 2000);

    // Scrolling inside the TOC container itself must be ignored.
    act(() => {
      tocScrollContainer?.dispatchEvent(new Event('scroll', { bubbles: true }));
      rafController.flushFrame();
    });
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    // 8px away from landingY is still pinned.
    setWindowMetrics(408, 720, 2000);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      rafController.flushFrame();
    });
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    // 9px away releases the pin and returns to normal scrollspy.
    setWindowMetrics(409, 720, 2000);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      rafController.flushFrame();
    });
    expect(getActiveTexts(container)).toEqual(['セクションA']);
  });

  it('re-evaluates the pin on mobile re-expansion when heading coordinates move out of range without a scroll change', () => {
    stubMatchMedia(false);
    setWindowMetrics(400, 720, 2000);
    const headingA = addHeading('section-a', 0);
    const headingB = addHeading('section-b', 96);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);

    pinMobileHeadingByClick(container, '#section-b');
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    const toggle = getToggleButton(container);

    // Within pin range (128 is 32px from anchor top 96): reopening keeps the pin active.
    headingA.setTop(0);
    headingB.setTop(128);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(getActiveTexts(container)).toEqual(['セクションB']);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    // Out of pin range (300) while scrollY stays at landingY: reopening releases the pin.
    headingB.setTop(300);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(getActiveTexts(container)).toEqual(['セクションA']);
  });

  it('re-evaluates the pin on resize when heading coordinates move out of range without a scroll change', () => {
    stubMatchMedia(false);
    setWindowMetrics(400, 720, 2000);
    const headingA = addHeading('section-a', 0);
    const headingB = addHeading('section-b', 96);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);

    pinMobileHeadingByClick(container, '#section-b');
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    const toggle = openMobileToc(container);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    headingA.setTop(0);
    headingB.setTop(128);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    headingB.setTop(300);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(getActiveTexts(container)).toEqual(['セクションA']);
  });

  it('re-evaluates the pin on Mobile to Desktop switch when heading coordinates move out of range without a scroll change', () => {
    const media = stubMatchMedia(false);
    mediaController = media;
    setWindowMetrics(400, 720, 2000);
    const headingA = addHeading('section-a', 0);
    const headingB = addHeading('section-b', 96);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);

    pinMobileHeadingByClick(container, '#section-b');
    expect(getActiveTexts(container)).toEqual(['セクションB']);

    headingA.setTop(0);
    headingB.setTop(300);
    act(() => {
      media.emitChange(true);
    });
    expect(getActiveTexts(container)).toEqual(['セクションA']);
  });

  it('keeps the pin on Mobile to Desktop switch when the heading remains pinnable', () => {
    const media = stubMatchMedia(false);
    mediaController = media;
    setWindowMetrics(400, 720, 2000);
    const headingA = addHeading('section-a', 0);
    const headingB = addHeading('section-b', 96);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);

    pinMobileHeadingByClick(container, '#section-b');

    headingA.setTop(0);
    headingB.setTop(120);
    act(() => {
      media.emitChange(true);
    });
    expect(getActiveTexts(container)).toEqual(['セクションB']);
  });

  it('closes the mobile TOC and focuses the heading on the next frame after an unmodified click', () => {
    stubMatchMedia(false);
    setWindowMetrics(400, 720, 2000);
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.id = 'section-b';
    heading.tabIndex = -1;
    Object.defineProperty(heading, 'getBoundingClientRect', {
      configurable: true,
      value: vi.fn(() => createRect(96)),
    });
    const scrollIntoView = vi.fn();
    Object.defineProperty(heading, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoView,
    });
    const focusSpy = vi.spyOn(heading, 'focus');
    const nextFocusable = document.createElement('a');
    nextFocusable.href = '/handles';
    nextFocusable.textContent = 'ハンドル一覧';
    section.appendChild(heading);
    section.appendChild(nextFocusable);
    document.body.appendChild(section);

    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    const toggle = openMobileToc(container);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const linkB = getLink(container, '#section-b');
    linkB.focus();
    const notCanceled = clickLink(linkB);

    expect(notCanceled).toBe(true);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(getActiveTexts(container)).toEqual(['セクションB']);
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(focusSpy).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(heading);

    act(() => {
      rafController.flushFrame();
    });

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    expect(scrollIntoView.mock.invocationCallOrder[0]).toBeLessThan(
      focusSpy.mock.invocationCallOrder[0]
    );
    expect(document.activeElement).toBe(heading);
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(
      heading.compareDocumentPosition(nextFocusable) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    // The section's first focusable element follows the heading in DOM order.
    const nextFocusableAfterHeading = Array.from(
      section.querySelectorAll<HTMLElement>('a[href], button, input, [tabindex]')
    ).find(
      (element) =>
        element !== heading &&
        (heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    );
    expect(nextFocusableAfterHeading).toBe(nextFocusable);
  });

  it.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['non-primary button', { button: 1 }],
  ] as Array<[string, MouseEventInit]>)(
    'keeps the mobile TOC open and does not move focus on a %s modified click',
    (_label, init) => {
      stubMatchMedia(false);
      setWindowMetrics(400, 720, 2000);
      const heading = document.createElement('h3');
      heading.id = 'section-b';
      heading.tabIndex = -1;
      Object.defineProperty(heading, 'getBoundingClientRect', {
        configurable: true,
        value: vi.fn(() => createRect(300)),
      });
      const scrollIntoView = vi.fn();
      Object.defineProperty(heading, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value: scrollIntoView,
      });
      const focusSpy = vi.spyOn(heading, 'focus');
      document.body.appendChild(heading);

      const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
      const toggle = openMobileToc(container);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(getActiveTexts(container)).toEqual(['セクションA']);

      const linkB = getLink(container, '#section-b');
      window.history.replaceState(null, '', '#section-b');
      const notCanceled = fireEvent.click(linkB, init);

      expect(notCanceled).toBe(true);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(getActiveTexts(container)).toEqual(['セクションA']);

      act(() => {
        rafController.flushFrame();
      });
      act(() => {
        rafController.flushFrame();
      });

      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(focusSpy).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(heading);
    }
  );

  it('closes the mobile TOC and returns focus to the toggle on Escape', () => {
    stubMatchMedia(false);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    const toggle = openMobileToc(container);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const linkB = getLink(container, '#section-b');
    linkB.focus();
    expect(document.activeElement).toBe(linkB);

    fireEvent.keyDown(linkB, { key: 'Escape' });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(toggle);
  });

  it('does not handle Escape when the mobile TOC is closed', () => {
    stubMatchMedia(false);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    const toggle = getToggleButton(container);
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();

    const nav = container.querySelector('nav');
    expect(nav).not.toBeNull();
    fireEvent.keyDown(nav as HTMLElement, { key: 'Escape' });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(outside);
  });

  it('does not close the TOC or return focus to the toggle on Escape at desktop width', () => {
    stubMatchMedia(true);
    const { container } = render(<TableOfContents items={ITEMS} title="目次" />);
    act(() => {
      rafController.flushFrame();
    });
    const toggle = getToggleButton(container);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const linkB = getLink(container, '#section-b');
    linkB.focus();
    expect(document.activeElement).toBe(linkB);

    fireEvent.keyDown(linkB, { key: 'Escape' });

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(linkB);
    expect(document.activeElement).not.toBe(toggle);
  });
});
