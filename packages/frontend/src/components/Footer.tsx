'use client';

import { version } from '../../package.json';
import { Text, Anchor, Group, Divider, Stack } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { FaGithub } from "react-icons/fa6";
import { FaBluesky } from "react-icons/fa6";

import { Link } from '@/i18n/routing';

export function Footer() {
  const t = useTranslations('Nav');
  const locale = useLocale();
  const contentLocale = locale === 'ja' ? 'ja' : 'en';

  return (
    <footer style={{ marginTop: 'auto', paddingTop: '2rem' }}>
      <Divider mb="sm" />
      <Stack align="center" gap="xs" pb="xl">
        <Group justify="center" align="center" gap="md" wrap="wrap">
          <Anchor component={Link} size="xs" c="dimmed" href="/terms" locale={contentLocale} prefetch={false}>
            {t('terms')}
          </Anchor>
          <Anchor component={Link} size="xs" c="dimmed" href="/privacy" locale={contentLocale} prefetch={false}>
            {t('privacy')}
          </Anchor>
          <Anchor component={Link} size="xs" c="dimmed" href={{ pathname: '/', hash: 'extension' }} prefetch={false}>
            {t('extension')}
          </Anchor>
          {/* OAuth needs a fresh document with its route-specific connect-src. */}
          <Anchor component={Link} size="xs" c="dimmed" href={{ pathname: '/developers/verify' }} prefetch={false}>
            {t('developers')}
          </Anchor>
          <Group gap={14} align="center">
            <Anchor
              c="dimmed"
              href="https://github.com/usounds/atpassport"
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center' }}
              aria-label="GitHub"
            >
              <FaGithub size={16} style={{ transform: 'translateY(-2px)' }} />
            </Anchor>
            <Anchor
              c="dimmed"
              href="https://bsky.app/profile/atpassport.net"
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center' }}
              aria-label="Bluesky"
            >
              <FaBluesky size={16} style={{ transform: 'translateY(-2px)' }} />
            </Anchor>
          </Group>
          <Text size="xs" c="dimmed">
            v{version}
          </Text>
        </Group>
        <Group justify="center" gap="xs">
          <Text size="xs" c="dimmed">
            Developed by usounds.work
          </Text>
        </Group>
      </Stack>
    </footer>
  );
}
