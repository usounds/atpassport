import fs from 'fs';
import path from 'path';
import { load } from 'js-yaml';

const CONTENT_FILES: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  ['about', new Map([['en', 'about/en.md'], ['ja', 'about/ja.md']])],
  ['developers-guide', new Map([['en', 'developers-guide/en.md'], ['ja', 'developers-guide/ja.md']])],
  ['privacy', new Map([['en', 'privacy/en.md'], ['ja', 'privacy/ja.md']])],
  ['terms', new Map([['en', 'terms/en.md'], ['ja', 'terms/ja.md']])],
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

function resolveSafeContentPath(contentDir: string, relativePath: string): string {
  const resolved = path.resolve(contentDir, relativePath);
  if (!resolved.startsWith(`${contentDir}${path.sep}`)) {
    throw new Error(`Invalid content path: ${relativePath}`);
  }
  return resolved;
}

export async function getMarkdownContent(slug: string, locale: string) {
  const localeMap = CONTENT_FILES.get(slug);
  if (!localeMap) {
    throw new Error(`Content not found for ${slug}`);
  }

  const contentDir = path.resolve(process.cwd(), 'src/content');
  const localizedRelPath = localeMap.get(locale);
  const fallbackRelPath = localeMap.get('en');

  let fullPath: string | null = null;
  if (localizedRelPath) {
    const candidate = resolveSafeContentPath(contentDir, localizedRelPath);
    if (fs.existsSync(candidate)) {
      fullPath = candidate;
    }
  }

  if (!fullPath && fallbackRelPath) {
    const fallback = resolveSafeContentPath(contentDir, fallbackRelPath);
    if (fs.existsSync(fallback)) {
      fullPath = fallback;
    }
  }

  if (!fullPath) {
    throw new Error(`Content not found for ${slug}`);
  }

  const source = fs.readFileSync(fullPath, 'utf8');
  const { data, content } = parseMarkdownSource(source);

  return {
    data: data as { title: string; last_updated: string },
    content,
  };
}
