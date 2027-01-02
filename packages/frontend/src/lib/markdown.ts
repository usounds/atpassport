import fs from 'fs';
import { load } from 'js-yaml';

export type ContentSlug = 'about' | 'developers-guide' | 'privacy' | 'terms';

const ALLOWED_SLUGS = new Set<string>(['about', 'developers-guide', 'privacy', 'terms']);
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function readStaticMarkdown(key: string): string | null {
  try {
    switch (key) {
      case 'about:en': return fs.readFileSync('src/content/about/en.md', 'utf8');
      case 'about:ja': return fs.readFileSync('src/content/about/ja.md', 'utf8');
      case 'developers-guide:en': return fs.readFileSync('src/content/developers-guide/en.md', 'utf8');
      case 'developers-guide:ja': return fs.readFileSync('src/content/developers-guide/ja.md', 'utf8');
      case 'privacy:en': return fs.readFileSync('src/content/privacy/en.md', 'utf8');
      case 'privacy:ja': return fs.readFileSync('src/content/privacy/ja.md', 'utf8');
      case 'terms:en': return fs.readFileSync('src/content/terms/en.md', 'utf8');
      case 'terms:ja': return fs.readFileSync('src/content/terms/ja.md', 'utf8');
      default: return null;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

function parseMarkdownSource(source: string) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);

  if (!match) {
    return { data: {}, content: source };
  }

  return {
    data: (load(match[1]) ?? {}) as Record<string, unknown>,
    content: match[2],
  };
}

function normalizeIsoDate(raw: unknown): string | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const year = raw.getUTCFullYear();
    const month = String(raw.getUTCMonth() + 1).padStart(2, '0');
    const day = String(raw.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return trimmed;
}

export function formatMarkdownLastUpdated(isoDate: string, locale: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat(locale === 'ja' ? 'ja-JP' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function getMarkdownLastModified(slug: ContentSlug, locale: string): string | null {
  if (!ALLOWED_SLUGS.has(slug)) {
    return null;
  }

  const source =
    readStaticMarkdown(`${slug}:${locale}`) ??
    (locale === 'en' ? null : readStaticMarkdown(`${slug}:en`));

  if (source === null) {
    return null;
  }

  const { data } = parseMarkdownSource(source);
  return normalizeIsoDate(data.last_updated);
}

export async function getMarkdownContent(slug: string, locale: string) {
  if (!ALLOWED_SLUGS.has(slug)) {
    throw new Error(`Content not found for ${slug}`);
  }

  const source =
    readStaticMarkdown(`${slug}:${locale}`) ??
    (locale === 'en' ? null : readStaticMarkdown(`${slug}:en`));

  if (source === null) {
    throw new Error(`Content not found for ${slug}`);
  }

  const { data, content } = parseMarkdownSource(source);
  const formattedData: Record<string, unknown> = { ...data };

  if (data.last_updated !== undefined) {
    const isoDate = normalizeIsoDate(data.last_updated);
    if (isoDate) {
      formattedData.last_updated = formatMarkdownLastUpdated(isoDate, locale);
    }
  }

  return {
    data: formattedData as { title: string; last_updated: string },
    content,
  };
}
