import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { AtPassport, AtPassportError } from '@atpassport/client/core';
import { test, expect } from './coverage';

const RP_PORT = 4199;
const RP_ORIGIN = `http://127.0.0.1:${RP_PORT}`;
const PASSPORT_ORIGIN = 'http://localhost:3111';
const SDK_DIST_DIR = path.resolve(__dirname, '../../atpassport-client/dist');

let rpServer: http.Server;

async function registerHandleViaUi(
  page: import('@playwright/test').Page,
  handle: string,
  first = true,
) {
  await page.goto('/ja/handles');
  if (first) {
    const handleInput = page.getByPlaceholder('example.bsky.social');
    await expect(handleInput).toBeVisible({ timeout: 10000 });
    await expect(async () => {
      await handleInput.fill(handle);
      await expect(handleInput).toHaveValue(handle, { timeout: 500 });
    }).toPass({ timeout: 10000 });
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'ハンドルを登録して始める' }).click();
  } else {
    await page.getByRole('button', { name: /ハンドルを追加/ }).click();
    const handleInput = page.getByPlaceholder('example.bsky.social').last();
    await expect(handleInput).toBeVisible({ timeout: 10000 });
    await expect(async () => {
      await handleInput.fill(handle);
      await expect(handleInput).toHaveValue(handle, { timeout: 500 });
    }).toPass({ timeout: 10000 });
    await page.getByRole('button', { name: '追加する', exact: true }).click();
  }
  await expect(page.locator('.picker-item').getByText(`@${handle}`, { exact: true }).first()).toBeVisible({
    timeout: 20000,
  });
}

