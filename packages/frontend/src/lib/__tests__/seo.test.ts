import { describe, expect, it, vi } from 'vitest';
import { serializeJsonLd } from '../seo';

vi.mock('@/i18n/routing', () => ({
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

describe('serializeJsonLd', () => {
  it('serializes a normal JSON-LD object cleanly', () => {
    const input = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      name: 'atpassport',
      url: 'https://atpassport.net?a=1&b=2',
    };

    const serialized = serializeJsonLd(input);
    expect(JSON.parse(serialized)).toEqual(input);
    expect(serialized).toContain('https://atpassport.net?a=1&b=2');
  });

  it('escapes HTML-significant characters and Unicode line separators', () => {
    const input = {
      '@context': 'https://schema.org',
      '@type': 'Question',
      name: '</script><script>alert(1)</script>',
      comment: '<!-- hidden -->',
      separators: 'line\u2028break\u2029end',
    };

    const serialized = serializeJsonLd(input);
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('\u2028');
    expect(serialized).not.toContain('\u2029');
    expect(serialized).toContain('\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e');
    expect(serialized).toContain('\\u003c!-- hidden --\\u003e');
    expect(serialized).toContain('\\u2028');
    expect(serialized).toContain('\\u2029');
    expect(JSON.parse(serialized)).toEqual(input);
  });
});
