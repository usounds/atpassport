'use client';

import { passportNavy } from '@/brand';

/**
 * Last-resort error page, shown when the root layout itself fails. It replaces
 * the layout, so Mantine, translations and the locale are unavailable here:
 * keep it dependency-free and bilingual.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          fontFamily: 'system-ui, sans-serif',
          textAlign: 'center',
          color: passportNavy, background: '#e7f5ff',
        }}
      >
        <main style={{ padding: 28, background: '#fffdf7', borderRadius: 18, borderTop: `8px solid ${passportNavy}` }}>
          <h1 style={{ fontSize: 24 }}>Something went wrong</h1>
          <p lang="ja">エラーが発生しました</p>
          {error.digest && <p style={{ fontSize: 12, color: '#536273' }}>ID: {error.digest}</p>}
          <p style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
            <button style={{ background: passportNavy, color: 'white', border: 0, padding: '8px 16px', borderRadius: 30 }} type="button"  onClick={() => retry()}>Try again / もう一度試す</button>
            {/* A full reload is intended: the app shell failed to render */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">Home / ホーム</a>
          </p>
        </main>
      </body>
    </html>
  );
}
