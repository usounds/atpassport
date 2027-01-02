import { beforeEach, describe, it, expect, vi } from 'vitest';
import { getMarkdownContent, getMarkdownLastModified } from '../markdown';
import fs from 'fs';

vi.mock('fs');

describe('Markdown Library', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['about', 'en', 'src/content/about/en.md'],
    ['about', 'ja', 'src/content/about/ja.md'],
    ['developers-guide', 'en', 'src/content/developers-guide/en.md'],
    ['developers-guide', 'ja', 'src/content/developers-guide/ja.md'],
    ['privacy', 'en', 'src/content/privacy/en.md'],
    ['privacy', 'ja', 'src/content/privacy/ja.md'],
    ['terms', 'en', 'src/content/terms/en.md'],
    ['terms', 'ja', 'src/content/terms/ja.md'],
  ])('should read and return markdown content for %s/%s', async (slug, locale, expectedPath) => {
    vi.mocked(fs.readFileSync).mockReturnValue('---\ntitle: Test Title\nlast_updated: 2024-01-01\n---\n# Test Content');

    const result = await getMarkdownContent(slug, locale);

    expect(result.data.title).toBe('Test Title');
    expect(result.data.last_updated).toBe(locale === 'ja' ? '2024年1月1日' : 'January 1, 2024');
    expect(result.content).toBe('# Test Content');
    expect(fs.readFileSync).toHaveBeenCalledWith(expectedPath, 'utf8');
  });

  it('should fallback to English if locale file is missing (ENOENT)', async () => {
    vi.mocked(fs.readFileSync).mockImplementation((filePath: fs.PathOrFileDescriptor) => {
      if (filePath.toString().endsWith('ja.md')) {
        throw Object.assign(new Error('missing'), { code: 'ENOENT' });
      }
      return '---\ntitle: English Title\nlast_updated: 2024-01-01\n---\n# English Content';
    });

    const result = await getMarkdownContent('about', 'ja');

    expect(result.data.title).toBe('English Title');
    expect(fs.readFileSync).toHaveBeenCalledWith('src/content/about/en.md', 'utf8');
  });

  it('should reject unknown slugs without accessing the filesystem', async () => {
    await expect(getMarkdownContent('none', 'en')).rejects.toThrow('Content not found for none');
    expect(fs.readFileSync).not.toHaveBeenCalled();
  });

  it('should reject path traversal slugs without accessing the filesystem', async () => {
    await expect(getMarkdownContent('../../../etc/passwd', 'en')).rejects.toThrow(
      'Content not found for ../../../etc/passwd',
    );
    expect(fs.readFileSync).not.toHaveBeenCalled();
  });

  it('should safely fall back to English for path traversal locales', async () => {
    vi.mocked(fs.readFileSync).mockReturnValue('Safe');

    const result = await getMarkdownContent('about', '../../etc/passwd');

    expect(result.data).toEqual({});
    expect(result.content).toBe('Safe');
    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith('src/content/about/en.md', 'utf8');
  });

  it('should throw when an allowlisted English file does not exist (ENOENT)', async () => {
    vi.mocked(fs.readFileSync).mockImplementation(() => {
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    });

    await expect(getMarkdownContent('about', 'en')).rejects.toThrow('Content not found for about');
  });

  it('should rethrow non-ENOENT filesystem errors', async () => {
    const permissionError = Object.assign(new Error('permission denied'), { code: 'EACCES' });
    vi.mocked(fs.readFileSync).mockImplementation(() => {
      throw permissionError;
    });

    await expect(getMarkdownContent('about', 'en')).rejects.toBe(permissionError);
  });

  it('extracts ISO lastModified dates from quoted strings and unquoted YAML dates', () => {
    vi.mocked(fs.readFileSync).mockReturnValueOnce('---\ntitle: Quoted\nlast_updated: "2026-12-27"\n---\nBody');
    expect(getMarkdownLastModified('about', 'ja')).toBe('2026-12-27');

    vi.mocked(fs.readFileSync).mockReturnValueOnce('---\ntitle: Unquoted\nlast_updated: 2026-08-05\n---\nBody');
    expect(getMarkdownLastModified('about', 'en')).toBe('2026-08-05');
  });

  it('returns null for invalid, non-ISO, or missing last_updated dates', () => {
    vi.mocked(fs.readFileSync).mockReturnValueOnce('---\ntitle: Bad\nlast_updated: "2026-02-30"\n---\nBody');
    expect(getMarkdownLastModified('about', 'en')).toBeNull();

    vi.mocked(fs.readFileSync).mockReturnValueOnce('---\ntitle: Freeform\nlast_updated: "December 27, 2026"\n---\nBody');
    expect(getMarkdownLastModified('about', 'en')).toBeNull();

    vi.mocked(fs.readFileSync).mockReturnValueOnce('No frontmatter');
    expect(getMarkdownLastModified('about', 'en')).toBeNull();
  });
});
