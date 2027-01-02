// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDebouncedCallback } from '../useDebouncedCallback';

describe('useDebouncedCallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('invokes the callback once after the trailing delay', () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(fn, 250));

    act(() => {
      result.current('a');
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('a');
  });

  it('only calls the callback with the latest arguments for rapid calls', () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(fn, 250));

    act(() => {
      result.current('a');
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    act(() => {
      result.current('b');
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    act(() => {
      result.current('c');
    });
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('c');
  });

  it('uses the latest fn reference when rerendered', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook(
      ({ fn }) => useDebouncedCallback(fn, 100),
      { initialProps: { fn: first } }
    );

    rerender({ fn: second });

    act(() => {
      result.current('latest');
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith('latest');
  });

  it('cancels a pending invocation via cancel()', () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(fn, 250));

    act(() => {
      result.current('a');
      result.current.cancel();
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(fn).not.toHaveBeenCalled();

    // The callback can still be scheduled after cancel.
    act(() => {
      result.current('b');
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('b');
  });

  it('clears the pending timer on unmount', () => {
    const fn = vi.fn();
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const { result, unmount } = renderHook(() => useDebouncedCallback(fn, 250));

    act(() => {
      result.current('a');
    });
    unmount();
    expect(clearTimeoutSpy).toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(fn).not.toHaveBeenCalled();
  });
});
