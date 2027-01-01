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
    test(`uses the portal's ${theme} theme for verification cards when the OS differs`, async ({ page, context }) => {
      await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
      await context.addCookies([
        { name: 'mantine-color-scheme', value: theme, url: 'http://localhost:3111' },
      ]);
      await page.addInitScript(value => localStorage.setItem('theme', value), theme);
      await page.goto('/ja/developers/verify');
      await page.getByRole('button', { name: 'ハンドルを直接入力する' }).click();
      await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();
      await page.getByRole('button', { name: '新規アプリ登録' }).click();
      const card = page.getByRole('button', { name: /ハンドルで検証/ });
      await expect(card).toBeEnabled();
      await expect(card).toHaveCSS('color-scheme', theme);

    });
  }

  test('starts OAuth from a manually entered handle using the real browser client', async ({ page }) => {
    const issuer = 'https://bsky.social';
    const cors = { 'access-control-allow-origin': '*' };
    await page.route(`${issuer}/.well-known/oauth-protected-resource`, route => route.fulfill({
      headers: cors, json: { resource: issuer, authorization_servers: [issuer] },
    }));
    await page.route(`${issuer}/.well-known/oauth-authorization-server`, route => route.fulfill({
      headers: cors,
      json: {
        issuer, authorization_endpoint: `${issuer}/oauth/authorize`,
        token_endpoint: `${issuer}/oauth/token`, pushed_authorization_request_endpoint: `${issuer}/oauth/par`,
        client_id_metadata_document_supported: true, response_types_supported: ['code'],
      },
    }));
    let authorizationParams: URLSearchParams | undefined;
    await page.route(`${issuer}/oauth/par`, async route => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type,dpop' } });
        return;
      }
      authorizationParams = new URLSearchParams(route.request().postData() ?? '');
      await route.fulfill({ status: 201, headers: cors, json: { request_uri: 'urn:ietf:params:oauth:request_uri:e2e', expires_in: 90 } });
    });
    await page.route(`${issuer}/oauth/authorize?**`, route => route.fulfill({ body: 'OAuth authorization page' }));
    await page.goto('/ja');
    const navigation = page.waitForResponse(response => response.url().endsWith('/ja/developers/verify') && response.request().isNavigationRequest());
    await page.getByRole('link', { name: '開発者ポータル', exact: true }).click();
    const documentResponse = await navigation;
    const connectSrc = documentResponse.headers()['content-security-policy'].split(';').find(directive => directive.trim().startsWith('connect-src '));
    expect(connectSrc?.trim().split(/\s+/)).toContain('https:');
    await expect(page).toHaveURL(/\/ja\/developers\/verify$/);
    await page.getByRole('button', { name: 'ハンドルを直接入力する' }).click();
    await page.getByRole('textbox', { name: 'ログインするハンドル' }).fill('test.bsky.social');
    await page.getByRole('button', { name: 'ログイン', exact: true }).click();
    await expect(page).toHaveURL(/^https:\/\/bsky\.social\/oauth\/authorize\?/);
    expect(authorizationParams?.get('login_hint')).toBe('test.bsky.social');
    expect(authorizationParams?.get('client_id')).toBe('http://localhost:3111/oauth-client-metadata.json');
    expect(authorizationParams?.get('redirect_uri')).toBe('http://localhost:3111/ja/developers/verify/callback');
    expect(authorizationParams?.get('code_challenge_method')).toBe('S256');
    expect(new URL(page.url()).searchParams.get('request_uri')).toBe('urn:ietf:params:oauth:request_uri:e2e');
  });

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
    await expect(page.getByRole('button', { name: /ハンドルで検証/ })).toBeVisible();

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

    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await page.getByLabel('アプリ名').fill('E2E App');
    await page.getByLabel('説明文').fill('E2E description');
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(page.getByText('登録内容の確認')).toBeVisible();
    await expect(page.getByText('E2E App', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'アプリを登録', exact: true }).click();
    await expect(page.getByText('e2e-test.com のアプリを登録しました。')).toBeVisible({ timeout: 10000 });

    // Newly verified domain is selected automatically and visible in the sidebar
    await expect(page.getByRole('button', { name: /^e2e-test\.com/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'e2e-test.com' })).toBeVisible();
  });

  test('registers an app using DNS TXT verification', async ({ page }) => {
    let submitted: unknown;
    await page.route('**/xrpc/net.atpassport.verify.submit', async route => {
      submitted = route.request().postDataJSON();
      await route.fulfill({ json: { success: true } });
    });
    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: 'ハンドルを直接入力する' }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();
    await page.getByRole('button', { name: '新規アプリ登録' }).click();
    await page.getByRole('button', { name: /DNS TXT/ }).click();
    await page.getByRole('textbox', { name: 'ホスト' }).fill('dns-app.example');
    await expect(page.getByLabel('レコード名', { exact: true })).toHaveValue('_atpassport.dns-app.example');
    await expect(page.getByLabel('値', { exact: true })).toHaveValue('"did=did:plc:mock"');
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await page.getByRole('switch', { name: '対応アプリに表示する' }).click();
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await expect(page.getByRole('switch', { name: '直接ログインを有効にする' })).not.toBeVisible();
    await expect(page.getByText('登録内容の確認')).toBeVisible();
    await page.getByRole('button', { name: 'アプリを登録', exact: true }).click();
    await expect.poll(() => submitted).toMatchObject({ domain: 'dns-app.example', method: 'dns', isPublic: false });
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
    await page.getByRole('button', { name: /ハンドルで検証/ }).click();
    const input = page.getByRole('textbox', { name: 'ホスト' });
    const verify = page.getByRole('button', { name: '次へ', exact: true });
    await expect(verify).toBeDisabled();
    await input.fill('eviltest.bsky.social');
    await expect(verify).toBeDisabled();
    await input.fill('preview.test.bsky.social');
    await expect(verify).toBeEnabled();
    await verify.click();
    await verify.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => window.innerWidth),
    );
    const switchInput = page.getByRole('switch', { name: '直接ログインを有効にする' });
    await expect(switchInput).not.toBeChecked();
    await switchInput.click();
    const submit = page.getByRole('button', { name: '次へ', exact: true });
    await submit.click();
    await expect(page.getByText(/URL.*入力/).last()).toBeVisible();
    const loginUrl = page.getByLabel('atpassport callback URL');
    await loginUrl.fill('https://unrelated.example/callback');
    await submit.click();
    await expect(page.getByText(/確認対象ホスト/)).toBeVisible();
    await loginUrl.fill('https://preview.test.bsky.social/callback');
    await submit.click();
    await expect(page.getByText('登録内容の確認')).toBeVisible();
    await page.getByRole('button', { name: 'アプリを登録', exact: true }).click();
    await expect.poll(() => submitted).toMatchObject({
      domain: 'preview.test.bsky.social', boardingUrl: 'https://preview.test.bsky.social/callback',
    });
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
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await page.getByRole('switch', { name: 'アプリ情報を外部から取得する' }).click();
    const atstore = page.getByRole('checkbox', { name: 'at-store' });
    const tokimeki = page.getByRole('checkbox', { name: 'TOKIMEKIアプリ' });
    await atstore.click();
    await expect(atstore).toBeChecked();
    await tokimeki.click();
    await expect(page.getByText('TOKIMEKIアプリ に対象ドメインの掲載が見つかりませんでした。')).toBeVisible();
    await expect(tokimeki).not.toBeChecked();
    await expect(atstore).toBeChecked();
    await atstore.click();
    await expect(atstore).not.toBeChecked();
  });

  test('allows manual OAuth metadata while at-store is selected and synchronization is pending', async ({ page }) => {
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
    await page.getByRole('checkbox', { name: 'at-store' }).click();
    await expect(page.getByRole('checkbox', { name: 'at-store' })).toBeChecked();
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
