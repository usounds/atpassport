'use client';

import {
  Group,
  Title,
  Avatar,
  Anchor,
  Text,
  TextInput,
  Button,
  Stack,
  Tooltip,
} from '@mantine/core';
import {
  IconInfoCircle,
  IconSearch,
  IconExternalLink,
  IconFileText,
  IconShieldLock,
  IconX,
} from '@tabler/icons-react';
import Link from 'next/link';
import Image from 'next/image';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AtPassportIcon } from '@atpassport/client/ui';
import { CustomBadge } from '@/components/CustomBadge';
import { useProfileStore } from '@/lib/profile-store';
import styles from './Directory.module.css';
import { ScreenshotGallery } from './ScreenshotGallery';
import { CategoryFilterPopover } from './CategoryFilterPopover';
import { TagFilterPopover } from './TagFilterPopover';
import {
  buildCategoryTree,
  buildTagOptions,
  formatCategoryTrail,
  normalizeSelectedCategories,
  normalizeSelectedTags,
  type CategoryRootKey,
} from './directory-filters';
import type { VerifiedDomain } from '@/lib/security';
import {
  domainMatchesAppTags,
  domainMatchesCategoryFilters,
  getAppTags,
  getCategorySlugs,
} from '@/lib/atstore-category-types';
import { resolveDomainDisplay } from '@/lib/domain-display';
import { getDirectoryExternalAppInfoSources } from '@/lib/app-info-source';
import { resolveLocalizedCardText } from '@/lib/directory-display';

const RETURN_KEY = 'atpassport.directory.return';

interface DirectoryReturn {
  listUrl: string;
  scrollY: number;
}

function readDirectoryReturn(): DirectoryReturn | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? 'null');
    if (value && typeof value.listUrl === 'string' && Number.isFinite(value.scrollY)) return value;
  } catch { /* Storage may be unavailable. */ }
  return null;
}

const EMPTY_FILTERS: string[] = [];

function readLocationParam(name: string, fallback: string, detail: boolean): string {
  if (detail || typeof window === 'undefined') return fallback;
  return new URL(window.location.href).searchParams.get(name) ?? fallback;
}

function readInitialCategories(initialCategories: string[], detail: boolean): string[] {
  if (detail) return [];
  if (typeof window === 'undefined') return normalizeSelectedCategories(initialCategories);
  const values = new URL(window.location.href).searchParams.getAll('category');
  return normalizeSelectedCategories(values.length > 0 ? values : initialCategories);
}

function readInitialTags(initialTags: string[], detail: boolean): string[] {
  if (detail) return [];
  if (typeof window === 'undefined') return normalizeSelectedTags(initialTags);
  const values = new URL(window.location.href).searchParams.getAll('tag');
  return normalizeSelectedTags(values.length > 0 ? values : initialTags);
}

