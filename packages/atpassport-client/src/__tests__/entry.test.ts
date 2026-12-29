import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as root from '../index';
import * as core from '../core';
import * as ui from '../ui';

const SOURCE_READERS: ReadonlyMap<string, () => string> = new Map([
  ['index.ts', () => readFileSync('src/index.ts', 'utf8')],
  ['core.ts', () => readFileSync('src/core.ts', 'utf8')],
  ['cookie.ts', () => readFileSync('src/cookie.ts', 'utf8')],
  ['errors.ts', () => readFileSync('src/errors.ts', 'utf8')],
  ['validation.ts', () => readFileSync('src/validation.ts', 'utf8')],
  ['brand.ts', () => readFileSync('src/brand.ts', 'utf8')],
  ['ui.tsx', () => readFileSync('src/ui.tsx', 'utf8')],
]);
const LANGS = ['en', 'ja', 'pt', 'de', 'fr', 'es'] as const;

/** Collects every bare (package) import reachable from a source file. */
function packageImports(file: string, seen = new Set<string>()): Set<string> {
  const found = new Set<string>();
  if (seen.has(file)) return found;
  seen.add(file);
  const readSource = SOURCE_READERS.get(file);
  if (!readSource) {
    throw new Error(`Unregistered source file in entry.test.ts: ${file}`);
  }
  const source = readSource();
  for (const [, spec] of source.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/g)) {
    if (spec.startsWith('./')) {
      const name = spec.slice(2);
      const next = [`${name}.ts`, `${name}.tsx`].find(candidate => SOURCE_READERS.has(candidate));
      if (!next) {
        throw new Error(`Unregistered relative import "${spec}" in ${file}`);
      }
      packageImports(next, seen).forEach(s => found.add(s));
    } else if (spec.startsWith('.')) {
      throw new Error(`Unexpected relative import "${spec}" in ${file}`);
    } else {
      found.add(spec);
    }
  }
  return found;
}

describe('entry points', () => {
  it.each(['index.ts', 'core.ts', 'cookie.ts', 'errors.ts', 'validation.ts'])('%s does not depend on React or any other package', (file) => {
    expect([...packageImports(file)]).toEqual([]);
  });

  it('root and /core expose the same API', () => {
    expect(Object.keys(root).sort()).toEqual(Object.keys(core).sort());
  });

  it('root does not expose the React component', () => {
    expect('AtPassportIcon' in root).toBe(false);
  });

  it('pins the public runtime API of the root entry', () => {
    expect(Object.keys(root).sort()).toEqual([
      'AT_PASSPORT_MAINNET',
      'AtPassport',
      'AtPassportError',
      'AtPassportUI',
      'clearAtpstateCookie',
      'fillInputValue',
      'isHandleAssistSupported',
      'parseHandleAssistToken',
      'readAtpstateCookie',
      'requestHandleAssist',
      'serializeAtpstateCookie',
      'setAtpstateCookie',
    ]);
  });

  it('pins the public runtime API of /ui', () => {
    expect(Object.keys(ui).sort()).toEqual(['AtPassportButton', 'AtPassportIcon', 'AtPassportUI']);
    expect(ui.AtPassportUI).toBe(root.AtPassportUI);
  });

  it('does not leak internal icon path data', () => {
    expect(Object.keys(root).some(key => key.startsWith('ICON_PATH'))).toBe(false);
  });
});

describe('AtPassportUI translations', () => {
  it.each(LANGS)('has non-empty title, description and add texts for %s', (lang) => {
    const texts = root.AtPassportUI[lang];
    for (const key of ['title', 'description', 'add'] as const) {
      expect(texts[key].trim()).not.toBe('');
    }
    expect(texts.title).toContain('atpassport');
    expect(texts.add).toContain('atpassport');
  });

  it('has a distinct translation per language', () => {
    const titles = new Set(LANGS.map(lang => root.AtPassportUI[lang].title));
    expect(titles.size).toBe(LANGS.length);
  });

  it('accepts string sizes for the SVG icon', () => {
    const svg = root.AtPassportUI.getIconSvg('2rem');
    expect(svg).toContain('width="2rem"');
    expect(svg).toContain('height="2rem"');
    expect(root.AtPassportUI.iconSvg).toBe(root.AtPassportUI.getIconSvg(128));
  });
});
