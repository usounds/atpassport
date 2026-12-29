// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import AboutPage from '../page';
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

    vi.mocked(getMarkdownContent).mockResolvedValueOnce({
      data: { title: 'About atpassport', last_updated: '2026-12-28' },
      content: embedWithLink,
    });

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'en' }) });
    render(ui);

    expect(screen.getByText('About atpassport')).toBeInTheDocument();
    expect(screen.getByText(/Hello/)).toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: '(Bluesky)' });
    expect(links[0]).toHaveAttribute('href', 'https://bsky.app/profile/alice/post/post1?ref_src=embed');
    expect(links[1]).toHaveAttribute('href', 'https://bsky.app/profile/did:plc:2/post/post2');
  });
});
