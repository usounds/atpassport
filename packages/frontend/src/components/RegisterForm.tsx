'use client';

import { Plane } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { Autocomplete, Avatar, Group, Text, Button, Modal, Stack, Checkbox, Box, type ComboboxItem } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { useDebouncedCallback, useDisclosure } from '@mantine/hooks';
import { registerHandle, initializeSession } from '@/lib/actions';
import styles from './AssociationList.module.css';
import { IconPlus } from '@tabler/icons-react';
import { publicAgent } from '@/lib/atproto';
import { Link } from '@/i18n/routing';
import { IconAlertCircle } from '@tabler/icons-react';
import { ok } from '@atcute/client';
import { MAX_HANDLES } from '@/lib/handle-limit';

interface SuggestionItem extends ComboboxItem {
  avatar?: string;
}

export function RegisterForm({ handleCount = 0, ledger = false }: { handleCount?: number; ledger?: boolean }) {
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestQuery = useRef('');
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [opened, { open, close }] = useDisclosure(false);
  const t = useTranslations('Home');
  const locale = useLocale();
  const legalLocale = locale === 'ja' ? 'ja' : 'en';
  const isLimitReached = handleCount >= MAX_HANDLES;
  const needsConsent = handleCount === 0;

  useEffect(() => {
    // ?fedcm=1 (FedCM sign-up) and ?register=1 (landing page button) open the dialog
    const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    if (query && (query.get('fedcm') === '1' || query.get('register') === '1')) {
      open();
    }
  }, [open]);

  const normalize = (v: string) => {
    const f = v.trim().replace(/@/g, '').toLowerCase();
    if (f && !f.includes('.')) {
      return `${f}.bsky.social`;
    }
    return f;
  };

  const handleRegister = async () => {
    if (isLimitReached) return;
    const currentHandle = normalize(handle);
    if (!currentHandle) return;

    // UI表示を同期させる（ユーザーの要望通り、即時に反映する）
    setHandle(currentHandle);

    if (needsConsent && !agreed) return;
    setLoading(true);
    setError(null);

    try {
      const res = await registerHandle(currentHandle);
      if (res && !res.success) {
        if (res.error === "Handle not found or missing PDS") {
          setError(t('handle_not_found'));
        } else if (res.error === "already_registered") {
          setError(t('already_registered'));
        } else {
          setError(res.error || t('invalid_handle'));
        }
        return;
      }
      try {
        await (navigator as Navigator & {
          login?: { setStatus: (status: 'logged-in' | 'logged-out') => Promise<void> };
        }).login?.setStatus('logged-in');
      } catch {
        // Login Status API is optional and does not affect registration success.
      }
      setHandle('');
      setAgreed(false);
      close();

      if (typeof window !== 'undefined' && 'IdentityProvider' in window) {
        try {
          (window as unknown as { IdentityProvider: { close: () => void } }).IdentityProvider.close();
        } catch {
          window.close();
        }
      }
    } catch (e) {
      console.error('Registration failed:', e);
      setError(e instanceof Error ? e.message : 'Failed to register');
    } finally {
      setLoading(false);
    }
  };

  const handleInput = useDebouncedCallback(async (val: string) => {
    if (!val) {
      setSuggestions([]);
      return;
    }

    try {
      const res = await ok(publicAgent.get("app.bsky.actor.searchActorsTypeahead", {
        params: {
          q: val,
          limit: 5,
        },
      }));

      if (val !== latestQuery.current) return;
      // An exact match would cover the submit button on small screens.
      if (res.actors.some(actor => actor.handle.toLowerCase() === val.trim())) {
        setSuggestions([]);
        return;
      }
      setSuggestions(res.actors.map((a) => ({
        value: a.handle,
        label: a.handle,
        avatar: a.avatar
      })));
    } catch {
      // console.error("searchActorsTypeahead error");
    }
  }, 300);

  const handleClose = () => {
    latestQuery.current = '';
    setSuggestions([]);
    setHandle('');
    setError(null);
    setAgreed(false);
    close();
  };

  return (
    <>
      <Box>
        {isLimitReached ? (
          <Group
            gap="xs"
            p="sm"
            style={{
              borderRadius: 'var(--mantine-radius-md)',
              background: 'light-dark(var(--mantine-color-orange-light), rgba(255, 145, 0, 0.05))',
              border: '1px solid light-dark(var(--mantine-color-orange-light-hover), rgba(255, 145, 0, 0.2))'
            }}
          >
            <IconAlertCircle size={18} color="var(--mantine-color-orange-filled)" />
            <Text size="xs" fw={700} c="light-dark(orange.9, orange.4)">
              {t('handle_limit_reached')}
            </Text>
          </Group>
        ) : (
          <Button
            fullWidth={!ledger || !needsConsent}
            size={ledger ? 'md' : 'sm'}
            variant={ledger && !needsConsent ? 'transparent' : 'filled'}
            color="blue"
            leftSection={ledger && !needsConsent ? (
              <span className={styles.addIcon} aria-hidden>
                <IconPlus size={16} className={styles.plus} />
                <Plane size={20} className={styles.flyIn} />
              </span>
            ) : <IconPlus size={16} />}
            onClick={open}
            radius={ledger ? 'xl' : 'md'}
            style={ledger ? undefined : {
              boxShadow: '0 4px 12px rgba(0, 133, 255, 0.2)',
            }}
          >
            {needsConsent ? t('get_started') : t('add_handle')}
          </Button>
        )}
      </Box>

      <Modal
        opened={opened}
        onClose={handleClose}
        title={t('add_handle')}
        radius="lg"
        closeOnClickOutside={false}
      >
        <Stack gap="md">
          <Autocomplete
            label={t('handle')}
            name="handle"
            placeholder={t('placeholder_handle')}
            required
            aria-required="true"
            aria-invalid={!!error}
            radius="md"
            autoCapitalize={"none"}
            autoCorrect={"off"}
            autoComplete={"off"}
            spellCheck={false}
            value={handle}
            data={suggestions}
            leftSection={
              <Text size="sm">@</Text>
            }
            renderOption={({ option }) => {
              const item = option as SuggestionItem;
              return (
                <Group gap="sm">
                  <Avatar src={item.avatar} size={24} radius="xl" />
                  <Text size="sm">{item.value}</Text>
                </Group>
              );
            }}
            onChange={(value) => {
              const val = value.replace(/@/g, '').toLowerCase();
              setHandle(val);
              latestQuery.current = val;
              handleInput(val);
              setSuggestions([]);
              setError(null);
            }}
            onBlur={() => {
              setHandle(prev => normalize(prev));
            }}
            error={error}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.stopPropagation();
                handleRegister();
              }
            }}
            styles={{
              input: {
                fontSize: 16,
              },
            }}
          />
          {needsConsent && (
            <Checkbox
              checked={agreed}
              onChange={async (e) => {
                const isChecked = e.currentTarget.checked;
                setAgreed(isChecked);
                if (isChecked) {
                  setLoading(true);
                  try {
                    await initializeSession();
                  } catch (error) {
                    console.error('Failed to initialize session:', error);
                  } finally {
                    setLoading(false);
                  }
                }
              }}
              required
              aria-required="true"
              label={t.rich('agree_to_terms', {
                terms: (chunks: React.ReactNode) => (
                  <Link href="/terms" locale={legalLocale} prefetch={false} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--mantine-color-anchor)' }}>
                    {chunks}
                  </Link>
                ),
                privacy: (chunks: React.ReactNode) => (
                  <Link href="/privacy" locale={legalLocale} prefetch={false} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--mantine-color-anchor)' }}>
                    {chunks}
                  </Link>
                ),
              })}
              size="sm"
            />
          )}
          <Button
            onClick={handleRegister}
            loading={loading}
            fullWidth
            disabled={(needsConsent && !agreed) || isLimitReached}
          >
            {t('register')}
          </Button>
        </Stack>
      </Modal>
    </>
  );
}
