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
  Tooltip,
} from '@mantine/core';
import {
  IconArrowLeft,
  IconInfoCircle,
  IconSearch,
  IconExternalLink,
  IconFileText,
  IconShieldLock,
} from '@tabler/icons-react';
import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AtPassportIcon } from '@atpassport/client/ui';
import { CustomBadge } from '@/components/CustomBadge';
import { useProfileStore } from '@/lib/profile-store';
import styles from './Directory.module.css';
import { ScreenshotGallery } from './ScreenshotGallery';
import type { LocalizedAppMetadata, VerifiedDomain } from '@/lib/security';
import { categoryTagLabel, getCategoryTags } from '@/lib/atstore-category-types';
import { resolveDomainDisplay } from '@/lib/domain-display';
import { getExternalAppInfoSources } from '@/lib/app-info-source';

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

function safeOptimizedImageUrl(raw?: string | null): string | null {
  const url = safeBskyCdnUrl(raw);
  if (!url) return null;
  const parsed = new URL(url);
  return parsed.pathname.startsWith('/img/') && !parsed.search ? url : null;
}

function DirectoryCoverImage({ url }: { url: string }) {
  const [aspectRatio, setAspectRatio] = useState(16 / 9);
  return (
    <div className={styles.coverFrame} style={{ aspectRatio }}>
      <Image src={url} alt="" fill sizes="(max-width: 800px) 100vw, 800px"
        className={styles.coverImage} onLoad={event => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (naturalWidth && naturalHeight) setAspectRatio(naturalWidth / naturalHeight);
        }} />
    </div>
  );
}

