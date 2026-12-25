'use client';

import { Card, Avatar, Text, Group, UnstyledButton, Stack, Box, ActionIcon, Menu, Modal, Button } from '@mantine/core';
import {
  IconDotsVertical,
  IconRefresh,
  IconChevronUp,
  IconChevronDown,
  IconTrash
} from '@tabler/icons-react';
import { useDisclosure } from '@mantine/hooks';
import { useTranslations } from 'next-intl';
import { useTopLoader } from 'nextjs-toploader';
import { useState } from 'react';
import { type AssociationWithProfile } from '@/lib/models';
import { buildSuccessCallbackUrl } from '@/lib/callback-url';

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
}) {
  const t = useTranslations('Auth');
  const topLoader = useTopLoader();
  const [opened, { open, close }] = useDisclosure(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [menuOpened, setMenuOpened] = useState(false);

  const pdsHostname = (() => {
    try {
      return new URL(item.pdsUrl).hostname;
    } catch {
      return item.pdsUrl;
    }
  })();

  const handleSelect = async () => {
    if (disabled || isUpdating) return;

    // Show top loader
    topLoader.start();

    onSelect(item);

    try {
      const url = buildSuccessCallbackUrl(callback, item, atpstate);
      if (window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
        await new Promise(resolve => window.setTimeout(resolve, 460));
      }
      window.location.replace(url);
    } catch (e) {
      console.error('Failed to construct redirect URL', e);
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
    open();
  };

  const confirmDelete = async () => {
    setIsUpdating(true);
    try {
      if (onDelete) await onDelete();
    } finally {
      setIsUpdating(false);
      close();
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

  return (
    <>
      <Box className={selected ? undefined : `animate-slide-in stagger-${Math.min(index + 1, 10)}`}>
        <Group wrap="nowrap" gap={0} align="center">
          <UnstyledButton
            component="div"
            role="button"
            tabIndex={0}
            data-testid="auth-account-select"
            aria-label={`Select ${item.handle}`}
            onClick={handleSelect}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                handleSelect();
              }
            }}
            style={{
              flex: 1,
              cursor: (disabled || isUpdating) ? 'not-allowed' : 'pointer',
              opacity: ((disabled || isUpdating) && !selected) ? 0.6 : undefined,
              minWidth: 0,
            }}
          >
            <Card
              padding="sm"
              radius={0}
              className="picker-item"
              style={{
                backgroundColor: 'transparent',
                border: 'none',
                pointerEvents: 'none',
              }}
            >
              <Group wrap="nowrap" gap="md" align="center" style={{ minWidth: 0 }}>
                <Avatar src={avatar} radius="md" size={46} />
                <Stack gap={0} style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
                  <Text fw={700} size="md" truncate>{displayName}</Text>
                  <Text size="sm" c="var(--mantine-color-anchor)" truncate>
                    @{item.handle}
                  </Text>
                  <Text fz={11} lh={1.4} pb={1} c="light-dark(#586678, #b6c2d3)" truncate>
                    PDS: {pdsHostname}
                  </Text>
                </Stack>
              </Group>
            </Card>
          </UnstyledButton>

          {!hideMenu && (
            <Box pr="xs">
              <Menu
                shadow="md"
                width={200}
                position="bottom-end"
                radius="md"
                opened={menuOpened}
                onChange={setMenuOpened}
              >
                <Menu.Target>
                  <ActionIcon 
                    variant="subtle" 
                    color="gray" 
                    size="lg" 
                    radius="md" 
                    aria-label={t('manage_account')}
                    disabled={disabled}
                    loading={isUpdating}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <IconDotsVertical size={20} />
                  </ActionIcon>
                </Menu.Target>

                <Menu.Dropdown onClick={(e) => e.stopPropagation()}>
                  <Menu.Label>{t('manage_account')}</Menu.Label>

                  <Menu.Item
                    leftSection={<IconChevronUp size={16} />}
                    onClick={() => handleMove('up')}
                    disabled={isFirst}
                  >
                    {t('move_up')}
                  </Menu.Item>

                  <Menu.Item
                    leftSection={<IconChevronDown size={16} />}
                    onClick={() => handleMove('down')}
                    disabled={isLast}
                  >
                    {t('move_down')}
                  </Menu.Item>

                  <Menu.Item
                    leftSection={<IconRefresh size={16} />}
                    onClick={handleRefresh}
                  >
                    {t('refresh_metadata')}
                  </Menu.Item>

                  <Menu.Divider />

                  <Menu.Item
                    color="red"
                    leftSection={<IconTrash size={16} />}
                    onClick={handleDelete}
                  >
                    {t('delete')}
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Box>
          )}
        </Group>
      </Box>

      <Modal
        opened={opened}
        onClose={close}
        title={t('confirm_delete_title')}
        closeOnClickOutside={false}
      >
        <Text size="sm" mb="lg">
          {t('confirm_delete_text', { handle: item.handle })}
        </Text>
        <Group justify="flex-end" gap="xs">
          <Button variant="subtle" onClick={close}>{t('cancel')}</Button>
          <Button color="red" onClick={confirmDelete} loading={isUpdating}>{t('delete')}</Button>
        </Group>
      </Modal>
    </>
  );
}
