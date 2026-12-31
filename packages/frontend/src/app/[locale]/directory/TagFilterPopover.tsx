'use client';

import { Button, Checkbox, Popover, TextInput } from '@mantine/core';
import {
  IconChevronDown,
  IconSearch,
  IconTag,
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { Fragment, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import styles from './Directory.module.css';
import {
  matchesTagSearch,
  normalizeSelectedTags,
  type TagOption,
} from './directory-filters';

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
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [opened, setOpened] = useState(false);
  const [search, setSearch] = useState('');
  const searchActive = search.trim().length > 0;
  const visibleOptions = useMemo(
    () => (searchActive ? options.filter((option) => matchesTagSearch(option.tag, search)) : options),
    [options, search, searchActive],
  );

  useEffect(() => {
    if (opened) searchInputRef.current?.focus();
  }, [opened]);

  const openPopover = () => {
    setSearch('');
    setOpened(true);
  };

  const closePopover = () => {
    setOpened(false);
    setSearch('');
    triggerRef.current?.focus();
  };

  const toggleTag = (tag: string) => {
    const next = selected.includes(tag)
      ? selected.filter((item) => item !== tag)
      : [...selected, tag];
    onChange(normalizeSelectedTags(next));
  };

  const triggerLabel = selected.length > 0
    ? t('tag_filter_label_with_count', { count: selected.length })
    : t('tag_filter_label');

  return (
    <Popover
      opened={opened}
      onChange={(nextOpened) => {
        if (nextOpened) setOpened(true);
        else closePopover();
      }}
      position="bottom-start"
      withinPortal
      withRoles={false}
      width={300}
      middlewares={{ flip: true, shift: true }}
      returnFocus
    >
      <Popover.Target>
        <Button
          ref={triggerRef}
          className={styles.filterTrigger}
          classNames={{ inner: styles.filterTriggerInner }}
          variant={selected.length > 0 ? 'light' : 'default'}
          color={selected.length > 0 ? 'blue' : undefined}
          aria-label={triggerLabel}
          aria-haspopup="dialog"
          aria-expanded={opened}
          onClick={() => {
            if (opened) closePopover();
            else openPopover();
          }}
          leftSection={<IconTag size={16} aria-hidden />}
          rightSection={(
            <span className={styles.filterTriggerRight}>
              {selected.length > 0 && (
                <span className={styles.filterCount} aria-hidden="true">{selected.length}</span>
              )}
              <IconChevronDown size={14} aria-hidden />
            </span>
          )}
        >
          {t('tag_filter_button')}
        </Button>
      </Popover.Target>
      <Popover.Dropdown
        role="dialog"
        aria-label={t('tag_filter_button')}
        className={`${styles.filterPopover} ${styles.tagPopover}`}
      >
        <div className={styles.filterHeader}>
          <TextInput
            ref={searchInputRef}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder={t('tag_search_placeholder')}
            aria-label={t('tag_search_placeholder')}
            leftSection={<IconSearch size={14} aria-hidden />}
            size="sm"
          />
        </div>
        <div className={styles.filterList} role="group">
          {visibleOptions.length > 0 ? (
            visibleOptions.map((option) => {
              const checked = selected.includes(option.tag);
              return (
                <Fragment key={option.tag}>
                  <div className={styles.filterRow}>
                    <span className={styles.treeCheckboxWrap}>
                      <Checkbox
                        size="xs"
                        checked={checked}
                        aria-label={option.tag}
                        onChange={() => toggleTag(option.tag)}
                      />
                    </span>
                    <button
                      type="button"
                      className={styles.treeLabel}
                      onClick={() => toggleTag(option.tag)}
                    >
                      {option.tag}
                    </button>
                    <span className={styles.treeCount} aria-hidden="true">{option.count}</span>
                    <span className={styles.srOnly}>{t('option_count', { count: option.count })}</span>
                  </div>
                </Fragment>
              );
            })
          ) : (
            <div className={styles.filterEmpty}>{t('filter_no_results')}</div>
          )}
        </div>
        <div className={styles.filterFooter}>
          <span
            className={styles.filterFooterStatus}
            role="status"
            aria-live="polite"
          >
            {t('filter_selected_count', { count: selected.length })}
          </span>
          <div className={styles.filterFooterActions}>
            <Button
              variant="subtle"
              size="xs"
              disabled={selected.length === 0}
              onClick={() => onChange([])}
            >
              {t('filter_clear')}
            </Button>
            <Button variant="default" size="xs" onClick={closePopover}>
              {t('filter_close')}
            </Button>
          </div>
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
