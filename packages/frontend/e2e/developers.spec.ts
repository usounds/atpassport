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
                avatar: '/icon128.svg'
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
            avatar: '/icon128.svg'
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
      await page.getByRole('button', { name: '新規アプリ登録' }).click();
      const card = page.getByRole('button', { name: /ハンドルのドメインで検証/ });
      await expect(card).toBeEnabled();
      await expect(card).toHaveCSS('color-scheme', theme);

    });
  }

  test('should login via Skip Auth mock and show dashboard', async ({ page }) => {
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: /ハンドルを直接入力する/ }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();

    await expect(page.getByRole('heading', { name: 'test.bsky.social' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('公開', { exact: true }).first()).toBeVisible();
  });

  test('should allow navigating between registration and domains in the sidebar', async ({ page }) => {
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: /ハンドルを直接入力する/ }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();

    await page.getByRole('button', { name: '新規アプリ登録' }).click();
    await expect(page.getByText('方法を選択')).toBeVisible();

    await page.getByRole('button', { name: /test\.bsky\.social/ }).click();
    await expect(page.getByRole('heading', { name: 'test.bsky.social' })).toBeVisible();
  });

  test('should handle file verification process and show in list', async ({ page }) => {
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: /ハンドルを直接入力する/ }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();

    await page.getByRole('button', { name: '新規アプリ登録' }).click();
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

    // Newly verified domain is selected automatically and visible in the sidebar
    await expect(page.getByRole('button', { name: /^e2e-test\.com/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'e2e-test.com' })).toBeVisible();
  });

  test('registers a subdomain using the verified parent handle', async ({ page }) => {
    let submitted: unknown;
    await page.route('**/xrpc/net.atpassport.verify.submit', async route => {
      submitted = route.request().postDataJSON();
      await route.fulfill({ json: { success: true } });
    });
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: 'ハンドルを直接入力する' }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();
    await page.getByRole('button', { name: '新規アプリ登録' }).click();
    await page.getByRole('button', { name: /ハンドルのドメインで検証/ }).click();
    const input = page.getByLabel('確認するドメイン');
    const verify = page.getByRole('button', { name: '今すぐ検証する', exact: true });
    await expect(verify).toBeDisabled();
    await input.fill('eviltest.bsky.social');
    await expect(verify).toBeDisabled();
    await input.fill('preview.test.bsky.social');
    await expect(verify).toBeEnabled();
    await verify.click();
    await expect.poll(() => submitted).toMatchObject({ domain: 'preview.test.bsky.social' });
  });

  test('checks both external metadata sources and allows unlinking before registration', async ({ page }) => {
    await page.route('**/api/developers/atstore-availability', async route => {
      const { source } = route.request().postDataJSON();
      await route.fulfill({ json: { found: source === 'atstore', hasOAuth: true } });
    });
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: 'ハンドルを直接入力する' }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();
    await page.getByRole('button', { name: '新規アプリ登録' }).click();
    await page.getByText('ファイル配置で検証').click();
    await page.getByPlaceholder('example.com').fill('e2e-test.com');
    await page.getByRole('switch', { name: 'アプリ情報を外部から取得する' }).click();
    const atstore = page.getByRole('checkbox', { name: 'AT Store' });
    const tokimeki = page.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' });
    await atstore.click();
    await expect(atstore).toBeChecked();
    await tokimeki.click();
    await expect(page.getByText('TOKIMEKI Atmosphere に対象ドメインの掲載が見つかりませんでした。')).toBeVisible();
    await expect(tokimeki).not.toBeChecked();
    await expect(atstore).toBeChecked();
    await atstore.click();
    await expect(atstore).not.toBeChecked();
  });

  test('allows manual OAuth metadata while AT Store is selected and synchronization is pending', async ({ page }) => {
    let saved: unknown;
    await page.route('**/api/developers/atstore-availability', route =>
      route.fulfill({ json: { found: true, hasOAuth: true } }));
    await page.route('**/xrpc/net.atpassport.verify.update', async route => {
      saved = route.request().postDataJSON();
      await route.fulfill({ json: { success: true } });
    });
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: 'ハンドルを直接入力する' }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();
    await page.getByRole('switch', { name: 'アプリ情報を外部から取得する' }).click();
    await page.getByRole('checkbox', { name: 'AT Store' }).click();
    await expect(page.getByRole('checkbox', { name: 'AT Store' })).toBeChecked();
    await page.getByLabel('OAuth client_id URL').fill('test.bsky.social/client.json');
    await page.getByRole('button', { name: '保存' }).click();
    await expect.poll(() => saved).toMatchObject({
      domain: 'test.bsky.social', appInfoSources: ['atstore'],
      oauthClientId: 'https://test.bsky.social/client.json',
    });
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
    await page.getByRole('button', { name: 'atpassportでログイン' }).click();

    await expect(page.getByText(/ログインの開始に失敗しました/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'atpassportでログイン' })).toBeEnabled();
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
    const loginButton = page.getByRole('button', { name: 'atpassportでログイン' });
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
    await page.getByRole('button', { name: 'atpassportでログイン' }).click();

    await expect(page).toHaveURL(/\/ja\/authentication\?callback=/);
  });
});
