// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { ThemeProvider, useTheme } from '../ThemeProvider';
import { THEME_INIT_SCRIPT } from '@/lib/theme-script';

function createMatchMedia(initialMatches: boolean) {
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const matchMedia = vi.fn((query: string) => ({
    get matches() {
      return matches;
    },
    media: query,
    onchange: null,
    addListener: (listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener);
    },
    removeListener: (listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    },
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    },
    dispatchEvent: () => false,
  }));

  window.matchMedia = matchMedia as unknown as typeof window.matchMedia;

  return {
    setMatches(next: boolean) {
      matches = next;
    },
    dispatchChange(next: boolean) {
      matches = next;
      for (const listener of listeners) {
        listener({ matches: next } as MediaQueryListEvent);
      }
    },
    listeners,
  };
}

function renderWithTheme(children?: React.ReactNode) {
  let current: ReturnType<typeof useTheme> | undefined;

  function Probe() {
    current = useTheme();
    return null;
  }

  const result = render(
    <ThemeProvider>
      <Probe />
      {children}
    </ThemeProvider>,
  );

  return {
    ...result,
    getTheme: () => current,
  };
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
  document.documentElement.style.colorScheme = '';
});

describe('ThemeProvider', () => {
  it('provides safe defaults outside the provider', () => {
    let value: ReturnType<typeof useTheme> | undefined;

    function Outside() {
      value = useTheme();
      return null;
    }

    render(<Outside />);

    expect(value?.theme).toBe('system');
    expect(value?.resolvedTheme).toBeUndefined();
    expect(value?.setTheme).toBeTypeOf('function');
    expect(() => value?.setTheme('dark')).not.toThrow();
  });

  it('starts with the server state and renders no script element', () => {
    createMatchMedia(true);
    localStorage.setItem('theme', 'dark');

    const snapshots: Array<{ theme: string; resolvedTheme: string | undefined }> = [];

    function Probe() {
      const { theme, resolvedTheme } = useTheme();
      snapshots.push({ theme, resolvedTheme });
      return null;
    }

    const { container } = render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    expect(snapshots[0]).toEqual({ theme: 'system', resolvedTheme: undefined });
    expect(container.querySelector('script')).toBeNull();
  });

  it('applies a stored dark theme to the html element', () => {
    createMatchMedia(false);
    localStorage.setItem('theme', 'dark');

    const { getTheme } = renderWithTheme();

    expect(getTheme()?.theme).toBe('dark');
    expect(getTheme()?.resolvedTheme).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('light');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('keeps a stored light theme even when the system prefers dark', () => {
    createMatchMedia(true);
    localStorage.setItem('theme', 'light');

    const { getTheme } = renderWithTheme();

    expect(getTheme()?.theme).toBe('light');
    expect(getTheme()?.resolvedTheme).toBe('light');
    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('resolves system from prefers-color-scheme and ignores an unrelated stored key', () => {
    createMatchMedia(true);
    localStorage.setItem('legacy-theme', 'light');

    const { getTheme } = renderWithTheme();

    expect(getTheme()?.theme).toBe('system');
    expect(getTheme()?.resolvedTheme).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('light');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('falls back to system for an invalid stored theme', () => {
    createMatchMedia(false);
    localStorage.setItem('theme', 'unexpected');

    const { getTheme } = renderWithTheme();

    expect(getTheme()?.theme).toBe('system');
    expect(getTheme()?.resolvedTheme).toBe('light');
    expect(document.documentElement).toHaveClass('light');
  });

  it('follows prefers-color-scheme changes while the theme is system', () => {
    const media = createMatchMedia(true);
    localStorage.setItem('theme', 'system');

    const { getTheme } = renderWithTheme();
    expect(getTheme()?.resolvedTheme).toBe('dark');

    act(() => {
      media.dispatchChange(false);
    });

    expect(getTheme()?.resolvedTheme).toBe('light');
    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('does not follow system changes for an explicit theme', () => {
    const media = createMatchMedia(true);
    localStorage.setItem('theme', 'dark');

    const { getTheme } = renderWithTheme();

    act(() => {
      media.dispatchChange(false);
    });

    expect(getTheme()?.resolvedTheme).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('light');
  });

  it('persists setTheme to localStorage and updates classes and colorScheme', () => {
    const media = createMatchMedia(false);
    localStorage.setItem('theme', 'light');

    const { getTheme } = renderWithTheme();

    act(() => {
      getTheme()?.setTheme('dark');
    });

    expect(localStorage.getItem('theme')).toBe('dark');
    expect(getTheme()?.theme).toBe('dark');
    expect(getTheme()?.resolvedTheme).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('light');
    expect(document.documentElement.style.colorScheme).toBe('dark');

    act(() => {
      getTheme()?.setTheme('system');
    });

    expect(localStorage.getItem('theme')).toBe('system');
    expect(getTheme()?.theme).toBe('system');
    expect(getTheme()?.resolvedTheme).toBe('light');
    expect(document.documentElement).toHaveClass('light');

    act(() => {
      media.dispatchChange(true);
    });

    expect(getTheme()?.resolvedTheme).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
  });

  it('syncs theme changes from other tabs via the storage event', () => {
    createMatchMedia(false);
    localStorage.setItem('theme', 'light');

    const { getTheme } = renderWithTheme();

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue: 'dark' }));
    });

    expect(getTheme()?.theme).toBe('dark');
    expect(getTheme()?.resolvedTheme).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: 'light' }));
    });

    expect(getTheme()?.theme).toBe('dark');

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue: null }));
    });

    expect(getTheme()?.theme).toBe('system');
    expect(getTheme()?.resolvedTheme).toBe('light');

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue: 'dark' }));
    });
    expect(getTheme()?.theme).toBe('dark');

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(getTheme()?.theme).toBe('system');
    expect(getTheme()?.resolvedTheme).toBe('light');
  });
});

describe('THEME_INIT_SCRIPT', () => {
  function runScript() {
    new Function(THEME_INIT_SCRIPT)();
  }

  it('applies a stored dark theme before the provider mounts', () => {
    createMatchMedia(false);
    localStorage.setItem('theme', 'dark');
    document.documentElement.classList.add('light');

    runScript();

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('light');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('resolves system from prefers-color-scheme', () => {
    createMatchMedia(true);
    localStorage.setItem('theme', 'system');

    runScript();

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('falls back to system for missing or invalid stored themes', () => {
    for (const stored of [null, 'invalid']) {
      createMatchMedia(false);
      document.documentElement.className = '';
      if (stored === null) {
        localStorage.removeItem('theme');
      } else {
        localStorage.setItem('theme', stored);
      }

      runScript();

      expect(document.documentElement).toHaveClass('light');
      expect(document.documentElement).not.toHaveClass('dark');
      expect(document.documentElement.style.colorScheme).toBe('light');
    }
  });

  it('resolves the OS theme when storage access throws and does not propagate the error', () => {
    const cases = [
      { prefersDark: true, expected: 'dark', opposite: 'light' },
      { prefersDark: false, expected: 'light', opposite: 'dark' },
    ] as const;
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });

    try {
      for (const { prefersDark, expected, opposite } of cases) {
        createMatchMedia(prefersDark);
        document.documentElement.className = '';
        document.documentElement.style.colorScheme = '';
        document.documentElement.classList.add(opposite);

        expect(() => runScript()).not.toThrow();
        expect(document.documentElement).toHaveClass(expected);
        expect(document.documentElement).not.toHaveClass(opposite);
        expect(document.documentElement.style.colorScheme).toBe(expected);
      }
    } finally {
      getItemSpy.mockRestore();
    }
  });
});
