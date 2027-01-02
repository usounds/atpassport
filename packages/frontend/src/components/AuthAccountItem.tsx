'use client';

import { useTopLoader } from 'nextjs-toploader';
import { useId, useRef } from 'react';
import { cn } from 'cn';
import { type AssociationWithProfile } from '@/lib/models';
import { scheduleCallbackRedirect } from '@/lib/callback-redirect';
import {
  AssociationItemDeleteDialog,
  AssociationItemMenu,
  AssociationProfileAvatar,
  getPdsHostname,
  useAssociationItemActions,
} from './association-item-shared';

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
  const topLoader = useTopLoader();
  const displayNameId = useId();
  const handleId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const actions = useAssociationItemActions({ onDelete, onMoveUp, onMoveDown, onRefresh });

  const pdsHostname = getPdsHostname(item.pdsUrl);

  const handleSelect = () => {
    if (disabled || actions.isUpdating) return;

    // Show top loader
    topLoader.start();

    onSelect(item);
    if (!disableDefaultRedirect) {
      scheduleCallbackRedirect(callback, item, atpstate);
    }
  };

  const displayName = item.profile?.displayName || item.handle;
  const avatar = item.profile?.avatar;
  const isDisabled = Boolean(disabled || actions.isUpdating);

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
            <AssociationProfileAvatar avatar={avatar} displayName={displayName} />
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
            <AssociationItemMenu
              namespace="Auth"
              menuLabelKey="manage_account"
              menuButtonDataAttribute="data-auth-account-menu"
              actions={actions}
              menuButtonRef={menuButtonRef}
              disabled={isDisabled}
              handle={item.handle}
              isFirst={isFirst}
              isLast={isLast}
              deleteVariant="destructive"
            />
          )}
        </div>
      </div>

      <AssociationItemDeleteDialog
        namespace="Auth"
        actions={actions}
        menuButtonRef={menuButtonRef}
        cancelButtonRef={cancelButtonRef}
        handle={item.handle}
      />
    </>
  );
}
