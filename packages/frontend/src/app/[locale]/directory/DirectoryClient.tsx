'use client';

import {
  Group,
  Title,
  Avatar,
  Anchor,
  Text,
  TextInput,
  Select,
  Button,
  Stack,
  Alert,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconShieldCheck as TablerShieldCheck,
  IconSearch,
  IconExternalLink,
  IconRocket,
  IconInfoCircle,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CustomBadge } from '@/components/CustomBadge';
import { useProfileStore } from '@/lib/profile-store';
import {
  launchPostMessageBoarding,
  submitPostBoardingForm,
} from '@/lib/boarding-launcher';
import styles from './Directory.module.css';
import type { VerifiedDomain } from '@/lib/security';
import { categoryPathLabel, getCategorySlugs } from '@/lib/atstore-category-types';

export interface DirectoryHandleOption {
  did: string;
  handle: string;
}

interface DirectoryClientProps {
  locale: string;
  initialDomains: VerifiedDomain[];
  initialHandles: DirectoryHandleOption[];
}

export default function DirectoryClient({
  locale,
  initialDomains,
  initialHandles,
}: DirectoryClientProps) {
  const t = useTranslations('Directory');
  const profiles = useProfileStore((state) => state.profiles);
  const fetchProfiles = useProfileStore((state) => state.fetchProfiles);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [selectedDid, setSelectedDid] = useState<string>(initialHandles[0]?.did ?? '');

  useEffect(() => {
    const dids = initialDomains.map((d) => d.verifiedByDid);
    if (dids.length === 0) return;
    void fetchProfiles(dids);
  }, [initialDomains, fetchProfiles]);

  const filteredDomains = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialDomains.filter((domain) => {
      if (category !== 'all' && !getCategorySlugs(domain).some((slug) => slug === category || slug.startsWith(`${category}/`))) {
        return false;
      }
      if (!q) return true;
      const haystack = [domain.appName, domain.domain, domain.description]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [initialDomains, query, category]);

  const activeHandle = initialHandles.find((h) => h.did === selectedDid) ?? initialHandles[0] ?? null;
  const categoryOptions = [...new Set(initialDomains.flatMap(getCategorySlugs))].sort();
  const displayCategory = (slug: string) => ['social', 'blog', 'media', 'tools', 'other'].includes(slug)
    ? t(`category_${slug}` as Parameters<typeof t>[0])
    : categoryPathLabel(slug);

  const handleBoard = (domain: VerifiedDomain) => {
    if (!domain.boardingUrl || !activeHandle) return;

    if (domain.boardingMode === 'post') {
      submitPostBoardingForm({
        domain: domain.domain,
        did: activeHandle.did,
      });
      return;
    }

    // Launch synchronously inside click handler so Safari/iOS popup blockers allow window.open.
    void launchPostMessageBoarding({
      domain: domain.domain,
      did: activeHandle.did,
      boardingUrl: domain.boardingUrl,
    }).then((outcome) => {
      if (outcome.ok) return;
      const messageKey =
        outcome.reason === 'popup_blocked'
          ? 'boarding_popup_blocked'
          : outcome.reason === 'timeout'
            ? 'boarding_timeout'
            : outcome.reason === 'window_closed'
              ? 'boarding_window_closed'
              : 'boarding_failed';
      notifications.show({
        title: t('boarding_error_title'),
        message: t(messageKey),
        color: 'red',
      });
    });
  };

  if (!initialDomains.length) {
    return <Text ta="center" py="xl">{t('no_domains')}</Text>;
  }

  return (
    <Stack gap="lg">
      {initialHandles.length === 0 ? (
        <Alert
          variant="light"
          color="blue"
          icon={<IconInfoCircle size={18} />}
          title={t('register_handle_hint_title')}
        >
          <Group justify="space-between" gap="sm" wrap="wrap">
            <Text size="sm">{t('register_handle_hint')}</Text>
            <Button
              component={Link}
              href={`/${locale}/handles`}
              size="xs"
              variant="light"
              radius="md"
            >
              {t('register_handle_cta')}
            </Button>
          </Group>
        </Alert>
      ) : initialHandles.length > 1 ? (
        <div className={styles.handleBar}>
          <Select
            label={t('boarding_handle_label')}
            value={activeHandle?.did ?? null}
            onChange={(value) => {
              if (value) setSelectedDid(value);
            }}
            data={initialHandles.map((h) => ({
              value: h.did,
              label: `@${h.handle}`,
            }))}
            allowDeselect={false}
          />
        </div>
      ) : null}

      <div className={styles.toolbar}>
        <TextInput
          placeholder={t('search_placeholder')}
          aria-label={t('search_placeholder')}
          leftSection={<IconSearch size={16} />}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          className={styles.searchInput}
        />
        <Select
          aria-label={t('category_filter_label')}
          value={category}
          onChange={(value) => setCategory(value || 'all')}
          data={[{ value: 'all', label: t('category_all') }, ...categoryOptions.map((value) => ({ value, label: displayCategory(value) }))]}
          allowDeselect={false}
          className={styles.categorySelect}
        />
      </div>

      {filteredDomains.length === 0 ? (
        <Text ta="center" py="xl">{t('no_matching_domains')}</Text>
      ) : (
        <div className={styles.grid}>
          {filteredDomains.map((domain) => {
            const profile = profiles[domain.verifiedByDid];
            const appHref = domain.appUrl ?? `https://${domain.domain}`;
            const title = domain.appName || domain.domain;
            const canBoard = Boolean(domain.boardingUrl) && activeHandle !== null;

            return (
              <article key={domain.domain} className={styles.card}>
                <Group wrap="nowrap" justify="space-between" align="flex-start" gap="xs" mb={6}>
                  <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
                    <Title order={2} size="h4" className={styles.cardTitle}>
                      {title}
                    </Title>
                    <Text size="xs" c="dimmed" dir="ltr" className={styles.domainText}>
                      {domain.domain}
                    </Text>
                  </Stack>
                  <span className={styles.seal} aria-hidden>
                    <TablerShieldCheck size={19} />
                  </span>
                </Group>

                {getCategorySlugs(domain).length > 0 && (
                  <Group gap={6} mb="xs">
                    {getCategorySlugs(domain).map((slug) => (
                      <CustomBadge key={slug} variant="light" color="blue">
                        {displayCategory(slug)}
                      </CustomBadge>
                    ))}
                  </Group>
                )}

                {domain.description && (
                  <Text size="sm" className={styles.description}>
                    {domain.description}
                  </Text>
                )}

                <Group gap="xs" mt="sm" mb="sm" wrap="wrap" className={styles.actions}>
                  {canBoard && activeHandle && (
                    <Button
                      size="xs"
                      radius="md"
                      leftSection={<IconRocket size={14} />}
                      onClick={() => handleBoard(domain)}
                    >
                      {t('board_button', { handle: `@${activeHandle.handle}` })}
                    </Button>
                  )}
                  <Button
                    component="a"
                    href={appHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    size="xs"
                    radius="md"
                    variant="default"
                    rightSection={<IconExternalLink size={14} />}
                  >
                    {t('open_app')}
                  </Button>
                </Group>

                <Group wrap="nowrap" className={styles.owner} gap={8}>
                  <Avatar src={profile?.avatar} radius="xl" size={26} />
                  <Text size="xs" style={{ flexShrink: 0 }}>{t('verified_by')}</Text>
                  <Anchor
                    href={`https://bsky.app/profile/${domain.verifiedByDid}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    size="sm"
                    truncate="end"
                    title={profile?.handle ? `@${profile.handle}` : domain.verifiedByDid}
                  >
                    {profile?.handle ? `@${profile.handle}` : domain.verifiedByDid}
                  </Anchor>
                </Group>
              </article>
            );
          })}
        </div>
      )}
    </Stack>
  );
}
