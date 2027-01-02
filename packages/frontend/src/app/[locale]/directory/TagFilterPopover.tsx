'use client';

import { IconTag } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import {
  useId,
  useMemo,
  type RefObject,
} from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import {
  matchesTagSearch,
  normalizeSelectedTags,
  type TagOption,
} from './directory-filters';
import {
  FILTER_LIST_CLASS,
  FilterNoResults,
  FilterPopoverShell,
  clearFilterSelection,
  useFilterPopover,
} from './filter-popover-shared';

interface TagFilterPopoverProps {
  options: readonly TagOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}

export function TagFilterPopover({
  options,
  selected,
  onChange,
  triggerRef: externalTriggerRef,
}: TagFilterPopoverProps) {
  const t = useTranslations('Directory');
  const baseId = useId();
  const popover = useFilterPopover({ externalTriggerRef });
  const { search } = popover;
  const searchActive = search.trim().length > 0;
  const visibleOptions = useMemo(
    () => (searchActive ? options.filter((option) => matchesTagSearch(option.tag, search)) : options),
    [options, search, searchActive],
  );

  const toggleTag = (tag: string) => {
    const next = selected.includes(tag)
      ? selected.filter((item) => item !== tag)
      : [...selected, tag];
    onChange(normalizeSelectedTags(next));
  };

  const handleClear = () => clearFilterSelection(selected, onChange, popover.searchInputRef);

  const triggerLabel = selected.length > 0
    ? t('tag_filter_label_with_count', { count: selected.length })
    : t('tag_filter_label');

  return (
    <FilterPopoverShell
      state={popover}
      width={300}
      selected={selected}
      onClear={handleClear}
      buttonLabel={t('tag_filter_button')}
      triggerLabel={triggerLabel}
      triggerIcon={<IconTag size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />}
      searchPlaceholder={t('tag_search_placeholder')}
    >
      {visibleOptions.length > 0 ? (
        <ul className={FILTER_LIST_CLASS}>
          {visibleOptions.map((option, index) => {
            const checked = selected.includes(option.tag);
            const checkboxId = `${baseId}-checkbox-${index}`;
            const countDescriptionId = `${baseId}-count-${index}`;
            return (
              <li key={option.tag} className="list-none">
                <div className="flex min-h-9 items-center gap-1.5 rounded-md pe-1.5 ps-2 hover:bg-accent [@media(max-width:40em)]:min-h-10">
                  <span className="inline-flex shrink-0 items-center">
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      aria-describedby={countDescriptionId}
                      onCheckedChange={() => toggleTag(option.tag)}
                      className="focus-visible:ring-offset-popover"
                    />
                  </span>
                  <label
                    htmlFor={checkboxId}
                    className="min-w-0 flex-1 cursor-pointer text-left text-sm leading-[1.3] font-medium [overflow-wrap:anywhere]"
                  >
                    {option.tag}
                  </label>
                  <span className="ms-1 shrink-0 text-xs text-muted-foreground" aria-hidden="true">
                    {option.count}
                  </span>
                  <span id={countDescriptionId} className="sr-only">
                    {t('option_count', { count: option.count })}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <FilterNoResults>{t('filter_no_results')}</FilterNoResults>
      )}
    </FilterPopoverShell>
  );
}
