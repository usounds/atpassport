'use client';

import { useServerInsertedHTML } from 'next/navigation';
import { ColorSchemeScript } from '@mantine/core';

export function MantineScript({
  defaultColorScheme,
  nonce,
}: {
  defaultColorScheme: 'light' | 'dark' | 'auto';
  nonce?: string;
}) {
  // Force the initial attribute so ColorSchemeScript does not read the legacy
  // localStorage key. ThemeProvider + ThemeSync apply the resolved theme after mount.
  const initialColorScheme = defaultColorScheme === 'dark' ? 'dark' : 'light';
  useServerInsertedHTML(() => (
    <ColorSchemeScript
      defaultColorScheme={defaultColorScheme}
      forceColorScheme={initialColorScheme}
      nonce={nonce}
    />
  ));
  return null;
}
