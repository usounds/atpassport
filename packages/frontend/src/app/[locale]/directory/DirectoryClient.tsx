'use client';

/* eslint-disable @next/next/no-img-element -- App icons and owner avatars keep their existing non-optimized CDN URLs. */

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
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslations } from 'next-intl';
import { cn } from 'cn';
import { AtPassportIcon } from '@atpassport/client/ui';
import { CustomBadge } from '@/components/CustomBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useProfileStore } from '@/lib/profile-store';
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

function replaceDirectoryUrl(url: URL): void {
  const { history } = window;
  // Until Next.js installs its history patch (a passive effect after hydration),
  // replaceState(null, ...) discards the router history state and breaks
  // back/forward restoration. Preserve the existing state during that window.
  const nextHistoryPatched = history.replaceState !== Object.getPrototypeOf(history).replaceState;
  history.replaceState(nextHistoryPatched ? null : history.state, '', url);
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
    <div
      className="relative mx-auto w-full max-w-[800px] overflow-hidden rounded-lg bg-muted"
      style={{ aspectRatio }}
    >
      <Image
        src={url}
        alt=""
        fill
        loading="eager"
        sizes="(max-width: 800px) 100vw, 800px"
        className="object-contain"
        onLoad={event => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (naturalWidth && naturalHeight) setAspectRatio(naturalWidth / naturalHeight);
        }}
      />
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
    <div className="grid gap-3">
      {paragraphs.map((paragraph, index) => (
        <p
          key={index}
          className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground"
        >
          {paragraph}
        </p>
      ))}
    </div>
  );
}

interface SourceTooltipProps {
  label: string;
  title: string;
  sources: readonly string[];
}

