'use client';

import { Button, Group } from '@mantine/core';
import { IconShare } from '@tabler/icons-react';
import { useDisclosure } from '@mantine/hooks';
import { useTranslations } from 'next-intl';
import { ShareModal } from './ShareModal';

export function ShareSection() {
  const t = useTranslations('Share');
  const [opened, { open, close }] = useDisclosure(false);

  return (
    <Group justify="center">
      <Button variant="default" size="sm" radius="xl" onClick={open} leftSection={<IconShare size={16} aria-hidden />}>
        {t('title')}
      </Button>
      <ShareModal opened={opened} onClose={close} />
    </Group>
  );
}