test.describe('Rich Directory & Direct Sign-In Initiation E2E', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    const ssrPassport = new AtPassport({
      baseUrl: PASSPORT_ORIGIN,
      callbackUrl: `${RP_ORIGIN}/callback`,
      requiredParams: ['returnTo'],
      cookie: { name: 'atpstate', secure: false },
    });

    rpServer = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url || '/', RP_ORIGIN);

      // Serve the real built @atpassport/client ESM modules for the browser SPA page.
      if (req.method === 'GET' && reqUrl.pathname.startsWith('/sdk/')) {
        const filename = reqUrl.pathname.slice('/sdk/'.length);
        if (!/^[a-zA-Z0-9._-]+\.mjs$/.test(filename)) {
          res.writeHead(400);
          res.end('Invalid SDK asset');
          return;
        }
        const filePath = path.join(SDK_DIST_DIR, filename);
        if (!fs.existsSync(filePath)) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(fs.readFileSync(filePath));
        return;
      }

      // Unchanged SSR login initiation endpoint
      if (req.method === 'GET' && reqUrl.pathname === '/auth/atpassport') {
        const redirectRes = ssrPassport.createLoginRedirect({ returnTo: '/home' });
        res.writeHead(302, {
          Location: redirectRes.headers.get('Location')!,
          'Set-Cookie': redirectRes.headers.get('Set-Cookie')!,
          'Cache-Control': 'no-store',
        });
        res.end();
        return;
      }

      // SSR GET callback handler using createStartRedirectIfRequested() + handleCallbackRequest()
      if (req.method === 'GET' && reqUrl.pathname === '/callback') {
        const headers = new Headers();
        if (req.headers.cookie) headers.set('cookie', req.headers.cookie);
        const webReq = new Request(`${RP_ORIGIN}${req.url}`, { method: 'GET', headers });

        const startRedirect = ssrPassport.createStartRedirectIfRequested(webReq, { returnTo: '/home' });
        if (startRedirect) {
          res.writeHead(302, {
            Location: startRedirect.headers.get('Location')!,
            'Set-Cookie': startRedirect.headers.get('Set-Cookie')!,
            'Cache-Control': 'no-store',
          });
          res.end();
          return;
        }

        let payload: Record<string, unknown>;
        let setCookie: string | null = null;
        try {
          const handled = ssrPassport.handleCallbackRequest(webReq);
          setCookie = handled.setCookie;
          payload = {
            username: handled.result.username,
            did: handled.result.did,
            returnTo: handled.result.customParams.returnTo,
            atpstateVerified: true,
          };
        } catch (err) {
          payload = {
            error: err instanceof AtPassportError ? err.code : String(err),
          };
        }

        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          ...(setCookie ? { 'Set-Cookie': setCookie } : {}),
        });
        res.end(`<!doctype html><html><body><pre id="ssr-result">${JSON.stringify(payload)}</pre></body></html>`);
        return;
      }

      // SPA callback page using passport.startIfRequested() + parseCallback()
      if (req.method === 'GET' && reqUrl.pathname === '/spa-callback') {
        const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>SPA Callback</title></head>
<body>
  <pre id="spa-result">waiting</pre>
  <script type="module">
    import { AtPassport, readAtpstateCookie, clearAtpstateCookie } from '/sdk/core.mjs';
    const passport = new AtPassport({
      baseUrl: '${PASSPORT_ORIGIN}',
      callbackUrl: '${RP_ORIGIN}/spa-callback',
      cookie: { name: 'atpstate', secure: false },
    });
    if (!passport.startIfRequested({ customParams: { flow: 'spa' } })) {
      const expected = readAtpstateCookie(document.cookie, { name: 'atpstate', secure: false });
      document.cookie = clearAtpstateCookie({ name: 'atpstate', secure: false, httpOnly: false });
      const parsed = passport.parseCallback(window.location.href, expected);
      document.getElementById('spa-result').textContent = JSON.stringify({
        username: parsed.username,
        did: parsed.did,
        flow: parsed.customParams.flow,
      });
    }
  </script>
</body>
</html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise<void>((resolve) => rpServer.listen(RP_PORT, '127.0.0.1', resolve));
  });

  test.afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      rpServer.close((err) => (err ? reject(err) : resolve())),
    );
  });

  test('renders directory search, legacy fallback, and atpassport login links', async ({ page }) => {
    await page.goto('/ja/directory');

    await expect(page.getByText('SSR Boarding App')).toBeVisible();
    await expect(page.getByText('SPA Boarding App')).toBeVisible();
    await expect(page.getByText('legacy-rp.example').first()).toBeVisible();

    const ssrCard = page.locator('article', { hasText: 'SSR Boarding App' });
    await expect(ssrCard.getByRole('link', { name: 'atpassportでログイン' })).toHaveAttribute(
      'href',
      '/ja/authentication?boarding=ssr-rp.example',
    );
    await expect(ssrCard.getByRole('link', { name: 'アプリを開く' })).toHaveCount(0);

    const legacyCard = page.locator('article', { hasText: 'legacy-rp.example' });
    await expect(legacyCard.getByRole('link', { name: 'atpassportでログイン' })).toHaveCount(0);
    await expect(legacyCard.getByRole('link', { name: 'アプリを開く' })).toHaveAttribute(
      'href',
      'https://legacy-rp.example',
    );

    await page.getByLabel('アプリ名・ドメイン・説明で検索...').fill('SPA Boarding');
    await expect(page.getByText('SPA Boarding App')).toBeVisible();
    await expect(page.getByText('SSR Boarding App')).toHaveCount(0);
  });

  test('expands and collapses long app descriptions within their card', async ({ page }) => {
    await page.goto('/ja/directory');
    const card = page.locator('article', { hasText: 'SSR Boarding App' });
    const toggle = card.getByRole('button', { name: '続きを読む' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const content = card.getByRole('region');
    const collapsedHeight = await content.evaluate(element => element.clientHeight);
    const collapsedWidth = await card.evaluate(element => element.getBoundingClientRect().width);
    const gridWidth = await card.evaluate(element => element.parentElement!.getBoundingClientRect().width);
    await toggle.click();
    await expect(card.getByRole('button', { name: '折りたたむ' })).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => card.evaluate(element => element.getBoundingClientRect().width)).toBeCloseTo(gridWidth, 0);
    await expect.poll(() => content.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
    if (gridWidth > collapsedWidth) {
      await expect.poll(() => content.evaluate(element => element.clientHeight)).toBeLessThanOrEqual(collapsedHeight);
    }
    await card.getByRole('button', { name: '折りたたむ' }).click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => card.evaluate(element => element.getBoundingClientRect().width)).toBeCloseTo(collapsedWidth, 0);
    await expect.poll(() => content.evaluate(element => element.clientHeight)).toBe(collapsedHeight);
    await expect(page.locator('article', { hasText: 'Express Boarding App' }).getByRole('button', { name: '続きを読む' })).toHaveCount(0);
  });

  test('shows the catalog tagline first and reveals the cover and detailed description in a full-width card', async ({ page }) => {
    const cover = 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:e2eowner/cover@jpeg';
    await page.route(cover, route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="navy"/></svg>' }));
    await page.goto('/ja/directory');
    const card = page.locator('article', { hasText: 'Rich Catalog App' });
    const cardImage = card.locator(`img[src="${cover}"]`);
    await expect(card.getByText('A short introduction.')).toBeVisible();
    await expect(card.getByText(/The detailed description of the catalog app/)).toHaveCount(0);
    await expect(cardImage).toHaveCount(0);
    await card.getByRole('button', { name: '続きを読む' }).click();
    await expect(cardImage).toBeVisible();
    await expect.poll(() => cardImage.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(card.getByText(/The detailed description of the catalog app/)).toBeVisible();
    await expect.poll(() => card.evaluate(element => Math.abs(element.getBoundingClientRect().width - element.parentElement!.getBoundingClientRect().width))).toBeLessThan(1);
    await card.getByRole('button', { name: '折りたたむ' }).click();
    await expect(card.getByText('A short introduction.')).toBeVisible();
    await expect(cardImage).toHaveCount(0);
  });

  test('supports same-tab SSR direct sign-in with unchanged GET callback and requiredParams', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.goto('/ja/directory');

    const ssrCard = page.locator('article', { hasText: 'SSR Boarding App' });
    await ssrCard.getByRole('link', { name: 'atpassportでログイン' }).click();
    await expect(page).toHaveURL(/\/ja\/authentication\?boarding=ssr-rp\.example$/);

    await page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ }).first().click();
    await expect(page.locator('#ssr-result')).toBeVisible({ timeout: 15000 });
    expect(new URL(page.url()).searchParams.has('login_hint')).toBe(false);

    const payload = JSON.parse((await page.locator('#ssr-result').textContent()) || '{}');
    expect(payload.username).toBe('bsky.app');
    expect(payload.returnTo).toBe('/home');
    expect(payload.atpstateVerified).toBe(true);

    await page.goBack();
    await expect(page).toHaveURL(/\/ja\/directory$/);
  });

  test('supports same-tab SPA direct sign-in via startIfRequested() and parseCallback()', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.goto('/ja/directory');

    const spaCard = page.locator('article', { hasText: 'SPA Boarding App' });
    await spaCard.getByRole('link', { name: 'atpassportでログイン' }).click();
    await expect(page).toHaveURL(/\/ja\/authentication\?boarding=spa-rp\.example$/);

    await page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ }).first().click();
    await expect(page.locator('#spa-result')).toContainText('bsky.app', { timeout: 15000 });
    expect(new URL(page.url()).searchParams.has('login_hint')).toBe(false);

    const payload = JSON.parse((await page.locator('#spa-result').textContent()) || '{}');
    expect(payload.username).toBe('bsky.app');
    expect(payload.flow).toBe('spa');

    await page.goBack();
    await expect(page).toHaveURL(/\/ja\/directory$/);
  });

  test('uses the issuer and handle hint and falls back for unknown accounts', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    const response = await page.request.post('/api/boarding/start', {
      headers: { Origin: PASSPORT_ORIGIN },
      data: { domain: 'ssr-rp.example', did: 'did:plc:z72i7hdynmk6r22z27h6tvur' },
    });
    expect(response.ok()).toBe(true);
    const start = new URL((await response.json()).redirectUrl);
    expect(start.searchParams.get('iss')).toBe(PASSPORT_ORIGIN);
    expect(start.searchParams.get('login_hint')).toBe('bsky.app');
    expect(start.searchParams.has('atpstart')).toBe(false);
    await page.goto('/ja/authentication?' + new URLSearchParams({
      callback: RP_ORIGIN + '/callback', atpstate: 'e2e-state', login_hint: 'unknown.example',
    }));
    await expect(page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ })).toBeVisible();
  });

  test('Express Pass automatically starts direct login for the selected handle', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.getByRole('button', { name: 'ハンドルを追加', exact: true }).click();
    await page.getByPlaceholder('example.bsky.social').fill('jay.bsky.social');
    await page.getByRole('button', { name: '追加する', exact: true }).click();
    await expect(page.locator('.picker-item').getByText('@jay.bsky.social', { exact: true })).toBeVisible();
    const express = page.getByRole('switch', { name: 'エクスプレスパス' });
    await page.getByText('エクスプレスパス', { exact: true }).click();
    const target = page.getByLabel('対象ハンドル');
    await expect(target).toBeVisible();
    await target.click();
    await page.getByRole('option', { name: '@jay.bsky.social' }).click();
    await page.reload();
    await expect(express).toBeChecked();
    await expect(target).toHaveValue('@jay.bsky.social');
    await page.route('https://express-rp.example/callback?**', route => route.fulfill({ body: 'Direct login started' }));
    await page.goto('/ja/authentication?boarding=express-rp.example');
    await page.waitForURL('https://express-rp.example/callback?**', { timeout: 15000 });
    expect(new URL(page.url()).searchParams.get('login_hint')).toBe('jay.bsky.social');
  });

  test('cancelling Express Pass only cancels the current sign-in attempt', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.getByText('エクスプレスパス', { exact: true }).click();
    await expect(page.getByRole('switch', { name: 'エクスプレスパス' })).toBeChecked();
    await page.route('https://express-rp.example/callback?**', route => route.fulfill({ body: 'Direct login started' }));
    await page.goto('/ja/directory');
    const login = page.locator('article', { hasText: 'Express Boarding App' })
      .getByRole('link', { name: 'atpassportでログイン' });
    await login.click();
    const cancel = page.getByRole('button', { name: 'エクスプレスパスをキャンセル' });
    await cancel.click();
    await expect(page.getByTestId('auth-account-select')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/ja\/directory$/);
    await login.click();
    await expect(cancel).toBeVisible();
    await page.waitForURL('https://express-rp.example/callback?**', { timeout: 15000 });
    expect(new URL(page.url()).searchParams.get('login_hint')).toBe('bsky.app');
    await page.goBack();
    await expect(page).toHaveURL(/\/ja\/directory$/);
    await login.click();
    await expect(cancel).toBeVisible();
    await page.waitForURL('https://express-rp.example/callback?**', { timeout: 15000 });
  });

  test('supports Developer Portal settings with sign-in initiation URL only', async ({ page }) => {
    let lastUpdatePayload: Record<string, unknown> | null = null;

    await page.route('**/xrpc/net.atpassport.verify.update', async (route) => {
      lastUpdatePayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
    });

    await page.goto('/ja/developers/verify');
    await page.getByRole('button', { name: /ハンドルを直接入力する/ }).click();
    await page.getByRole('button', { name: 'Skip Login (E2E Mock)' }).click();

    await expect(page.getByRole('heading', { name: 'test.bsky.social' })).toBeVisible();
    await page.getByRole('switch', { name: '直接ログインを有効にする' }).click();
    await page.getByLabel('atpassport callback URL').fill('https://test.bsky.social/callback');

    await page.getByRole('button', { name: '保存' }).click();
    await expect.poll(() => lastUpdatePayload).not.toBeNull();
    const saved = lastUpdatePayload as unknown as Record<string, unknown>;
    expect(saved.domain).toBe('test.bsky.social');
    expect(saved.boardingUrl).toBe('https://test.bsky.social/callback');
    expect(saved.boardingMode).toBeUndefined();
  });
});