function SourceTooltip({ label, title, sources }: SourceTooltipProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pointerTypeRef = useRef('');
  const ignoreRadixChangeRef = useRef(false);
  const touchOpenRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const close = () => {
      touchOpenRef.current = false;
      setOpen(false);
    };
    const contentForTrigger = () => {
      const describedBy = trigger.getAttribute('aria-describedby');
      return describedBy ? document.getElementById(describedBy) : null;
    };
    const handlePointerDown = (event: Event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (trigger.contains(target)) return;
      if (contentForTrigger()?.contains(target)) return;
      close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (trigger.contains(target)) return;
      if (contentForTrigger()?.contains(target)) return;
      close();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [open]);

  const handleOpenChange = useCallback((next: boolean) => {
    if (ignoreRadixChangeRef.current) return;
    if (!next) touchOpenRef.current = false;
    setOpen(next);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    pointerTypeRef.current = event.pointerType;
    if (event.pointerType === 'touch') {
      ignoreRadixChangeRef.current = true;
    }
  };

  const handlePointerRelease = () => {
    // Radix handles pointerdown synchronously; release the guard before click
    // so the next pointer interaction is not ignored.
    ignoreRadixChangeRef.current = false;
  };

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (pointerTypeRef.current === 'touch') {
      // Suppress Radix TooltipTrigger's default click-to-close for touch taps.
      event.preventDefault();
      const next = !touchOpenRef.current;
      touchOpenRef.current = next;
      ignoreRadixChangeRef.current = false;
      pointerTypeRef.current = '';
      setOpen(next);
      return;
    }
    pointerTypeRef.current = '';
  };

  return (
    <Tooltip open={open} onOpenChange={handleOpenChange}>
      <TooltipTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          className="inline-grid size-5 shrink-0 cursor-pointer appearance-none place-items-center rounded-full border border-primary/20 bg-primary/10 p-0 text-primary outline-hidden [font:inherit] hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          aria-label={label}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerRelease}
          onPointerCancel={handlePointerRelease}
          onClick={handleClick}
        >
          <IconInfoCircle size={14} strokeWidth={1.75} className="size-3.5" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs text-left">
        <span className="flex flex-col gap-0.5">
          <span className="font-semibold">{title}</span>
          {sources.map(source => (
            <span key={source}>{source}</span>
          ))}
        </span>
      </TooltipContent>
    </Tooltip>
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const categoryTriggerRef = useRef<HTMLButtonElement>(null);
  const tagTriggerRef = useRef<HTMLButtonElement>(null);
  const detailHeaderActionRef = useRef<HTMLDivElement>(null);
  const stickyActionRef = useRef<HTMLDivElement>(null);
  const stickyVisibleRef = useRef(false);
  const [showDetailStickyAction, setShowDetailStickyAction] = useState(false);

  // Show the floating detail action once the in-card header action scrolls
  // out of view. Also keep it visible at the very bottom of the page, where a
  // tall viewport can otherwise leave the header action on screen.
  useEffect(() => {
    if (!detail) return;
    const headerAction = detailHeaderActionRef.current;
    if (!headerAction || typeof IntersectionObserver === 'undefined') return;
    let headerActionOffscreen = false;
    const focusHeaderAction = () => {
      const target = detailHeaderActionRef.current?.querySelector<HTMLElement>('a, button');
      target?.focus({ preventScroll: true });
    };
    const applyVisibility = (next: boolean) => {
      if (stickyVisibleRef.current === next) return;
      const active = document.activeElement;
      if (!next && stickyActionRef.current && active instanceof Node
        && stickyActionRef.current.contains(active)) {
        focusHeaderAction();
      }
      stickyVisibleRef.current = next;
      setShowDetailStickyAction(next);
    };
    const syncVisibility = () => {
      const root = document.documentElement;
      const scrollable = root.scrollHeight > window.innerHeight + 2;
      const atPageEnd = scrollable
        && window.scrollY + window.innerHeight >= root.scrollHeight - 2;
      applyVisibility(headerActionOffscreen || atPageEnd);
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
    replaceDirectoryUrl(url);
  };

  const focusSearch = () => {
    searchInputRef.current?.focus();
  };

  const focusCategoryControl = () => {
    if (categoryTriggerRef.current) categoryTriggerRef.current.focus();
    else focusSearch();
  };

  const focusTagControl = () => {
    if (tagTriggerRef.current) tagTriggerRef.current.focus();
    else focusSearch();
  };

  const translateCategoryRoot = useCallback((key: CategoryRootKey) => t(key), [t]);
  const categoryTree = useMemo(
    () => buildCategoryTree(initialDomains, translateCategoryRoot),
    [initialDomains, translateCategoryRoot],
  );
  const tagOptions = useMemo(() => buildTagOptions(initialDomains), [initialDomains]);

  const domainMatchesFilters = useCallback((
    domain: VerifiedDomain,
    q: string,
    selectedCategories: readonly string[],
    selectedTags: readonly string[],
  ) => {
    if (!domainMatchesCategoryFilters(domain, selectedCategories)) return false;
    if (!domainMatchesAppTags(domain, selectedTags)) return false;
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
  }, [translateCategoryRoot]);

  const filteredDomains = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialDomains.filter((domain) =>
      domainMatchesFilters(domain, q, categories, tags));
  }, [initialDomains, query, categories, tags, domainMatchesFilters]);

  const toggleCategory = (slug: string, sourceDomain?: VerifiedDomain) => {
    const next = categories.includes(slug)
      ? categories.filter((item) => item !== slug)
      : [
          ...categories.filter((item) => !(slug.startsWith(`${item}/`) || item.startsWith(`${slug}/`))),
          slug,
        ];
    const normalizedCategories = normalizeSelectedCategories(next);
    updateFilters(query, normalizedCategories, tags);
    if (sourceDomain) {
      const stillVisible = domainMatchesFilters(
        sourceDomain,
        query.trim().toLowerCase(),
        normalizedCategories,
        normalizeSelectedTags(tags),
      );
      if (!stillVisible) focusCategoryControl();
    }
  };

  const toggleTag = (tag: string, sourceDomain?: VerifiedDomain) => {
    const next = tags.includes(tag)
      ? tags.filter((item) => item !== tag)
      : [...tags, tag];
    const normalizedTags = normalizeSelectedTags(next);
    updateFilters(query, categories, normalizedTags);
    if (sourceDomain) {
      const stillVisible = domainMatchesFilters(
        sourceDomain,
        query.trim().toLowerCase(),
        normalizeSelectedCategories(categories),
        normalizedTags,
      );
      if (!stillVisible) focusTagControl();
    }
  };

  const clearSelectedFilters = () => {
    updateFilters(query, [], []);
    focusSearch();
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

  const visibleDomains = detail ? initialDomains : filteredDomains;

  if (!initialDomains.length) {
    return (
      <p className="m-0 py-12 text-center text-sm text-muted-foreground">
        {t('no_domains')}
      </p>
    );
  }

  return (
    <TooltipProvider delayDuration={0}>
      <div className="flex flex-col gap-6">
        {!detail && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-0 flex-1 [@media(max-width:40em)]:w-full [@media(max-width:40em)]:flex-none">
                <IconSearch
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(event) => updateFilters(event.currentTarget.value, categories, tags)}
                  placeholder={t('search_placeholder')}
                  aria-label={t('search_placeholder')}
                  className="pl-9"
                />
              </div>
              {categoryTree.length > 0 && (
                <div className="min-w-0 flex-none [@media(max-width:40em)]:flex-1 [@media(max-width:40em)]:[&_button]:w-full">
                  <CategoryFilterPopover
                    tree={categoryTree}
                    selected={categories}
                    onChange={(next) => updateFilters(query, next, tags)}
                    triggerRef={categoryTriggerRef}
                  />
                </div>
              )}
              {tagOptions.length > 0 && (
                <div className="min-w-0 flex-none [@media(max-width:40em)]:flex-1 [@media(max-width:40em)]:[&_button]:w-full">
                  <TagFilterPopover
                    options={tagOptions}
                    selected={tags}
                    onChange={(next) => updateFilters(query, categories, next)}
                    triggerRef={tagTriggerRef}
                  />
                </div>
              )}
            </div>
            {(categories.length > 0 || tags.length > 0) && (
              <div
                className="flex flex-wrap items-center gap-x-2 gap-y-1.5"
                role="group"
                aria-label={t('active_filters_label')}
              >
                {categories.map((slug) => {
                  const label = formatCategoryTrail(slug, translateCategoryRoot);
                  return (
                    <button
                      key={`category-${slug}`}
                      type="button"
                      className="inline-flex min-h-8 max-w-full cursor-pointer appearance-none items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-left text-xs leading-tight font-medium text-primary outline-hidden [font:inherit] [overflow-wrap:anywhere] hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      aria-label={t('remove_category_filter', { name: label })}
                      onClick={() => {
                        updateFilters(query, categories.filter((item) => item !== slug), tags);
                        focusCategoryControl();
                      }}
                    >
                      <span className="min-w-0">{label}</span>
                      <IconX size={12} strokeWidth={1.75} aria-hidden className="size-3 shrink-0" />
                    </button>
                  );
                })}
                {tags.map((tag) => (
                  <button
                    key={`tag-${tag}`}
                    type="button"
                    className="inline-flex min-h-8 max-w-full cursor-pointer appearance-none items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-left text-xs leading-tight font-medium text-primary outline-hidden [font:inherit] [overflow-wrap:anywhere] hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    aria-label={t('remove_tag_filter', { name: tag })}
                    onClick={() => {
                      updateFilters(query, categories, tags.filter((item) => item !== tag));
                      focusTagControl();
                    }}
                  >
                    <span className="min-w-0">{tag}</span>
                    <IconX size={12} strokeWidth={1.75} aria-hidden className="size-3 shrink-0" />
                  </button>
                ))}
                <Button type="button" variant="ghost" size="sm" onClick={clearSelectedFilters}>
                  {t('clear_selected_filters')}
                </Button>
              </div>
            )}
          </>
        )}

        {visibleDomains.length === 0 ? (
          <div className="flex flex-col items-center gap-2">
            <p role="status" className="m-0 py-12 text-center text-sm text-muted-foreground">
              {t('no_matching_domains')}
            </p>
            {!detail && (categories.length > 0 || tags.length > 0) && (
              <Button type="button" variant="ghost" size="sm" onClick={clearSelectedFilters}>
                {t('clear_selected_filters')}
              </Button>
            )}
          </div>
        ) : (
          <div
            className={detail
              ? 'pb-20'
              : 'grid grid-cols-2 gap-4 [@media(max-width:40em)]:grid-cols-1 [@media(max-width:40em)]:gap-3'}
          >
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

              const renderAppAction = (floating = false, extraClassName?: string) => {
                const showFloatingIcon = floating && Boolean(iconUrl);
                const showPassportBadge = Boolean(domain.boardingUrl);
                const iconSizeClass = descriptionExpanded ? 'size-[18px]' : 'size-4';
                const floatingAppIcon = showFloatingIcon ? (
                  <span className="relative inline-flex shrink-0">
                    <img
                      src={iconUrl!}
                      alt=""
                      className="size-6 rounded-full border border-border bg-muted object-cover"
                    />
                    {showPassportBadge && (
                      <span
                        data-testid="floating-passport-badge"
                        className="pointer-events-none absolute -right-0.5 -bottom-0.5 flex size-[18px] items-center justify-center rounded-full bg-white text-primary shadow-sm"
                        aria-hidden="true"
                      >
                        <AtPassportIcon size={12} className="size-3" />
                      </span>
                    )}
                  </span>
                ) : null;
                const actionClassName = cn(extraClassName, 'whitespace-nowrap');
                const buttonSize = descriptionExpanded ? 'default' : 'sm';
                const tooltipLabel = domain.boardingUrl
                  ? t('login_with_passport')
                  : t('open_app');
                const action = domain.boardingUrl ? (
                  <Button
                    asChild
                    variant="default"
                    size={buttonSize}
                    className={actionClassName}
                  >
                    <Link
                      href={`/${locale}/authentication?boarding=${encodeURIComponent(domain.domain)}`}
                      prefetch={false}
                      aria-label={t('login_with_passport')}
                    >
                      {showFloatingIcon ? floatingAppIcon : (
                        <AtPassportIcon size={16} className="size-4" aria-hidden />
                      )}
                      <span>{t(descriptionExpanded ? 'login_with_passport' : 'login_short')}</span>
                    </Link>
                  </Button>
                ) : (
                  <Button
                    asChild
                    variant="outline"
                    size={buttonSize}
                    className={actionClassName}
                  >
                    <a
                      href={appHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('open_app')}
                    >
                      {showFloatingIcon ? floatingAppIcon : (
                        <IconExternalLink
                          size={descriptionExpanded ? 18 : 16}
                          strokeWidth={1.75}
                          className={iconSizeClass}
                          aria-hidden
                        />
                      )}
                      <span>{t('open_short')}</span>
                      {showFloatingIcon && (
                        <IconExternalLink
                          size={16}
                          strokeWidth={1.75}
                          className="size-4 opacity-70"
                          aria-hidden
                        />
                      )}
                    </a>
                  </Button>
                );
                return (
                  <Tooltip>
                    <TooltipTrigger asChild>{action}</TooltipTrigger>
                    <TooltipContent side="top">{tooltipLabel}</TooltipContent>
                  </Tooltip>
                );
              };

              const renderFacetChips = () => (
                <>
                  {categorySlugs.length > 0 && (
                    <div
                      className={cn(
                        'flex flex-wrap items-center gap-1.5',
                        descriptionExpanded && 'sm:justify-end',
                      )}
                    >
                      {descriptionExpanded && (
                        <span className="text-xs font-semibold text-muted-foreground">
                          {t('category_filter_button')}
                        </span>
                      )}
                      {categorySlugs.map((slug) => {
                        const label = formatCategoryTrail(slug, translateCategoryRoot);
                        return descriptionExpanded ? (
                          <CustomBadge
                            key={`category-${slug}`}
                            variant="light"
                            color="blue"
                            className="max-w-full whitespace-normal text-left [overflow-wrap:anywhere]"
                          >
                            {label}
                          </CustomBadge>
                        ) : (
                          <button
                            key={`category-${slug}`}
                            type="button"
                            className="inline-flex max-w-full shrink-0 cursor-pointer appearance-none items-center rounded-full border-0 bg-transparent p-0 text-left outline-hidden [font:inherit] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                            aria-pressed={categories.includes(slug)}
                            onClick={() => toggleCategory(slug, domain)}
                          >
                            <CustomBadge
                              variant={categories.includes(slug) ? 'filled' : 'light'}
                              color="blue"
                              className="max-w-full whitespace-normal text-left [overflow-wrap:anywhere]"
                            >
                              {label}
                            </CustomBadge>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {appTags.length > 0 && (
                    <div
                      className={cn(
                        'flex flex-wrap items-center gap-1.5',
                        descriptionExpanded && 'justify-end [@media(max-width:40em)]:justify-start',
                      )}
                    >
                      {descriptionExpanded && (
                        <span className="text-xs font-semibold text-muted-foreground">
                          {t('tag_filter_button')}
                        </span>
                      )}
                      {appTags.map((tag) => (
                        descriptionExpanded ? (
                          <CustomBadge
                            key={`tag-${tag}`}
                            variant="dot"
                            color="gray"
                            className="max-w-full whitespace-normal text-left [overflow-wrap:anywhere]"
                          >
                            {tag}
                          </CustomBadge>
                        ) : (
                          <button
                            key={`tag-${tag}`}
                            type="button"
                            className="inline-flex max-w-full shrink-0 cursor-pointer appearance-none items-center rounded-full border-0 bg-transparent p-0 text-left outline-hidden [font:inherit] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                            aria-pressed={tags.includes(tag)}
                            onClick={() => toggleTag(tag, domain)}
                          >
                            <CustomBadge
                              variant={tags.includes(tag) ? 'filled' : 'dot'}
                              color="gray"
                              className="max-w-full whitespace-normal text-left [overflow-wrap:anywhere]"
                            >
                              {tag}
                            </CustomBadge>
                          </button>
                        )
                      ))}
                    </div>
                  )}
                </>
              );

              const titleLabel = (
                <>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
                  <IconExternalLink
                    size={14}
                    strokeWidth={1.75}
                    className="size-3.5 shrink-0 opacity-60"
                    aria-hidden
                  />
                </>
              );
              const domainSubtitle = showDomainSubtitle ? (
                <p
                  dir="ltr"
                  className="m-0 min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
                >
                  {domain.domain}
                </p>
              ) : null;

              return (
                <Fragment key={domain.domain}>
                  <article
                    id={`directory-card-${domain.domain}`}
                    className={descriptionExpanded
                      ? 'flex min-w-0 flex-col [overflow-wrap:anywhere]'
                      : 'flex min-w-0 flex-col rounded-xl border border-border bg-card p-4 text-card-foreground transition-colors duration-150 [overflow-wrap:anywhere] hover:border-primary/40 focus-within:border-primary/40 motion-reduce:transition-none'}
                  >
                    {descriptionExpanded ? (
                      <div
                        className={cn(
                          'grid gap-x-2.5 gap-y-0.5',
                          iconUrl
                            ? 'grid-cols-[auto_minmax(0,1fr)_auto] [@media(max-width:40em)]:grid-cols-[auto_minmax(0,1fr)]'
                            : 'grid-cols-[minmax(0,1fr)_auto] [@media(max-width:40em)]:grid-cols-[minmax(0,1fr)]',
                        )}
                      >
                        {iconUrl && (
                          <img
                            src={iconUrl}
                            alt=""
                            width={56}
                            height={56}
                            className="col-start-1 row-span-2 row-start-1 size-14 self-center rounded-xl border border-border bg-muted object-cover"
                          />
                        )}
                        <h1
                          className={cn(
                            'm-0 min-w-0 self-center font-heading text-[clamp(1.75rem,4.6vw,3rem)] leading-[1.3] font-bold',
                            iconUrl ? 'col-start-2 row-start-1' : 'col-start-1 row-start-1',
                          )}
                        >
                          <a
                            href={appHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm text-inherit no-underline [overflow-wrap:anywhere] hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                          >
                            {titleLabel}
                          </a>
                        </h1>
                        {domainSubtitle && (
                          <div
                            className={cn(
                              'min-w-0',
                              iconUrl ? 'col-start-2 row-start-2' : 'col-start-1 row-start-2',
                            )}
                          >
                            {domainSubtitle}
                          </div>
                        )}
                        <div
                          ref={detailHeaderActionRef}
                          data-testid="directory-header-action"
                          className={cn(
                            'self-center',
                            iconUrl
                              ? 'col-start-3 row-start-1 [@media(max-width:40em)]:col-span-2 [@media(max-width:40em)]:col-start-1 [@media(max-width:40em)]:row-start-3 [@media(max-width:40em)]:mt-3 [@media(max-width:40em)]:w-full'
                              : 'col-start-2 row-start-1 [@media(max-width:40em)]:col-start-1 [@media(max-width:40em)]:row-start-3 [@media(max-width:40em)]:mt-3 [@media(max-width:40em)]:w-full',
                          )}
                        >
                          {renderAppAction(false, '[@media(max-width:40em)]:w-full')}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2.5 [@media(max-width:40em)]:gap-1">
                        {iconUrl && (
                          <img
                            src={iconUrl}
                            alt=""
                            width={40}
                            height={40}
                            className="size-10 shrink-0 rounded-lg border border-border bg-muted object-cover"
                          />
                        )}
                        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                          <h2 className="m-0 flex min-w-0 items-center gap-1.5 text-base leading-snug font-semibold [@media(max-width:40em)]:gap-1">
                            <a
                              href={appHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-w-0 items-center gap-1 rounded-sm text-inherit no-underline hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                            >
                              {titleLabel}
                            </a>
                            <SourceTooltip
                              label={t('app_info_source_aria', { sources: infoSources.join(', ') })}
                              title={t('app_info_source_title')}
                              sources={infoSources}
                            />
                          </h2>
                          {domainSubtitle}
                        </div>
                        {domain.boardingUrl && (
                          <div className="shrink-0">
                            {renderAppAction()}
                          </div>
                        )}
                      </div>
                    )}

                    {descriptionExpanded ? (
                      ((hasDetails && displayDescription) || hasFacets) && (
                        <div className="mt-4 flex items-start justify-between gap-3 [@media(max-width:40em)]:flex-col">
                          {hasDetails && displayDescription && (
                            <p className="m-0 min-w-0 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                              {displayDescription}
                            </p>
                          )}
                          {hasFacets && (
                            <div className="flex min-w-0 flex-col items-end gap-2 [@media(max-width:40em)]:items-start">
                              {renderFacetChips()}
                            </div>
                          )}
                        </div>
                      )
                    ) : hasFacets && (
                      <div className="mt-2.5 flex flex-col items-start gap-1.5">
                        {renderFacetChips()}
                      </div>
                    )}

                    <div className={descriptionExpanded ? 'mt-5' : 'mt-2'}>
                      <div id={`app-description-${domain.domain}`} role="region">
                        {descriptionExpanded ? (
                          <>
                            {(coverUrl || fullDescription) && (
                              <div className="grid grid-cols-1 items-start gap-5">
                                {coverUrl && <DirectoryCoverImage key={coverUrl} url={coverUrl} />}
                                {showLongDescription && fullDescription && (
                                  <DescriptionParagraphs description={fullDescription} locale={locale} />
                                )}
                              </div>
                            )}
                            {screenshots.length > 0 && <ScreenshotGallery urls={screenshots} />}
                          </>
                        ) : displayDescription && (
                          <p className="m-0 line-clamp-3 whitespace-pre-wrap text-sm leading-[1.55] text-muted-foreground">
                            {displayDescription}
                          </p>
                        )}
                      </div>
                      {!descriptionExpanded && (
                        <Link
                          href={detailPath}
                          prefetch={false}
                          onNavigate={rememberList}
                          className="mt-1 inline-flex items-center rounded-sm text-xs font-medium text-primary no-underline underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                        >
                          {t(hasDetails || (displayDescription?.length ?? 0) > 100
                            ? 'description_expand'
                            : 'view_details')}
                        </Link>
                      )}
                    </div>

                    <div className="mt-auto flex flex-col gap-2.5 pt-6">
                      <div className="flex min-w-0 items-center justify-between gap-2 border-t border-x-0 border-b-0 border-dashed border-border pt-3">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          {profile?.avatar && (
                            <img
                              src={profile.avatar}
                              alt=""
                              className="size-6 shrink-0 rounded-full border border-border bg-muted object-cover"
                            />
                          )}
                          <a
                            href={`https://bsky.app/profile/${domain.verifiedByDid}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`${t('verified_by')}: ${ownerLabel}`}
                            className={cn(
                              'min-w-0 rounded-sm text-sm text-brand-ink no-underline underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                              descriptionExpanded ? '[overflow-wrap:anywhere]' : 'truncate',
                            )}
                          >
                            {ownerLabel}
                          </a>
                        </div>
                      </div>

                      {descriptionExpanded && hasLegalLinks && (
                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                          {termsUrl && (
                            <a
                              href={termsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-8 items-center gap-1.5 rounded-md p-0.5 text-xs font-medium text-primary no-underline hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                            >
                              <IconFileText
                                size={14}
                                strokeWidth={1.75}
                                className="size-3.5 shrink-0"
                                aria-hidden
                              />
                              <span>{t('terms_of_service')}</span>
                            </a>
                          )}
                          {privacyUrl && (
                            <a
                              href={privacyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-8 items-center gap-1.5 rounded-md p-0.5 text-xs font-medium text-primary no-underline hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                            >
                              <IconShieldLock
                                size={14}
                                strokeWidth={1.75}
                                className="size-3.5 shrink-0"
                                aria-hidden
                              />
                              <span>{t('privacy_policy')}</span>
                            </a>
                          )}
                        </div>
                      )}

                      {descriptionExpanded && attributionGroups.length > 0 && (
                        <section aria-label={t('app_info_source_title')} className="mt-1.5">
                          <p className="m-0 mb-2 text-xs font-semibold text-muted-foreground">
                            {t('app_info_source_title')}
                          </p>
                          <dl className="m-0 grid grid-cols-[fit-content(40%)_minmax(0,1fr)] items-center gap-x-3.5 gap-y-1.5 text-xs leading-[1.55]">
                            {attributionGroups.map((group) => (
                              <div key={group.source} className="contents">
                                <dt className="min-w-0 text-xs font-semibold text-muted-foreground [overflow-wrap:anywhere]">
                                  {group.source}
                                </dt>
                                <dd className="m-0 flex min-w-0 flex-wrap items-center gap-y-0.5 text-foreground">
                                  {group.fields.map((field, index) => (
                                    <span
                                      key={field}
                                      className="min-w-0 [overflow-wrap:anywhere]"
                                    >
                                      {index > 0 && (
                                        <span className="whitespace-pre text-muted-foreground">
                                          {' · '}
                                        </span>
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
                      ref={stickyActionRef}
                      className={cn(
                        'fixed right-6 bottom-[calc(1.25rem_+_env(safe-area-inset-bottom,0px))] z-40 flex transition-opacity duration-200 motion-reduce:transition-none [@media(max-width:40em)]:right-3 [@media(max-width:40em)]:left-3 [@media(max-width:40em)]:bottom-[calc(0.75rem_+_env(safe-area-inset-bottom,0px))]',
                        showDetailStickyAction ? 'opacity-100' : 'pointer-events-none opacity-0',
                      )}
                      data-testid="directory-sticky-action"
                      aria-hidden={!showDetailStickyAction}
                      inert={!showDetailStickyAction}
                    >
                      {renderAppAction(true, '[@media(max-width:40em)]:w-full')}
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}
