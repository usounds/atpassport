import { test, expect } from './coverage';

test.describe('Developer Portal E2E', () => {
  test.beforeEach(async ({ page }) => {
    // Mock the XRPC calls for verification list
    await page.route('**/xrpc/net.atpassport.verify.list', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          domains: [
            {
              domain: 'test.bsky.social',
              status: 'verified',
              verifiedAt: new Date().toISOString(),
              isPublic: true,
              method: 'oauth'
            }
          ]
        }),
      });
    });

    // Consolidated Mock for Profile(s)
    await page.route(/\/xrpc\/app\.bsky\.actor\.getProfile(s)?/, async (route) => {
      const url = route.request().url();
      if (url.includes('getProfiles')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            profiles: [
              {
                did: 'did:plc:mock',
                handle: 'test.bsky.social',
                displayName: 'Test User',
                avatar: 'https://placehold.jp/150x150.png'
              }
            ]
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            did: 'did:plc:mock',
            handle: 'test.bsky.social',
            displayName: 'Test User',
            avatar: 'https://placehold.jp/150x150.png'
          }),
        });
      }
    });
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`uses the portal's ${theme} theme for verification cards when the OS differs`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
      await page.addInitScript(value => localStorage.setItem('mantine-color-scheme-value', value), theme);
      await page.goto('/ja/developers/verify');
      await page.getByRole('button', { name: 'ハンドルを直接入力する' }).click();
      await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();
      await page.getByRole('tab', { name: '新規ドメイン確認' }).click();
      const card = page.getByRole('button', { name: /ハンドルのドメインで検証/ });
      await expect(card).toBeDisabled();
      await expect(card).toHaveCSS('color-scheme', theme);
      await expect(card).toHaveCSS('background-color', theme === 'light' ? 'rgb(248, 249, 250)' : 'rgb(46, 46, 46)');
    });
  }

  test('should login via Skip Auth mock and show dashboard', async ({ page }) => {
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: /ハンドルを直接入力する/ }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();

    await expect(page.getByText('test.bsky.social', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('公開', { exact: true })).toBeVisible();
  });

  test('should allow navigating between tabs', async ({ page }) => {
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: /ハンドルを直接入力する/ }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();

    await page.getByRole('tab', { name: /^新規ドメイン確認$/ }).click();
    await expect(page.getByText('方法を選択')).toBeVisible();

    await page.getByRole('tab', { name: /^ドメイン$/ }).click();
    await expect(page.getByText('test.bsky.social', { exact: true })).toBeVisible();
  });

  test('should handle file verification process and show in list', async ({ page }) => {
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: /ハンドルを直接入力する/ }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();

    await page.getByRole('tab', { name: /^新規ドメイン確認$/ }).click();
    await page.getByText('ファイル配置で検証').click();
    await page.getByPlaceholder('example.com').fill('e2e-test.com');
    
    // Mock submit success
    await page.route('**/xrpc/net.atpassport.verify.submit', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
    });

    // Mock updated list after submission
    await page.route('**/xrpc/net.atpassport.verify.list', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          domains: [
            {
              domain: 'test.bsky.social',
              status: 'verified',
              verifiedAt: new Date().toISOString(),
              isPublic: true,
              method: 'oauth'
            },
            {
              domain: 'e2e-test.com',
              status: 'verified',
              verifiedAt: new Date().toISOString(),
              isPublic: true,
              method: 'file'
            }
          ]
        }),
      });
    });

    await page.locator('button:has-text("今すぐ検証する")').last().click();
    await expect(page.getByText('ドメイン e2e-test.com の所有権を確認しました。')).toBeVisible({ timeout: 10000 });

    // Go back to domains tab
    await page.getByRole('tab', { name: /^ドメイン$/ }).click();
    
    // Check if the new domain is visible
    await expect(page.getByText('e2e-test.com', { exact: true })).toBeVisible();
  });

  test('should pass the handle selected through FedCM to OAuth login', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'FedCM is tested in Chromium');

    await page.addInitScript(() => {
      Object.defineProperty(window, 'IdentityCredential', { value: class IdentityCredential {} });
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          get: async () => ({
            token: JSON.stringify({
              v: 1,
              did: 'did:plc:fedcm-developer',
              username: 'selected.test',
            }),
          }),
        },
      });
    });

    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: '@passportでログイン' }).click();

    await expect(page.getByText(/ログインの開始に失敗しました/)).toBeVisible();
    await expect(page.getByRole('button', { name: '@passportでログイン' })).toBeEnabled();
  });

  test('should keep the developer portal intact when FedCM is dismissed', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'FedCM is tested in Chromium');

    await page.addInitScript(() => {
      Object.defineProperty(window, 'IdentityCredential', { value: class IdentityCredential {} });
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          get: async () => {
            throw new DOMException('Dismissed', 'AbortError');
          },
        },
      });
    });

    await page.goto('/ja/developers/verify');
    const loginButton = page.getByRole('button', { name: '@passportでログイン' });
    await loginButton.click();

    await expect(page).toHaveURL(/\/ja\/developers\/verify$/);
    await expect(loginButton).toBeEnabled();
  });

  test('should use redirect login after a FedCM network failure', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'FedCM is tested in Chromium');

    await page.addInitScript(() => {
      Object.defineProperty(window, 'IdentityCredential', { value: class IdentityCredential {} });
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          get: async () => {
            throw new DOMException('Network failed', 'NetworkError');
          },
        },
      });
    });

    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: '@passportでログイン' }).click();

    await expect(page).toHaveURL(/\/ja\/authentication\?callback=/);
  });
});
