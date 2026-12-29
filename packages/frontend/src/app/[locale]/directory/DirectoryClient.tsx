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
  Spoiler,
  Image,
  Tooltip,
} from '@mantine/core';
import {
  IconCheck,
  IconShieldCheck,
  IconSearch,
  IconExternalLink,
  IconFileText,
  IconShieldLock,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AtPassportIcon } from '@atpassport/client/ui';
import { CustomBadge } from '@/components/CustomBadge';
import { useProfileStore } from '@/lib/profile-store';
import styles from './Directory.module.css';
import type { LocalizedAppMetadata, VerifiedDomain } from '@/lib/security';
import { categoryTagLabel, getCategoryTags } from '@/lib/atstore-category-types';
import { resolveDomainDisplay } from '@/lib/domain-display';

const KANA_PATTERN = /[\u3040-\u30FF]/;

interface DirectoryClientProps {
  locale: string;
  initialDomains: VerifiedDomain[];
}

function safeHttpsUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function safeBskyCdnUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname.toLowerCase() !== 'cdn.bsky.app' ||
      parsed.username ||
      parsed.password ||
      parsed.port !== '' ||
      parsed.hash !== ''
    ) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function findLocalizedEntry(
  localizedMap: Record<string, LocalizedAppMetadata> | null | undefined,
  targetLocale: string,
): LocalizedAppMetadata | undefined {
  if (!localizedMap) return undefined;
  const lower = targetLocale.toLowerCase();
  if (localizedMap[lower]) return localizedMap[lower];
  const base = lower.split('-')[0];
  if (localizedMap[base]) return localizedMap[base];
  const prefixKey = Object.keys(localizedMap).find((key) => key.toLowerCase().startsWith(`${base}-`));
  return prefixKey ? localizedMap[prefixKey] : undefined;
}

function resolveLocalizedCardText(domain: VerifiedDomain, locale: string): { title: string; description: string | null; fullDescription: string | null } {
  const display = resolveDomainDisplay(domain);
  if (!display.usesExternal) {
    return {
      title: display.appName || domain.domain,
      description: domain.description || null,
      fullDescription: domain.description || null,
    };
  }
  const baseLocale = locale.toLowerCase().split('-')[0];
  let localized = findLocalizedEntry(domain.externalAppInfoLocalized, locale);
  if (!localized && baseLocale !== 'ja') {
    const defaultText = domain.externalAppInfoFullDescription ?? domain.externalAppInfoDescription ?? domain.description ?? '';
    if (KANA_PATTERN.test(defaultText)) {
      localized = findLocalizedEntry(domain.externalAppInfoLocalized, 'en');
    }
  }
  const title = localized?.name || display.appName || domain.domain;
  const description = localized?.description || domain.externalAppInfoDescription ||
    localized?.fullDescription || domain.externalAppInfoFullDescription || domain.description || null;
  const fullDescription = localized?.fullDescription || domain.externalAppInfoFullDescription || description;
  return { title, description, fullDescription };
}

