import { setRequestLocale } from 'next-intl/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Components } from 'react-markdown';
import { StaticArticle } from '@/components/StaticArticle';
import { createMarkdownComponents } from '@/components/markdown/MarkdownProse';
import { getMarkdownContent } from '@/lib/markdown';
import { contentLocales, createPageMetadata } from '@/lib/seo';

type StaticContentDescriptions = Record<string, string>;

type AboutMetadataConfig = {
  slug: 'about';
  path: '/about';
  descriptions: StaticContentDescriptions;
};

type LegalMetadataConfig =
  | {
      slug: 'privacy';
      path: '/privacy';
      descriptions: StaticContentDescriptions;
    }
  | {
      slug: 'terms';
      path: '/terms';
      descriptions: StaticContentDescriptions;
    };

export async function generateStaticContentParams() {
  return contentLocales.map((locale) => ({ locale }));
}

export function createStaticContentMetadata({
  slug,
  path,
  descriptions,
}: AboutMetadataConfig | LegalMetadataConfig) {
  return async function generateMetadata({
    params,
  }: {
    params: Promise<{ locale: string }>;
  }) {
    const { locale } = await params;
    const { data } = await getMarkdownContent(slug, locale);
    const hasLocalizedContent = contentLocales.includes(
      locale as (typeof contentLocales)[number]
    );

    return createPageMetadata({
      locale,
      path,
      title: data.title,
      description: descriptions[locale] ?? descriptions.en,
      index: hasLocalizedContent,
      alternateLocales: contentLocales,
    });
  };
}

const LEGAL_PARAGRAPH_CLASS =
  'm-0 mb-4 whitespace-pre-wrap text-base leading-[1.8] [overflow-wrap:break-word] last:mb-0';

const LEGAL_MARKDOWN_COMPONENTS: Components = createMarkdownComponents({
  p: ({ children }) => <p className={LEGAL_PARAGRAPH_CLASS}>{children}</p>,
});

async function renderLegalArticle(
  slug: LegalMetadataConfig['slug'],
  locale: string
) {
  const { data, content } = await getMarkdownContent(slug, locale);

  return (
    <StaticArticle title={data.title} lastUpdated={data.last_updated} locale={locale}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={LEGAL_MARKDOWN_COMPONENTS}>
        {content}
      </ReactMarkdown>
    </StaticArticle>
  );
}

export function createLegalPage(config: LegalMetadataConfig) {
  async function StaticLegalPage({
    params,
  }: {
    params: Promise<{ locale: string }>;
  }) {
    const { locale } = await params;
    setRequestLocale(locale);
    return renderLegalArticle(config.slug, locale);
  }

  return {
    generateMetadata: createStaticContentMetadata(config),
    Page: StaticLegalPage,
  };
}
