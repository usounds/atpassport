'use client';

import { useServerInsertedHTML } from 'next/navigation';
import { THEME_INIT_SCRIPT } from '@/lib/theme-script';

export function ThemeScript({ nonce }: { nonce?: string }) {
  useServerInsertedHTML(() => (
    <script
      nonce={nonce}
      data-atpassport-theme-init=""
      dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
    />
  ));
  return null;
}
