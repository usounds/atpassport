'use client';

import { MantineProvider, createTheme, type CSSVariablesResolver } from '@mantine/core';
import { setNonce } from 'get-nonce';

export const theme = createTheme({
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
    blue: [
      '#e7f5ff',
      '#d0ebff',
      '#a5d8ff',
      '#74c0fc',
      '#4dabf7',
      '#339af0',
      '#1a73e8', // Overridden blue.6 to achieve contrast >= 4.5:1 with white text
      '#1c7ed6',
      '#1971c2',
      '#1864ab',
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
  variables: {},
  light: {},
  dark: {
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
    <MantineProvider theme={theme} defaultColorScheme={defaultColorScheme} cssVariablesResolver={cssVariablesResolver}
      getStyleNonce={() => styleNonce}>
      {children}
    </MantineProvider>
  );
}
