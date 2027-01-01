'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from 'cn';
import { IconCheck, IconCopy } from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface VerificationCopyButtonProps {
  /** コピー元の文字列。 */
  value: string;
  /** コピー対象のラベル。読み上げ名とツールチップの区別に使う。 */
  label: string;
  className?: string;
}

const COPY_RESET_MS = 2000;

type InnerProps = VerificationCopyButtonProps;

function VerificationCopyButtonInner({ value, label, className }: InnerProps) {
  const t = useTranslations('Developers');
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);

  useEffect(() => () => {
    // アンマウント（コピー元変更を含む）時に古いタイマーと結果を破棄する。
    attemptRef.current += 1;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const handleCopy = async () => {
    const attempt = attemptRef.current + 1;
    attemptRef.current = attempt;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setCopied(false);
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard API is unavailable');
      }
      await navigator.clipboard.writeText(value);
      if (attemptRef.current !== attempt) return;
      setCopied(true);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (attemptRef.current === attempt) setCopied(false);
      }, COPY_RESET_MS);
    } catch {
      if (attemptRef.current === attempt) setCopied(false);
    }
  };

  const actionLabel = `${label} · ${copied ? t('copied') : t('copy')}`;

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className={cn('shrink-0', copied && 'border-success text-success', className)}
            aria-label={actionLabel}
            onClick={() => { void handleCopy(); }}
          >
            {copied ? (
              <IconCheck size={16} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <IconCopy size={16} strokeWidth={1.75} aria-hidden="true" />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">{copied ? t('copied') : t('copy')}</TooltipContent>
      </Tooltip>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? t('copied') : ''}
      </span>
    </>
  );
}

/**
 * 検証用の文字列をコピーするボタン。
 *
 * - 成功時だけチェック表示と polite な `copied` 通知を行い、2 秒で戻す。
 * - やり直し・コピー元変更・アンマウント時は古いタイマーと結果を破棄する。
 * - 失敗時は成功表示にせず、選択可能なコピー元の値をそのまま残す。
 */
export function VerificationCopyButton(props: VerificationCopyButtonProps) {
  // コピー元が変わったら内部状態を破棄して作り直す。
  return <VerificationCopyButtonInner key={props.value} {...props} />;
}
