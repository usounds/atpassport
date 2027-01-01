'use client';

import { IconLoader2 } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Dialog, DialogDescription, DialogTitle } from '@/components/ui/dialog';

/** 外枠。SSR の待機表示と Dialog で同じ寸法・レイアウトを共有する。 */
const AUTH_STATUS_OUTER_CLASS =
  'fixed inset-0 z-50 h-dvh w-full overflow-y-auto bg-background text-foreground';

/** 内枠。小さい画面や拡大時は縦スクロールできる。 */
const AUTH_STATUS_INNER_CLASS = 'box-border grid min-h-full place-items-center p-4';

/** 中央コンテンツ。タイトルと説明の間隔は共通レイアウトで取る。 */
const AUTH_STATUS_CONTENT_CLASS = 'flex flex-col items-center gap-4 text-center';

const AUTH_STATUS_TITLE_CLASS =
  'm-0 text-center text-xl leading-[1.4] font-semibold text-foreground';

const AUTH_STATUS_DESCRIPTION_CLASS =
  'm-0 text-center text-sm leading-[1.6] text-muted-foreground';

export interface PortalAuthStatusProps {
  /** 待機中のタイトル。 */
  title: string;
  /** 待機中の説明（F は指定しない）。 */
  description?: string;
  /**
   * Portal 先が準備できるまで SSR と同じ待機表示を返すか。
   * F/G は true、B のモーダル表示は既定の false を使う。
   */
  renderBeforeHydration?: boolean;
  /** Dialog を閉じた時のフォーカス復帰を利用元で制御する。 */
  onCloseAutoFocus?: ComponentProps<typeof DialogPrimitive.Content>['onCloseAutoFocus'];
}

function AuthStatusSpinner() {
  return (
    <IconLoader2
      aria-hidden="true"
      size={40}
      strokeWidth={1.75}
      className="animate-spin text-primary motion-reduce:animate-none"
    />
  );
}

/**
 * 認証待機表示。
 *
 * hydration 後の effect で Portal 先を document.body に設定し、
 * renderBeforeHydration が true の場合は SSR と同じ待機表示から
 * 同じ寸法のモーダル Dialog へ同じ React コミットで切り替える。
 * 待機中は閉じる操作を無効にし、role="status" / aria-live は追加しない。
 */
export function PortalAuthStatus({
  title,
  description,
  renderBeforeHydration = false,
  onCloseAutoFocus,
}: PortalAuthStatusProps) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const hasFocusedRef = useRef(false);

  useEffect(() => {
    // 初期値 null を保って SSR と hydration 初回を一致させ、effect で Portal 先を設定する。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPortalContainer(document.body);
  }, []);

  const handleOpenAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    if (hasFocusedRef.current) return;
    hasFocusedRef.current = true;
    contentRef.current?.focus({ preventScroll: true });
  }, []);

  const handleEscapeKeyDown = useCallback((event: KeyboardEvent) => {
    event.preventDefault();
  }, []);

  const handleInteractOutside = useCallback((event: Event) => {
    event.preventDefault();
  }, []);

  if (!portalContainer) {
    if (!renderBeforeHydration) return null;
    return (
      <div className={AUTH_STATUS_OUTER_CLASS}>
        <div className={AUTH_STATUS_INNER_CLASS}>
          <div className={AUTH_STATUS_CONTENT_CLASS}>
            <AuthStatusSpinner />
            <h1 className={AUTH_STATUS_TITLE_CLASS}>{title}</h1>
            {description ? <p className={AUTH_STATUS_DESCRIPTION_CLASS}>{description}</p> : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <Dialog open>
      <DialogPrimitive.Portal container={portalContainer}>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background" />
        <DialogPrimitive.Content
          ref={contentRef}
          tabIndex={-1}
          aria-describedby={undefined}
          className={`${AUTH_STATUS_OUTER_CLASS} outline-none`}
          onOpenAutoFocus={handleOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          onEscapeKeyDown={handleEscapeKeyDown}
          onInteractOutside={handleInteractOutside}
        >
          <div className={AUTH_STATUS_INNER_CLASS}>
            <div className={AUTH_STATUS_CONTENT_CLASS}>
              <AuthStatusSpinner />
              <DialogTitle className={AUTH_STATUS_TITLE_CLASS}>{title}</DialogTitle>
              {description ? (
                <DialogDescription className={AUTH_STATUS_DESCRIPTION_CLASS}>
                  {description}
                </DialogDescription>
              ) : null}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
