import { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { getPublicVerifiedDomains } from '@/lib/security';
import { getMarkdownLastModified } from '@/lib/markdown';
import {
  appIndexPaths,
  baseUrl,
  contentIndexPaths,
  contentLocales,
  contentPathToSlug,
  localizedAlternates,
  sitemapLastModified,
} from '@/lib/seo';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const sitemapData: MetadataRoute.Sitemap = [];
  const contentEntries: MetadataRoute.Sitemap = [];
  let latestContentDate: string | null = null;

  for (const locale of contentLocales) {
    for (const path of contentIndexPaths) {
      const lastModified =
        getMarkdownLastModified(contentPathToSlug[path], locale) ?? sitemapLastModified[path];
      if (!latestContentDate || lastModified > latestContentDate) {
        latestContentDate = lastModified;
      }
      contentEntries.push({
        url: `${baseUrl}/${locale}${path}`,
        lastModified,
        changeFrequency: 'weekly',
        priority: path === '/about' || path === '/developers/guide' ? 0.9 : 0.7,
        alternates: {
          languages: localizedAlternates(path, contentLocales),
        },
      });
    }
  }

  for (const locale of routing.locales) {
    for (const path of appIndexPaths) {
      const baseDate = sitemapLastModified[path];
      const lastModified =
        latestContentDate && latestContentDate > baseDate ? latestContentDate : baseDate;
      sitemapData.push({
        url: `${baseUrl}/${locale}${path}`,
        lastModified,
        changeFrequency: 'weekly',
        priority: path === '' ? 1 : 0.8,
        alternates: {
          languages: localizedAlternates(path),
        },
      });
    }
  }

  const publicApps = await getPublicVerifiedDomains();
  for (const app of publicApps) {
    if (app.status !== 'approved' || app.isPublic !== 'true') continue;
    const path = `/directory/${encodeURIComponent(app.domain)}` as const;
    for (const locale of routing.locales) {
      sitemapData.push({
        url: `${baseUrl}/${locale}${path}`,
        changeFrequency: 'weekly',
        priority: 0.7,
        alternates: { languages: localizedAlternates(path) },
      });
    }
  }

  return [...sitemapData, ...contentEntries];
}
