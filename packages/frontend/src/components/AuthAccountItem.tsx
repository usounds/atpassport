'use client';

import {
  IconDotsVertical,
  IconRefresh,
  IconChevronUp,
  IconChevronDown,
  IconTrash,
  IconLoader2,
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useTopLoader } from 'nextjs-toploader';
import { useId, useRef, useState } from 'react';
import { cn } from 'cn';
import { type AssociationWithProfile } from '@/lib/models';
import { scheduleCallbackRedirect } from '@/lib/callback-redirect';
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

export function AuthAccountItem({
  item,
  callback,
  atpstate,
  onSelect,
  onRefresh,
  onDelete,
  onMoveUp,
  onMoveDown,
  isFirst,
  isLast,
  disabled,
  selected,
  index = 0,
  hideMenu,
  disableDefaultRedirect = false,
}: {
  item: AssociationWithProfile;
  callback: string;
  atpstate?: string;
  onSelect: (item: AssociationWithProfile) => void;
  onRefresh?: () => void;
  onDelete?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  isFirst?: boolean;
  isLast?: boolean;
  disabled?: boolean;
  selected?: boolean;
  index?: number;
  hideMenu?: boolean;
  disableDefaultRedirect?: boolean;
}) {
  const t = useTranslations('Auth');
  const topLoader = useTopLoader();
  const [opened, setOpened] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const displayNameId = useId();
  const handleId = useId();

  const pdsHostname = (() => {
    try {
      return new URL(item.pdsUrl).hostname;
    } catch {
      return item.pdsUrl;
    }
  })();

  const handleSelect = () => {
    if (disabled || isUpdating) return;

    // Show top loader
    topLoader.start();

    onSelect(item);
    if (!disableDefaultRedirect) {
      scheduleCallbackRedirect(callback, item, atpstate);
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

  const displayName = item.profile?.displayName || item.handle;
  const avatar = item.profile?.avatar;
  const isDisabled = Boolean(disabled || isUpdating);

  return (
    <>
      <div className={selected ? undefined : `animate-slide-in stagger-${Math.min(index + 1, 10)}`}>
        <div
          data-auth-account-row
          data-auth-account-did={item.did}
          className="relative flex items-center gap-1 px-1.5 py-1 sm:px-2"
        >
          <button
            type="button"
            data-testid="auth-account-select"
            aria-labelledby={`${displayNameId} ${handleId}`}
            onClick={handleSelect}
            disabled={isDisabled}
            className={cn(
              'flex min-w-0 flex-1 appearance-none items-center gap-3 rounded-md border-0 bg-transparent px-2.5 py-2 text-left transition-colors duration-150 hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand-paper disabled:pointer-events-none sm:px-3 dark:focus-visible:ring-offset-card',
              !selected && isDisabled && 'opacity-60'
            )}
          >
            <Avatar className="size-10 shrink-0 rounded-md">
              {avatar && <AvatarImage src={avatar} alt="" />}
              <AvatarFallback className="rounded-md bg-muted text-sm font-semibold text-muted-foreground">
                {displayName.trim().charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="flex min-w-0 flex-1 flex-col">
              <span
                id={displayNameId}
                className="block truncate text-base leading-normal font-semibold text-foreground"
              >
                {displayName}
              </span>
              <span
                id={handleId}
                className="block text-sm leading-[1.5] text-primary [overflow-wrap:anywhere]"
              >
                @{item.handle}
              </span>
              <span className="block text-xs leading-[1.5] text-muted-foreground [overflow-wrap:anywhere]">
                PDS: {pdsHostname}
              </span>
            </span>
          </button>

          {!hideMenu && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild disabled={isDisabled}>
                <Button
                  ref={menuButtonRef}
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-auth-account-menu
                  aria-label={`${t('manage_account')} @${item.handle}`}
                  aria-haspopup="menu"
                  aria-busy={isUpdating || undefined}
                  disabled={isDisabled}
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
                <DropdownMenuLabel>{t('manage_account')}</DropdownMenuLabel>

                <DropdownMenuItem onSelect={() => handleMove('up')} disabled={isFirst}>
                  <IconChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
                  {t('move_up')}
                </DropdownMenuItem>

                <DropdownMenuItem onSelect={() => handleMove('down')} disabled={isLast}>
                  <IconChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
                  {t('move_down')}
                </DropdownMenuItem>

                <DropdownMenuItem onSelect={() => handleRefresh()}>
                  <IconRefresh size={16} strokeWidth={1.75} aria-hidden="true" />
                  {t('refresh_metadata')}
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                <DropdownMenuItem variant="destructive" onSelect={handleDelete}>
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
          )}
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
