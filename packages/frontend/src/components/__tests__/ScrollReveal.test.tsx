// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { ScrollReveal } from '../ScrollReveal';

interface FakeObserver {
  callback: IntersectionObserverCallback;
  observe: ReturnType<typeof vi.fn>;
  unobserve: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

let observers: FakeObserver[] = [];

function stubIntersectionObserver() {
  const FakeIntersectionObserver = class {
    callback: IntersectionObserverCallback;
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
    takeRecords = vi.fn(() => []);
    root = null;
    rootMargin = '';
    thresholds = [];
    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
      observers.push(this);
    }
  };
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
}

function mockMatchMedia(matches: boolean) {
  const matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  vi.stubGlobal('matchMedia', matchMedia);
}

function createRevealElements(tops: number[]) {
  return tops.map((top) => {
    const el = document.createElement('div');
    el.setAttribute('data-reveal', '');
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      top,
      bottom: top + 100,
      left: 0,
      right: 100,
      width: 100,
      height: 100,
      x: 0,
      y: top,
      toJSON: () => ({}),
    } as DOMRect);
    document.body.appendChild(el);
    return el;
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  observers = [];
});

describe('ScrollReveal', () => {
  it('hides off-screen elements and reveals them once they intersect', () => {
    stubIntersectionObserver();
    mockMatchMedia(false);
    const [el] = createRevealElements([2000]);

    const { unmount } = render(<ScrollReveal />);

    expect(el).toHaveAttribute('data-reveal-state', 'hidden');
    expect(observers).toHaveLength(1);
    const observer = observers[0];
    expect(observer.observe).toHaveBeenCalledWith(el);

    act(() => {
      observer.callback(
        [{ isIntersecting: false, target: el } as unknown as IntersectionObserverEntry],
        observer as unknown as IntersectionObserver,
      );
    });
    expect(el).toHaveAttribute('data-reveal-state', 'hidden');

    act(() => {
      observer.callback(
        [{ isIntersecting: true, target: el } as unknown as IntersectionObserverEntry],
        observer as unknown as IntersectionObserver,
      );
    });
    expect(el).toHaveAttribute('data-reveal-state', 'visible');
    expect(observer.unobserve).toHaveBeenCalledWith(el);

    act(() => {
      observer.callback(
        [{ isIntersecting: false, target: el } as unknown as IntersectionObserverEntry],
        observer as unknown as IntersectionObserver,
      );
    });
    expect(el).toHaveAttribute('data-reveal-state', 'visible');

    unmount();
  });

  it('marks elements already in the viewport visible immediately without observing them', () => {
    stubIntersectionObserver();
    mockMatchMedia(false);
    const [el] = createRevealElements([10]);

    render(<ScrollReveal />);

    expect(el).toHaveAttribute('data-reveal-state', 'visible');
    expect(observers).toHaveLength(0);
  });

  it('does nothing when reduced motion is preferred', () => {
    stubIntersectionObserver();
    mockMatchMedia(true);
    const [el] = createRevealElements([2000]);

    render(<ScrollReveal />);

    expect(el).not.toHaveAttribute('data-reveal-state');
    expect(observers).toHaveLength(0);
  });

  it('does nothing when IntersectionObserver is unavailable', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    mockMatchMedia(false);
    const [el] = createRevealElements([2000]);

    expect(() => render(<ScrollReveal />)).not.toThrow();
    expect(el).not.toHaveAttribute('data-reveal-state');
  });

  it('disconnects the observer on unmount', () => {
    stubIntersectionObserver();
    mockMatchMedia(false);
    createRevealElements([2000]);

    const { unmount } = render(<ScrollReveal />);
    expect(observers).toHaveLength(1);
    unmount();
    expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
  });
});
