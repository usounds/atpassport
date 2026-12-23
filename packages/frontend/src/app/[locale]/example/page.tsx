import { ExampleAppClient } from './ExampleAppClient';
import { AtPassport, AtPassportError, readAtpstateCookie } from '@atpassport/client/core';
import { headers } from 'next/headers';
import { atpstateCookieOptions } from '@/lib/atpstate-cookie';

export default async function ExamplePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { locale } = await params;
  const sParams = await searchParams;
  const headerList = await headers();
  const host = headerList.get('host') || 'localhost:3000';
  const protocol = headerList.get('x-forwarded-proto') || (process.env.NODE_ENV === 'production' ? 'https' : 'http');
  const baseUrl = `${protocol}://${host}`;
  const pathname = `/${locale}/example`;
  const callbackUrl = `${baseUrl}${pathname}`;

  let initialResult = null;
  let initialError: string | null = null;
  if (sParams.username || sParams.handle || sParams.error) {
    // Construct the full URL for parseCallback
    const url = new URL(callbackUrl);
    Object.entries(sParams).forEach(([key, value]) => {
      if (typeof value === 'string') {
        url.searchParams.set(key, value);
      } else if (Array.isArray(value)) {
        value.forEach(v => url.searchParams.append(key, v));
      }
    });

    try {
      // Inside try: the constructor rejects e.g. plain-http non-localhost origins.
      const atp = new AtPassport({
        callbackUrl,
        baseUrl,
        lang: locale as 'en' | 'ja' | 'pt' | 'de' | 'fr' | 'es',
      });
      const expectedState = readAtpstateCookie(headerList.get('cookie'), atpstateCookieOptions(protocol));
      initialResult = atp.parseCallback(url, expectedState);
    } catch (e) {
      if (e instanceof AtPassportError) {
        initialError = e.code;
      }
      if (!(e instanceof AtPassportError && e.code === 'access_denied')) {
        console.error('Server-side parseCallback failed:', e);
      }
    }
  }

  return (
    <ExampleAppClient 
      locale={locale} 
      initialResult={initialResult} 
      initialError={initialError}
    />
  );
}
