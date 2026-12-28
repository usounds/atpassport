import fs from 'fs';
import { load } from 'js-yaml';

const CONTENT_LOADERS: ReadonlyMap<string, ReadonlyMap<string, () => string | null>> = new Map([
  [
    'about',
    new Map<string, () => string | null>([
      ['en', () => (fs.existsSync('src/content/about/en.md') ? fs.readFileSync('src/content/about/en.md', 'utf8') : null)],
      ['ja', () => (fs.existsSync('src/content/about/ja.md') ? fs.readFileSync('src/content/about/ja.md', 'utf8') : null)],
    ]),
  ],
  [
    'developers-guide',
    new Map<string, () => string | null>([
      ['en', () => (fs.existsSync('src/content/developers-guide/en.md') ? fs.readFileSync('src/content/developers-guide/en.md', 'utf8') : null)],
      ['ja', () => (fs.existsSync('src/content/developers-guide/ja.md') ? fs.readFileSync('src/content/developers-guide/ja.md', 'utf8') : null)],
    ]),
  ],
  [
    'privacy',
    new Map<string, () => string | null>([
      ['en', () => (fs.existsSync('src/content/privacy/en.md') ? fs.readFileSync('src/content/privacy/en.md', 'utf8') : null)],
      ['ja', () => (fs.existsSync('src/content/privacy/ja.md') ? fs.readFileSync('src/content/privacy/ja.md', 'utf8') : null)],
    ]),
  ],
  [
    'terms',
    new Map<string, () => string | null>([
      ['en', () => (fs.existsSync('src/content/terms/en.md') ? fs.readFileSync('src/content/terms/en.md', 'utf8') : null)],
      ['ja', () => (fs.existsSync('src/content/terms/ja.md') ? fs.readFileSync('src/content/terms/ja.md', 'utf8') : null)],
    ]),
  ],
]);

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

export async function getMarkdownContent(slug: string, locale: string) {
  const localeMap = CONTENT_LOADERS.get(slug);
  if (!localeMap) {
    throw new Error(`Content not found for ${slug}`);
  }

  const localizedLoader = localeMap.get(locale);
  const fallbackLoader = locale === 'en' ? undefined : localeMap.get('en');
  const source = localizedLoader?.() ?? fallbackLoader?.() ?? null;

  if (source === null) {
    throw new Error(`Content not found for ${slug}`);
  }

  const { data, content } = parseMarkdownSource(source);

  return {
    data: data as { title: string; last_updated: string },
    content,
  };
}