interface DirectoryClientProps {
  locale: string;
  initialDomains: VerifiedDomain[];
  detail?: boolean;
  initialQuery?: string;
  initialCategories?: string[];
  initialTags?: string[];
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
      <Image src={url} alt="" fill loading="eager" sizes="(max-width: 800px) 100vw, 800px"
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

export default function DirectoryClient({
  locale,
  initialDomains,
  detail = false,
  initialQuery = '',
  initialCategories = EMPTY_FILTERS,
  initialTags = EMPTY_FILTERS,
}: DirectoryClientProps) {
  const t = useTranslations('Directory');
  const profiles = useProfileStore((state) => state.profiles);
  const fetchProfiles = useProfileStore((state) => state.fetchProfiles);

  const [query, setQuery] = useState(() => readLocationParam('q', initialQuery, detail));
  const [categories, setCategories] = useState<string[]>(
    () => readInitialCategories(initialCategories, detail),
  );
  const [tags, setTags] = useState<string[]>(
    () => readInitialTags(initialTags, detail),
  );
  const categoryTriggerRef = useRef<HTMLButtonElement>(null);
  const tagTriggerRef = useRef<HTMLButtonElement>(null);
  const detailHeaderActionRef = useRef<HTMLDivElement>(null);
  const [showDetailStickyAction, setShowDetailStickyAction] = useState(false);

  // Show the floating detail action once the in-card header action scrolls
  // out of view. Also keep it visible at the very bottom of the page, where a
  // tall viewport can otherwise leave the header action on screen.
  useEffect(() => {
    if (!detail) return;
    const headerAction = detailHeaderActionRef.current;
    if (!headerAction || typeof IntersectionObserver === 'undefined') return;
    let headerActionOffscreen = false;
    const syncVisibility = () => {
      const root = document.documentElement;
      const scrollable = root.scrollHeight > window.innerHeight + 2;
      const atPageEnd = scrollable
        && window.scrollY + window.innerHeight >= root.scrollHeight - 2;
      setShowDetailStickyAction(headerActionOffscreen || atPageEnd);
    };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === headerAction) {
          headerActionOffscreen = !entry.isIntersecting;
          syncVisibility();
        }
      }
    }, { root: null, rootMargin: '0px', threshold: 0 });
    observer.observe(headerAction);
    window.addEventListener('scroll', syncVisibility, { passive: true });
    window.addEventListener('resize', syncVisibility);
    syncVisibility();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', syncVisibility);
      window.removeEventListener('resize', syncVisibility);
    };
  }, [detail]);

  useLayoutEffect(() => {
    if (detail) return;
    const url = new URL(window.location.href);
    const saved = readDirectoryReturn();
    if (saved?.listUrl !== url.pathname + url.search) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: saved.scrollY, behavior: 'instant' });
      try { sessionStorage.removeItem(RETURN_KEY); } catch { /* Optional storage. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [detail]);

  useEffect(() => {
    if (detail) return;
    const onPopState = () => {
      const url = new URL(window.location.href);
      const urlCategories = url.searchParams.getAll('category');
      const urlTags = url.searchParams.getAll('tag');
      setQuery(url.searchParams.get('q') ?? initialQuery);
      setCategories(normalizeSelectedCategories(
        urlCategories.length > 0 ? urlCategories : initialCategories,
      ));
      setTags(normalizeSelectedTags(urlTags.length > 0 ? urlTags : initialTags));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [detail, initialQuery, initialCategories, initialTags]);

  const updateFilters = (
    nextQuery: string,
    nextCategories: readonly string[],
    nextTags: readonly string[],
  ) => {
    const normalizedCategories = normalizeSelectedCategories(nextCategories);
    const normalizedTags = normalizeSelectedTags(nextTags);
    setQuery(nextQuery);
    setCategories(normalizedCategories);
    setTags(normalizedTags);
    const url = new URL(window.location.href);
    if (nextQuery) url.searchParams.set('q', nextQuery);
    else url.searchParams.delete('q');
    url.searchParams.delete('category');
    for (const category of normalizedCategories) {
      url.searchParams.append('category', category);
    }
    url.searchParams.delete('tag');
    for (const tag of normalizedTags) {
      url.searchParams.append('tag', tag);
    }
    window.history.replaceState(null, '', url);
  };

  const toggleCategory = (slug: string) => {
    const next = categories.includes(slug)
      ? categories.filter((item) => item !== slug)
      : [
          ...categories.filter((item) => !(slug.startsWith(`${item}/`) || item.startsWith(`${slug}/`))),
          slug,
        ];
    updateFilters(query, next, tags);
  };

  const toggleTag = (tag: string) => {
    const next = tags.includes(tag)
      ? tags.filter((item) => item !== tag)
      : [...tags, tag];
    updateFilters(query, categories, next);
  };

  const clearSelectedFilters = () => {
    updateFilters(query, [], []);
  };

  const rememberList = () => {
    try {
      sessionStorage.setItem(RETURN_KEY, JSON.stringify({
        listUrl: window.location.pathname + window.location.search,
        scrollY: window.scrollY,
      }));
    } catch { /* Optional storage. */ }
  };

  useEffect(() => {
    const dids = initialDomains.map((d) => d.verifiedByDid);
    if (dids.length === 0) return;
    void fetchProfiles(dids);
  }, [initialDomains, fetchProfiles]);

  const translateCategoryRoot = useCallback((key: CategoryRootKey) => t(key), [t]);
  const categoryTree = useMemo(
    () => buildCategoryTree(initialDomains, translateCategoryRoot),
    [initialDomains, translateCategoryRoot],
  );
  const tagOptions = useMemo(() => buildTagOptions(initialDomains), [initialDomains]);

  const filteredDomains = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialDomains.filter((domain) => {
      if (!domainMatchesCategoryFilters(domain, categories)) return false;
      if (!domainMatchesAppTags(domain, tags)) return false;
      if (!q) return true;
      const domainCategories = getCategorySlugs(domain);
      const domainAppTags = getAppTags(domain);
      const display = resolveDomainDisplay(domain, { includeDeveloperApprovedAtStore: true });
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
        ...domainCategories,
        ...domainCategories.map((slug) => formatCategoryTrail(slug, translateCategoryRoot)),
        ...domainAppTags,
        ...localizedTexts,
      ]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [initialDomains, query, categories, tags, translateCategoryRoot]);

  const visibleDomains = detail ? initialDomains : filteredDomains;

  if (!initialDomains.length) {
    return <Text ta="center" py="xl">{t('no_domains')}</Text>;
  }

  return (
    <Stack gap="lg">
      {!detail && (
        <>
          <div className={styles.toolbar}>
            <TextInput
              placeholder={t('search_placeholder')}
              aria-label={t('search_placeholder')}
              leftSection={<IconSearch size={16} />}
              value={query}
              onChange={(event) => updateFilters(event.currentTarget.value, categories, tags)}
              className={styles.searchInput}
            />
            {categoryTree.length > 0 && (
              <CategoryFilterPopover
                tree={categoryTree}
                selected={categories}
                onChange={(next) => updateFilters(query, next, tags)}
                triggerRef={categoryTriggerRef}
              />
            )}
            {tagOptions.length > 0 && (
              <TagFilterPopover
                options={tagOptions}
                selected={tags}
                onChange={(next) => updateFilters(query, categories, next)}
                triggerRef={tagTriggerRef}
              />
            )}
          </div>
          {(categories.length > 0 || tags.length > 0) && (
            <div
              className={styles.activeFilters}
              role="group"
              aria-label={t('active_filters_label')}
            >
              {categories.map((slug) => {
                const label = formatCategoryTrail(slug, translateCategoryRoot);
                return (
                  <button
                    key={`category-${slug}`}
                    type="button"
                    className={`${styles.activeFilterChip} ${styles.activeFilterChipCategory}`}
                    aria-label={t('remove_category_filter', { name: label })}
                    onClick={() => {
                      updateFilters(query, categories.filter((item) => item !== slug), tags);
                      categoryTriggerRef.current?.focus();
                    }}
                  >
                    {label}
                    <IconX size={12} aria-hidden />
                  </button>
                );
              })}
              {tags.map((tag) => (
                <button
                  key={`tag-${tag}`}
                  type="button"
                  className={`${styles.activeFilterChip} ${styles.activeFilterChipTag}`}
                  aria-label={t('remove_tag_filter', { name: tag })}
                  onClick={() => {
                    updateFilters(query, categories, tags.filter((item) => item !== tag));
                    tagTriggerRef.current?.focus();
                  }}
                >
                  {tag}
                  <IconX size={12} aria-hidden />
                </button>
              ))}
              <Button variant="subtle" size="xs" onClick={clearSelectedFilters}>
                {t('clear_selected_filters')}
              </Button>
            </div>
          )}
        </>
      )}

      {visibleDomains.length === 0 ? (
        <div className={styles.emptyResult}>
          <Text ta="center" py="xl">{t('no_matching_domains')}</Text>
          {!detail && (categories.length > 0 || tags.length > 0) && (
            <Button variant="subtle" size="xs" onClick={clearSelectedFilters}>
              {t('clear_selected_filters')}
            </Button>
          )}
        </div>
      ) : (
        <div className={detail ? undefined : styles.grid}>
          {visibleDomains.map((domain) => {
            const profile = profiles[domain.verifiedByDid];
            const display = resolveDomainDisplay(domain, { includeDeveloperApprovedAtStore: true });
            const appHref = safeHttpsUrl(display.appUrl) ?? `https://${domain.domain}`;
            const { title, description: displayDescription, fullDescription, sources: fieldSources } = resolveLocalizedCardText(domain, locale);
            const coverUrl = display.usesAtStore ? safeOptimizedImageUrl(domain.externalAppInfoHeroImageUrl) : null;
            const screenshots = display.usesAtStore && Array.isArray(domain.externalAppInfoScreenshotUrls)
              ? [...new Set(domain.externalAppInfoScreenshotUrls.map(safeOptimizedImageUrl).filter((url): url is string => url !== null))]
              : [];
            const hasDetails = Boolean(coverUrl || screenshots.length || (fullDescription && fullDescription !== displayDescription));
            const iconUrl = safeBskyCdnUrl(display.iconUrl);
            const termsUrl = safeHttpsUrl(display.termsOfServiceUrl);
            const privacyUrl = safeHttpsUrl(display.privacyPolicyUrl);
            const hasLegalLinks = Boolean(termsUrl || privacyUrl);
            const categorySlugs = getCategorySlugs(domain);
            const appTags = getAppTags(domain);
            const hasFacets = categorySlugs.length > 0 || appTags.length > 0;
            const externalSources = getDirectoryExternalAppInfoSources(domain);
            const infoSources = externalSources.length
              ? externalSources.map(source => source === 'atstore' ? 'at-store' : t('source_tokimeki'))
              : [t('app_info_source_manual')];
            const showDomainSubtitle = title.trim().toLowerCase() !== domain.domain.trim().toLowerCase();
            const descriptionExpanded = detail;
            const detailPath = `/${locale}/directory/${encodeURIComponent(domain.domain)}`;
            const ownerLabel = profile?.handle ? `@${profile.handle}` : domain.verifiedByDid;

            const showShortDescription = descriptionExpanded && hasDetails && Boolean(displayDescription);
            const showLongDescription = Boolean(fullDescription && (!hasDetails || fullDescription !== displayDescription));
            const formatFieldSource = (source: 'atstore' | 'tokimeki' | 'manual') =>
              source === 'atstore'
                ? 'at-store'
                : source === 'tokimeki'
                  ? t('source_tokimeki')
                  : t('app_info_source_manual');
            const attributionRows: { key: string; label: string; value: string }[] = [];
            if (descriptionExpanded) {
              if (iconUrl && fieldSources.icon && fieldSources.name === fieldSources.icon) {
                attributionRows.push({
                  key: 'name-icon',
                  label: t('source_field_name_and_icon'),
                  value: formatFieldSource(fieldSources.name),
                });
              } else {
                attributionRows.push({
                  key: 'name',
                  label: t('source_field_name'),
                  value: formatFieldSource(fieldSources.name),
                });
                if (iconUrl && fieldSources.icon) {
                  attributionRows.push({
                    key: 'icon',
                    label: t('source_field_icon'),
                    value: formatFieldSource(fieldSources.icon),
                  });
                }
              }
              if (showShortDescription && fieldSources.shortDescription) {
                attributionRows.push({
                  key: 'short-description',
                  label: t('source_field_short_description'),
                  value: formatFieldSource(fieldSources.shortDescription),
                });
              }
              if (showLongDescription && fieldSources.longDescription) {
                attributionRows.push({
                  key: 'long-description',
                  label: t('source_field_long_description'),
                  value: formatFieldSource(fieldSources.longDescription),
                });
              }
              if (coverUrl) {
                attributionRows.push({
                  key: 'hero-image',
                  label: t('source_field_hero_image'),
                  value: formatFieldSource(domain.externalAppInfoFieldSources?.heroImageUrl ?? 'atstore'),
                });
              }
              if (screenshots.length > 0) {
                attributionRows.push({
                  key: 'screenshots',
                  label: t('source_field_screenshots'),
                  value: formatFieldSource(domain.externalAppInfoFieldSources?.screenshotUrls ?? 'atstore'),
                });
              }
            }
            const attributionGroups: { source: string; fields: string[] }[] = [];
            for (const row of attributionRows) {
              const group = attributionGroups.find((item) => item.source === row.value);
              if (group) group.fields.push(row.label);
              else attributionGroups.push({ source: row.value, fields: [row.label] });
            }

            const renderAppAction = (floating = false) => {
              const showFloatingIcon = floating && Boolean(iconUrl);
              const showPassportBadge = Boolean(domain.boardingUrl);
              const floatingAppIcon = showFloatingIcon ? (
                <span className={styles.stickyAppIconWrap}>
                  <Avatar src={iconUrl!} alt="" radius="xl" size={32} className={styles.stickyAppIcon} />
                  {showPassportBadge && (
                    <span className={styles.stickyPassportBadge} aria-hidden="true">
                      <AtPassportIcon size={12} />
                    </span>
                  )}
                </span>
              ) : null;
              return domain.boardingUrl ? (
                <Tooltip withArrow label={t('login_with_passport')}>
                  <Button
                    component={Link}
                    href={`/${locale}/authentication?boarding=${encodeURIComponent(domain.domain)}`}
                    prefetch={false}
                    variant={floating || descriptionExpanded ? 'filled' : undefined}
                    size={descriptionExpanded ? "md" : "sm"}
                    radius="md"
                    px={descriptionExpanded ? 18 : 12}
                    leftSection={
                      showFloatingIcon
                        ? floatingAppIcon
                        : <AtPassportIcon size={16} aria-hidden />
                    }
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
                    leftSection={showFloatingIcon ? floatingAppIcon : <IconExternalLink size={descriptionExpanded ? 18 : 16} />}
                    rightSection={showFloatingIcon ? <IconExternalLink size={16} className={styles.stickyExternalIcon} aria-hidden /> : undefined}
                    aria-label={t('open_app')}
                    className={styles.actionButton}
                  >
                    {t('open_short')}
                  </Button>
                </Tooltip>
              );
            };

            return (
              <Fragment key={domain.domain}>
                <article id={`directory-card-${domain.domain}`} className={detail ? styles.detailPage : styles.card}>
                <div className={styles.cardHeader}>
                  {iconUrl && (
                    <Avatar src={iconUrl} alt="" radius="md" size={detail ? 56 : 40} className={styles.appIcon} />
                  )}
                  <div className={styles.headerMeta}>
                    <Title order={detail ? 1 : 2} size={detail ? "h2" : "h4"} className={styles.cardTitle}>
                      <Anchor
                        href={appHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.titleLink}
                      >
                        <span className={styles.titleText}>{title}</span>
                        <IconExternalLink size={14} className={styles.titleExternalIcon} aria-hidden />
                      </Anchor>
                      {!descriptionExpanded && (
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
                      )}
                    </Title>
                    {showDomainSubtitle && (
                      <Text size="xs" c="dimmed" dir="ltr" className={styles.domainText}>
                        {domain.domain}
                      </Text>
                    )}
                  </div>
                  {descriptionExpanded && (
                    <div ref={detailHeaderActionRef} className={styles.headerAction} data-testid="directory-header-action">
                      {renderAppAction()}
                    </div>
                  )}
                  {!descriptionExpanded && domain.boardingUrl && <div className={styles.headerAction}>{renderAppAction()}</div>}
                </div>

                {((descriptionExpanded && hasDetails && displayDescription) || hasFacets) && (
                  <div className={styles.cardMetadata}>
                    {descriptionExpanded && hasDetails && displayDescription && (
                      <Text size="sm" className={styles.expandedSummary}>{displayDescription}</Text>
                    )}
                    {hasFacets && (
                      <div className={styles.cardFacets}>
                        {categorySlugs.length > 0 && (
                          <div className={styles.facetGroup}>
                            {descriptionExpanded && (
                              <span className={styles.facetGroupLabel}>{t('category_filter_button')}</span>
                            )}
                            {categorySlugs.map((slug) => {
                              const label = formatCategoryTrail(slug, translateCategoryRoot);
                              return descriptionExpanded ? (
                                <CustomBadge key={`category-${slug}`} variant="light" color="blue">
                                  {label}
                                </CustomBadge>
                              ) : (
                                <button
                                  key={`category-${slug}`}
                                  type="button"
                                  className={styles.facetChipButton}
                                  aria-pressed={categories.includes(slug)}
                                  onClick={() => toggleCategory(slug)}
                                >
                                  <CustomBadge
                                    variant={categories.includes(slug) ? 'filled' : 'light'}
                                    color="blue"
                                  >
                                    {label}
                                  </CustomBadge>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {appTags.length > 0 && (
                          <div className={styles.facetGroup}>
                            {descriptionExpanded && (
                              <span className={styles.facetGroupLabel}>{t('tag_filter_button')}</span>
                            )}
                            {appTags.map((tag) => (
                              descriptionExpanded ? (
                                <CustomBadge key={`tag-${tag}`} variant="dot" color="gray">
                                  {tag}
                                </CustomBadge>
                              ) : (
                                <button
                                  key={`tag-${tag}`}
                                  type="button"
                                  className={styles.facetChipButton}
                                  aria-pressed={tags.includes(tag)}
                                  onClick={() => toggleTag(tag)}
                                >
                                  <CustomBadge
                                    variant={tags.includes(tag) ? 'filled' : 'dot'}
                                    color="gray"
                                  >
                                    {tag}
                                  </CustomBadge>
                                </button>
                              )
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className={styles.descriptionSpoiler}>
                  <div id={`app-description-${domain.domain}`} role="region">
                    {descriptionExpanded ? (
                      <>
                        {(coverUrl || fullDescription) && (
                          <div className={styles.expandedDetails}>
                            {coverUrl && <DirectoryCoverImage key={coverUrl} url={coverUrl} />}
                            {fullDescription && (!hasDetails || fullDescription !== displayDescription) && (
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
                    <Anchor component={Link} href={detailPath} size="xs" mt={4} prefetch={false}
                      onNavigate={rememberList}>
                      {t(hasDetails || (displayDescription?.length ?? 0) > 100 ? 'description_expand' : 'view_details')}
                    </Anchor>
                  )}
                </div>

                <div className={styles.cardFooter}>
                  <Group justify="space-between" wrap="nowrap" className={styles.owner} gap={8}>
                    <Group wrap="nowrap" gap={8} className={styles.ownerIdentity}>
                      <Avatar src={profile?.avatar} radius="xl" size={24} />
                      <Anchor
                        href={`https://bsky.app/profile/${domain.verifiedByDid}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        size="sm"
                        truncate={descriptionExpanded ? undefined : 'end'}
                        title={`${t('verified_by')}: ${ownerLabel}`}
                      >
                        {ownerLabel}
                      </Anchor>
                    </Group>
                  </Group>

                  {descriptionExpanded && hasLegalLinks && (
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

                  {descriptionExpanded && attributionGroups.length > 0 && (
                    <section aria-label={t('app_info_source_title')} className={styles.attribution}>
                      <Text size="xs" fw={600} className={styles.attributionTitle}>
                        {t('app_info_source_title')}
                      </Text>
                      <dl className={styles.attributionList}>
                        {attributionGroups.map((group) => (
                          <div key={group.source} className={styles.attributionGroup}>
                            <dt className={styles.attributionSource}>{group.source}</dt>
                            <dd className={styles.attributionFields}>
                              {group.fields.map((field, index) => (
                                <span key={field} className={styles.attributionField}>
                                  {index > 0 && (
                                    <span className={styles.attributionSeparator}>{' · '}</span>
                                  )}
                                  {field}
                                </span>
                              ))}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  )}
                </div>
                </article>
                {descriptionExpanded && (
                  <div
                    className={`${styles.stickyActionBar}${!domain.boardingUrl ? ` ${styles.stickyActionBarDefault}` : ''}${showDetailStickyAction ? ` ${styles.stickyActionBarVisible}` : ''}`}
                    data-testid="directory-sticky-action"
                    aria-hidden={!showDetailStickyAction}
                  >
                    <div className={styles.stickyActionContent}>
                      <div className={styles.stickyAction}>{renderAppAction(true)}</div>
                    </div>
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
    </Stack>
  );
}
