import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';

export const baseUrl = process.env.NEXT_PUBLIC_URL || 'https://atpassport.net';
export const ogImage = {
  url: '/atpassportOgp.png',
  width: 1200,
  height: 630,
  alt: 'atpassport',
} as const;
export const appIndexPaths = ['', '/directory'] as const;
export const contentIndexPaths = [
  '/about',
  '/terms',
  '/privacy',
  '/developers/guide',
] as const;
export const contentLocales = ['en', 'ja'] as const;

export type SeoPath = (typeof appIndexPaths)[number] | (typeof contentIndexPaths)[number];
type IndexablePath = SeoPath | `/directory/${string}`;

export const contentPathToSlug = {
  '/about': 'about',
  '/terms': 'terms',
  '/privacy': 'privacy',
  '/developers/guide': 'developers-guide',
} as const;

export const sitemapLastModified: Record<SeoPath, string> = {
  '': '2026-12-29',
  '/directory': '2026-12-29',
  '/about': '2026-12-27',
  '/terms': '2026-12-27',
  '/privacy': '2026-12-27',
  '/developers/guide': '2026-12-27',
};

export function localizedAlternates(
  path: IndexablePath,
  locales: readonly string[] = routing.locales
) {
  return {
    ...Object.fromEntries(
      locales.map((alternateLocale) => [
        alternateLocale,
        `${baseUrl}/${alternateLocale}${path}`,
      ])
    ),
    'x-default': `${baseUrl}/en${path}`,
  };
}

export function createPageMetadata({
  locale,
  path,
  title,
  description,
  index = true,
  alternateLocales = routing.locales,
}: {
  locale: string;
  path: IndexablePath;
  title: string;
  description: string;
  index?: boolean;
  alternateLocales?: readonly string[];
}): Metadata {
  const url = `/${locale}${path}`;

  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: localizedAlternates(path, alternateLocales),
    },
    openGraph: {
      title,
      description,
      url,
      type: 'website',
      locale,
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage.url],
    },
    robots: {
      index,
      follow: index,
    },
  };
}

export const noIndexMetadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
