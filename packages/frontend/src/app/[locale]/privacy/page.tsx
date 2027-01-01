import React from 'react';
import { getMarkdownContent } from '@/lib/markdown';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { setRequestLocale } from 'next-intl/server';
import { contentLocales, createPageMetadata } from '@/lib/seo';
import { StaticArticle } from '@/components/StaticArticle';
import { createMarkdownComponents } from '@/components/markdown/MarkdownProse';

const descriptions: Record<string, string> = {
  en: 'Privacy policy explaining what atpassport stores, how handle data is used, and how authentication-related information is protected.',
  ja: 'atpassport が保存する情報、ハンドル情報の利用方法、認証関連情報の保護について説明するプライバシーポリシーです。',
};

const markdownComponents = createMarkdownComponents({
  p: ({ children }) => (
    <p className="m-0 mb-4 whitespace-pre-wrap text-base leading-[1.8] [overflow-wrap:break-word] last:mb-0">
      {children}
    </p>
  ),
});

export async function generateStaticParams() {
  return contentLocales.map((locale) => ({ locale }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const { data } = await getMarkdownContent('privacy', locale);
  const hasLocalizedContent = contentLocales.includes(locale as (typeof contentLocales)[number]);

  return createPageMetadata({
    locale,
    path: '/privacy',
    title: data.title,
    description: descriptions[locale] ?? descriptions.en,
    index: hasLocalizedContent,
    alternateLocales: contentLocales,
  });
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { data, content } = await getMarkdownContent('privacy', locale);

  return (
    <StaticArticle title={data.title} lastUpdated={data.last_updated} locale={locale}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {content}
      </ReactMarkdown>
    </StaticArticle>
  );
}
