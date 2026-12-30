import { ActionIcon, Button, Group, Modal, Text } from '@mantine/core';
import Image from 'next/image';
import { IconChevronLeft, IconChevronRight, IconX } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import styles from './Directory.module.css';

export function ScreenshotGallery({ urls }: { urls: string[] }) {
  const t = useTranslations('Directory');
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ canGoBack: false, canGoForward: false });
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const selectedUrl = selectedIndex === null ? null : urls[selectedIndex] ?? null;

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
    <section className={styles.screenshotGallery} aria-label={t('screenshots')}>
      <Group justify="space-between" mb="xs">
        <Text size="sm" fw={600}>{t('screenshots')}</Text>
        {(edges.canGoBack || edges.canGoForward) && (
          <Group gap={6}>
            <ActionIcon variant="default" radius="xl" size="lg" aria-label={t('screenshots_previous')}
              disabled={!edges.canGoBack} onClick={() => scroll(-1)}>
              <IconChevronLeft size={18} aria-hidden />
            </ActionIcon>
            <ActionIcon variant="default" radius="xl" size="lg" aria-label={t('screenshots_next')}
              disabled={!edges.canGoForward} onClick={() => scroll(1)}>
              <IconChevronRight size={18} aria-hidden />
            </ActionIcon>
          </Group>
        )}
      </Group>
      <div ref={track} className={styles.screenshotTrack} onScroll={updateEdges} tabIndex={0}
        role="group" aria-label={t('screenshots')}>
        {urls.map((url, index) => (
          <button key={url} type="button" className={styles.screenshotSlide}
            aria-label={t('screenshot_open', { number: index + 1 })} onClick={() => setSelectedIndex(index)}>
            <span className={styles.screenshotFrame}>
              <Image src={url} alt={t('screenshot_number', { number: index + 1 })} fill
                sizes="(max-width: 640px) 84vw, 340px" className={styles.screenshotImage} />
            </span>
          </button>
        ))}
      </div>
      <Modal.Root opened={selectedUrl !== null} onClose={() => setSelectedIndex(null)} centered
        size="min(1100px, calc(100vw - 24px))" padding="md">
        <Modal.Overlay />
        <Modal.Content>
          <Modal.Header>
            <Modal.Title>{t('screenshot_number', { number: (selectedIndex ?? 0) + 1 })}</Modal.Title>
            <Button variant="default" size="sm" leftSection={<IconX size={16} />}
              onClick={() => setSelectedIndex(null)}>
              {t('screenshot_close')}
            </Button>
          </Modal.Header>
          <Modal.Body>
            {selectedUrl && (
              <div className={styles.screenshotPreview}>
                <Image src={selectedUrl} alt={t('screenshot_number', { number: (selectedIndex ?? 0) + 1 })} fill
                  sizes="(max-width: 1100px) 100vw, 1100px" className={styles.screenshotImage} />
              </div>
            )}
          </Modal.Body>
        </Modal.Content>
      </Modal.Root>
    </section>
  );
}
