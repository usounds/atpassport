'use client';

import { Plane } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { TextInput, Text, Button, Stack, Checkbox, Box, Group, Avatar, UnstyledButton } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { useDebouncedCallback } from '@mantine/hooks';
import { registerHandle, initializeSession } from '@/lib/actions';
import { publicAgent } from '@/lib/atproto';
import { ok } from '@atcute/client';
import styles from './AssociationList.module.css';
import { IconPlus, IconAlertCircle } from '@tabler/icons-react';
import { Link } from '@/i18n/routing';
import { MAX_HANDLES } from '@/lib/handle-limit';

interface HandleSuggestion {
  handle: string;
  displayName?: string;
  avatar?: string;
}

export function RegisterForm({ handleCount = 0, ledger = false }: { handleCount?: number; ledger?: boolean }) {
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<HandleSuggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [agreed, setAgreed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const sessionInitializedRef = useRef(false);
  const submittingRef = useRef(false);
  const latestQuery = useRef('');
  const isFocusedRef = useRef(true);
  const t = useTranslations('Home');
  const locale = useLocale();
  const legalLocale = locale === 'ja' ? 'ja' : 'en';
  const isLimitReached = handleCount >= MAX_HANDLES;
  const needsConsent = handleCount === 0;
  const showForm = !isLimitReached && (needsConsent || expanded);

  useEffect(() => {
    // ?fedcm=1 (FedCM sign-up) and ?register=1 (landing page CTA) focus the registration input
    const query = new URLSearchParams(window.location.search);
    if (query.get('fedcm') !== '1' && query.get('register') !== '1') return;

    const timer = setTimeout(() => {
      if (!needsConsent && !isLimitReached) {
        setExpanded(true);
      }
      requestAnimationFrame(() => inputRef.current?.focus());
    }, 0);
    return () => clearTimeout(timer);
  }, [needsConsent, isLimitReached]);

  const normalize = (v: string) => {
    const f = v.trim().replace(/@/g, '').toLowerCase();
    if (f && !f.includes('.')) {
      return `${f}.bsky.social`;
    }
    return f;
  };

  const fetchSuggestions = useDebouncedCallback(async (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) {
      setSuggestions([]);
      setActiveIndex(-1);
      return;
    }

    try {
      const res = await ok(publicAgent.get('app.bsky.actor.searchActorsTypeahead', {
        params: {
          q: trimmed,
          limit: 5,
        },
      }));

      if (!isFocusedRef.current || val !== latestQuery.current) return;
      const actors = res.actors ?? [];
      if (actors.some((actor) => actor.handle.toLowerCase() === trimmed)) {
        setSuggestions([]);
        setActiveIndex(-1);
        return;
      }
      setSuggestions(actors.map((actor) => ({
        handle: actor.handle,
        displayName: actor.displayName,
        avatar: actor.avatar,
      })));
      setActiveIndex(-1);
    } catch {
      // Typeahead suggestions are best-effort; direct entry remains usable.
      if (val === latestQuery.current) {
        setSuggestions([]);
        setActiveIndex(-1);
      }
    }
  }, 250);

  const selectSuggestion = (suggestion: HandleSuggestion) => {
    const nextHandle = suggestion.handle.toLowerCase();
    latestQuery.current = nextHandle;
    setHandle(nextHandle);
    setSuggestions([]);
    setActiveIndex(-1);
    setError(null);
  };

  const ensureSessionInitialized = async () => {
    if (sessionInitializedRef.current) return;
    if (!initPromiseRef.current) {
      initPromiseRef.current = Promise.resolve()
        .then(() => initializeSession())
        .then((initialized) => {
          if (initialized) {
            sessionInitializedRef.current = true;
          }
        })
        .catch((error) => {
          console.error('Failed to initialize session:', error);
        })
        .finally(() => {
          initPromiseRef.current = null;
        });
    }
    await initPromiseRef.current;
  };

  const handleRegister = async () => {
    if (isLimitReached || loading || submittingRef.current) return;
    const currentHandle = normalize(handle);
    if (!currentHandle) {
      if (needsConsent) {
        setError(t('handle_required'));
      }
      return;
    }

    setHandle(currentHandle);
    latestQuery.current = currentHandle;
    setSuggestions([]);
    setActiveIndex(-1);

    if (needsConsent && !agreed) return;
    submittingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      if (needsConsent) {
        await ensureSessionInitialized();
      }
      const res = await registerHandle(currentHandle);
      if (res && !res.success) {
        if (res.error === "No session found") {
          sessionInitializedRef.current = false;
        }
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
      latestQuery.current = '';
      setHandle('');
      setSuggestions([]);
      setActiveIndex(-1);
      setAgreed(false);
      setExpanded(false);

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
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleCancel = () => {
    latestQuery.current = '';
    setHandle('');
    setSuggestions([]);
    setActiveIndex(-1);
    setError(null);
    setExpanded(false);
  };

  if (isLimitReached) {
    return (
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
    );
  }

  if (!showForm) {
    return (
      <Box>
        <Button
          fullWidth
          size={ledger ? 'md' : 'sm'}
          variant={ledger ? 'transparent' : 'filled'}
          color="blue"
          leftSection={ledger ? (
            <span className={styles.addIcon} aria-hidden>
              <IconPlus size={16} className={styles.plus} />
              <Plane size={20} className={styles.flyIn} />
            </span>
          ) : <IconPlus size={16} />}
          onClick={() => setExpanded(true)}
          radius={ledger ? 'xl' : 'md'}
          style={ledger ? undefined : {
            boxShadow: '0 4px 12px rgba(0, 133, 255, 0.2)',
          }}
        >
          {t('add_handle')}
        </Button>
      </Box>
    );
  }

  return (
    <Stack gap={needsConsent ? 'md' : 'sm'} p={needsConsent ? undefined : 'xs'} ta="left">
      <Stack gap="xs">
        <TextInput
          ref={inputRef}
          label={t('handle')}
          name="handle"
          placeholder={t('placeholder_handle')}
          required
          aria-required="true"
          aria-invalid={!!error}
          size="md"
          radius="xl"
          autoFocus={!needsConsent}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          value={handle}
          leftSection={<Text size="sm" c="dimmed">@</Text>}
          onFocus={() => {
            isFocusedRef.current = true;
          }}
          onChange={(event) => {
            const val = event.currentTarget.value.replace(/@/g, '').toLowerCase();
            isFocusedRef.current = true;
            setHandle(val);
            latestQuery.current = val;
            setError(null);
            if (!val.trim()) {
              setSuggestions([]);
              setActiveIndex(-1);
            }
            fetchSuggestions(val);
          }}
          onBlur={() => {
            isFocusedRef.current = false;
            setSuggestions([]);
            setActiveIndex(-1);
            setHandle(prev => normalize(prev));
          }}
          error={error}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && suggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % suggestions.length);
            } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
            } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              if (activeIndex >= 0 && suggestions[activeIndex]) {
                selectSuggestion(suggestions[activeIndex]);
              } else {
                void handleRegister();
              }
            } else if (e.key === 'Escape') {
              if (suggestions.length > 0) {
                e.preventDefault();
                setSuggestions([]);
                setActiveIndex(-1);
              } else if (!needsConsent) {
                e.preventDefault();
                handleCancel();
              }
            }
          }}
          styles={{
            input: {
              fontSize: 16,
            },
          }}
        />
        {suggestions.length > 0 && (
          <Box
            role="listbox"
            aria-label={t('handle')}
            className={styles.suggestions}
          >
            {suggestions.map((item, idx) => (
              <UnstyledButton
                key={item.handle}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                data-active={idx === activeIndex ? 'true' : undefined}
                className={styles.suggestionItem}
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => selectSuggestion(item)}
              >
                <Group gap="sm" wrap="nowrap">
                  <Avatar src={item.avatar} size={28} radius="xl" />
                  <Box style={{ minWidth: 0, flex: 1 }}>
                    {item.displayName ? (
                      <>
                        <Text size="sm" fw={600} lh={1.25} truncate>{item.displayName}</Text>
                        <Text size="xs" c="dimmed" lh={1.25} truncate dir="ltr">@{item.handle}</Text>
                      </>
                    ) : (
                      <Text size="sm" fw={600} truncate dir="ltr">@{item.handle}</Text>
                    )}
                  </Box>
                </Group>
              </UnstyledButton>
            ))}
          </Box>
        )}
      </Stack>
      {needsConsent && (
        <Checkbox
          checked={agreed}
          onChange={(e) => {
            setAgreed(e.currentTarget.checked);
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
      {needsConsent ? (
        <Button
          onClick={handleRegister}
          loading={loading}
          fullWidth
          size="md"
          radius="xl"
          disabled={!agreed || !normalize(handle)}
        >
          {t('get_started')}
        </Button>
      ) : (
        <Group justify="flex-end" gap="xs">
          <Button
            variant="default"
            size="sm"
            radius="xl"
            onClick={handleCancel}
            disabled={loading}
          >
            {t('cancel')}
          </Button>
          <Button
            onClick={handleRegister}
            loading={loading}
            size="sm"
            radius="xl"
          >
            {t('register')}
          </Button>
        </Group>
      )}
    </Stack>
  );
}
