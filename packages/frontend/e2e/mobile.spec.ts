import type { Page } from '@playwright/test';
import { test, expect } from './coverage';

/**
 * Phone-only behaviour. Runs in the "Mobile Safari" (iPhone 13) and
 * "Mobile Chrome" (Pixel 5) projects and is skipped on desktop.
 * Most visitors reach atpassport from an app on their phone, so the app login
 * round trip is tested end to end with taps.
 */
test.describe('Mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone-only behaviour');

  const callback = encodeURIComponent('http://localhost:3111/ja/example');

  /** Waits until the page is interactive: a tap before hydration does nothing. */
  async function ready(page: Page) {
    await page.waitForLoadState('load');
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  }

  async function open(page: Page, path: string) {
    await page.goto(path);
    await ready(page);
  }

  async function expectNoHorizontalScroll(page: Page) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }

  test('uses the menu drawer instead of the desktop navigation', async ({ page }) => {
    await open(page, '/ja');
    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: '使い方' })).toBeHidden();

    await page.getByRole('button', { name: 'メニューを開く' }).tap();
    const drawer = page.getByRole('dialog', { name: 'atpassport' });
    await expect(drawer).toBeVisible();

    await drawer.getByRole('link', { name: '使い方' }).tap();
    await expect(page).toHaveURL(/\/ja\/about$/);
    await expect(drawer).toBeHidden();
  });

  test('switches the language from the header', async ({ page }) => {
    test.setTimeout(60000);
    await open(page, '/ja');
    const picker = page.getByRole('button', { name: '言語を切り替える' }).filter({ visible: true });
    const english = page.getByRole('menuitemradio', { name: 'English' });
    // On a slow dev server the header can re-render while the menu opens,
    // closing it again; reopen until the item is shown.
    await expect(async () => {
      if (!(await english.isVisible())) await picker.tap();
      await expect(english).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20000 });
    // Playwright's emulated tap on a menu item is unreliable on WebKit (the
    // item is hit while the menu is still animating); fire the click directly.
    await english.dispatchEvent('click');

    await expect(page).toHaveURL(/\/en$/, { timeout: 20000 });
    // The URL changes before the English page has rendered on a dev server
    await expect(page.locator('html')).toHaveAttribute('lang', 'en', { timeout: 20000 });
    await expect(page.getByRole('button', { name: 'Change language' }).filter({ visible: true })).toBeVisible({ timeout: 20000 });
  });

  test('toggles dark mode', async ({ page }) => {
    await open(page, '/ja');
    const html = page.locator('html');
    await expect(html).toHaveClass(/\b(light|dark)\b/);
    const before = await html.evaluate(element => (element.classList.contains('dark') ? 'dark' : 'light'));

    await page.getByRole('button', { name: 'ダークモードの切り替え' }).filter({ visible: true }).tap();
    await expect(html).toHaveClass(new RegExp(`\\b${before === 'dark' ? 'light' : 'dark'}\\b`));
  });

  test('logs in to an app: register on first visit, choose the handle, and cancel', async ({ page, context }) => {
    test.setTimeout(120_000);
    // 1. First visit: the app asks atpassport to add a handle (no atpassport session yet)
    await open(page, '/ja/example');
    await page.getByRole('tab', { name: '直接登録' }).tap();
    await page.getByLabel('登録するハンドル').fill('test.bsky.social');
    await page.getByRole('button', { name: 'atpassportにハンドルを追加' }).tap();

    await expect(page).toHaveURL(/\/ja\/add\?/);
    await ready(page);
    await expectNoHorizontalScroll(page);
    await page.getByRole('checkbox', { name: /利用規約およびプライバシーポリシーに同意します/ }).check();
    await page.getByRole('button', { name: /登録して進む/ }).tap();

    await expect(page).toHaveURL(/\/ja\/example\?/, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: '2. 実行結果' })).toBeVisible();
    await expect(page.locator('main')).toContainText('test.bsky.social');

    // 2. Next login: choose the registered handle; the app verifies atpstate
    await open(page, '/ja/example');
    await page.getByRole('button', { name: 'atpassportでログイン' }).first().tap();
    await expect(page).toHaveURL(/\/ja\/authentication\?/);
    await ready(page);
    await expectNoHorizontalScroll(page);
    const sent = new URL(page.url()).searchParams.get('atpstate');

    await page.getByTestId('auth-account-select').filter({ hasText: /test\.bsky\.social/ }).first().tap();
    await expect(page).toHaveURL(/\/ja\/example\?/, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: '2. 実行結果' })).toBeVisible();
    await expect(page.locator('main')).toContainText(sent ?? 'missing state');
    expect((await context.cookies()).some(c => c.name.includes('atpstate'))).toBe(true);

    // 3. Cancel and go back to the app
    await open(page, '/ja/example');
    await page.getByRole('button', { name: 'atpassportでログイン' }).first().tap();
    await expect(page).toHaveURL(/\/ja\/authentication\?/);
    await ready(page);
    await page.getByRole('link', { name: 'キャンセルして戻る' }).tap();

    await expect(page).toHaveURL(/\/ja\/example\?/);
    await expect(page.getByTestId('example-callback-error')).toContainText('code: access_denied');
  });

  for (const [name, path] of [
    ['home', '/ja'],
    ['handles', '/ja/handles'],
    ['authentication', `/ja/authentication?callback=${callback}&atpstate=atpstate-mobile&return_errors=1`],
    ['add handle', `/ja/add?handle=test.bsky.social&callback=${callback}&atpstate=atpstate-mobile&return_errors=1`],
    ['example', '/ja/example'],
    ['about', '/ja/about'],
    ['developers', '/ja/developers'],
    ['not found', '/ja/no-such-page'],
  ] as const) {
    test(`${name} fits the screen without horizontal scrolling`, async ({ page }) => {
      await open(page, path);
      await expectNoHorizontalScroll(page);
    });
  }
});
