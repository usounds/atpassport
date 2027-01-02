import { IconShieldCheck } from '@tabler/icons-react';
import { setRequestLocale } from 'next-intl/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { StaticArticle } from '@/components/StaticArticle';
import { TableOfContents } from '@/components/TableOfContents';
import { createMarkdownComponents } from '@/components/markdown/MarkdownProse';
import { Button } from '@/components/ui/button';
import { contentLocales, createPageMetadata, serializeJsonLd } from '@/lib/seo';
import { extractMarkdownToc } from '@/lib/markdown-toc';
import { getMarkdownContent } from '@/lib/markdown';

export function generateStaticParams() {
  return contentLocales.map((locale) => ({ locale }));
}

export const dynamicParams = false;

const NOTE_TITLE_ID = 'developers-guide-note-title';

const descriptions: Record<string, string> = {
  en: 'Implementation guide for adding atpassport handle selection, callback handling, domain verification, and extension support to an atproto app.',
  ja: 'atprotoアプリにatpassportのハンドル選択、callback処理、ドメイン確認、拡張機能対応を追加するための実装ガイドです。',
};

const faqItems: Record<string, Array<{ question: string; answer: string }>> = {
  en: [
    {
      question: 'What does atpassport add to an atproto app?',
      answer: 'atpassport lets users choose a previously registered handle and returns the handle, DID, and PDS URL to your callback so your app can start its own OAuth flow.',
    },
    {
      question: 'Do I need the @atpassport/client library?',
      answer: 'No. The TypeScript client library is recommended, but the same flow can be implemented with a direct redirect to the atpassport authentication endpoint.',
    },
    {
      question: 'Why should I verify my domain?',
      answer: 'Verified domains avoid the unverified-domain warning during atpassport authentication and give users a clearer trust signal before they continue.',
    },
  ],
  ja: [
    {
      question: 'atpassportはatprotoアプリに何を追加しますか？',
      answer: 'atpassportは、ユーザーが登録済みハンドルを選択し、そのハンドル、DID、PDS URLをcallbackに返すことで、アプリ側のOAuthフロー開始を補助します。',
    },
    {
      question: '@atpassport/clientライブラリは必須ですか？',
      answer: '必須ではありません。TypeScriptクライアントライブラリの利用を推奨しますが、atpassportの認証エンドポイントへの直接リダイレクトでも同じ流れを実装できます。',
    },
    {
      question: 'なぜドメイン確認が必要ですか？',
      answer: 'ドメイン確認を行うと、atpassport認証時の未確認ドメイン警告を避けられ、ユーザーに継続前の信頼シグナルを示せます。',
    },
  ],
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const { data } = await getMarkdownContent('developers-guide', locale);

  return createPageMetadata({
    locale,
    path: '/developers/guide',
    title: data.title,
    description: descriptions[locale] ?? descriptions.en,
    index: contentLocales.includes(locale as (typeof contentLocales)[number]),
    alternateLocales: contentLocales,
  });
}

export default async function DeveloperGuidePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { data, content } = await getMarkdownContent('developers-guide', locale);
  const faq = faqItems[locale] ?? faqItems.en;
  const { items: tocItems, headingIdsByLine } = extractMarkdownToc(content);

  const markdownComponents = createMarkdownComponents(
    {
      p: ({ children }) => (
        <p className="m-0 mb-4 whitespace-pre-wrap text-base leading-[1.8] [overflow-wrap:break-word] last:mb-0">
          {children}
        </p>
      ),
    },
    { headingIds: headingIdsByLine }
  );

  return (
    <>
      <script type="application/ld+json">
        {serializeJsonLd({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faq.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.answer,
            },
          })),
        })}
      </script>
      <StaticArticle
        title={data.title}
        lastUpdated={data.last_updated}
        locale={locale}
        toc={
          tocItems.length > 0 ? (
            <TableOfContents
              items={tocItems}
              title={locale === 'ja' ? '目次' : 'On this page'}
            />
          ) : undefined
        }
      >
        <section
          aria-labelledby={NOTE_TITLE_ID}
          className="mb-6 flex gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4 sm:mb-8 sm:p-5"
        >
          <IconShieldCheck
            size={16}
            strokeWidth={1.75}
            aria-hidden
            className="mt-0.5 shrink-0 text-primary"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <h2 id={NOTE_TITLE_ID} className="font-heading text-lg leading-[1.4] font-bold">
              {locale === 'ja' ? 'ドメイン確認まで含めて実装できます' : 'Add domain verification to the integration'}
            </h2>
            <p className="text-base leading-[1.8]">
              {locale === 'ja'
                ? 'このガイドでは、ハンドル選択、callback処理、未確認ドメイン警告を避けるためのドメイン確認までをまとめて扱います。'
                : 'This guide covers handle selection, callback handling, and domain verification to avoid unverified-domain warnings during authentication.'}
            </p>
            <div>
              <Button asChild size="sm">
                <a href={`/${locale}/developers/verify`}>
                  {locale === 'ja' ? 'ドメインを確認する' : 'Verify a domain'}
                </a>
              </Button>
            </div>
          </div>
        </section>
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {content}
        </ReactMarkdown>
      </StaticArticle>
    </>
  );
}
