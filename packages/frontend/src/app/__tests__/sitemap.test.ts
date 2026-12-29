import { describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n/routing', () => ({
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

import sitemap from '../sitemap';
import { getMarkdownLastModified } from '@/lib/markdown';
import { baseUrl, contentIndexPaths, contentLocales, contentPathToSlug } from '@/lib/seo';

describe('sitemap', () => {
  it('syncs content page lastModified dates from markdown frontmatter', () => {
    const entries = sitemap();
    const byUrl = new Map(entries.map((entry) => [entry.url, entry]));
    let latestContentDate = '';

    for (const locale of contentLocales) {
      for (const path of contentIndexPaths) {
        const expected = getMarkdownLastModified(contentPathToSlug[path], locale);
        expect(expected).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(byUrl.get(`${baseUrl}/${locale}${path}`)?.lastModified).toBe(expected);
        if (expected && expected > latestContentDate) {
          latestContentDate = expected;
        }
      }
    }

    const homeLastModified = String(byUrl.get(`${baseUrl}/ja`)?.lastModified ?? '');
    const directoryLastModified = String(byUrl.get(`${baseUrl}/ja/directory`)?.lastModified ?? '');
    expect(homeLastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(directoryLastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(homeLastModified >= latestContentDate).toBe(true);
    expect(directoryLastModified >= latestContentDate).toBe(true);
  });
});