export default function DirectoryClient({
  locale,
  initialDomains,
}: DirectoryClientProps) {
  const t = useTranslations('Directory');
  const profiles = useProfileStore((state) => state.profiles);
  const fetchProfiles = useProfileStore((state) => state.fetchProfiles);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [expandedDomains, setExpandedDomains] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const dids = initialDomains.map((d) => d.verifiedByDid);
    if (dids.length === 0) return;
    void fetchProfiles(dids);
  }, [initialDomains, fetchProfiles]);

  const displayTag = useMemo(
    () => (tag: string) =>
      ['social', 'blog', 'media', 'tools', 'other'].includes(tag)
        ? t(`category_${tag}` as Parameters<typeof t>[0])
        : categoryTagLabel(tag),
    [t],
  );

  const filteredDomains = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialDomains.filter((domain) => {
      const domainTags = getCategoryTags(domain);
      if (category !== 'all' && !domainTags.includes(category)) {
        return false;
      }
      if (!q) return true;
      const display = resolveDomainDisplay(domain);
      const localizedTexts = display.usesExternal
        ? Object.values(domain.externalAppInfoLocalized ?? {}).flatMap((entry) => [
            entry.name,
            entry.description,
            entry.fullDescription,
          ])
        : [];
      const haystack = [
        display.appName,
        domain.domain,
        domain.description,
        ...(display.usesExternal ? [domain.externalAppInfoFullDescription, domain.externalAppInfoDescription] : []),
        ...domainTags,
        ...domainTags.map(displayTag),
        ...localizedTexts,
      ]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [initialDomains, query, category, displayTag]);

  const categoryOptions = [...new Set(initialDomains.flatMap(getCategoryTags))].sort();

  if (!initialDomains.length) {
    return <Text ta="center" py="xl">{t('no_domains')}</Text>;
  }

  return (
    <Stack gap="lg">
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
          data={[{ value: 'all', label: t('category_all') }, ...categoryOptions.map((value) => ({ value, label: displayTag(value) }))]}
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
            const display = resolveDomainDisplay(domain);
            const appHref = safeHttpsUrl(display.appUrl) ?? `https://${domain.domain}`;
            const { title, description: displayDescription, fullDescription } = resolveLocalizedCardText(domain, locale);
            const coverUrl = display.usesAtStore ? safeBskyCdnUrl(domain.externalAppInfoHeroImageUrl) : null;
            const hasDetails = Boolean(coverUrl || (fullDescription && fullDescription !== displayDescription));
            const iconUrl = safeBskyCdnUrl(display.iconUrl);
            const termsUrl = safeHttpsUrl(display.termsOfServiceUrl);
            const privacyUrl = safeHttpsUrl(display.privacyPolicyUrl);
            const hasLegalLinks = Boolean(termsUrl || privacyUrl);
            const categoryTags = getCategoryTags(domain);
            const verifiedSources: string[] = [];
            if (domain.atstorePublishedByDeveloper === true) verifiedSources.push('AT Store');
            if (domain.tokimekiVerifiedByDeveloper === true) verifiedSources.push('TOKIMEKI Atmosphere');
            const showDomainSubtitle = title.trim().toLowerCase() !== domain.domain.trim().toLowerCase();
            const descriptionExpanded = expandedDomains.has(domain.domain);
            const setDescriptionExpanded = (expanded: boolean) => {
              setExpandedDomains(previous => {
                const next = new Set(previous);
                if (expanded) next.add(domain.domain);
                else next.delete(domain.domain);
                return next;
              });
            };
            const ownerLabel = profile?.handle ? `@${profile.handle}` : domain.verifiedByDid;

            return (
              <article key={domain.domain} className={styles.card} data-expanded={descriptionExpanded || undefined}>
                <div className={styles.cardHeader}>
                  {iconUrl && (
                    <Avatar
                      src={iconUrl}
                      alt=""
                      radius="md"
                      size={40}
                      className={styles.appIcon}
                    />
                  )}
                  <div className={styles.headerMeta}>
                    <Title order={2} size="h4" className={styles.cardTitle}>
                      <Anchor
                        href={appHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.titleLink}
                      >
                        {title}
                        <IconExternalLink size={14} className={styles.titleExternalIcon} aria-hidden />
                      </Anchor>
                      {verifiedSources.length > 0 && (
                        <Tooltip
                          withArrow
                          multiline
                          events={{ hover: true, focus: true, touch: true }}
                          label={
                            <Stack gap={2}>
                              <Text size="xs" fw={600}>{t('developer_verified_title')}</Text>
                              {verifiedSources.map((src) => (
                                <Group key={src} gap={4} wrap="nowrap">
                                  <IconCheck size={12} aria-hidden />
                                  <Text size="xs">{src}</Text>
                                </Group>
                              ))}
                            </Stack>
                          }
                        >
                          <button
                            type="button"
                            className={styles.verifiedBadge}
                            aria-label={t('developer_verified_aria', { sources: verifiedSources.join(', ') })}
                          >
                            <IconShieldCheck size={13} aria-hidden />
                          </button>
                        </Tooltip>
                      )}
                    </Title>
                    {showDomainSubtitle && (
                      <Text size="xs" c="dimmed" dir="ltr" className={styles.domainText}>
                        {domain.domain}
                      </Text>
                    )}
                  </div>
                  <div className={styles.headerAction}>
                    {domain.boardingUrl ? (
                      <Tooltip withArrow label={t('login_with_passport')}>
                        <Button
                          component={Link}
                          href={`/${locale}/authentication?boarding=${encodeURIComponent(domain.domain)}`}
                          prefetch={false}
                          size="xs"
                          radius="md"
                          px={10}
                          leftSection={<AtPassportIcon size={14} />}
                          aria-label={t('login_with_passport')}
                          className={styles.actionButton}
                        >
                          {t('login_short')}
                        </Button>
                      </Tooltip>
                    ) : (
                      <Tooltip withArrow label={t('open_app')}>
                        <Button
                          component="a"
                          href={appHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          size="xs"
                          radius="md"
                          px={10}
                          variant="default"
                          leftSection={<IconExternalLink size={14} />}
                          aria-label={t('open_app')}
                          className={styles.actionButton}
                        >
                          {t('open_short')}
                        </Button>
                      </Tooltip>
                    )}
                  </div>
                </div>

                {categoryTags.length > 0 && (
                  <Group gap={6} className={styles.categoryTags}>
                    {categoryTags.map((tag) => {
                      const active = category === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={styles.categoryTagButton}
                          aria-pressed={active}
                          onClick={() => setCategory((prev) => (prev === tag ? 'all' : tag))}
                        >
                          <CustomBadge variant={active ? 'filled' : 'light'} color="blue">
                            {displayTag(tag)}
                          </CustomBadge>
                        </button>
                      );
                    })}
                  </Group>
                )}

                {hasDetails ? (
                  <div className={styles.descriptionSpoiler}>
                    <div id={`app-description-${domain.domain}`} role="region">
                      {descriptionExpanded ? (
                        <div className={styles.expandedDetails} data-has-cover={Boolean(coverUrl && fullDescription) || undefined}>
                          {coverUrl && (
                            <Image src={coverUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className={styles.coverImage} />
                          )}
                          {fullDescription && <Text size="sm" className={styles.description}>{fullDescription}</Text>}
                        </div>
                      ) : displayDescription && (
                        <Text size="sm" lineClamp={3} className={styles.description}>{displayDescription}</Text>
                      )}
                    </div>
                    <Anchor component="button" type="button" size="xs" mt={4}
                      aria-expanded={descriptionExpanded} aria-controls={`app-description-${domain.domain}`}
                      onClick={() => setDescriptionExpanded(!descriptionExpanded)}>
                      {t(descriptionExpanded ? 'description_collapse' : 'description_expand')}
                    </Anchor>
                  </div>
                ) : displayDescription && (
                  <Spoiler
                    // Keep the collapse control when the wider card fits the whole description.
                    maxHeight={descriptionExpanded ? 0 : 66}
                    expanded={descriptionExpanded}
                    onExpandedChange={setDescriptionExpanded}
                    showLabel={t('description_expand')}
                    hideLabel={t('description_collapse')}
                    className={styles.descriptionSpoiler}
                    classNames={{ control: styles.descriptionControl }}
                  >
                    <Text size="sm" className={styles.description}>{displayDescription}</Text>
                  </Spoiler>
                )}

                <div className={styles.cardFooter}>
                  {hasLegalLinks && (
                    <div className={styles.legalLinks}>
                      {termsUrl && (
                        <Anchor
                          href={termsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          lh={1}
                          className={styles.legalLink}
                        >
                          <IconFileText size={14} className={styles.legalLinkIcon} aria-hidden />
                          <span>{t('terms_of_service')}</span>
                        </Anchor>
                      )}
                      {privacyUrl && (
                        <Anchor
                          href={privacyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          lh={1}
                          className={styles.legalLink}
                        >
                          <IconShieldLock size={14} className={styles.legalLinkIcon} aria-hidden />
                          <span>{t('privacy_policy')}</span>
                        </Anchor>
                      )}
                    </div>
                  )}

                  <Group wrap="nowrap" className={styles.owner} gap={8}>
                    <Avatar src={profile?.avatar} radius="xl" size={24} />
                    <Anchor
                      href={`https://bsky.app/profile/${domain.verifiedByDid}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      size="sm"
                      truncate="end"
                      title={`${t('verified_by')}: ${ownerLabel}`}
                    >
                      {ownerLabel}
                    </Anchor>
                  </Group>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </Stack>
  );
}