function DescriptionParagraphs({ description, locale }: { description: string; locale: string }) {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
  const paragraphs = description.split(/\n\s*\n/).flatMap(block => {
    const trimmed = block.trim();
    if (!trimmed) return [];
    if (trimmed.length <= 200 || trimmed.includes('\n')) return [trimmed];
    const result: string[] = [];
    let paragraph = '';
    for (const { segment } of segmenter.segment(trimmed)) {
      if (paragraph.trim() && paragraph.length + segment.length > 200) {
        result.push(paragraph.trim());
        paragraph = '';
      }
      paragraph += segment;
    }
    if (paragraph.trim()) result.push(paragraph.trim());
    return result;
  });
  return (
    <div className={styles.descriptionParagraphs}>
      {paragraphs.map((paragraph, index) => (
        <Text key={index} size="sm" className={styles.description}>{paragraph}</Text>
      ))}
    </div>
  );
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
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const listScroll = useRef<{ domain: string; top: number } | null>(null);
  const backButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (selectedDomain) {
      backButton.current?.focus({ preventScroll: true });
      if (window.scrollY !== 0) window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (listScroll.current) {
      const { domain, top } = listScroll.current;
      listScroll.current = null;
      document.getElementById(`directory-card-${domain}`)
        ?.querySelector<HTMLElement>('button[aria-expanded]')?.focus({ preventScroll: true });
      if (window.scrollY !== top) window.scrollTo({ top, behavior: 'instant' });
    }
  }, [selectedDomain]);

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

  const selectedApp = filteredDomains.find(domain => domain.domain === selectedDomain);
  const visibleDomains = selectedApp ? [selectedApp] : filteredDomains;
  const categoryOptions = [...new Set(initialDomains.flatMap(getCategoryTags))].sort();

  if (!initialDomains.length) {
    return <Text ta="center" py="xl">{t('no_domains')}</Text>;
  }

  return (
    <Stack gap="lg">
      {selectedApp ? (
        <Group>
          <Button ref={backButton} variant="default" leftSection={<IconArrowLeft size={16} />}
            onClick={() => setSelectedDomain(null)}>{t('back_to_list')}</Button>
        </Group>
      ) : (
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
      )}

      {visibleDomains.length === 0 ? (
        <Text ta="center" py="xl">{t('no_matching_domains')}</Text>
      ) : (
        <div className={styles.grid}>
          {visibleDomains.map((domain) => {
            const profile = profiles[domain.verifiedByDid];
            const display = resolveDomainDisplay(domain);
            const appHref = safeHttpsUrl(display.appUrl) ?? `https://${domain.domain}`;
            const { title, description: displayDescription, fullDescription } = resolveLocalizedCardText(domain, locale);
            const coverUrl = display.usesAtStore ? safeOptimizedImageUrl(domain.externalAppInfoHeroImageUrl) : null;
            const screenshots = display.usesAtStore && Array.isArray(domain.externalAppInfoScreenshotUrls)
              ? [...new Set(domain.externalAppInfoScreenshotUrls.map(safeOptimizedImageUrl).filter((url): url is string => url !== null))]
              : [];
            const hasDetails = Boolean(coverUrl || screenshots.length || (fullDescription && fullDescription !== displayDescription));
            const iconUrl = safeBskyCdnUrl(display.iconUrl);
            const termsUrl = safeHttpsUrl(display.termsOfServiceUrl);
            const privacyUrl = safeHttpsUrl(display.privacyPolicyUrl);
            const hasLegalLinks = Boolean(termsUrl || privacyUrl);
            const categoryTags = getCategoryTags(domain);
            const externalSources = getExternalAppInfoSources(domain);
            const infoSources = externalSources.length
              ? externalSources.map(source => source === 'atstore' ? 'at-store' : 'TOKIMEKI Atmosphere')
              : [t('app_info_source_manual')];
            const showDomainSubtitle = title.trim().toLowerCase() !== domain.domain.trim().toLowerCase();
            const descriptionExpanded = selectedDomain === domain.domain;
            const setDescriptionExpanded = (expanded: boolean) => {
              if (expanded) {
                listScroll.current = { domain: domain.domain, top: window.scrollY };
                setSelectedDomain(domain.domain);
              } else {
                setSelectedDomain(null);
              }
            };
            const ownerLabel = profile?.handle ? `@${profile.handle}` : domain.verifiedByDid;

            const renderAppAction = () => (
              domain.boardingUrl ? (
                <Tooltip withArrow label={t('login_with_passport')}>
                  <Button
                    component={Link}
                    href={`/${locale}/authentication?boarding=${encodeURIComponent(domain.domain)}`}
                    prefetch={false}
                    size={descriptionExpanded ? "md" : "sm"}
                    radius="md"
                    px={descriptionExpanded ? 18 : 12}
                    leftSection={<AtPassportIcon size={descriptionExpanded ? 20 : 16} />}
                    aria-label={t('login_with_passport')}
                    className={styles.actionButton}
                  >
                    {t(descriptionExpanded ? 'login_with_passport' : 'login_short')}
                  </Button>
                </Tooltip>
              ) : (
                <Tooltip withArrow label={t('open_app')}>
                  <Button
                    component="a"
                    href={appHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    size={descriptionExpanded ? "md" : "sm"}
                    radius="md"
                    px={descriptionExpanded ? 18 : 12}
                    variant="default"
                    leftSection={<IconExternalLink size={descriptionExpanded ? 18 : 16} />}
                    aria-label={t('open_app')}
                    className={styles.actionButton}
                  >
                    {t('open_short')}
                  </Button>
                </Tooltip>
              )
            );

            return (
              <article key={domain.domain} id={`directory-card-${domain.domain}`} className={styles.card} data-expanded={descriptionExpanded || undefined}>
                <div className={styles.cardHeader}>
                  {iconUrl && (
                    <Avatar src={iconUrl} alt="" radius="md" size={40} className={styles.appIcon} />
                  )}
                  <div className={styles.headerMeta}>
                    <Title order={2} size="h4" className={styles.cardTitle}>
                      <Anchor
                        href={appHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.titleLink}
                      >
                        <span className={styles.titleText}>{title}</span>
                        <IconExternalLink size={14} className={styles.titleExternalIcon} aria-hidden />
                      </Anchor>
                      <Tooltip
                        withArrow
                        multiline
                        events={{ hover: true, focus: true, touch: true }}
                        label={
                          <Stack gap={2}>
                            <Text size="xs" fw={600}>{t('app_info_source_title')}</Text>
                            {infoSources.map(source => <Text key={source} size="xs">{source}</Text>)}
                          </Stack>
                        }
                      >
                        <button type="button" className={styles.sourceBadge}
                          aria-label={t('app_info_source_aria', { sources: infoSources.join(', ') })}>
                          <IconInfoCircle size={14} aria-hidden />
                        </button>
                      </Tooltip>
                    </Title>
                    {showDomainSubtitle && (
                      <Text size="xs" c="dimmed" dir="ltr" className={styles.domainText}>
                        {domain.domain}
                      </Text>
                    )}
                  </div>
                  {!descriptionExpanded && <div className={styles.headerAction}>{renderAppAction()}</div>}
                </div>

                {((descriptionExpanded && hasDetails && displayDescription) || categoryTags.length > 0) && (
                  <div className={styles.cardMetadata}>
                    {descriptionExpanded && hasDetails && displayDescription && (
                      <Text size="sm" className={styles.expandedSummary}>{displayDescription}</Text>
                    )}
                    {categoryTags.length > 0 && (
                      <Group gap={6} className={styles.categoryTags}>
                        {categoryTags.map((tag) => {
                          const active = category === tag;
                          return descriptionExpanded ? (
                            <CustomBadge key={tag} variant={active ? 'filled' : 'light'} color="blue">{displayTag(tag)}</CustomBadge>
                          ) : (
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
                  </div>
                )}

                {hasDetails ? (
                  <div className={styles.descriptionSpoiler}>
                    <div id={`app-description-${domain.domain}`} role="region">
                      {descriptionExpanded ? (
                        <>
                          {(coverUrl || (fullDescription && fullDescription !== displayDescription)) && (
                            <div className={styles.expandedDetails}>
                              {coverUrl && <DirectoryCoverImage key={coverUrl} url={coverUrl} />}
                              {fullDescription && fullDescription !== displayDescription && (
                                <DescriptionParagraphs description={fullDescription} locale={locale} />
                              )}
                            </div>
                          )}
                          {screenshots.length > 0 && <ScreenshotGallery urls={screenshots} />}
                        </>
                      ) : displayDescription && (
                        <Text size="sm" lineClamp={3} className={styles.description}>{displayDescription}</Text>
                      )}
                    </div>
                    {!descriptionExpanded && (
                      <Anchor component="button" type="button" size="xs" mt={4}
                        aria-expanded={false} aria-controls={`app-description-${domain.domain}`}
                        onClick={() => setDescriptionExpanded(true)}>
                        {t('description_expand')}
                      </Anchor>
                    )}
                  </div>
                ) : displayDescription && (
                  descriptionExpanded ? (
                    <div role="region" className={styles.descriptionSpoiler}>
                      <DescriptionParagraphs description={displayDescription} locale={locale} />
                    </div>
                  ) : (
                    <Spoiler
                      maxHeight={66}
                      expanded={false}
                      onExpandedChange={setDescriptionExpanded}
                      showLabel={t('description_expand')}
                      hideLabel={t('description_collapse')}
                      className={styles.descriptionSpoiler}
                      classNames={{ control: styles.descriptionControl }}
                    >
                      <Text size="sm" className={styles.description}>{displayDescription}</Text>
                    </Spoiler>
                  )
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

                  <Group justify="space-between" wrap="nowrap" className={styles.owner} gap={8}>
                    <Group wrap="nowrap" gap={8} className={styles.ownerIdentity}>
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
                    {descriptionExpanded && <div className={styles.headerAction}>{renderAppAction()}</div>}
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
