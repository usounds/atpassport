import type { Viewport } from 'next';
import { Suspense } from 'react';

import { Geist, Geist_Mono, Zen_Maru_Gothic } from "next/font/google";
import { Stack } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import NextTopLoader from 'nextjs-toploader';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { Header } from '@/components/Header';
import { MantineScript } from '@/components/MantineScript';
import { ThemeScript } from '@/components/ThemeScript';
import { Footer } from '@/components/Footer';
import { Toaster } from '@/components/ui/sonner';
import { FedCmSessionMigration } from '@/components/FedCmSessionMigration';
import { DeveloperSessionWarmup } from '@/components/DeveloperSessionWarmup';
import { serializeJsonLd } from '@/lib/seo';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import 'sonner/dist/styles.css';
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Rounded display face for landing page headings (covers Japanese and Latin)
const displayFont = Zen_Maru_Gothic({
  variable: "--font-display",
  weight: ["700"],
  subsets: ["latin"],
  preload: false,
});

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await props.params;
  setRequestLocale(locale);
  const isProduction = process.env.NEXT_PUBLIC_URL === 'https://atpassport.net';
  const t = await getTranslations({ locale, namespace: "Home" });

  return {
    title: {
      default: t('title'),
      template: `%s | ${t('title')}`,
    },
    description: t('description'),
    metadataBase: new URL(process.env.NEXT_PUBLIC_URL || 'https://atpassport.net'),
    openGraph: {
      title: t('title'),
      description: t('description'),
      url: 'https://atpassport.net',
      siteName: t('title'),
      images: [
        {
          url: '/atpassportOgp.png',
          width: 1200,
          height: 630,
          alt: t('title'),
        },
      ],
      locale: locale,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: t('title'),
      description: t('description'),
      images: ['/atpassportOgp.png'],
    },
    robots: {
      index: isProduction,
      follow: isProduction,
    },
    icons: {
      icon: '/favicon.ico',
      apple: '/icon128.png',
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#000000',
  viewportFit: 'cover',
};

import { cookies, headers } from 'next/headers';
import { SESSION_COOKIE_NAME } from '@/lib/session';
import { MantineThemeProvider } from '@/providers/MantineThemeProvider';
import { ThemeProvider, ThemeSync } from '@/providers/ThemeProvider';

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [headersList, cookieStore] = await Promise.all([headers(), cookies()]);
  const nonce = headersList.get('x-nonce') ?? undefined;
  const messages = await getMessages();
  const tDirectory = await getTranslations({ locale, namespace: 'Directory' });
  const mantineColorScheme = cookieStore.get('mantine-color-scheme')?.value;
  const colorScheme = mantineColorScheme === 'dark' ? 'dark' : 'light';

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <MantineScript defaultColorScheme={colorScheme} nonce={nonce} />
        <ThemeScript nonce={nonce} />
        <script nonce={nonce} type="application/ld+json">
          {serializeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: 'atpassport',
            url: 'https://atpassport.net',
            description: 'Handle management and authentication assistant for the atproto ecosystem.',
            applicationCategory: 'Utility',
            operatingSystem: 'Web, Chrome, Firefox',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
            },
            author: {
              '@type': 'Person',
              name: 'usounds.work',
              url: 'https://usounds.work',
            },
          })}
        </script>
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} ${displayFont.variable}`}>
        <NextIntlClientProvider messages={messages}>
          <ThemeProvider>
            <MantineThemeProvider defaultColorScheme={colorScheme} nonce={nonce}>
              <ThemeSync />
              <Toaster closeButtonAriaLabel={tDirectory('filter_close')} />
              {cookieStore.has(SESSION_COOKIE_NAME) && <FedCmSessionMigration />}
              <DeveloperSessionWarmup />
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  width: 0,
                  height: 0,
                  overflow: 'hidden',
                  pointerEvents: 'none',
                  fontFamily: 'var(--font-geist-mono), monospace',
                }}
              >
                0
              </span>
              <NextTopLoader color="#58A7F6" showSpinner={false} height={3} nonce={nonce} />
              <Notifications position="top-right" zIndex={1000} />
              <Stack gap={0} style={{ minHeight: '100vh' }}>
                <Suspense fallback={<div style={{ height: 60 }} />}>
                  <Header />
                </Suspense>
                <main className="flex flex-1 flex-col">
                  {children}
                </main>
                <Footer />
              </Stack>
            </MantineThemeProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
