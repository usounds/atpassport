import React from 'react';
import { getMarkdownContent } from '@/lib/markdown';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Script from 'next/script';
import { BlueskyEmbedManager } from '@/components/BlueskyEmbedManager';
import { setRequestLocale } from 'next-intl/server';
import { serializeJsonLd } from '@/lib/seo';
import { StaticArticle } from '@/components/StaticArticle';
import { TableOfContents } from '@/components/TableOfContents';
import { createMarkdownComponents } from '@/components/markdown/MarkdownProse';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { extractMarkdownToc } from '@/lib/markdown-toc';
import {
  createStaticContentMetadata,
  generateStaticContentParams,
} from '@/lib/static-page';

const descriptions: Record<string, string> = {
  en: 'atpassport removes repeated atproto handle entry by letting users register handles once and reuse them across supported apps and browser extensions.',
  ja: 'atpassport は、atproto サービスで毎回ハンドルを入力する手間を減らすための、ハンドル管理・認証アシスタントです。',
};

export const generateStaticParams = generateStaticContentParams;

export const dynamicParams = false;

export const generateMetadata = createStaticContentMetadata({
  slug: 'about',
  path: '/about',
  descriptions,
});

function BlueskyEmbed({ raw }: { raw: string }) {
  const uriMatch = raw.match(/data-bluesky-uri="([^"]+)"/);
  const cidMatch = raw.match(/data-bluesky-cid="([^"]+)"/);
  const colorModeMatch = raw.match(/data-bluesky-embed-color-mode="([^"]+)"/);

  const uri = uriMatch?.[1];
  const cid = cidMatch?.[1];
  const colorMode = colorModeMatch?.[1] || 'system';

  if (!uri) {
    return (
      <pre className="mb-4 mt-2 whitespace-pre-wrap break-words rounded-lg border border-border bg-muted p-4 font-mono text-sm leading-[1.6]">
        {raw}
      </pre>
    );
  }

  // Extract fallback text
  const pMatch = raw.match(/<p[^>]*>([\s\S]*?)<\/p>/);
  let fallbackText = '';
  if (pMatch) {
    let text = pMatch[1].replace(/<br\s*\/?>/gi, '\n');
    let previous: string;
    do {
      previous = text;
      text = text.replace(/<[^<>]+>/g, '');
    } while (text !== previous);
    fallbackText = text.replace(/\[image or embed\]/g, '').trim();
  }

  // Extract link or construct from URI
  const embedUrl = Array.from(raw.matchAll(/href="([^"]*)"/g), (match) => match[1])
    .find((url) => url.includes('ref_src=embed'));
  const postUrl =
    embedUrl ||
    (uri.startsWith('at://')
      ? `https://bsky.app/profile/${uri.replace('at://', '').replace('/app.bsky.feed.post/', '/post/')}`
      : undefined);

  return (
    <div className="mb-4">
      <blockquote
        className="bluesky-embed"
        data-bluesky-uri={uri}
        data-bluesky-cid={cid}
        data-bluesky-embed-color-mode={colorMode}
      >
        {fallbackText && (
          <p className="mb-2 whitespace-pre-line last:mb-0">
            {fallbackText}
          </p>
        )}
        <p className="mb-2 whitespace-pre-line last:mb-0">
          &mdash; atpassport{' '}
          {postUrl && (
            <a
              href={postUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-4"
            >
              (Bluesky)
            </a>
          )}
        </p>
      </blockquote>
    </div>
  );
}

const ABOUT_HEADING_FOCUS_CLASS =
  'rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const H2_CLASS =
  'mt-8 mb-3 scroll-mt-24 font-heading text-xl leading-[1.4] font-bold first:mt-0';
const H3_CLASS = 'mt-6 mb-2 text-lg leading-normal font-semibold first:mt-0';
const H2_WITH_ID_CLASS = `${H2_CLASS} ${ABOUT_HEADING_FOCUS_CLASS}`;
const H3_WITH_ID_CLASS = `${H3_CLASS} scroll-mt-24 ${ABOUT_HEADING_FOCUS_CLASS}`;
const TABLE_CELL_CLASS =
  'whitespace-normal px-3 py-2 align-top text-sm [overflow-wrap:anywhere]';

