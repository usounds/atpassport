'use client';

import { passportNavy } from '@/brand';

/**
 * Last-resort error page, shown when the root layout itself fails. It replaces
 * the layout, so Mantine, Tailwind, translations and the locale are unavailable
 * here: keep it dependency-free and bilingual.
 *
 * Fixed light theme (does not follow OS preference) and inline style
 * attributes only: a `<style>` element would be blocked by the production CSP
 * (style-src is nonce-based). Browser default focus outlines are kept.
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
          padding: 16,
          fontFamily: 'system-ui, sans-serif',
          textAlign: 'center',
          color: '#09090b',
          background: '#f4f4f5',
        }}
      >
        <main
          style={{
            background: '#ffffff',
            border: '1px solid #e4e4e7',
            borderRadius: 14,
            padding: 24,
            width: 'min(100% - 32px, 420px)',
            boxSizing: 'border-box',
            overflowWrap: 'anywhere',
          }}
        >
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 8px' }}>Something went wrong</h1>
          <p lang="ja">エラーが発生しました</p>
          {error.digest && (
            <p style={{ fontSize: 12, color: '#5f6470', fontFamily: 'monospace', overflowWrap: 'anywhere' }}>
              ID: {error.digest}
            </p>
          )}
          <p style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
            <button
              style={{
                background: passportNavy,
                color: '#ffffff',
                border: 0,
                borderRadius: 8,
                padding: '8px 16px',
                fontWeight: 500,
                cursor: 'pointer',
              }}
              type="button"
              onClick={() => retry()}
            >
              Try again / もう一度試す
            </button>
            {/* A full reload is intended: the app shell failed to render */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ color: '#193963', textDecoration: 'underline' }}>Home / ホーム</a>
          </p>
        </main>
      </body>
    </html>
  );
}
