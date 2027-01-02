import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { PAGE_CONTAINER_DEFAULT, PAGE_PROSE_CARD } from '@/lib/page-layout';

export function StaticArticle({
  title,
  lastUpdated,
  locale,
  children,
  toc,
}: {
  title: string;
  lastUpdated: string;
  locale: string;
  children: ReactNode;
  toc?: ReactNode;
}) {
  const article = (
    <div
      className={
        toc
          ? 'mx-auto w-full max-w-3xl lg:order-1 lg:mx-0 lg:max-w-none'
          : PAGE_PROSE_CARD
      }
    >
      <Card className="gap-0 py-0 shadow-none">
        <CardContent className="p-6 sm:p-8 md:p-10">
          <h1 className="font-heading text-2xl leading-[1.4] font-bold [overflow-wrap:anywhere] md:text-[1.75rem]">
            {title}
          </h1>
          <p className="mt-2 text-xs leading-[1.5] text-muted-foreground">
            {locale === 'ja' ? `最終更新日: ${lastUpdated}` : `Last updated: ${lastUpdated}`}
          </p>
          <div
            data-slot="static-article-body"
            className="mt-6 text-base leading-[1.8] text-foreground [overflow-wrap:anywhere] sm:mt-8"
          >
            {children}
          </div>
        </CardContent>
      </Card>
    </div>
  );

  return (
    <div className="flex-1 bg-background">
      <div className={PAGE_CONTAINER_DEFAULT}>
        {toc ? (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-10">
            <aside className="mx-auto mb-6 w-full max-w-3xl lg:order-2 lg:mx-0 lg:mb-0 lg:max-w-none">
              {toc}
            </aside>
            {article}
          </div>
        ) : (
          article
        )}
      </div>
    </div>
  );
}
