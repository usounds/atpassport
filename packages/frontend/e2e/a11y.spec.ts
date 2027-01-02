import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './coverage';

const callback = encodeURIComponent('http://localhost:3111/ja/example');

/**
 * Pages users land on, including the entry points opened from other apps.
 * Phone layouts are covered by mobile.spec.ts.
 */
const PAGES = [
  { name: 'home', path: '/ja' },
  { name: 'home (en)', path: '/en' },
  { name: 'handles', path: '/ja/handles' },
  { name: 'authentication', path: `/ja/authentication?callback=${callback}&atpstate=atpstate-a11y&return_errors=1` },
  { name: 'add handle', path: `/ja/add?handle=test.bsky.social&callback=${callback}&atpstate=atpstate-a11y&return_errors=1` },
  { name: 'about', path: '/ja/about' },
  { name: 'developers', path: '/ja/developers' },
  { name: 'example', path: '/ja/example' },
  { name: 'not found', path: '/ja/no-such-page' },
];

const THEME_CLASS: Record<'light' | 'dark', RegExp> = {
  light: /\blight\b/,
  dark: /\bdark\b/,
};

/** Waits for the seeded theme and its color transition to settle before axe runs. */
async function settleTheme(page: Page, scheme: 'light' | 'dark') {
  await expect(page.locator('html')).toHaveClass(THEME_CLASS[scheme]);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => undefined)),
    ),
  );
}

test.describe('Accessibility (WCAG 2.1 A/AA, axe-core)', () => {
  for (const { name, path } of PAGES) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${name} has no violations (${scheme})`, async ({ page }) => {
        // The app theme persists under `theme` in localStorage.
        await page.addInitScript(s => localStorage.setItem('theme', s), scheme);
        await page.goto(path);
        await page.waitForLoadState('load');
        await settleTheme(page, scheme);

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
