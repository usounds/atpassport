import { beforeEach, describe, it, expect, vi } from 'vitest';
import { getMarkdownContent } from '../markdown';
import fs from 'fs';

vi.mock('fs');

describe('Markdown Library', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should read and return markdown content', async () => {
    vi.mocked(fs.existsSync).mockReturnValue(true);
    vi.mocked(fs.readFileSync).mockReturnValue('---\ntitle: Test Title\nlast_updated: 2024-01-01\n---\n# Test Content');

    const result = await getMarkdownContent('about', 'en');

    expect(result.data.title).toBe('Test Title');
    expect(result.content).toBe('# Test Content');
  });

  it('should fallback to English if locale not found', async () => {
    vi.mocked(fs.existsSync).mockImplementation((filePath: fs.PathLike) => {
      return !filePath.toString().endsWith('ja.md');
    });
    vi.mocked(fs.readFileSync).mockReturnValue('---\ntitle: English Title\nlast_updated: 2024-01-01\n---\n# English Content');

    const result = await getMarkdownContent('about', 'ja');

    expect(result.data.title).toBe('English Title');
    expect(fs.readFileSync).toHaveBeenCalledWith(expect.stringContaining('src/content/about/en.md'), 'utf8');
  });

  it('should reject unknown slugs without accessing the filesystem', async () => {
    await expect(getMarkdownContent('none', 'en')).rejects.toThrow('Content not found for none');
    expect(fs.existsSync).not.toHaveBeenCalled();
    expect(fs.readFileSync).not.toHaveBeenCalled();
  });

  it('should reject path traversal slugs without accessing the filesystem', async () => {
    await expect(getMarkdownContent('../../../etc/passwd', 'en')).rejects.toThrow(
      'Content not found for ../../../etc/passwd',
    );
    expect(fs.existsSync).not.toHaveBeenCalled();
    expect(fs.readFileSync).not.toHaveBeenCalled();
  });

  it('should safely fall back to English for path traversal locales', async () => {
    vi.mocked(fs.existsSync).mockReturnValue(true);
    vi.mocked(fs.readFileSync).mockReturnValue('Safe');

    const result = await getMarkdownContent('about', '../../etc/passwd');

    expect(result.content).toBe('Safe');
    expect(fs.existsSync).toHaveBeenCalledTimes(1);
    expect(fs.existsSync).toHaveBeenCalledWith(expect.stringContaining('src/content/about/en.md'));
  });

  it('should throw without reading when an allowlisted file does not exist', async () => {
    vi.mocked(fs.existsSync).mockReturnValue(false);

    await expect(getMarkdownContent('about', 'en')).rejects.toThrow('Content not found for about');
    expect(fs.readFileSync).not.toHaveBeenCalled();
  });
});