function isHeaderRow(node: unknown): boolean {
  if (!node || typeof node !== 'object' || !('children' in node)) {
    return false;
  }
  const children = (node as { children?: unknown }).children;
  if (!Array.isArray(children)) {
    return false;
  }
  return children.some((child) => {
    if (!child || typeof child !== 'object') {
      return false;
    }
    const candidate = child as { type?: unknown; tagName?: unknown };
    return candidate.type === 'element' && candidate.tagName === 'th';
  });
}

function createAboutMarkdownComponents(headingIds: Map<number, string>) {
  return createMarkdownComponents(
    {
      h1: ({ children, node }) => {
        const line = node?.position?.start?.line;
        const id = line === undefined ? undefined : headingIds.get(line);
        return (
          <h2
            id={id}
            tabIndex={id ? -1 : undefined}
            className={id ? H2_WITH_ID_CLASS : H2_CLASS}
          >
            {children}
          </h2>
        );
      },
      h2: ({ children, node }) => {
        const line = node?.position?.start?.line;
        const id = line === undefined ? undefined : headingIds.get(line);
        return (
          <h3
            id={id}
            tabIndex={id ? -1 : undefined}
            className={id ? H3_WITH_ID_CLASS : H3_CLASS}
          >
            {children}
          </h3>
        );
      },
      h3: ({ children }) => <h3 className={H3_CLASS}>{children}</h3>,
      table: ({ children }) => (
        <Table
          containerClassName="mb-4 rounded-lg border border-border focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          containerProps={{ tabIndex: 0 }}
          className="min-w-lg"
        >
          {children}
        </Table>
      ),
      tr: ({ children, node }) => {
        if (isHeaderRow(node)) {
          return <TableRow>{children}</TableRow>;
        }

        const cells = React.Children.toArray(children);
        return (
          <TableRow>
            {cells.map((cell, index) => {
              if (index !== 0 || !React.isValidElement(cell)) {
                return cell;
              }
              const cellChildren = (cell.props as { children?: React.ReactNode }).children;
              return (
                <th key={index} scope="row" className={TABLE_CELL_CLASS}>
                  {cellChildren}
                </th>
              );
            })}
          </TableRow>
        );
      },
      th: ({ children }) => (
        <TableHead
          scope="col"
          className="h-auto whitespace-normal px-3 py-2 align-top text-xs font-medium text-muted-foreground"
        >
          {children}
        </TableHead>
      ),
      td: ({ children }) => (
        <TableCell className={TABLE_CELL_CLASS}>{children}</TableCell>
      ),
      blockquote: ({ children }) => (
        <blockquote className="mb-4 rounded-lg border border-primary/20 bg-primary/5 p-4 text-base leading-[1.8] [&_p]:mb-2 [&_p:last-child]:mb-0">
          {children}
        </blockquote>
      ),
    },
    {
      headingIds,
      renderBlueskyEmbed: (raw) => <BlueskyEmbed raw={raw} />,
    }
  );
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { data, content } = await getMarkdownContent('about', locale);
  const { items: tocItems, headingIdsByLine } = extractMarkdownToc(content, {
    depthMap: { 1: 2, 2: 3 },
  });
  const markdownComponents = createAboutMarkdownComponents(headingIdsByLine);

  return (
    <>
      <StaticArticle
        title={data.title || 'Untitled'}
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
        <BlueskyEmbedManager />
        <Script src="https://embed.bsky.app/static/embed.js" strategy="lazyOnload" />
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={markdownComponents}
        >
          {content}
        </ReactMarkdown>
      </StaticArticle>
      <script type="application/ld+json">
          {serializeJsonLd({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
              {
                "@type": "Question",
                "name": locale === 'ja' ? "無料で利用できますか？" : "Is it free to use?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "はい、atpassportは完全に無料で利用できます。広告表示や追加の課金もありません。" : "Yes, atpassport is completely free to use. There are no ads or additional charges."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "セキュリティやプライバシーは安全ですか？" : "Is it secure and private?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "atpassport はハンドルと、それに紐づく DID・PDS の情報を保存します。パスワードは預かりません。" : "atpassport stores your handle, DID and PDS address. Your password stays with your PDS."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "登録できるハンドルの数に制限はありますか？" : "Is there a limit to the number of handles I can register?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "1つのセッションにつき最大15件までハンドルを登録することが可能です。" : "You can register up to 15 handles per session."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "長期間利用しないとデータはどうなりますか？" : "What happens to my data if I don't use the service for a long time?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "利用規約に基づき、365日間一度も利用がないハンドル情報は、事前の通知なく削除されます。" : "Based on our Terms of Service, handle information that hasn't been used for 365 days will be deleted without prior notice."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "複数のデバイスで登録内容を同期できますか？" : "Can I sync my registered handles across multiple devices?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "はい。「デバイス間で共有」機能を使用することで、QRコードまたはURLを通じて他のブラウザやデバイスとハンドル一覧を同期できます。" : "Yes. By using the 'Share with Other Devices' feature, you can sync your handle list with other browsers or devices via QR code or URL."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "開発者ですが、自分のサイトで表示される警告を消すにはどうすればいいですか？" : "I'm a developer. How can I remove the warning displayed for my site?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "開発者ポータルからドメインの所有権を確認（検証）することで、そのドメインに対する警告を表示しないように設定できます。" : "By verifying domain ownership through the Developer Portal, you can remove warnings for that specific domain."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "ブラウザ拡張機能と連携サイトはどのように関係していますか？" : "How do the browser extension and integrated sites work together?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "atpassportはエコシステムとして設計されています。あらかじめ本サイトでハンドルを登録しておけば、対応サイトではボタン一つでログインでき、未対応サイトでも拡張機能を通じて同じハンドルリストから1タップで入力が可能です。どちらの方法でも、一度の登録で複数のサイトでの体験がシームレスに繋がります。" : "atpassport is designed as an ecosystem. Once you register your handles on this site, you can log in with a single button on supported sites. On unsupported sites, the browser extension allows you to input those same handles with one tap. In both cases, your registration connects your experience seamlessly across multiple sites."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "ハンドルを変更したり、別のPDSに引っ越した場合はどうすればいいですか？" : "What should I do if I change my handle or move to a different PDS?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "ハンドルの文字列そのものが変わった場合や、利用しているPDS（サーバー）を変更した場合は、「メタデータの更新」を行う必要があります。ハンドル一覧のページで該当するハンドルのメニューを開き、「メタデータを更新」をタップしてください。これにより、新しい情報がatpassportに反映され、引き続き正しくログインできるようになります。" : "If your handle string changes or you move to a different PDS (server), you need to perform a 'Metadata Update.' Open the menu next to the handle in My handles and tap 'Update Metadata.' This will reflect the new information in atpassport and ensure you can continue to log in correctly."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "登録したデータを削除するにはどうすればいいですか？" : "How can I delete my registered data?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "ハンドル一覧のページで、削除したいハンドルの横にあるメニュー（3点リーダー）をタップし、「削除」を選択することでいつでも削除可能です。" : "You can delete individual handles at any time by tapping the three-dot menu next to the handle in My handles and selecting 'Delete'."
                }
              },
              {
                "@type": "Question",
                "name": locale === 'ja' ? "atproto以外のSNSでも使えますか？" : "Does it support other social networks?",
                "acceptedAnswer": {
                  "@type": "Answer",
                  "text": locale === 'ja' ? "atprotoエコシステムをサポートしています。" : "atpassport supports the atproto ecosystem."
                }
              }
            ]
          })}
      </script>
    </>
  );
}
