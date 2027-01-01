'use client';

import { useSearchParams, useRouter, notFound } from 'next/navigation';
import { IconShieldCheck, IconArrowRight, IconAlertTriangle } from '@tabler/icons-react';
import { Suspense, useMemo, useSyncExternalStore } from 'react';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const PAGE_CONTAINER_CLASS =
  'mx-auto box-border w-full max-w-3xl px-4 py-12 sm:px-6 md:py-20';

// Subscribe never changes; this only distinguishes the server/hydration render
// (false) from the post-mount client render (true).
const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

// Only allow redirects back to this app's own origin.
// The mock PDS is used by E2E tests against our own callback page,
// so arbitrary external destinations are never needed.
function toSameOriginUrl(uri: string | null): URL | null {
  if (!uri || typeof window === 'undefined') return null;
  try {
    const parsed = new URL(uri, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    // Rebuild from the trusted origin so only path, query and hash come from input
    return new URL(`${parsed.pathname}${parsed.search}${parsed.hash}`, window.location.origin);
  } catch {
    return null;
  }
}

function MockPDSContent() {
  if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_ENABLE_MOCK_PDS !== 'true') {
    notFound();
  }

  const searchParams = useSearchParams();
  const router = useRouter();

  const clientId = searchParams.get('client_id');
  const redirectUri = searchParams.get('redirect_uri');
  const state = searchParams.get('state');
  const scope = searchParams.get('scope');
  const loginHint = searchParams.get('login_hint');

  // The same-origin check depends on window.location.origin, which is unavailable
  // during SSR. Keep the server and the hydration render in the same
  // undetermined state, then resolve validity after mount.
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  const isValidRedirect = useMemo(() => toSameOriginUrl(redirectUri) !== null, [redirectUri]);
  const showInvalidRedirect = isMounted && Boolean(redirectUri) && !isValidRedirect;

  const handleApprove = () => {
    const callbackUrl = toSameOriginUrl(redirectUri);
    if (!callbackUrl) return;

    // AT Protocol OAuth typically uses query parameters for the authorization response
    callbackUrl.searchParams.set('code', 'mock-auth-code-12345');
    callbackUrl.searchParams.set('state', state || '');

    window.location.assign(callbackUrl.toString());
  };

  return (
    <div className={PAGE_CONTAINER_CLASS}>
      <Card className="mx-auto w-full max-w-lg gap-4">
        <CardHeader className="items-center gap-2 px-4 text-center sm:px-6">
          <div className="flex items-center justify-center gap-2">
            <IconShieldCheck
              size={18}
              strokeWidth={1.75}
              aria-hidden="true"
              className="size-[18px] shrink-0 text-brand-ink"
            />
            <h1 className="min-w-0 font-heading text-[clamp(1.75rem,4.6vw,3rem)] leading-[1.3] font-bold">
              Mock PDS (E2E Test)
            </h1>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            This is a mock OAuth provider for testing purposes.
          </p>
        </CardHeader>

        <Separator />

        <CardContent className="px-4 sm:px-6">
          <dl className="grid gap-4">
            <div className="grid min-w-0 gap-1">
              <dt className="text-sm font-semibold">Client ID:</dt>
              <dd className="min-w-0">
                <pre
                  dir="ltr"
                  className="m-0 min-w-0 min-h-9 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md bg-muted px-3 py-2 text-sm leading-relaxed text-card-foreground"
                >
                  <code className="font-mono">{clientId ?? ''}</code>
                </pre>
              </dd>
            </div>

            <div className="grid min-w-0 gap-1">
              <dt className="text-sm font-semibold">Redirect URI:</dt>
              <dd className="min-w-0">
                <pre
                  dir="ltr"
                  className="m-0 min-w-0 min-h-9 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md bg-muted px-3 py-2 text-sm leading-relaxed text-card-foreground"
                >
                  <code className="font-mono">{redirectUri ?? ''}</code>
                </pre>
                {showInvalidRedirect && (
                  <Alert variant="destructive" className="mt-2">
                    <IconAlertTriangle strokeWidth={1.75} aria-hidden="true" />
                    <AlertTitle className="line-clamp-none">Security Warning</AlertTitle>
                    <AlertDescription>
                      The provided redirect URI is invalid. Only URLs on the same origin as this page are permitted.
                    </AlertDescription>
                  </Alert>
                )}
              </dd>
            </div>

            <div className="grid min-w-0 gap-1">
              <dt className="text-sm font-semibold">Requested Scopes:</dt>
              <dd className="text-sm [overflow-wrap:anywhere]">{scope ?? ''}</dd>
            </div>

            {loginHint && (
              <div className="grid min-w-0 gap-1">
                <dt className="text-sm font-semibold">Login Hint (Handle):</dt>
                <dd className="text-sm [overflow-wrap:anywhere]">{loginHint}</dd>
              </div>
            )}
          </dl>
        </CardContent>

        <CardFooter className="grid grid-cols-1 gap-3 px-4 sm:grid-cols-2 sm:px-6">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            onClick={() => router.back()}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={handleApprove}
            disabled={!isMounted || !isValidRedirect}
          >
            Approve
            <IconArrowRight
              size={18}
              strokeWidth={1.75}
              aria-hidden="true"
              className="size-[18px]"
            />
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}

export default function MockPDSPage() {
  return (
    <Suspense
      fallback={
        <div className={PAGE_CONTAINER_CLASS}>
          <div role="status" className="text-sm text-muted-foreground">
            Loading Mock PDS...
          </div>
        </div>
      }
    >
      <MockPDSContent />
    </Suspense>
  );
}
