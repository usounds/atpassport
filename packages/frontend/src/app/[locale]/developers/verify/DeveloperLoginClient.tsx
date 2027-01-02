'use client';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { IconInfoCircle, IconLoader2, IconLogin } from '@tabler/icons-react';
import { useState, useEffect, useId } from 'react';
import { useTranslations } from 'next-intl';
import { initOAuth } from '@/lib/oauth';
import { AuthorizationError, createAuthorizationUrl, finalizeAuthorization } from '@atcute/oauth-browser-client';
import { registerHandle, initializeSession } from '@/lib/actions';
import { useRouter } from 'next/navigation';

export function DeveloperLoginClient() {
  const t = useTranslations('Developers');
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const handleInputId = useId();

  useEffect(() => {
    initOAuth();

    const checkCallback = async () => {
      if (typeof window !== 'undefined' && window.location.hash) {
        const params = new URLSearchParams(window.location.hash.slice(1));
        if (params.has('state')) {
          setLoading(true);
          try {
            const { session } = await finalizeAuthorization(params);
            window.history.replaceState(null, '', window.location.pathname + window.location.search);

            // @atpassport のセッションを初期化し、ハンドルを登録する
            await initializeSession();

            // session.info.sub (DID) を直接使用し、resolveIdentity 経由で登録
            const res = await registerHandle(session.info.sub);

            if (res.success) {
              router.refresh();
            }
          } catch (e: unknown) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
            const isUserCancelled =
              params.get('error') === 'access_denied' ||
              (e instanceof AuthorizationError && e.error === 'access_denied') ||
              (typeof e === 'object' && e !== null && 'error' in e && (e as { error?: unknown }).error === 'access_denied');
            if (!isUserCancelled) {
              console.error('Login callback failed:', e);
            }
          } finally {
            setLoading(false);
          }
        }
      }
    };

    void checkCallback();
  }, [router]);

  const handleLogin = async () => {
    if (!handle) return;
    setLoading(true);
    try {
      const authUrl = await createAuthorizationUrl({
        target: { type: 'account', identifier: handle as `${string}.${string}` },
        scope: 'atproto',
      });
      await new Promise(resolve => setTimeout(resolve, 200));
      window.location.assign(authUrl);
    } catch (e: unknown) {
      console.error('OAuth start failed:', e);
      setLoading(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Alert variant="info" role="note" className="items-start">
        <IconInfoCircle size={16} strokeWidth={1.75} aria-hidden="true" />
        <AlertTitle className="line-clamp-none min-w-0 [overflow-wrap:anywhere]">
          {t('auth_required')}
        </AlertTitle>
        <AlertDescription className="min-w-0 text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">
          {t('auth_required_description')}
        </AlertDescription>
      </Alert>
      <div className="flex min-w-0 flex-col gap-2">
        <Label htmlFor={handleInputId}>{t('login_handle')}</Label>
        <Input
          id={handleInputId}
          placeholder="example.bsky.social"
          value={handle}
          onChange={(e) => setHandle(e.currentTarget.value)}
        />
      </div>
      <Button
        type="button"
        onClick={handleLogin}
        disabled={loading}
        aria-busy={loading || undefined}
      >
        {loading ? (
          <IconLoader2
            aria-hidden="true"
            size={16}
            strokeWidth={1.75}
            className="animate-spin motion-reduce:animate-none"
          />
        ) : (
          <IconLogin aria-hidden="true" size={16} strokeWidth={1.75} />
        )}
        {t('login_with_oauth')}
      </Button>
    </div>
  );
}
