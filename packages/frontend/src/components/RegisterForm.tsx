'use client';

import { useState, useEffect, useRef, useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { registerHandle, initializeSession } from '@/lib/actions';
import { publicAgent } from '@/lib/atproto';
import { ok } from '@atcute/client';
import { IconPlus, IconAlertCircle, IconLoader2 } from '@tabler/icons-react';
import { cn } from 'cn';
import { Link } from '@/i18n/routing';
import { MAX_HANDLES } from '@/lib/handle-limit';
import { useDebouncedCallback } from '@/hooks/useDebouncedCallback';
import { Alert } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface HandleSuggestion {
  handle: string;
  displayName?: string;
  avatar?: string;
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export function RegisterForm({ handleCount = 0, ledger = false }: { handleCount?: number; ledger?: boolean }) {
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<HandleSuggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [agreed, setAgreed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleButtonRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocusRef = useRef(false);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const sessionInitializedRef = useRef(false);
  const submittingRef = useRef(false);
  const latestQuery = useRef('');
  const requestIdRef = useRef(0);
  const isFocusedRef = useRef(true);
  const baseId = useId();
  const inputId = `${baseId}-handle`;
  const listboxId = `${baseId}-suggestions`;
  const errorId = `${baseId}-error`;
  const consentId = `${baseId}-consent`;
  const optionId = (index: number) => `${listboxId}-option-${index}`;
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

  useEffect(() => {
    if (!showForm && !isLimitReached && shouldRestoreFocusRef.current) {
      shouldRestoreFocusRef.current = false;
      toggleButtonRef.current?.focus();
    }
  }, [showForm, isLimitReached]);

  const normalize = (v: string) => {
    const f = v.trim().replace(/@/g, '').toLowerCase();
    if (f && !f.includes('.')) {
      return `${f}.bsky.social`;
    }
    return f;
  };

  const fetchSuggestions = useDebouncedCallback(async (val: string, requestId: number) => {
    if (requestId !== requestIdRef.current) return;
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

      if (
        requestId !== requestIdRef.current ||
        !isFocusedRef.current ||
        val !== latestQuery.current
      ) return;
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
      if (
        requestId === requestIdRef.current &&
        isFocusedRef.current &&
        val === latestQuery.current
      ) {
        setSuggestions([]);
        setActiveIndex(-1);
      }
    }
  }, 250);

  const selectSuggestion = (suggestion: HandleSuggestion) => {
    fetchSuggestions.cancel();
    requestIdRef.current += 1;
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

    fetchSuggestions.cancel();
    requestIdRef.current += 1;
    setHandle(currentHandle);
    latestQuery.current = '';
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
      fetchSuggestions.cancel();
      requestIdRef.current += 1;
      latestQuery.current = '';
      setHandle('');
      setSuggestions([]);
      setActiveIndex(-1);
      setAgreed(false);
      if (!needsConsent) {
        shouldRestoreFocusRef.current = true;
      }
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
    fetchSuggestions.cancel();
    requestIdRef.current += 1;
    latestQuery.current = '';
    setHandle('');
    setSuggestions([]);
    setActiveIndex(-1);
    setError(null);
    shouldRestoreFocusRef.current = true;
    setExpanded(false);
  };

  if (isLimitReached) {
    return (
      <Alert className="rounded-lg border-warning-border bg-warning-subtle p-4 text-warning-subtle-foreground">
        <IconAlertCircle size={16} strokeWidth={1.75} aria-hidden className="size-4" />
        <p className="col-start-2 text-sm font-medium">{t('handle_limit_reached')}</p>
      </Alert>
    );
  }

  if (!showForm) {
    return (
      <Button
        ref={toggleButtonRef}
        type="button"
        variant={ledger ? 'ghost' : 'default'}
        size="default"
        className={ledger
          ? 'w-full justify-center gap-2 text-primary hover:bg-accent hover:text-primary'
          : 'w-full'}
        onClick={() => setExpanded(true)}
      >
        <IconPlus size={16} strokeWidth={1.75} aria-hidden />
        {t('add_handle')}
      </Button>
    );
  }

  return (
    <div className={cn('flex flex-col', needsConsent ? 'gap-4' : 'gap-3')}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={inputId} className="text-sm font-medium leading-[1.4]">
          {t('handle')}
        </Label>
        <div className="relative">
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground select-none"
          >
            @
          </span>
          <Input
            ref={inputRef}
            id={inputId}
            name="handle"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggestions.length > 0}
            aria-controls={suggestions.length > 0 ? listboxId : undefined}
            aria-activedescendant={activeIndex >= 0 && suggestions[activeIndex] ? optionId(activeIndex) : undefined}
            aria-required="true"
            aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            placeholder={t('placeholder_handle')}
            autoFocus={!needsConsent}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            value={handle}
            className={cn(
              'h-9 rounded-md border border-input bg-transparent pl-7 text-base shadow-none placeholder:text-muted-foreground sm:text-sm',
              focusRing,
              'aria-invalid:border-destructive'
            )}
            onFocus={() => {
              isFocusedRef.current = true;
            }}
            onChange={(event) => {
              const val = event.currentTarget.value.replace(/@/g, '').toLowerCase();
              isFocusedRef.current = true;
              const requestId = ++requestIdRef.current;
              setHandle(val);
              latestQuery.current = val;
              setError(null);
              setSuggestions([]);
              setActiveIndex(-1);
              if (!val.trim()) {
                fetchSuggestions.cancel();
              } else {
                fetchSuggestions(val, requestId);
              }
            }}
            onBlur={() => {
              isFocusedRef.current = false;
              fetchSuggestions.cancel();
              requestIdRef.current += 1;
              setSuggestions([]);
              setActiveIndex(-1);
              const normalized = normalize(handle);
              latestQuery.current = normalized;
              setHandle(normalized);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229) return;
              if (e.key === 'ArrowDown' && suggestions.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % suggestions.length);
              } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                if (activeIndex >= 0 && suggestions[activeIndex]) {
                  selectSuggestion(suggestions[activeIndex]);
                } else {
                  void handleRegister();
                }
              } else if (e.key === 'Escape') {
                fetchSuggestions.cancel();
                requestIdRef.current += 1;
                latestQuery.current = '';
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
          />
        </div>
        {suggestions.length > 0 && (
          <div
            id={listboxId}
            role="listbox"
            aria-label={t('handle')}
            className="mt-2 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-none"
          >
            {suggestions.map((item, idx) => (
              <button
                key={item.handle}
                type="button"
                role="option"
                id={optionId(idx)}
                tabIndex={-1}
                aria-selected={idx === activeIndex}
                className={cn(
                  'flex w-full appearance-none items-center gap-3 border-0 bg-transparent px-3 py-2 text-left text-foreground transition-colors duration-150 [font:inherit]',
                  idx > 0 && 'border-t border-border',
                  idx === activeIndex ? 'bg-primary/10 text-primary' : 'hover:bg-accent'
                )}
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => selectSuggestion(item)}
              >
                <Avatar className="size-7 shrink-0">
                  {item.avatar && <AvatarImage src={item.avatar} alt="" />}
                  <AvatarFallback className="text-xs">
                    {item.handle.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  {item.displayName ? (
                    <>
                      <p className="truncate text-sm font-medium">{item.displayName}</p>
                      <p className="truncate text-xs text-muted-foreground" dir="ltr">@{item.handle}</p>
                    </>
                  ) : (
                    <p className="truncate text-sm font-medium" dir="ltr">@{item.handle}</p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
        {error && (
          <div className="flex items-start gap-1.5 text-sm text-destructive">
            <IconAlertCircle size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p id={errorId} role="alert">{error}</p>
          </div>
        )}
      </div>
      {needsConsent && (
        <div className="flex items-start gap-2">
          <Checkbox
            id={consentId}
            checked={agreed}
            onCheckedChange={(value) => setAgreed(value === true)}
            required
            aria-required="true"
            className={cn(focusRing, 'mt-0.5')}
          />
          <label htmlFor={consentId} className="text-sm leading-[1.6]">
            {t.rich('agree_to_terms', {
              terms: (chunks: React.ReactNode) => (
                <Link
                  href="/terms"
                  locale={legalLocale}
                  prefetch={false}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'rounded-sm text-primary underline underline-offset-4 hover:no-underline',
                    focusRing
                  )}
                >
                  {chunks}
                </Link>
              ),
              privacy: (chunks: React.ReactNode) => (
                <Link
                  href="/privacy"
                  locale={legalLocale}
                  prefetch={false}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'rounded-sm text-primary underline underline-offset-4 hover:no-underline',
                    focusRing
                  )}
                >
                  {chunks}
                </Link>
              ),
            })}
          </label>
        </div>
      )}
      {needsConsent ? (
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={handleRegister}
          disabled={loading || !agreed || !normalize(handle)}
          aria-busy={loading}
        >
          {loading && (
            <IconLoader2
              size={16}
              strokeWidth={1.75}
              aria-hidden
              className="animate-spin motion-reduce:animate-none"
            />
          )}
          {t('get_started')}
        </Button>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            size="default"
            className="w-full sm:w-auto"
            onClick={handleCancel}
            disabled={loading}
          >
            {t('cancel')}
          </Button>
          <Button
            type="button"
            size="default"
            className="w-full sm:w-auto"
            onClick={handleRegister}
            disabled={loading}
            aria-busy={loading}
          >
            {loading && (
              <IconLoader2
                size={16}
                strokeWidth={1.75}
                aria-hidden
                className="animate-spin motion-reduce:animate-none"
              />
            )}
            {t('register')}
          </Button>
        </div>
      )}
    </div>
  );
}
