'use client';

import {
  IconChevronDown,
  IconChevronUp,
  IconDotsVertical,
  IconLoader2,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { type RefObject, useState } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function getPdsHostname(pdsUrl: string): string {
  try {
    return new URL(pdsUrl).hostname;
  } catch {
    return pdsUrl;
  }
}

export function AssociationProfileAvatar({
  avatar,
  displayName,
}: {
  avatar?: string;
  displayName: string;
}) {
  return (
    <Avatar className="size-10 shrink-0 rounded-md">
      {avatar && <AvatarImage src={avatar} alt="" />}
      <AvatarFallback className="rounded-md bg-muted text-sm font-semibold text-muted-foreground">
        {displayName.trim().charAt(0).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

export function useAssociationItemActions({
  onDelete,
  onMoveUp,
  onMoveDown,
  onRefresh,
}: {
  onDelete?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRefresh?: () => void;
}) {
  const [opened, setOpened] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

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

  return {
    opened,
    setOpened,
    isUpdating,
    handleDelete,
    confirmDelete,
    handleMove,
    handleRefresh,
  };
}

export type AssociationItemActions = ReturnType<typeof useAssociationItemActions>;

export function AssociationItemMenu({
  namespace,
  menuLabelKey,
  menuButtonDataAttribute,
  actions,
  menuButtonRef,
  disabled,
  handle,
  isFirst,
  isLast,
  deleteVariant,
  deleteClassName,
}: {
  namespace: 'Home' | 'Auth';
  menuLabelKey: 'manage_handle' | 'manage_account';
  menuButtonDataAttribute: 'data-association-menu' | 'data-auth-account-menu';
  actions: AssociationItemActions;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  disabled?: boolean;
  handle: string;
  isFirst?: boolean;
  isLast?: boolean;
  deleteVariant?: 'default' | 'destructive';
  deleteClassName?: string;
}) {
  const t = useTranslations(namespace);
  const menuLabel = t(menuLabelKey);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button
          ref={menuButtonRef}
          type="button"
          variant="ghost"
          size="icon"
          data-association-menu={
            menuButtonDataAttribute === 'data-association-menu' ? true : undefined
          }
          data-auth-account-menu={
            menuButtonDataAttribute === 'data-auth-account-menu' ? true : undefined
          }
          aria-label={`${menuLabel} @${handle}`}
          aria-haspopup="menu"
          aria-busy={actions.isUpdating || undefined}
          disabled={disabled}
          className="shrink-0"
        >
          {actions.isUpdating ? (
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
        <DropdownMenuLabel>{menuLabel}</DropdownMenuLabel>

        <DropdownMenuItem onSelect={() => actions.handleMove('up')} disabled={isFirst}>
          <IconChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('move_up')}
        </DropdownMenuItem>

        <DropdownMenuItem onSelect={() => actions.handleMove('down')} disabled={isLast}>
          <IconChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('move_down')}
        </DropdownMenuItem>

        <DropdownMenuItem onSelect={() => actions.handleRefresh()}>
          <IconRefresh size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('refresh_metadata')}
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          variant={deleteVariant}
          className={deleteClassName}
          onSelect={() => actions.handleDelete()}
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
  );
}

export function AssociationItemDeleteDialog({
  namespace,
  actions,
  menuButtonRef,
  cancelButtonRef,
  handle,
}: {
  namespace: 'Home' | 'Auth';
  actions: AssociationItemActions;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  cancelButtonRef: RefObject<HTMLButtonElement | null>;
  handle: string;
}) {
  const t = useTranslations(namespace);

  return (
    <Dialog open={actions.opened} onOpenChange={actions.setOpened}>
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
            {t('confirm_delete_text', { handle })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button
            ref={cancelButtonRef}
            type="button"
            variant="outline"
            onClick={() => actions.setOpened(false)}
          >
            {t('cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={actions.confirmDelete}
            disabled={actions.isUpdating}
            aria-busy={actions.isUpdating || undefined}
          >
            {actions.isUpdating && (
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
  );
}
