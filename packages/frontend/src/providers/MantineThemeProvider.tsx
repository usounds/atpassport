'use client';

import {
  Button,
  MantineProvider,
  createTheme,
  type CSSVariablesResolver,
  type MantineColorSchemeManager,
} from '@mantine/core';
import { passportNavy } from '@/brand';
import { setNonce } from 'get-nonce';

// Keep Mantine's color scheme in memory only. The persisted theme lives in
// the app ThemeProvider (`theme`); the legacy Mantine localStorage key must
// never be read or written during coexistence.
const noopColorSchemeManager: MantineColorSchemeManager = {
  get: (defaultValue) => defaultValue,
  set: () => {},
  subscribe: () => {},
  unsubscribe: () => {},
  clear: () => {},
};

export const theme = createTheme({
  primaryColor: 'blue',
  colors: {
    gray: [
      '#f8f9fa',
      '#f1f3f5',
      '#e9ecef',
      '#dee2e6',
      '#ced4da',
      '#adb5bd',
      '#737373', // Overridden gray.6 to achieve contrast >= 4.5:1 on white background
      '#495057',
      '#343a40',
      '#212529',
    ],
    // Keep explicit blue components and Mantine defaults on the same scale.
    blue: [
      '#edf5fd',
      '#dbe9f9',
      '#b8d6f6',
      '#98bee9',
      '#80abdd',
      '#4977aa',
      passportNavy,
      '#142f54',
      '#102746',
      '#0b1e37',
    ],
    orange: [
      '#fff4e6',
      '#ffe8cc',
      '#ffd8a8',
      '#ffc078',
      '#ffa94d',
      '#ff922b',
      '#fd7e14',
      '#f76707',
      '#e8590c',
      '#a63c06', // Overridden orange.9 (light Alert text) to achieve contrast >= 4.5:1 on orange.1
    ],
  },
  components: {
    Button: Button.extend({
      vars: (_theme, props) => {
        const isPrimaryFilled =
          (!props.variant || props.variant === 'filled') &&
          (!props.color || props.color === 'blue');
        if (!isPrimaryFilled) return { root: {} };
        return {
          root: {
            '--button-bd': '1px solid light-dark(var(--mantine-color-blue-7), rgba(148, 179, 219, 0.28))',
          },
        };
      },
    }),
    Badge: {
      styles: {
        root: {
          height: '34px',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: '0',
          paddingBottom: '0',
          overflow: 'visible',
        },
        inner: {
          lineHeight: '1.2',
          overflow: 'visible',
          textTransform: 'none',
          display: 'block',
          paddingTop: '6px',
          paddingBottom: '2px',
        },
      },
    },
  },
});

/** Dark-mode dimmed text: Mantine's default (#828282) is 4.0:1 on dark.7, below WCAG AA. */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {
    '--passport-gold': '#f3d27a',
  },
  light: {
    '--passport-ink': 'var(--mantine-color-blue-6)',
  },
  dark: {
    // Only override blue. Semantic colors keep Mantine's dark shades.
    '--mantine-color-blue-filled': 'var(--mantine-color-blue-6)',
    '--mantine-color-blue-filled-hover': 'var(--mantine-color-blue-7)',
    '--passport-ink': 'var(--mantine-color-blue-2)',
    '--mantine-color-dimmed': '#9a9a9a',
  },
});

export function MantineThemeProvider({ 
  children, 
  defaultColorScheme,
  nonce,
}: { 
  children: React.ReactNode;
  defaultColorScheme: 'light' | 'dark' | 'auto';
  nonce?: string;
}) {
  // Keep the document nonce across client navigation. Scroll-lock styles use
  // get-nonce rather than Mantine's context. Never set its global state on SSR.
  const styleNonce = (typeof document !== 'undefined' ? document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce : undefined) || nonce || '';
  if (typeof document !== 'undefined') setNonce(styleNonce);
  return (
    <MantineProvider theme={theme} defaultColorScheme={defaultColorScheme} colorSchemeManager={noopColorSchemeManager}
      cssVariablesResolver={cssVariablesResolver} getStyleNonce={() => styleNonce}>
      {children}
    </MantineProvider>
  );
}
