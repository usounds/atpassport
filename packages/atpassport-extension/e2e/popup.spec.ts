import { expect, test, type BrowserContext } from '@playwright/test';
import path from 'node:path';

const extensionPath = path.resolve('.output/chrome-mv3');

test.describe('popup', () => {
  let context: BrowserContext;

  test.beforeEach(async ({ browserName, playwright }) => {
    test.skip(browserName !== 'chromium', 'Chrome extensions require Chromium');

    context = await playwright.chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: false,
      ignoreDefaultArgs: ['--disable-extensions'],
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    });
  });

  test.afterEach(async () => {
    await context?.close();
  });

  test('loads registered handles from the API', async () => {
    await context.route('https://atpassport.net/api/user/handles', async route => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ handles: ['alice.test', 'bob.test'] }),
      });
    });

    const extensionId = await getExtensionId(context);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);

    await expect(popup.getByRole('button', { name: /alice\.test/ })).toBeVisible();
    await expect(popup.getByRole('button', { name: /bob\.test/ })).toBeVisible();
    await context.route('https://atpassport.net/handles', route => route.fulfill({ body: 'Handles' }));
    const newTab = context.waitForEvent('page');
    await popup.locator('.footer-link').click();
    await expect(await newTab).toHaveURL(/^https:\/\/atpassport\.net\/(?:[a-z]{2}\/)?handles$/);
  });

  test('closes the popup window after the clipboard write succeeds', async () => {
    await context.route('https://atpassport.net/api/user/handles', route =>
      route.fulfill({ json: { handles: ['alice.test'] } }));
    const id = await getExtensionId(context);
    const opener = context.pages()[0] ?? await context.newPage();
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    const account = popup.getByRole('button', { name: /alice\.test/ });
    await expect(account).toBeVisible();
    // Leave the system clipboard untouched and control when the write completes.
    await popup.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: (text: string) => new Promise<void>(resolve => {
            document.body.dataset.copy = text;
            window.addEventListener('finish-copy', () => resolve(), { once: true });
          }),
        },
      });
    });
    await account.click();
    await expect(popup.locator('body')).toHaveAttribute('data-copy', 'alice.test');
    const closed = popup.waitForEvent('close', { timeout: 5000 });
    await popup.evaluate(() => { window.dispatchEvent(new Event('finish-copy')); });
    await closed;
    expect(opener.isClosed()).toBe(false);
  });

  test('keeps the footer visible and scrolls a long handle list', async () => {
    const handles = [
      ...Array.from({ length: 6 }, (_, i) => `user${i}.test`),
      'usounds.work',
      'sports.usounds.work',
      'skyblur.uk',
      'rito.blue',
      'atpassport.net',
      'label.wol.blue',
      'feed.usounds.work',
      'solo.usounds.work',
      'rito-test.spaces-alpha.bsky.network',
    ];

    await context.route('https://atpassport.net/api/user/handles', async route => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ handles }),
      });
    });

    const extensionId = await getExtensionId(context);
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 320, height: 600 });
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);

    const list = popup.locator('.handle-list');
    const footer = popup.locator('.footer');
    await expect(footer).toBeVisible();
    await expect(popup.getByRole('button', { name: /rito-test\.spaces-alpha\.bsky\.network/ })).toBeAttached();

    const layout = await list.evaluate(element => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    const footerBox = await footer.boundingBox();

    expect(layout.scrollHeight).toBeGreaterThan(layout.clientHeight);
    expect(footerBox).not.toBeNull();
    expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(600);
  });

  test('opens registration when a session is missing', async () => {
    await context.route('https://atpassport.net/api/user/handles', async route => {
      await route.fulfill({ status: 401, body: 'Unauthorized' });
    });

    const extensionId = await getExtensionId(context);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);

    await context.route('https://atpassport.net/handles**', route => route.fulfill({ body: 'Registration' }));
    const loginMessage = popup.getByRole('button', { name: /Register a handle|ハンドルを登録/ });
    await expect(loginMessage).toBeVisible();

    const pagePromise = context.waitForEvent('page');
    await loginMessage.click();
    const opened = await pagePromise;
    await expect(opened).toHaveURL(/^https:\/\/atpassport\.net\/(?:[a-z]{2}\/)?handles\?register=1$/);
  });
});

async function getExtensionId(context: BrowserContext) {
  let [serviceWorker] = context.serviceWorkers();
  serviceWorker ??= await context.waitForEvent('serviceworker');
  return serviceWorker.url().split('/')[2];
}
