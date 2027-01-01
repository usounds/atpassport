'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useMantineColorScheme } from '@mantine/core';

export type Theme = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'theme';
const COLOR_SCHEME_QUERY = '(prefers-color-scheme: dark)';

type ThemeSnapshot = {
  theme: Theme;
  resolvedTheme: ResolvedTheme | undefined;
};

type ThemeContextValue = ThemeSnapshot & {
  setTheme: (theme: Theme) => void;
};

type ThemeStore = {
  getSnapshot: () => ThemeSnapshot;
  getServerSnapshot: () => ThemeSnapshot;
  subscribe: (listener: () => void) => () => void;
  initialize: () => void;
  setTheme: (theme: Theme) => void;
};

const SERVER_SNAPSHOT: ThemeSnapshot = {
  theme: 'system',
  resolvedTheme: undefined,
};

const defaultContextValue: ThemeContextValue = {
  ...SERVER_SNAPSHOT,
  setTheme: () => {},
};

const ThemeContext = createContext<ThemeContextValue>(defaultContextValue);

function parseTheme(value: string | null): Theme {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

function readStoredTheme(): Theme {
  try {
    return parseTheme(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'system';
  }
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia(COLOR_SCHEME_QUERY).matches ? 'dark' : 'light';
}

function resolveTheme(theme: Theme): ResolvedTheme {
  return theme === 'system' ? getSystemTheme() : theme;
}

function applyTheme(resolvedTheme: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  root.classList.add(resolvedTheme);
  root.style.colorScheme = resolvedTheme;
}

function createThemeStore(): ThemeStore {
  let snapshot = SERVER_SNAPSHOT;
  let initialized = false;
  let mediaQuery: MediaQueryList | null = null;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const applySnapshot = (next: ThemeSnapshot) => {
    snapshot = next;
    if (next.resolvedTheme) applyTheme(next.resolvedTheme);
  };

  const handleMediaChange = () => {
    if (snapshot.theme !== 'system' || !mediaQuery) return;
    const nextResolvedTheme: ResolvedTheme = mediaQuery.matches ? 'dark' : 'light';
    if (snapshot.resolvedTheme === nextResolvedTheme) return;
    snapshot = { theme: snapshot.theme, resolvedTheme: nextResolvedTheme };
    applyTheme(nextResolvedTheme);
    notify();
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    const nextTheme = event.key === null ? 'system' : parseTheme(event.newValue);
    applySnapshot({
      theme: nextTheme,
      resolvedTheme: resolveTheme(nextTheme),
    });
    notify();
  };

  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => SERVER_SNAPSHOT,
    subscribe: (listener) => {
      listeners.add(listener);

      if (!mediaQuery && typeof window.matchMedia === 'function') {
        mediaQuery = window.matchMedia(COLOR_SCHEME_QUERY);
        if (typeof mediaQuery.addEventListener === 'function') {
          mediaQuery.addEventListener('change', handleMediaChange);
        } else {
          mediaQuery.addListener(handleMediaChange);
        }
      }
      window.addEventListener('storage', handleStorage);

      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', handleStorage);
        if (listeners.size === 0 && mediaQuery) {
          if (typeof mediaQuery.removeEventListener === 'function') {
            mediaQuery.removeEventListener('change', handleMediaChange);
          } else {
            mediaQuery.removeListener(handleMediaChange);
          }
          mediaQuery = null;
        }
      };
    },
    initialize: () => {
      if (initialized) return;
      initialized = true;
      const initialTheme = readStoredTheme();
      const nextResolvedTheme = resolveTheme(initialTheme);
      snapshot = {
        theme: initialTheme,
        resolvedTheme: nextResolvedTheme,
      };
      applyTheme(nextResolvedTheme);
      notify();
    },
    setTheme: (nextTheme) => {
      const normalizedTheme = parseTheme(nextTheme);
      try {
        window.localStorage.setItem(STORAGE_KEY, normalizedTheme);
      } catch {
        // Ignore storage failures (private mode, quota); the in-memory theme still updates.
      }
      applySnapshot({
        theme: normalizedTheme,
        resolvedTheme: resolveTheme(normalizedTheme),
      });
      notify();
    },
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(createThemeStore);
  // The server snapshot keeps the initial client render identical to the
  // server render. Initialization runs after mount and updates the snapshot.
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );

  useEffect(() => {
    store.initialize();
  }, [store]);

  const setTheme = useCallback(
    (nextTheme: Theme) => {
      store.setTheme(nextTheme);
    },
    [store],
  );

  const value = useMemo(
    () => ({
      theme: snapshot.theme,
      resolvedTheme: snapshot.resolvedTheme,
      setTheme,
    }),
    [snapshot.theme, snapshot.resolvedTheme, setTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function ThemeSync() {
  const { resolvedTheme } = useTheme();
  const { setColorScheme } = useMantineColorScheme();
  // Mantine's setColorScheme is recreated on each render; keep the latest
  // reference so the sync only runs when the resolved theme changes.
  const setColorSchemeRef = useRef(setColorScheme);

  useEffect(() => {
    setColorSchemeRef.current = setColorScheme;
  });

  useEffect(() => {
    if (resolvedTheme === 'light' || resolvedTheme === 'dark') {
      setColorSchemeRef.current(resolvedTheme);
      document.cookie = `mantine-color-scheme=${resolvedTheme}; path=/; max-age=31536000`;
    }
  }, [resolvedTheme]);

  return null;
}
