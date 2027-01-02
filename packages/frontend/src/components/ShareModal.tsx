'use client';

import { useState, useEffect, useCallback, useRef, type RefObject } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  IconShare,
  IconCheck,
  IconDeviceMobile,
  IconLoader2,
  IconX,
} from '@tabler/icons-react';
import { useTranslations, useLocale } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface ShareModalProps {
  opened: boolean;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export function ShareModal({ opened, onClose, returnFocusRef }: ShareModalProps) {
  const t = useTranslations('Share');
  const tDirectory = useTranslations('Directory');
  const locale = useLocale();
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const fallbackContainerRef = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [failure, setFailure] = useState<'rateLimitExceeded' | 'generateFailed' | null>(null);

  const generateToken = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    setCopyFailed(false);
    try {
      const response = await fetch('/api/share/create', { method: 'POST' });
      
      if (response.status === 429) {
        setFailure('rateLimitExceeded');
        return;
      }

      if (response.status !== 200) throw new Error(String(response.status));
      const data = await response.json();
      if (!data.token) throw new Error('Missing share token');
      setToken(data.token);
      setTimeLeft(300);
    } catch (error) {
      setFailure('generateFailed');
      console.error('Failed to generate sharing token', error);
    } finally {
      setLoading(false);
    }
  }, []);

  // Reset token state when the modal is closed to ensure a fresh token is generated upon next open
  useEffect(() => {
    if (!opened) {
      const timer = setTimeout(() => {
        setToken(null);
        setTimeLeft(0);
        setFailure(null);
        setCopyFailed(false);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [opened]);

  useEffect(() => {
    if (opened && !token && !loading && !failure) {
      const timer = setTimeout(() => generateToken(), 0);
      return () => clearTimeout(timer);
    }
  }, [opened, token, loading, failure, generateToken]);

  useEffect(() => {
    if (timeLeft > 0) {
      const timer = setTimeout(() => setTimeLeft(timeLeft - 1), 1000);
      return () => clearTimeout(timer);
    } else if (token) {
      const timer = setTimeout(() => setToken(null), 0);
      return () => clearTimeout(timer);
    }
  }, [timeLeft, token]);

  const shareUrl = token ? `${window.location.origin}/${locale}/share/${token}` : '';

  const handleCopy = () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareUrl)
        .then(() => {
          setCopyFailed(false);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        })
        .catch((err) => {
          console.error('Failed to copy using navigator.clipboard:', err);
          fallbackCopy();
        });
    } else {
      fallbackCopy();
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ url: shareUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        console.error('Failed to open the share menu:', error);
      }
    }

    handleCopy();
  };

  const fallbackCopy = () => {
    const container = fallbackContainerRef.current;
    const textArea = document.createElement('textarea');
    textArea.value = shareUrl;
    textArea.setAttribute('readonly', '');
    textArea.setAttribute('aria-hidden', 'true');
    textArea.tabIndex = -1;
    textArea.style.top = '0';
    textArea.style.left = '0';
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    textArea.style.pointerEvents = 'none';

    let successful = false;
    if (container) {
      // Keep the temporary textarea inside the dialog so Radix's focus scope
      // does not steal focus back while execCommand runs.
      container.appendChild(textArea);
      try {
        textArea.focus();
        textArea.select();
        successful = document.execCommand('copy');
      } catch (err) {
        console.error('Fallback copy failed:', err);
      } finally {
        textArea.remove();
      }
    }

    copyButtonRef.current?.focus();

    if (successful) {
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      console.error('Fallback copy command was unsuccessful');
      setCopyFailed(true);
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <TooltipProvider>
      <Dialog open={opened} onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent
          className="sm:max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto"
          showCloseButton={false}
          onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={() => {
            previousFocusRef.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            const target = returnFocusRef?.current ?? previousFocusRef.current;
            if (target && target !== document.body && target.isConnected) {
              event.preventDefault();
              target.focus();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription className="sr-only">{t('description')}</DialogDescription>
          </DialogHeader>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={tDirectory('filter_close')}
              className="absolute top-4 right-4 text-foreground"
            >
              <IconX size={18} strokeWidth={1.75} className="size-[18px]" aria-hidden="true" />
            </Button>
          </DialogClose>

          {loading ? (
            <div className="flex flex-col items-center gap-3 py-8">
              <IconLoader2
                size={18}
                strokeWidth={1.75}
                className="size-[18px] animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">{t('generate')}...</p>
            </div>
          ) : token ? (
            <div ref={fallbackContainerRef} className="flex w-full min-w-0 max-w-full flex-col items-center gap-4">
              <div className="flex shrink-0 items-center justify-center rounded-lg border border-border bg-white p-4">
                <QRCodeSVG
                  value={shareUrl}
                  size={180}
                  bgColor="#ffffff"
                  fgColor="#09090b"
                  marginSize={4}
                />
              </div>

              <div className="flex min-w-0 max-w-full flex-col items-center gap-1">
                <p className="max-w-full text-center text-sm font-semibold break-words">{t('scanInstruction')}</p>
                <p className="max-w-full text-center text-xs text-muted-foreground break-words">{t('description')}</p>
              </div>

              <div className="flex w-full min-w-0 max-w-full flex-col gap-2">
                <div className="flex min-w-0 max-w-full items-center gap-2 rounded-md border border-input bg-background p-1 pl-3">
                  <span
                    data-testid="share-url"
                    className="min-w-0 flex-1 truncate font-mono text-xs"
                  >
                    {shareUrl}
                  </span>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        ref={copyButtonRef}
                        type="button"
                        variant="default"
                        size="icon"
                        onClick={handleShare}
                        aria-label={t('shareUrl')}
                      >
                        {copied ? (
                          <IconCheck size={18} strokeWidth={1.75} className="size-[18px]" aria-hidden="true" />
                        ) : (
                          <IconShare size={18} strokeWidth={1.75} className="size-[18px]" aria-hidden="true" />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{copied ? t('copied') : t('shareUrl')}</TooltipContent>
                  </Tooltip>
                </div>

                {copyFailed && (
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label={t('shareUrl')}
                    onFocus={(event) => event.currentTarget.select()}
                    className="w-full min-w-0 max-w-full select-all rounded-md border border-input bg-background px-3 py-2 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                )}

                <span
                  role="status"
                  className={copyFailed ? 'text-xs text-muted-foreground' : 'sr-only'}
                >
                  {copied ? t('copied') : copyFailed ? t('copyUrl') : ''}
                </span>

                <div
                  className="flex min-w-0 max-w-full items-center justify-center gap-1.5 text-xs text-warning"
                  title={t('expiryNotice')}
                >
                  <IconDeviceMobile size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">
                    {t('expiryNotice')} ({formatTime(timeLeft)})
                  </span>
                </div>
              </div>
            </div>
          ) : failure ? (
            <div className="flex flex-col items-center gap-3 py-4">
              <p className="text-center text-sm font-medium text-destructive">{t(failure)}</p>
              <Button type="button" variant="outline" onClick={generateToken}>
                {t('generate')}
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}
