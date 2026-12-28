import fs from 'fs';
import { load } from 'js-yaml';

const ALLOWED_SLUGS = new Set(['about', 'developers-guide', 'privacy', 'terms']);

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

  return {
    data: data as { title: string; last_updated: string },
    content,
  };
}
