import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { AtPassport, AtPassportError } from '@atpassport/client/core';
import { test, expect } from './coverage';

const RP_PORT = 4199;
const RP_ORIGIN = `http://127.0.0.1:${RP_PORT}`;
const PASSPORT_ORIGIN = 'http://localhost:3001';
const SDK_DIST_DIR = path.resolve(__dirname, '../../atpassport-client/dist');

let rpServer: http.Server;

async function registerHandleViaUi(
  page: import('@playwright/test').Page,
  handle: string,
  first = true,
) {
  await page.goto('/ja/handles', { waitUntil: 'networkidle' });
  if (first) {
    const handleInput = page.getByPlaceholder('example.bsky.social');
    await expect(handleInput).toBeVisible({ timeout: 10000 });
    await handleInput.fill(handle);
    await expect(handleInput).toHaveValue(handle);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'ハンドルを登録して始める' }).click();
  } else {
    await page.getByRole('button', { name: /ハンドルを追加/ }).click();
    const handleInput = page.getByPlaceholder('example.bsky.social').last();
    await expect(handleInput).toBeVisible({ timeout: 10000 });
    await handleInput.fill(handle);
    await expect(handleInput).toHaveValue(handle);
    await page.getByRole('button', { name: '追加する', exact: true }).click();
  }
  await expect(page.locator('.picker-item').getByText(`@${handle}`, { exact: true }).first()).toBeVisible({
    timeout: 20000,
  });
}

test.describe('Rich Directory & Boarding Gate E2E', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    const postPassport = new AtPassport({
      baseUrl: PASSPORT_ORIGIN,
      callbackUrl: `${RP_ORIGIN}/post-callback`,
    });

    rpServer = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url || '/', RP_ORIGIN);

      // Serve the real built @atpassport/client ESM modules for the browser RP page.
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

      if (req.method === 'GET' && reqUrl.pathname === '/callback') {
        const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>RP Callback</title></head>
<body>
  <pre id="status">waiting</pre>
  <button id="redeem-again" type="button">Redeem Again</button>
  <pre id="second-status"></pre>
  <script type="module">
    import { AtPassport, AtPassportError } from '/sdk/core.mjs';

    const statusEl = document.getElementById('status');
    const secondEl = document.getElementById('second-status');
    let lastTicket = '';

    const trackedFetch = async (input, init) => {
      if (typeof init?.body === 'string') {
        try {
          const parsed = JSON.parse(init.body);
          if (typeof parsed.ticket === 'string') lastTicket = parsed.ticket;
        } catch {
          // ignore
        }
      }
      return fetch(input, init);
    };

    document.getElementById('redeem-again').addEventListener('click', async () => {
      const res = await fetch('${PASSPORT_ORIGIN}/api/boarding/redeem', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket: lastTicket }),
      });
      const data = await res.json().catch(() => ({}));
      secondEl.textContent = JSON.stringify({ status: res.status, data });
    });

    const passport = new AtPassport({
      baseUrl: '${PASSPORT_ORIGIN}',
      callbackUrl: '${RP_ORIGIN}/callback',
    });

    try {
      const result = await passport.resolveCallback({ fetch: trackedFetch });
      statusEl.textContent = JSON.stringify({
        status: 200,
        data: {
          source: result.source,
          username: result.username,
          did: result.did,
        },
      });
    } catch (err) {
      statusEl.textContent = JSON.stringify({
        error: err instanceof AtPassportError ? err.code : String(err),
      });
    }
  </script>
</body>
</html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/post-callback') {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const rawBody = Buffer.concat(chunks).toString('utf8');
        const params = new URLSearchParams(rawBody);
        const ticket = params.get('atpticket') || '';
        const origin = req.headers.origin || '';
        const urlHasTicket = reqUrl.searchParams.has('atpticket') || (ticket !== '' && req.url?.includes(ticket) === true);

        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
          if (typeof value === 'string') {
            headers.set(key, value);
          } else if (Array.isArray(value)) {
            value.forEach((v) => headers.append(key, v));
          }
        }
        const webReq = new Request(`${RP_ORIGIN}${req.url || '/post-callback'}`, {
          method: 'POST',
          headers,
          body: rawBody,
        });

        let payload: Record<string, unknown>;
        try {
          const { result, setCookie } = await postPassport.handleCallbackRequest(webReq);
          payload = {
            origin,
            urlHasTicket,
            redeemStatus: 200,
            setCookie,
            redeemData: {
              source: result.source,
              username: result.username,
              did: result.did,
            },
          };
        } catch (err) {
          payload = {
            origin,
            urlHasTicket,
            error: err instanceof AtPassportError ? err.code : String(err),
          };
        }

        const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>RP POST Callback</title></head>
