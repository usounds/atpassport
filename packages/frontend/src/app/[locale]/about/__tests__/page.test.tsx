// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import AboutPage, { generateMetadata } from '../page';
import { getMarkdownContent } from '@/lib/markdown';

vi.mock('@/lib/markdown', () => ({
  getMarkdownContent: vi.fn(),
}));

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
}));

vi.mock('next/script', () => ({
  default: () => null,
}));

vi.mock('@/components/BlueskyEmbedManager', () => ({
  BlueskyEmbedManager: () => null,
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

function mockAbout(content: string, title = 'About atpassport', lastUpdated = '2026年12月27日') {
  vi.mocked(getMarkdownContent).mockResolvedValueOnce({
    data: { title, last_updated: lastUpdated },
    content,
  });
}

describe('AboutPage', () => {
  it('renders BlueskyEmbed fallback text and embed link without backtracking issues', async () => {
    const embedWithLink = [
      '```bluesky-embed',
      '<blockquote data-bluesky-uri="at://did:plc:1/app.bsky.feed.post/post1" data-bluesky-cid="cid1">',
      '<p>Hello<br/>World<b>!</b></p>',
      '<a href="https://bsky.app/profile/alice/post/post1?ref_src=embed">view</a>',
      '</blockquote>',
      '```',
      '',
      '```bluesky-embed',
      '<blockquote data-bluesky-uri="at://did:plc:2/app.bsky.feed.post/post2">',
      '<p>Second</p>',
      '</blockquote>',
      '```',
    ].join('\n');

    mockAbout(embedWithLink);

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'en' }) });
    const { container } = render(ui);

    expect(screen.getByText('About atpassport')).toBeInTheDocument();
    const fallbackText = screen.getByText(/Hello/);
    expect(fallbackText).toBeInTheDocument();
    expect(fallbackText.textContent).toBe('Hello\nWorld!');
    expect(fallbackText).toHaveClass('whitespace-pre-line');
    expect(screen.getByText('Second')).toBeInTheDocument();

    const embeds = container.querySelectorAll('blockquote.bluesky-embed');
    expect(embeds).toHaveLength(2);
    expect(embeds[0]).toHaveAttribute('data-bluesky-uri', 'at://did:plc:1/app.bsky.feed.post/post1');
    expect(embeds[0]).toHaveAttribute('data-bluesky-cid', 'cid1');
    expect(embeds[0]).toHaveAttribute('data-bluesky-embed-color-mode', 'system');
    expect(embeds[0].closest('pre')).toBeNull();
    expect(embeds[1]).toHaveAttribute('data-bluesky-uri', 'at://did:plc:2/app.bsky.feed.post/post2');
    expect(container.querySelectorAll('pre')).toHaveLength(0);

    const links = screen.getAllByRole('link', { name: '(Bluesky)' });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', 'https://bsky.app/profile/alice/post/post1?ref_src=embed');
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(links[0]).toHaveClass('text-primary', 'underline', 'underline-offset-4');
    expect(links[1]).toHaveAttribute('href', 'https://bsky.app/profile/did:plc:2/post/post2');
    expect(links[1]).toHaveAttribute('target', '_blank');
    expect(links[1]).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders the page title as the only h1', async () => {
    mockAbout(['# First Section', '', 'Body text.'].join('\n'), 'About Title');

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    const { container } = render(ui);

    const h1s = container.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent('About Title');
  });

  it('normalizes markdown headings to h2/h3', async () => {
    const headingFixture = [
      '# First Section',
      '',
      '## Sub Section',
      '',
      '### FAQ Question',
    ].join('\n');

    mockAbout(headingFixture);

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    render(ui);

    const first = screen.getByRole('heading', { name: 'First Section' });
    expect(first.tagName).toBe('H2');
    expect(first).toHaveClass('font-heading');

    const sub = screen.getByRole('heading', { name: 'Sub Section' });
    expect(sub.tagName).toBe('H3');

    const faq = screen.getByRole('heading', { name: 'FAQ Question' });
    expect(faq.tagName).toBe('H3');
  });

  it('renders inline code without pre and fenced code as pre > code preserving whitespace', async () => {
    const codeFixture = [
      'Text with `inlineCode` inside.',
      '',
      '```ts',
      'const a = 1;',
      '  const b = 2;',
      '```',
      '',
      '```',
      'plain   spaced',
      'second line',
      '```',
    ].join('\n');

    mockAbout(codeFixture);

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    const { container } = render(ui);

    const inline = screen.getByText('inlineCode');
    expect(inline.tagName).toBe('CODE');
    expect(inline.closest('pre')).toBeNull();

    const pres = Array.from(container.querySelectorAll('pre'));
    expect(pres).toHaveLength(2);

    for (const pre of pres) {
      const code = pre.querySelector('code');
      expect(code).not.toBeNull();
      expect(code?.parentElement).toBe(pre);
    }

    const tsCode = pres[0].querySelector('code');
    expect(tsCode?.textContent).toContain('const a = 1;');
    expect(tsCode?.textContent).toContain('\n');
    expect(tsCode?.textContent).toContain('  const b = 2;');

    const plainCode = pres[1].querySelector('code');
    expect(plainCode?.textContent).toContain('plain   spaced');
    expect(plainCode?.textContent).toContain('\nsecond line');
  });

  it('renders fenced code with a similar info string as regular pre/code, not as a Bluesky embed', async () => {
    const similarFixture = [
      '```bluesky-embed-example',
      '<blockquote data-bluesky-uri="at://did:plc:1/app.bsky.feed.post/post1">',
      'Example content',
      '</blockquote>',
      '```',
    ].join('\n');

    mockAbout(similarFixture);

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    const { container } = render(ui);

    expect(container.querySelectorAll('blockquote.bluesky-embed')).toHaveLength(0);
    const pres = container.querySelectorAll('pre');
    expect(pres).toHaveLength(1);
    const code = pres[0].querySelector('code');
    expect(code).not.toBeNull();
    expect(code?.parentElement).toBe(pres[0]);
    expect(code?.textContent).toContain('Example content');
  });

  it('renders multiple body rows with row headers and data cells', async () => {
    const tableFixture = [
      '| | atpassport | extension |',
      '| --- | --- | --- |',
      '| First | First a | First b |',
      '| Second | Second a | Second b |',
      '| Third | Third a | Third b |',
    ].join('\n');

    mockAbout(tableFixture);

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    const { container } = render(ui);

    const table = screen.getByRole('table');
    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    expect(bodyRows).toHaveLength(3);

    const expected = [
      ['First', 'First a', 'First b'],
      ['Second', 'Second a', 'Second b'],
      ['Third', 'Third a', 'Third b'],
    ];

    bodyRows.forEach((row, rowIndex) => {
      const rowHeader = row.querySelector('th[scope="row"]');
      expect(rowHeader).not.toBeNull();
      expect(rowHeader).toHaveTextContent(expected[rowIndex][0]);
      expect(row.children[0]).toBe(rowHeader);

      const cells = Array.from(row.querySelectorAll('td'));
      expect(cells).toHaveLength(2);
      expect(cells[0]).toHaveTextContent(expected[rowIndex][1]);
      expect(cells[1]).toHaveTextContent(expected[rowIndex][2]);
    });

    expect(container.querySelectorAll('table')).toHaveLength(1);
  });

  it('renders tables with column headers, row headers, and a single border wrapper', async () => {
    const tableFixture = [
      '| | atpassport | extension |',
      '| --- | --- | --- |',
      '| Overview | First description | Second description |',
    ].join('\n');

    mockAbout(tableFixture);

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    const { container } = render(ui);

    const table = screen.getByRole('table');
    expect(table).toBeInTheDocument();

    const columnHeaders = Array.from(table.querySelectorAll('thead th'));
    expect(columnHeaders).toHaveLength(3);
    columnHeaders.forEach((th) => {
      expect(th).toHaveAttribute('scope', 'col');
      expect(th).toHaveClass('whitespace-normal');
    });
    expect(columnHeaders[0]).toHaveTextContent('');
    expect(table.querySelectorAll('thead th[scope="row"]')).toHaveLength(0);

    const bodyRows = table.querySelectorAll('tbody tr');
    expect(bodyRows).toHaveLength(1);

    const rowHeader = bodyRows[0].querySelector('th[scope="row"]');
    expect(rowHeader).not.toBeNull();
    expect(rowHeader).toHaveTextContent('Overview');
    expect(rowHeader).toHaveClass('whitespace-normal');

    const descriptionCells = Array.from(bodyRows[0].querySelectorAll('td'));
    expect(descriptionCells).toHaveLength(2);
    descriptionCells.forEach((td) => {
      expect(td).toHaveClass('whitespace-normal');
    });
    expect(descriptionCells[0]).toHaveTextContent('First description');
    expect(descriptionCells[1]).toHaveTextContent('Second description');

    const tableContainer = table.parentElement;
    expect(tableContainer).not.toBeNull();
    expect(tableContainer).toHaveAttribute('tabindex', '0');
    expect(tableContainer).toHaveClass('border', 'rounded-lg');
    expect(tableContainer).toHaveClass('focus-visible:outline-hidden');
    expect(tableContainer).not.toHaveClass('focus-visible:outline-none');

    const card = table.closest('[data-slot="card"]');
    const borderWrappers: Element[] = [];
    let current: Element | null = tableContainer;
    while (current && current !== card) {
      if (current.classList.contains('border')) {
        borderWrappers.push(current);
      }
      current = current.parentElement;
    }
    expect(borderWrappers).toHaveLength(1);
    expect(borderWrappers[0]).toBe(tableContainer);

    expect(container.querySelectorAll('table')).toHaveLength(1);
  });

  it('renders blockquotes as semantic elements and hr as a non-decorative separator', async () => {
    const quoteFixture = [
      '> Note text',
      '',
      '---',
      '',
      'After note.',
    ].join('\n');

    mockAbout(quoteFixture);

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    render(ui);

    const quote = screen.getByText('Note text').closest('blockquote');
    expect(quote).not.toBeNull();
    expect(quote).not.toHaveAttribute('role');
    expect(quote).toHaveClass('rounded-lg');
    expect(screen.queryByRole('alert')).toBeNull();

    const separators = screen.getAllByRole('separator');
    expect(separators).toHaveLength(1);
    expect(separators[0]).not.toHaveAttribute('aria-hidden');
  });

  it('generates metadata and renders tables, code blocks, headings, lists, blockquotes, and links', async () => {
    const rich = [
      '## Heading Two',
      '',
      '### Heading Three',
      '',
      'Text with **bold**, `inline`, [internal](/terms), and [external](https://example.com).',
      '',
      '> Blockquote text',
      '',
      '- Bullet item',
      '',
      '1. Numbered item',
      '',
      '| H1 | H2 |',
      '| --- | --- |',
      '| C1 | C2 |',
      '',
      '```ts',
      'const y = 2;',
      '```',
    ].join('\n');

    vi.mocked(getMarkdownContent)
      .mockResolvedValueOnce({ data: { title: 'About JA', last_updated: '2026年12月27日' }, content: rich })
      .mockResolvedValueOnce({ data: { title: 'About JA', last_updated: '2026年12月27日' }, content: rich });

    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'ja' }) });
    expect(meta.title).toBe('About JA');

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    render(ui);

    expect(screen.getByRole('heading', { name: 'Heading Two' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Heading Three' })).toBeInTheDocument();
    expect(screen.getByText('C1')).toBeInTheDocument();
    expect(screen.getByText('const y = 2;')).toBeInTheDocument();
    expect(screen.getByText('inline')).toBeInTheDocument();
    expect(screen.getByText('Bullet item')).toBeInTheDocument();
    expect(screen.getByText('Numbered item')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'external' })).toHaveAttribute('href', 'https://example.com');
  });
});
