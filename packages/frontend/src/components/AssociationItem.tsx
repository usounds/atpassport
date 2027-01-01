'use client';

import {
  IconChevronUp,
  IconChevronDown,
  IconTrash,
  IconRefresh,
  IconDotsVertical,
  IconLoader2,
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useState, useEffect, useRef } from 'react';
import { cn } from 'cn';
import { type AssociationWithProfile } from '@/lib/models';
import { touchSessionAction } from '@/lib/actions';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function AssociationItem({
  item,
  onMoveUp,
  onMoveDown,
  onDelete,
  onRefresh,
  isFirst,
  isLast,
  disabled,
  index = 0
}: {
  item: AssociationWithProfile;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDelete?: () => void;
  onRefresh?: () => void;
  isFirst?: boolean;
  isLast?: boolean;
  disabled?: boolean;
  index?: number;
}) {
  const t = useTranslations('Home');
  const [opened, setOpened] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setTimeout(() => setIsMounted(true), 0);
  }, []);

  const handleDelete = () => {
    setOpened(true);
  };

  const confirmDelete = async () => {
    setIsUpdating(true);
    try {
      if (onDelete) await onDelete();
    } finally {
      setIsUpdating(false);
      setOpened(false);
    }
  };

  const handleMove = async (direction: 'up' | 'down') => {
    setIsUpdating(true);
    try {
      if (direction === 'up' && onMoveUp) await onMoveUp();
      if (direction === 'down' && onMoveDown) await onMoveDown();
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRefresh = async () => {
    setIsUpdating(true);
    try {
      if (onRefresh) await onRefresh();
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCardClick = (e: React.MouseEvent) => {
    // ボタンやメニュー、ダイアログ内の要素をクリックした場合は、Server Action 側で更新されるか、
    // あるいはセッション延長が不要な操作なのでここでは何もしない。
    // これにより、重複したリクエストや E2E テストでの競合を防ぐ。
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'button, a, input, textarea, select, [role="menuitem"], [role="menu"], [role="dialog"]'
      )
    ) {
      return;
    }
    void touchSessionAction().catch(() => {});
  };

  const displayName = item.profile?.displayName || item.handle;
  const avatar = item.profile?.avatar;

  let pdsHostname = '';
  try {
    pdsHostname = new URL(item.pdsUrl).hostname;
  } catch {
    pdsHostname = item.pdsUrl;
  }

  return (
    <>
      <div
        className={isMounted ? `animate-slide-in stagger-${Math.min(index + 1, 10)}` : ''}
        style={{ opacity: isMounted ? 1 : 0 }}
      >
        <div
          data-association-row
          data-association-did={item.did}
          className={cn(
            'picker-item relative flex items-center gap-3 px-4 py-3 sm:px-5',
            'transition-opacity duration-150 motion-reduce:transition-none',
            isUpdating && 'opacity-60'
          )}
          onClick={handleCardClick}
        >
          <Avatar className="size-10 shrink-0 rounded-md">
            {avatar && <AvatarImage src={avatar} alt="" />}
            <AvatarFallback className="rounded-md bg-muted text-sm font-semibold text-muted-foreground">
              {displayName.trim().charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1">
            <p className="truncate text-base leading-normal font-semibold">{displayName}</p>
            <p className="text-sm leading-[1.5] text-primary [overflow-wrap:anywhere]">
              @{item.handle}
            </p>
            <p className="text-xs leading-[1.5] text-muted-foreground [overflow-wrap:anywhere]">
              PDS: {pdsHostname}
            </p>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild disabled={disabled}>
              <Button
                ref={menuButtonRef}
                type="button"
                variant="ghost"
                size="icon"
                data-association-menu
                aria-label={`${t('manage_handle')} @${item.handle}`}
                aria-haspopup="menu"
                aria-busy={isUpdating || undefined}
                disabled={disabled}
                className="shrink-0"
              >
                {isUpdating ? (
                  <IconLoader2
                    size={18}
                    strokeWidth={1.75}
                    className="size-[18px] animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <IconDotsVertical
                    size={18}
                    strokeWidth={1.75}
                    className="size-[18px]"
                    aria-hidden="true"
                  />
                )}
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>{t('manage_handle')}</DropdownMenuLabel>

              <DropdownMenuItem
                onSelect={() => handleMove('up')}
                disabled={isFirst}
              >
                <IconChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
                {t('move_up')}
              </DropdownMenuItem>

              <DropdownMenuItem
                onSelect={() => handleMove('down')}
                disabled={isLast}
              >
                <IconChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
                {t('move_down')}
              </DropdownMenuItem>

              <DropdownMenuItem onSelect={() => handleRefresh()}>
                <IconRefresh size={16} strokeWidth={1.75} aria-hidden="true" />
                {t('refresh_metadata')}
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                onSelect={() => handleDelete()}
              >
                <IconTrash
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="text-current"
                />
                {t('delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <Dialog open={opened} onOpenChange={setOpened}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
          onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            cancelButtonRef.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            if (menuButtonRef.current?.isConnected) {
              e.preventDefault();
              menuButtonRef.current.focus();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('confirm_delete_title')}</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              {t('confirm_delete_text', { handle: item.handle })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button
              ref={cancelButtonRef}
              type="button"
              variant="outline"
              onClick={() => setOpened(false)}
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmDelete}
              disabled={isUpdating}
              aria-busy={isUpdating || undefined}
            >
              {isUpdating && (
                <IconLoader2
                  size={16}
                  strokeWidth={1.75}
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              {t('delete')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