<body>
  <pre id="post-result">${JSON.stringify(payload)}</pre>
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

  test('renders directory search, category filter, legacy fallback, and 0-handle state', async ({ page }) => {
    await page.goto('/ja/directory');

    await expect(page.getByText('PM Boarding App')).toBeVisible();
    await expect(page.getByText('POST Boarding App')).toBeVisible();
    await expect(page.getByText('legacy-rp.example').first()).toBeVisible();

    // 0-handle users never see boarding buttons
    await expect(page.getByRole('button', { name: /で搭乗/ })).toHaveCount(0);

    // Legacy domain falls back to https://<domain>
    const legacyCard = page.locator('article', { hasText: 'legacy-rp.example' });
    await expect(legacyCard.getByRole('link', { name: 'アプリを開く' })).toHaveAttribute(
      'href',
      'https://legacy-rp.example',
    );

    // Search filters results
    await page.getByLabel('アプリ名・ドメイン・説明で検索...').fill('POST Boarding');
    await expect(page.getByText('POST Boarding App')).toBeVisible();
    await expect(page.getByText('PM Boarding App')).toHaveCount(0);
  });

  test('supports cross-origin postMessage boarding via real SDK resolveCallback(), double-redeem rejection, ready-before-ticket race, and popup block', async ({
    page,
    context,
  }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await registerHandleViaUi(page, 'atproto.com', false);

    await page.goto('/ja/directory');
    // Multi-handle users get a single top selector
    await expect(page.getByRole('combobox', { name: '搭乗に使うハンドル' })).toBeVisible();

    // Delay /api/boarding/create to force ready-before-ticket race condition
    await page.route('**/api/boarding/create', async (route) => {
      await new Promise((r) => setTimeout(r, 400));
      await route.continue();
    });

    const pmCard = page.locator('article', { hasText: 'PM Boarding App' });
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      pmCard.getByRole('button', { name: /で搭乗/ }).click(),
    ]);

    await popup.waitForLoadState('load');
    expect(popup.url()).toContain(`${RP_ORIGIN}/callback`);
    expect(popup.url()).toContain('from=dir');
    expect(popup.url()).toContain('atpboarding=1');

    const statusText = popup.locator('#status');
    await expect(statusText).not.toHaveText('waiting', { timeout: 10000 });
    const firstPayload = JSON.parse((await statusText.textContent()) || '{}');
    expect(firstPayload.status).toBe(200);
    expect(firstPayload.data.source).toBe('boarding');
    expect(firstPayload.data.username).toBe('bsky.app');
    expect(firstPayload.data.did).toBeTruthy();

    // Double-redeem must fail
    await popup.getByRole('button', { name: 'Redeem Again' }).click();
    await expect(popup.locator('#second-status')).not.toHaveText('', { timeout: 10000 });
    const secondPayload = JSON.parse((await popup.locator('#second-status').textContent()) || '{}');
    expect(secondPayload.status).toBe(400);
    expect(secondPayload.data.error).toBe('invalid_ticket');
    await popup.close();

    // Direct navigation without opener fails cleanly via real SDK with boarding_unavailable
    const directPage = await context.newPage();
    await directPage.goto(`${RP_ORIGIN}/callback?atpboarding=1`);
    await expect(directPage.locator('#status')).toContainText('boarding_unavailable');
    await directPage.close();

    // Popup blocked shows notification instead of crashing
    await page.evaluate(() => {
      window.open = () => null;
    });
    await pmCard.getByRole('button', { name: /で搭乗/ }).click();
    await expect(page.getByText(/ポップアップがブロックされました/)).toBeVisible({ timeout: 5000 });
  });

  test('supports cross-origin POST boarding via real SDK handleCallbackRequest() with single-origin CSP and no URL ticket exposure', async ({
    page,
    context,
  }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.goto('/ja/directory');

    let postResponseHeaders: Record<string, string> = {};
    const onResponse = (res: import('@playwright/test').Response) => {
      if (res.url().endsWith('/api/boarding/post')) {
        postResponseHeaders = res.headers();
      }
    };
    context.on('response', onResponse);

    const postCard = page.locator('article', { hasText: 'POST Boarding App' });
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      postCard.getByRole('button', { name: /で搭乗/ }).click(),
    ]);

    await popup.waitForURL(`${RP_ORIGIN}/post-callback`, { timeout: 10000 });
    context.off('response', onResponse);
    const resultText = await popup.locator('#post-result').textContent();
    const result = JSON.parse(resultText || '{}');

    expect(result.origin).toBe(PASSPORT_ORIGIN);
    expect(result.urlHasTicket).toBe(false);
    expect(result.redeemStatus).toBe(200);
    expect(result.setCookie).toBeNull();
    expect(result.redeemData.source).toBe('boarding');
    expect(result.redeemData.username).toBe('bsky.app');

    expect(postResponseHeaders['cache-control']).toContain('no-store');
    expect(postResponseHeaders['content-security-policy']).toContain(`form-action ${RP_ORIGIN}`);
    expect(postResponseHeaders['content-security-policy']).not.toContain('form-action https:');
    await popup.close();
  });

  test('supports Developer Portal settings modal with at-store lookup and update payload', async ({ page }) => {
    let lastUpdatePayload: Record<string, unknown> | null = null;

    await page.route('**/api/developers/atstore-lookup', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          found: true,
          data: {
            description: 'Loaded from at-store',
            category: 'tools',
            oauthClientId: 'https://test.bsky.social/client-metadata.json',
          },
        }),
      });
    });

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

    await page.getByRole('button', { name: /設定 · test\.bsky\.social/ }).click();
    await page.getByRole('menuitem', { name: 'FedCM ポリシーリンク' }).click();

    await page.getByRole('button', { name: 'at-store から自動読み込み' }).click();
    await expect(page.getByLabel('説明文')).toHaveValue('Loaded from at-store');
    await expect(page.getByLabel('OAuth client_id URL')).toHaveValue(
      'https://test.bsky.social/client-metadata.json',
    );

    await page.getByRole('button', { name: '保存' }).click();
    await expect.poll(() => lastUpdatePayload).not.toBeNull();
    const saved = lastUpdatePayload as unknown as Record<string, unknown>;
    expect(saved.domain).toBe('test.bsky.social');
    expect(saved.description).toBe('Loaded from at-store');
    expect(saved.oauthClientId).toBe('https://test.bsky.social/client-metadata.json');
  });
});
