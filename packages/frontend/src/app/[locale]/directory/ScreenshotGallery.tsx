import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import Image from 'next/image';
import { IconChevronLeft, IconChevronRight, IconX } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

export function ScreenshotGallery({ urls }: { urls: string[] }) {
  const t = useTranslations('Directory');
  const track = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [edges, setEdges] = useState({ canGoBack: false, canGoForward: false });
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const selectedUrl = selectedIndex === null ? null : urls[selectedIndex] ?? null;
  const selectedNumber = (selectedIndex ?? 0) + 1;

  const updateEdges = useCallback(() => {
    const element = track.current;
    if (!element) return;
    const canGoBack = element.scrollLeft > 1;
    const canGoForward = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
    setEdges(previous => previous.canGoBack === canGoBack && previous.canGoForward === canGoForward
      ? previous : { canGoBack, canGoForward });
  }, []);

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    updateEdges();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateEdges) : null;
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [updateEdges, urls.length]);

  const scroll = (direction: number) => {
    const element = track.current;
    if (!element) return;
    const start = element.getBoundingClientRect().left;
    const positions = Array.from(element.children, child => child.getBoundingClientRect().left - start + element.scrollLeft);
    const target = direction > 0
      ? positions.find(position => position > element.scrollLeft + 1) ?? element.scrollWidth - element.clientWidth
      : positions.findLast(position => position < element.scrollLeft - 1) ?? 0;
    element.scrollTo({
      left: Math.max(0, Math.min(target, element.scrollWidth - element.clientWidth)),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };

  return (
    <section className="mt-5 min-w-0" aria-label={t('screenshots')}>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <p className="m-0 text-sm font-semibold text-foreground">{t('screenshots')}</p>
        {(edges.canGoBack || edges.canGoForward) && (
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="outline" size="icon" aria-label={t('screenshots_previous')}
              disabled={!edges.canGoBack} onClick={() => scroll(-1)}>
              <IconChevronLeft size={18} strokeWidth={1.75} className="size-[18px]" aria-hidden="true" />
            </Button>
            <Button type="button" variant="outline" size="icon" aria-label={t('screenshots_next')}
              disabled={!edges.canGoForward} onClick={() => scroll(1)}>
              <IconChevronRight size={18} strokeWidth={1.75} className="size-[18px]" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
      <div ref={track} tabIndex={-1} className="flex min-w-0 snap-x snap-mandatory gap-3 overflow-x-auto pb-2 focus-visible:outline-hidden"
        role="group" aria-label={t('screenshots')} onScroll={updateEdges}>
        {urls.map((url, index) => (
          <button key={url} type="button"
            className="relative box-border block h-[220px] w-[clamp(220px,35%,340px)] min-w-0 shrink-0 cursor-zoom-in snap-start appearance-none overflow-hidden rounded-[10px] border border-border bg-muted p-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(max-width:40em)]:h-[200px] [@media(max-width:40em)]:w-[min(84%,320px)]"
            aria-label={t('screenshot_open', { number: index + 1 })}
            onClick={(event) => {
              openerRef.current = event.currentTarget;
              setSelectedIndex(index);
            }}>
            <Image src={url} alt={t('screenshot_number', { number: index + 1 })} fill
              sizes="(max-width: 640px) 84vw, 340px" className="object-contain" />
          </button>
        ))}
      </div>
      <Dialog open={selectedUrl !== null} onOpenChange={(open) => { if (!open) setSelectedIndex(null); }}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          className="flex max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-[1100px] flex-col gap-3 overflow-hidden p-4 text-foreground motion-reduce:animate-none sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)] sm:max-w-[1100px] sm:gap-4 sm:p-6"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            closeButtonRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const opener = openerRef.current;
            if (opener?.isConnected) {
              opener.focus({ preventScroll: true });
            } else {
              track.current?.focus({ preventScroll: true });
            }
          }}
        >
          <div className="flex shrink-0 items-center justify-between gap-3">
            <DialogTitle className="min-w-0 text-sm leading-snug font-semibold [overflow-wrap:anywhere]">
              {t('screenshot_number', { number: selectedNumber })}
            </DialogTitle>
            <DialogClose asChild>
              <Button ref={closeButtonRef} type="button" variant="outline" size="sm">
                <IconX size={16} strokeWidth={1.75} className="size-4" aria-hidden="true" />
                {t('screenshot_close')}
              </Button>
            </DialogClose>
          </div>
          <div className="min-h-0 overflow-y-auto">
            {selectedUrl && (
              <div className="relative h-[min(74dvh,760px)] max-h-[calc(100dvh-7rem)] w-full overflow-hidden rounded-lg bg-muted sm:max-h-[calc(100dvh-9rem)]">
                <Image src={selectedUrl} alt={t('screenshot_number', { number: selectedNumber })} fill
                  sizes="(max-width: 1100px) 100vw, 1100px" className="object-contain" />
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
