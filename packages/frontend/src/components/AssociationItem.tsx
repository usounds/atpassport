'use client';

import { useState, useEffect, useRef } from 'react';
import { cn } from 'cn';
import { type AssociationWithProfile } from '@/lib/models';
import { touchSessionAction } from '@/lib/actions';
import {
  AssociationItemDeleteDialog,
  AssociationItemMenu,
  AssociationProfileAvatar,
  getPdsHostname,
  useAssociationItemActions,
} from './association-item-shared';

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
  const [isMounted, setIsMounted] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const actions = useAssociationItemActions({ onDelete, onMoveUp, onMoveDown, onRefresh });

  useEffect(() => {
    setTimeout(() => setIsMounted(true), 0);
  }, []);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    // ボタンやメニュー、ダイアログ内の要素をクリックした場合は、Server Action 側で更新されるか、
    // あるいはセッション延長が不要な操作なのでここでは何もしない。
    // これにより、重複したリクエストや E2E テストでの競合を防ぐ。
    const handleCardClick = (e: MouseEvent) => {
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
    card.addEventListener('click', handleCardClick);
    return () => {
      card.removeEventListener('click', handleCardClick);
    };
  }, []);

  const displayName = item.profile?.displayName || item.handle;
  const avatar = item.profile?.avatar;
  const pdsHostname = getPdsHostname(item.pdsUrl);

  return (
    <>
      <div
        className={isMounted ? `animate-slide-in stagger-${Math.min(index + 1, 10)}` : ''}
        style={{ opacity: isMounted ? 1 : 0 }}
      >
        <div
          ref={cardRef}
          data-association-row
          data-association-did={item.did}
          className={cn(
            'picker-item relative flex items-center gap-3 px-4 py-3 sm:px-5',
            'transition-opacity duration-150 motion-reduce:transition-none',
            actions.isUpdating && 'opacity-60'
          )}
        >
          <AssociationProfileAvatar avatar={avatar} displayName={displayName} />

          <div className="min-w-0 flex-1">
            <p className="truncate text-base leading-normal font-semibold">{displayName}</p>
            <p className="text-sm leading-[1.5] text-primary [overflow-wrap:anywhere]">
              @{item.handle}
            </p>
            <p className="text-xs leading-[1.5] text-muted-foreground [overflow-wrap:anywhere]">
              PDS: {pdsHostname}
            </p>
          </div>

          <AssociationItemMenu
            namespace="Home"
            menuLabelKey="manage_handle"
            menuButtonDataAttribute="data-association-menu"
            actions={actions}
            menuButtonRef={menuButtonRef}
            disabled={disabled}
            handle={item.handle}
            isFirst={isFirst}
            isLast={isLast}
            deleteClassName="text-destructive focus:bg-destructive focus:text-destructive-foreground"
          />
        </div>
      </div>

      <AssociationItemDeleteDialog
        namespace="Home"
        actions={actions}
        menuButtonRef={menuButtonRef}
        cancelButtonRef={cancelButtonRef}
        handle={item.handle}
      />
    </>
  );
}
