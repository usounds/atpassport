import { Container } from '@mantine/core';
import { PassportCallbackHandler } from './PassportCallbackHandler';
import { AtPassport, readAtpstateCookie } from '@atpassport/client/core';
import { headers } from 'next/headers';
import { atpstateCookieOptions } from '@/lib/atpstate-cookie';
import { logCallbackError } from '@/lib/callback-log';

export default async function PassportCallbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ username?: string; [key: string]: string | string[] | undefined }>;
}) {
  const { locale } = await params;
  const sParams = await searchParams;
  const headerList = await headers();

  const host = headerList.get('host') || 'localhost:3000';
  const protocol = headerList.get('x-forwarded-proto') || (process.env.NODE_ENV === 'production' ? 'https' : 'http');
  const baseUrl = `${protocol}://${host}`;
  const callbackUrl = `${baseUrl}/${locale}/developers/verify/atpassport/callback`;

  let parsedHandle: string | null = null;
  if (sParams.username) {
    const url = new URL(callbackUrl);
    Object.entries(sParams).forEach(([k, v]) => {
      if (typeof v === 'string') url.searchParams.set(k, v);
    });
    try {
      // Inside try: the constructor rejects e.g. plain-http non-localhost origins.
      const atp = new AtPassport({
        callbackUrl,
        baseUrl,
        lang: locale as 'en' | 'ja' | 'pt' | 'de' | 'fr' | 'es',
      });
      const expectedState = readAtpstateCookie(headerList.get('cookie'), atpstateCookieOptions(protocol));
      const parsed = atp.parseCallback(url, expectedState);
      parsedHandle = parsed.username;
    } catch (e) {
      logCallbackError('developers/verify', e);
    }
  }

  return (
    <Container size="sm" py="xl">
      <PassportCallbackHandler
        locale={locale}
        parsedHandle={parsedHandle}
      />
    </Container>
  );
}
