import type { BrowserContext, Locator, Page } from '@playwright/test';
import { test, expect } from './coverage';

const BASE_URL = 'http://localhost:3111';
const SCRIPT_WARNING = /Encountered a script tag|Scripts inside React components/;

async function seedTheme(context: BrowserContext, page: Page, scheme: 'light' | 'dark') {
  await context.addCookies([
    { name: 'mantine-color-scheme', value: scheme, url: BASE_URL },
  ]);
  await page.addInitScript(value => {
    localStorage.setItem('theme', value);
  }, scheme);
}

/**
 * Compares computed colors by painting both values onto a canvas. Tailwind's
 * `bg-primary/10` is emitted as `color-mix(in oklab, ...)`, whose computed
 * serialization differs between browser engines.
 */
async function expectColor(locator: Locator, property: 'color' | 'background-color', expected: string) {
  await expect
    .poll(
      () =>
        locator.evaluate(
          (element, args) => {
            const canvas = document.createElement('canvas');
            canvas.width = 1;
            canvas.height = 1;
            const context = canvas.getContext('2d');
            if (!context) return false;
            const paint = (color: string) => {
              context.fillStyle = '#ffffff';
              context.fillRect(0, 0, 1, 1);
              context.fillStyle = color;
              context.fillRect(0, 0, 1, 1);
              return Array.from(context.getImageData(0, 0, 1, 1).data);
            };
            const actual = paint(getComputedStyle(element).getPropertyValue(args.property));
            const target = paint(args.expected);
            return actual.every((channel, index) => Math.abs(channel - target[index]) <= 2);
          },
          { property, expected },
        ),
      { timeout: 10000 },
    )
    .toBe(true);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`primary CTA and active navigation use the new theme tokens (${scheme})`, async ({ page, context, isMobile }) => {
    await seedTheme(context, page, scheme);

    await page.goto('/ja');
    const html = page.locator('html');
    await expect(html).toHaveClass(new RegExp(`\\b${scheme}\\b`));

    const cta = page.getByRole('link', { name: 'ハンドルを登録して始める' }).first();
    await expect(cta).toBeVisible();
    await expect(cta).toHaveCSS('background-color', 'rgb(25, 57, 99)');
    await expect(cta).toHaveCSS('color', 'rgb(255, 255, 255)');

    await page.goto('/ja/handles');
    await expect(html).toHaveClass(new RegExp(`\\b${scheme}\\b`));
    if (isMobile) await page.getByRole('button', { name: 'メニューを開く' }).click();
    const nav = isMobile
      ? page.getByRole('dialog', { name: 'atpassport' })
      : page.getByRole('banner');
    const active = nav.getByRole('link', { name: /ハンドル一覧/ }).first();
    await expect(active).toHaveAttribute('aria-current', 'page');
    await expect(active).toHaveCSS('color', scheme === 'light' ? 'rgb(25, 57, 99)' : 'rgb(128, 171, 221)');
    await expectColor(
      active,
      'background-color',
      scheme === 'light' ? 'rgba(25, 57, 99, 0.1)' : 'rgba(128, 171, 221, 0.1)',
    );
  });
}

test('switching the language keeps the dark theme without script warnings', async ({ page }) => {
  test.setTimeout(60000);
  const messages: string[] = [];
  page.on('console', message => messages.push(message.text()));
  page.on('pageerror', error => messages.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('theme', 'dark');
  });
  await page.goto('/ja');

  const html = page.locator('html');
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(html).toHaveAttribute('data-mantine-color-scheme', 'dark');

  const languageButton = page.getByRole('button', { name: '言語を切り替える' }).filter({ visible: true }).first();
  await expect(languageButton).toBeVisible();
  await languageButton.click();

  const english = page.getByRole('menuitemradio', { name: 'English' });
  await expect(english).toBeVisible();
  await english.click({ force: true });

  await expect(page).toHaveURL(/\/en$/, { timeout: 20000 });
  await expect(html).toHaveAttribute('lang', 'en', { timeout: 20000 });
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(html).toHaveAttribute('data-mantine-color-scheme', 'dark');

  // Let the client navigation finish and any console events arrive.
  await expect(page.getByRole('button', { name: 'Change language' }).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);

  expect(messages.filter(message => SCRIPT_WARNING.test(message))).toEqual([]);
});
