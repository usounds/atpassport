'use client';

import NextTopLoader from 'nextjs-toploader';

function resolveDocumentNonce(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const script = document.querySelector<HTMLScriptElement>('script[data-atpassport-theme-init]');
  return script?.nonce || undefined;
}

export function TopLoader({ nonce }: { nonce?: string }) {
  const resolvedNonce = resolveDocumentNonce() ?? nonce;
  return <NextTopLoader color="#58A7F6" showSpinner={false} height={3} nonce={resolvedNonce} />;
}
