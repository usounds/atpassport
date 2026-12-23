import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './coverage';

const callback = encodeURIComponent('http://localhost:3001/ja/example');

/** Pages users land on, including the entry points opened from other apps. */
const PAGES = [
  { name: 'home', path: '/ja' },
  { name: 'home (en)', path: '/en' },
  { name: 'authentication', path: `/ja/authentication?callback=${callback}&atpstate=atpstate-a11y&return_errors=1` },
  { name: 'add handle', path: `/ja/add?handle=test.bsky.social&callback=${callback}&atpstate=atpstate-a11y&return_errors=1` },
  { name: 'about', path: '/ja/about' },
  { name: 'developers', path: '/ja/developers' },
  { name: 'example', path: '/ja/example' },
  { name: 'not found', path: '/ja/no-such-page' },
];

test.describe('Accessibility (WCAG 2.1 A/AA, axe-core)', () => {
  for (const { name, path } of PAGES) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${name} has no violations (${scheme})`, async ({ page }) => {
        // Mantine keeps the chosen scheme in localStorage
        await page.addInitScript(s => localStorage.setItem('mantine-color-scheme-value', s), scheme);
        await page.goto(path);
        await page.waitForLoadState('load');

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();

        const summary = results.violations.map(v => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          targets: v.nodes.slice(0, 5).map(n => n.target.join(' ')),
        }));
        expect(summary).toEqual([]);
      });
    }
  }
});

test.describe('Mobile layout', () => {
  test.use({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });

  for (const { name, path } of PAGES.filter(p => ['authentication', 'add handle', 'home'].includes(p.name))) {
    test(`${name} fits a 375px screen`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('load');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});
