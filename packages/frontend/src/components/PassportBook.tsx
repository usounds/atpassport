import { BrandIcon } from './BrandIcon';
import { PassportMark } from './PassportMark';
import { Badge } from '@/components/ui/badge';
import type { ReactNode } from 'react';
import { MAX_HANDLES } from '@/lib/handle-limit';
import { PAGE_CONTAINER_DEFAULT, PAGE_FOCUSED_CARD } from '@/lib/page-layout';
import bookStyles from './PassportBook.module.css';

export function PassportBook({ title, destination, count, children }: {
  title: string;
  destination?: { label: string; domain: string };
  count?: number;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-brand-paper text-foreground dark:bg-card">
      <header className={`${bookStyles.cover} border-b-2 border-brand-gold px-5 py-4 text-white sm:px-6 sm:py-5`}>
        <div className="flex items-center gap-2">
          <BrandIcon size={18} />
          <span className="text-base leading-none font-bold">atpassport</span>
          <PassportMark fontSize={12} />
        </div>
        <div className="mt-4 flex items-start justify-between gap-3">
          <h1 className="min-w-0 font-heading text-[1.75rem] leading-[1.3] font-bold [overflow-wrap:anywhere]">{title}</h1>
          {count !== undefined && (
            <Badge variant="on-brand" className="shrink-0 font-mono tabular-nums">
              {count} / {MAX_HANDLES}
            </Badge>
          )}
        </div>
        {destination && (
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 [overflow-wrap:anywhere]">
            <span className="text-xs font-semibold text-brand-gold">{destination.label}</span>
            <span dir="ltr" className="text-sm font-semibold text-white">{destination.domain}</span>
          </div>
        )}
      </header>
      {children}
    </div>
  );
}

export function PassportPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col bg-background">
      <div className={PAGE_CONTAINER_DEFAULT}>
        <div className={PAGE_FOCUSED_CARD}>
          <PassportBook title={title}>
            <div className="relative z-10 bg-brand-paper p-5 [overflow-wrap:anywhere] sm:p-6 dark:bg-card">
              {children}
            </div>
          </PassportBook>
        </div>
      </div>
    </div>
  );
}
