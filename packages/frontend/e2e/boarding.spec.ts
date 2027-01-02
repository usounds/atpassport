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
  // Let the Next.js dev page hydrate before typing. Filling before React
  // attaches changes only the DOM value; the later controlled re-render resets
  // the input and leaves the submit button disabled.
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  if (first) {
    const handleInput = page.getByPlaceholder('example.bsky.social');
    await expect(handleInput).toBeVisible({ timeout: 10000 });
    await expect(async () => {
      await handleInput.fill(handle);
      await expect(handleInput).toHaveValue(handle, { timeout: 500 });
    }).toPass({ timeout: 10000 });
    // The checkbox only toggles once React is interactive; retry until
    // hydration has attached its handler.
    const consent = page.getByRole('checkbox');
    await expect(async () => {
      await consent.check();
    }).toPass({ timeout: 10000 });
    const submitButton = page.getByRole('button', { name: 'ハンドルを登録して始める' });
    // Verify the controlled handle state reached the form and re-enter it if
    // hydration finished after the initial fill.
    await expect(async () => {
      if (!(await submitButton.isEnabled())) {
        await handleInput.fill('');
        await handleInput.fill(handle);
      }
      await expect(handleInput).toHaveValue(handle, { timeout: 500 });
      await expect(submitButton).toBeEnabled({ timeout: 500 });
    }).toPass({ timeout: 10000 });
    await submitButton.click();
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
  await expect(page.locator('[data-association-row]').getByText(`@${handle}`, { exact: true }).first()).toBeVisible({
    timeout: 20000,
  });
}

test.describe('Rich Directory & Direct Sign-In Initiation E2E', () => {
  // WebKit (webkit / Mobile Safari) can exceed 30s or rarely stall for 90s under full-suite load; retry the serial group once locally (CI keeps 2).
  test.describe.configure({ mode: 'serial', timeout: 90_000, retries: process.env.CI ? 2 : 1 });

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

  test('renders directory search, legacy fallback, and atpassport login links', async ({ page, isMobile }) => {
    await page.goto('/ja/directory');

    await expect(page.getByText('SSR Boarding App')).toBeVisible();
    await expect(page.getByText('SPA Boarding App')).toBeVisible();
    await expect(page.getByText('legacy-rp.example').first()).toBeVisible();
    const boxes = await page.locator('article').evaluateAll(cards => cards.map(card => ({ x: card.getBoundingClientRect().x, y: card.getBoundingClientRect().y })));
    expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    if (!isMobile) {
      expect(boxes[1].x).toBeGreaterThan(boxes[0].x);
      expect(Math.abs(boxes[1].y - boxes[0].y)).toBeLessThan(1);
    }
    const sources = page.getByRole('region', { name: 'アプリの情報提供元' });
    const tokimeki = sources.getByRole('link', { name: /TOKIMEKIアプリ/ });
    const atstore = sources.getByRole('link', { name: /at-store/ });
    await expect(tokimeki).toHaveAttribute('href', 'https://tokimeki.blue/atmosphere');
    await expect(atstore).toHaveAttribute('href', 'https://atstore.fyi/');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const [tokimekiBox, atstoreBox] = await Promise.all([tokimeki.boundingBox(), atstore.boundingBox()]);
    expect(atstoreBox!.x).toBeGreaterThan(tokimekiBox!.x);
    expect(Math.abs(atstoreBox!.y - tokimekiBox!.y)).toBeLessThan(1);

    const ssrCard = page.locator('article', { hasText: 'SSR Boarding App' });
    await expect(ssrCard.getByRole('link', { name: 'atpassportでログイン' })).toHaveAttribute(
      'href',
      '/ja/authentication?boarding=ssr-rp.example',
    );
    await expect(ssrCard.getByRole('link', { name: 'アプリを開く' })).toHaveCount(0);

    const legacyCard = page.locator('article', { hasText: 'legacy-rp.example' });
    await expect(legacyCard.getByRole('link', { name: 'atpassportでログイン' })).toHaveCount(0);
    await expect(legacyCard.getByRole('link', { name: 'アプリを開く' })).toHaveCount(0);
    await expect(legacyCard.getByRole('link', { name: 'legacy-rp.example' })).toHaveAttribute(
      'href',
      'https://legacy-rp.example',
    );

    await page.getByLabel('アプリ名・ドメイン・説明で検索...').fill('SPA Boarding');
    await expect(page.getByText('SPA Boarding App')).toBeVisible();
    await expect(page.getByText('SSR Boarding App')).toHaveCount(0);
  });

  test('aligns the directory heading with the developer portal heading', async ({ page }) => {
    await page.goto('/ja/developers/verify');
    const portalHeading = page.getByRole('heading', { name: '開発者ポータル', exact: true });
    await expect(portalHeading).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const portalBox = await portalHeading.evaluate(element => {
      const { x, y } = element.getBoundingClientRect();
      return { x, y };
    });
    await page.goto('/ja/directory');
    const directoryHeading = page.getByRole('heading', { name: '対応アプリ', exact: true });
    await expect(directoryHeading).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const directoryBox = await directoryHeading.evaluate(element => {
      const { x, y } = element.getBoundingClientRect();
      return { x, y };
    });
    expect(Math.abs(directoryBox.x - portalBox.x)).toBeLessThan(1);
    expect(Math.abs(directoryBox.y - portalBox.y)).toBeLessThan(1);
  });

  test('expands and collapses long app descriptions within their card', async ({ page }) => {
    await page.goto('/ja/directory');
    const card = page.locator('article', { hasText: 'SSR Boarding App' });
    const toggle = card.getByRole('link', { name: '続きを読む' });
    const loginLinks = card.getByRole('link', { name: 'atpassportでログイン' });
    await expect(loginLinks).toHaveCount(1);
    await expect(loginLinks).toHaveAttribute('data-size', 'sm');
    await expect(toggle).toHaveAttribute('href', '/ja/directory/ssr-rp.example');
    const content = card.locator('[id^="app-description-"]');
    const collapsedHeight = await content.evaluate(element => element.clientHeight);
    const collapsedWidth = await card.evaluate(element => element.getBoundingClientRect().width);
    const gridWidth = await card.evaluate(element => element.parentElement!.getBoundingClientRect().width);
    await toggle.scrollIntoViewIfNeeded();
    const listScroll = await page.evaluate(() => window.scrollY);
    await toggle.click();
    await expect(page).toHaveURL(/\/ja\/directory\/ssr-rp\.example$/);
    await expect(page.getByRole('heading', { level: 1, name: 'SSR Boarding App' })).toBeVisible();
    await expect(page.locator('article')).toHaveCount(1);
    await expect(loginLinks).toHaveCount(1);
    await expect(loginLinks).toHaveText('atpassportでログイン');
    await expect(loginLinks).toHaveAttribute('data-size', 'default');
    await expect(loginLinks).toHaveAttribute('href', '/ja/authentication?boarding=ssr-rp.example');
    expect(await loginLinks.evaluate(link => link.closest('article')!.getBoundingClientRect().right - link.getBoundingClientRect().right)).toBeLessThan(32);
    await expect.poll(() => card.evaluate(element => element.getBoundingClientRect().width)).toBeCloseTo(gridWidth, 0);
    await expect.poll(() => content.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
    await page.goBack();
    await expect(toggle).toHaveAttribute('href', '/ja/directory/ssr-rp.example');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(listScroll, 0);
    await expect(loginLinks).toHaveCount(1);
    await expect(loginLinks.first()).toHaveText('ログイン');
    await expect.poll(() => card.evaluate(element => element.getBoundingClientRect().width)).toBeCloseTo(collapsedWidth, 0);
    await expect.poll(() => content.evaluate(element => element.clientHeight)).toBe(collapsedHeight);
    await expect(page.locator('article', { hasText: 'Express Boarding App' }).getByRole('link', { name: '続きを読む' })).toHaveCount(0);
  });

  test('shows the catalog tagline first and reveals the cover and detailed description in a full-width card', async ({ page, isMobile }) => {
    const cover = 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:e2eowner/cover@jpeg';
    await page.route('**/_next/image?**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="navy"/></svg>' }));
    await page.goto('/ja/directory');
    await expect(async () => {
      await page.getByRole('textbox', { name: 'アプリ名・ドメイン・説明で検索...' }).fill('Rich Catalog App');
      await expect(page.locator('article')).toHaveCount(1, { timeout: 500 });
    }).toPass({ timeout: 10000 });
    const card = page.locator('article', { hasText: 'Rich Catalog App' });
    await expect(card.getByRole('button', { name: 'Tools / Scheduling', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(card.getByRole('button', { name: 'productivity', exact: true })).toHaveAttribute('aria-pressed', 'false');
    const openLinks = card.getByRole('link', { name: 'アプリを開く' });
    await expect(openLinks).toHaveCount(0);
    const cardImage = card.locator(`img[src*="${encodeURIComponent(cover)}"]`);
    const heading = card.getByRole('heading');
    await expect(heading.getByRole('button', { name: 'アプリの情報の取得元: at-store' })).toBeVisible();
    await expect.poll(() => heading.evaluate(element => {
      const name = element.querySelector('a > span')!;
      const arrow = element.querySelector('a > svg')!;
      const badge = element.querySelector('button')!;
      const centers = [name, arrow, badge].map(node => {
        const rect = node.getBoundingClientRect();
        return rect.top + rect.height / 2;
      });
      return Math.max(...centers) - Math.min(...centers);
    })).toBeLessThan(1);
    await expect(card.getByText('A short introduction.')).toBeVisible();
    await expect(card.getByText(/The detailed description of the catalog app/)).toHaveCount(0);
    await expect(cardImage).toHaveCount(0);
    await expect(card.getByRole('region', { name: 'スクリーンショット' })).toHaveCount(0);
    await card.getByRole('link', { name: '続きを読む' }).click();
    await expect(page).toHaveURL(/\/ja\/directory\/rich-catalog\.example$/);
    await expect(cardImage).toBeVisible();
    await expect.poll(() => cardImage.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(cardImage).toHaveAttribute('src', /^\/_next\/image\?/);
    await expect.poll(() => cardImage.evaluate(image => {
      const width = image.getBoundingClientRect().width;
      const region = image.closest('[role=region]')!;
      return Math.abs(width - Math.min(800, region.getBoundingClientRect().width));
    })).toBeLessThan(1);
    await expect(card.getByText(/The detailed description of the catalog app/)).toBeVisible();
    const summary = card.getByText('A short introduction.');
    const categoryLabel = card.getByText('カテゴリ', { exact: true });
    const categoryBadge = card.getByText('Tools / Scheduling', { exact: true });
    const tagLabel = card.getByText('タグ', { exact: true });
    const tagBadge = card.getByText('productivity', { exact: true });
    for (const item of [summary, categoryLabel, categoryBadge, tagLabel, tagBadge]) {
      await expect(item).toBeVisible();
    }
    await expect(card.getByRole('button', { name: 'Tools / Scheduling', exact: true })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'productivity', exact: true })).toHaveCount(0);
    const summaryBox = await summary.boundingBox();
    const categoryLabelBox = await categoryLabel.boundingBox();
    const categoryBadgeBox = await categoryBadge.boundingBox();
    const tagLabelBox = await tagLabel.boundingBox();
    expect(categoryLabelBox!.y).toBeGreaterThan(summaryBox!.y);
    expect(categoryBadgeBox!.x).toBeGreaterThan(categoryLabelBox!.x);
    expect(tagLabelBox!.y).toBeGreaterThan(categoryLabelBox!.y);
    await expect.poll(() => card.evaluate(element => Math.abs(element.getBoundingClientRect().width - element.parentElement!.getBoundingClientRect().width))).toBeLessThan(1);
    const gallery = card.getByRole('region', { name: 'スクリーンショット' });
    await expect(gallery).toBeVisible();
    await expect(openLinks).toHaveCount(1);
    await expect(openLinks.last()).toHaveAttribute('href', 'https://rich-catalog.example');
    await expect(openLinks.last()).toHaveAttribute('data-variant', 'outline');
    await expect(openLinks.last()).toHaveAttribute('data-size', 'default');
    const openBox = await openLinks.last().boundingBox();
    const headingBox = await heading.boundingBox();
    const cardBox = await card.boundingBox();
    if (isMobile) {
      const domainBox = await card.getByText('rich-catalog.example', { exact: true }).boundingBox();
      expect(openBox!.y).toBeGreaterThanOrEqual(domainBox!.y + domainBox!.height);
      expect(Math.abs(openBox!.x - cardBox!.x)).toBeLessThan(1);
      expect(Math.abs(openBox!.width - cardBox!.width)).toBeLessThan(1);
    } else {
      expect(Math.abs(openBox!.y + openBox!.height / 2 - headingBox!.y - headingBox!.height / 2)).toBeLessThan(1);
      expect(cardBox!.x + cardBox!.width - openBox!.x - openBox!.width).toBeLessThan(32);
    }
    await expect(gallery.getByRole('button', { name: /スクリーンショット \d+ を開く/ })).toHaveCount(4);
    const tabsBefore = page.context().pages().length;
    await gallery.getByRole('button', { name: 'スクリーンショット 1 を開く' }).click();
    const preview = page.getByRole('dialog', { name: 'スクリーンショット 1' });
    await expect(preview.getByRole('img', { name: 'スクリーンショット 1' })).toBeVisible();
    expect(page.context().pages()).toHaveLength(tabsBefore);
    await preview.getByRole('button', { name: '閉じる' }).click();
    await expect(preview).not.toBeVisible();
    await gallery.getByRole('button', { name: 'スクリーンショット 1 を開く' }).click();
    await expect(preview).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview).not.toBeVisible();
    const track = gallery.getByRole('group', { name: 'スクリーンショット' });
    await gallery.getByRole('button', { name: '次のスクリーンショット' }).click();
    await expect.poll(() => track.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    await gallery.getByRole('button', { name: '前のスクリーンショット' }).click();
    await expect.poll(() => track.evaluate(element => element.scrollLeft)).toBeLessThanOrEqual(1);
    await page.goBack();
    await expect(page).toHaveURL(/\/ja\/directory(?:\?|$)/);
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('Rich Catalog App');
    const searchInput = page.getByRole('textbox', { name: 'アプリ名・ドメイン・説明で検索...' });
    await expect(searchInput).toBeVisible();
    await expect(searchInput).toHaveValue('Rich Catalog App');
    await expect(page.getByRole('heading', { level: 1, name: '対応アプリ', exact: true })).toBeVisible();
    await expect(card.getByText('A short introduction.')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Tools / Scheduling', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(card.getByRole('button', { name: 'productivity', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(cardImage).toHaveCount(0);
    await expect(gallery).toHaveCount(0);
    await expect(openLinks).toHaveCount(0);
  });

  test('fades in the sticky detail action once the header action leaves the viewport and keeps it at the footer', async ({ page, isMobile }) => {
    await page.goto('/ja/directory/rich-catalog.example');
    const headerAction = page.getByTestId('directory-header-action').getByRole('link', { name: 'アプリを開く' });
    const sticky = page.getByTestId('directory-sticky-action');
    const stickyAction = sticky.getByRole('link', { name: 'アプリを開く' });

    await expect(headerAction).toBeVisible();
    await expect(headerAction).toBeInViewport();
    await expect(stickyAction).toHaveCount(0);
    await expect(sticky).toHaveAttribute('aria-hidden', 'true');
    await expect(sticky).toHaveAttribute('inert', /.*/);
    await expect(sticky).toHaveCSS('opacity', '0');
    await expect(sticky).toHaveCSS('pointer-events', 'none');
    await expect(sticky).toHaveCSS('transition-property', /opacity/);
    if (isMobile) {
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);
    }

    // Scroll to just above the footer: the header action is offscreen while the
    // footer has not entered the viewport yet, so the floating action shows.
    await page.evaluate(() => {
      const footer = document.querySelector('footer');
      const target = footer
        ? footer.getBoundingClientRect().top + window.scrollY - window.innerHeight - 1
        : document.documentElement.scrollHeight;
      window.scrollTo({ top: Math.max(0, target), behavior: 'instant' });
    });
    await expect(headerAction).not.toBeInViewport();
    await expect(stickyAction).toBeVisible();
    await expect(sticky).toHaveAttribute('aria-hidden', 'false');
    await expect(sticky).not.toHaveAttribute('inert', /.*/);
    await expect(sticky).toHaveCSS('opacity', '1');
    // The floating action is pinned to the viewport, not a full-width band.
    await expect(sticky).toHaveCSS('position', 'fixed');
    const viewport = page.viewportSize()!;
    const stickyBox = await sticky.boundingBox();
    expect(stickyBox).not.toBeNull();
    // It never spills outside the screen.
    expect(stickyBox!.x).toBeGreaterThanOrEqual(0);
    expect(stickyBox!.y).toBeGreaterThanOrEqual(0);
    expect(stickyBox!.x + stickyBox!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(stickyBox!.y + stickyBox!.height).toBeLessThanOrEqual(viewport.height + 1);
    // Bottom margin keeps it above the device edge (safe area resolves to 0 here).
    const bottomGap = viewport.height - (stickyBox!.y + stickyBox!.height);
    expect(bottomGap).toBeGreaterThanOrEqual(12);
    if (isMobile) {
      // Mobile: side margins keep the capsule clear of the screen edges.
      expect(stickyBox!.x).toBeGreaterThanOrEqual(8);
      expect(viewport.width - (stickyBox!.x + stickyBox!.width)).toBeGreaterThanOrEqual(8);
      expect(stickyBox!.width).toBeLessThanOrEqual(viewport.width);
    } else {
      // Desktop: compact capsule docked to the bottom-right, far narrower than the screen.
      expect(viewport.width - (stickyBox!.x + stickyBox!.width)).toBeGreaterThanOrEqual(16);
      expect(stickyBox!.width).toBeLessThan(viewport.width * 0.6);
    }
    // The floating action reuses the shared button contract.
    await expect(stickyAction).toHaveAttribute('data-variant', 'outline');
    await expect(stickyAction).toHaveAttribute('data-size', 'default');

    // Reaching the page end brings the footer into the viewport and keeps the action visible.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await expect(page.getByText('Developed by usounds.work')).toBeInViewport();
    await expect(stickyAction).toBeVisible();
    await expect(sticky).toHaveAttribute('aria-hidden', 'false');
    await expect(sticky).not.toHaveAttribute('inert', /.*/);
    await expect(sticky).toHaveCSS('opacity', '1');

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(headerAction).toBeInViewport();
    await expect(stickyAction).toHaveCount(0);
    await expect(sticky).toHaveAttribute('aria-hidden', 'true');
    await expect(sticky).toHaveAttribute('inert', /.*/);
    await expect(sticky).toHaveCSS('opacity', '0');

    await page.goto('/ja/directory');
    await expect(page.getByTestId('directory-sticky-action')).toHaveCount(0);
  });

  test('keeps the sticky detail action visible when the footer enters the viewport', async ({ page }) => {
    await page.goto('/ja/directory/rich-catalog.example');
    const sticky = page.getByTestId('directory-sticky-action');
    const stickyAction = sticky.getByRole('link', { name: 'アプリを開く' });
    const headerAction = page.getByTestId('directory-header-action').getByRole('link', { name: 'アプリを開く' });

    // Just above the footer the bar is shown.
    await page.evaluate(() => {
      const footer = document.querySelector('footer');
      const target = footer
        ? footer.getBoundingClientRect().top + window.scrollY - window.innerHeight - 1
        : document.documentElement.scrollHeight;
      window.scrollTo({ top: Math.max(0, target), behavior: 'instant' });
    });
    await expect(headerAction).not.toBeInViewport();
    await expect(stickyAction).toBeVisible();

    // At the page end the footer is visible and the action remains visible.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    const footerText = page.getByText('Developed by usounds.work');
    await expect(footerText).toBeInViewport();
    await expect(stickyAction).toBeVisible();
    await expect(sticky).toHaveAttribute('aria-hidden', 'false');
    await expect(sticky).not.toHaveAttribute('inert', /.*/);
    await expect(sticky).toHaveCSS('opacity', '1');
  });

  test('loads a shared app URL directly with metadata and rejects missing apps', async ({ page }) => {
    await page.route('**/_next/image?**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"/>' }));
    const response = await page.goto('/ja/directory/rich-catalog.example');
    expect(response?.status()).toBe(200);
    expect(response?.headers()['x-proxy-status']).toBe('active');
    await expect(page.getByRole('heading', { level: 1, name: 'Rich Catalog App' })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/ja\/directory\/rich-catalog\.example$/);
    await expect(page).toHaveTitle(/Rich Catalog App/);
    const missing = await page.goto('/ja/directory/not-registered.example');
    expect(missing?.status()).toBe(404);
  });

  test('supports same-tab SSR direct sign-in with unchanged GET callback and requiredParams', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.goto('/ja/directory');

    const ssrCard = page.locator('article', { hasText: 'SSR Boarding App' });
    await ssrCard.getByRole('link', { name: 'atpassportでログイン' }).click();
    await expect(page).toHaveURL(/\/ja\/authentication\?boarding=ssr-rp\.example$/);
    await expect(page.getByTestId('first-use-notice')).toContainText(RP_ORIGIN);

    await page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#ssr-result')).toBeVisible({ timeout: 15000 });
    expect(new URL(page.url()).searchParams.has('login_hint')).toBe(false);

    const payload = JSON.parse((await page.locator('#ssr-result').textContent()) || '{}');
    expect(payload.username).toBe('bsky.app');
    expect(payload.returnTo).toBe('/home');
    expect(payload.atpstateVerified).toBe(true);

    await page.goBack();
    await expect(page).toHaveURL(/\/ja\/directory$/);
  });

  test('shows first-use notice and cancels via the return link without starting boarding', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.goto('/ja/directory');
    const boardingRequests: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/api/boarding/start')) boardingRequests.push(request.url());
    });

    await page.locator('article', { hasText: 'SSR Boarding App' })
      .getByRole('link', { name: 'atpassportでログイン' }).click();
    await expect(page).toHaveURL(/\/ja\/authentication\?boarding=ssr-rp\.example$/);
    const notice = page.getByTestId('first-use-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(RP_ORIGIN);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('link', { name: 'キャンセルして戻る' }).click();
    await expect(page).toHaveURL(/\/ja\/directory$/);
    expect(boardingRequests).toEqual([]);
  });

  test('skips first-use confirmation on a second sign-in to the same origin in one session', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.goto('/ja/directory');
    const login = page.locator('article', { hasText: 'SSR Boarding App' })
      .getByRole('link', { name: 'atpassportでログイン' });

    await login.click();
    await page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#ssr-result')).toBeVisible({ timeout: 15000 });

    await page.goBack();
    await expect(page).toHaveURL(/\/ja\/directory$/);
    await login.click();
    await expect(page).toHaveURL(/\/ja\/authentication\?boarding=ssr-rp\.example$/);
    await expect(page.getByTestId('first-use-notice')).toHaveCount(0);
    await page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#ssr-result')).toBeVisible({ timeout: 15000 });
    expect(JSON.parse((await page.locator('#ssr-result').textContent()) || '{}').username).toBe('bsky.app');
  });

  test('supports same-tab SPA direct sign-in via startIfRequested() and parseCallback()', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.goto('/ja/directory');

    const spaCard = page.locator('article', { hasText: 'SPA Boarding App' });
    await spaCard.getByRole('link', { name: 'atpassportでログイン' }).click();
    await expect(page).toHaveURL(/\/ja\/authentication\?boarding=spa-rp\.example$/);

    await page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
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
      data: {
        domain: 'ssr-rp.example',
        did: 'did:plc:z72i7hdynmk6r22z27h6tvur',
        appOrigin: RP_ORIGIN,
        confirm: true,
      },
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

  test('Express Pass waits for first-use handle selection and then starts automatically', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    await page.getByRole('button', { name: 'ハンドルを追加', exact: true }).click();
    await page.getByPlaceholder('example.bsky.social').fill('jay.bsky.social');
    await page.getByRole('button', { name: '追加する', exact: true }).click();
    await expect(page.locator('[data-association-row]').getByText('@jay.bsky.social', { exact: true })).toBeVisible();
    const express = page.getByRole('switch', { name: 'エクスプレスパス' });
    const expressSetting = page.getByTestId('express-login-setting');
    await page.getByText('エクスプレスパス', { exact: true }).click();
    await expect(express).toBeChecked();
    await expect(expressSetting).toHaveAttribute('aria-busy', 'false');
    const target = page.getByRole('combobox', { name: '対象ハンドル' });
    await expect(target).toBeVisible();
    await target.click();
    await page.getByRole('option', { name: '@jay.bsky.social' }).click();
    await expect(target).toContainText('@jay.bsky.social');
    await expect(expressSetting).toHaveAttribute('aria-busy', 'false');
    await page.reload();
    await expect(express).toBeChecked();
    await expect(target).toContainText('@jay.bsky.social');
    await page.route('https://express-rp.example/callback?**', route => route.fulfill({ body: 'Direct login started' }));

    await page.goto('/ja/authentication?boarding=express-rp.example');
    await expect(page).toHaveURL(/\/ja\/authentication\?boarding=express-rp\.example$/);
    await expect(page.getByTestId('first-use-notice')).toContainText('https://express-rp.example');
    await page.waitForTimeout(2500);
    await expect(page).toHaveURL(/\/ja\/authentication\?boarding=express-rp\.example$/);
    await page.getByTestId('auth-account-select').filter({ hasText: /@jay\.bsky\.social/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForURL('https://express-rp.example/callback?**', { timeout: 15000 });
    expect(new URL(page.url()).searchParams.get('login_hint')).toBe('jay.bsky.social');

    await page.goto('/ja/authentication?boarding=express-rp.example');
    await page.waitForURL('https://express-rp.example/callback?**', { timeout: 15000 });
    expect(new URL(page.url()).searchParams.get('login_hint')).toBe('jay.bsky.social');
  });

  test('rejects a reused boarding token and falls back to manual selection', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    const response = await page.request.post('/api/boarding/start', {
      headers: { Origin: PASSPORT_ORIGIN },
      data: {
        domain: 'ssr-rp.example',
        did: 'did:plc:z72i7hdynmk6r22z27h6tvur',
        appOrigin: RP_ORIGIN,
        confirm: true,
      },
    });
    expect(response.ok()).toBe(true);
    const start = new URL((await response.json()).redirectUrl);
    const token = start.searchParams.get('boarding_token');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    await page.goto(start.href);
    await expect(page.locator('#ssr-result')).toBeVisible({ timeout: 15000 });
    const payload = JSON.parse((await page.locator('#ssr-result').textContent()) || '{}');
    expect(payload.username).toBe('bsky.app');
    expect(payload.returnTo).toBe('/home');

    await page.goto(start.href);
    await expect(page).toHaveURL(/\/ja\/authentication\?/);
    await expect(page.locator('#ssr-result')).toHaveCount(0);
    await expect(page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ })).toBeVisible();
  });

  test('falls back to manual selection for an old SDK callback without a boarding token', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    const confirmation = await page.request.post('/api/boarding/start', {
      headers: { Origin: PASSPORT_ORIGIN },
      data: {
        domain: 'express-rp.example',
        did: 'did:plc:z72i7hdynmk6r22z27h6tvur',
        appOrigin: 'https://express-rp.example',
        confirm: true,
      },
    });
    expect(confirmation.ok()).toBe(true);
    let callbackUrl = '';
    await page.route('https://express-rp.example/callback?**', async route => {
      callbackUrl = route.request().url();
      await route.fulfill({ body: 'Direct login completed' });
    });

    await page.goto('/ja/authentication?' + new URLSearchParams({
      callback: 'https://express-rp.example/callback',
      atpstate: 'atpstate-old-sdk',
      login_hint: 'bsky.app',
    }));
    await expect(page).toHaveURL(/\/ja\/authentication\?/);
    await expect(page.getByTestId('first-use-notice')).toHaveCount(0);
    const account = page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ }).first();
    await expect(account).toBeVisible();
    await account.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForURL('https://express-rp.example/callback?**', { timeout: 15000 });
    const callback = new URL(callbackUrl);
    expect(callback.searchParams.get('username')).toBe('bsky.app');
    expect(callback.searchParams.get('did')).toBe('did:plc:z72i7hdynmk6r22z27h6tvur');
    expect(callback.searchParams.get('atpstate')).toBe('atpstate-old-sdk');
  });

  test('cancelling Express Pass only cancels the current sign-in attempt', async ({ page }) => {
    await registerHandleViaUi(page, 'bsky.app', true);
    const confirmation = await page.request.post('/api/boarding/start', {
      headers: { Origin: PASSPORT_ORIGIN },
      data: {
        domain: 'express-rp.example',
        did: 'did:plc:z72i7hdynmk6r22z27h6tvur',
        appOrigin: 'https://express-rp.example',
        confirm: true,
      },
    });
    expect(confirmation.ok()).toBe(true);
    const express = page.getByRole('switch', { name: 'エクスプレスパス' });
    const expressSetting = page.getByTestId('express-login-setting');
    await page.getByText('エクスプレスパス', { exact: true }).click();
    await expect(express).toBeChecked();
    await expect(expressSetting).toHaveAttribute('aria-busy', 'false');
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

  test('supports Developer Portal settings with sign-in initiation URL and required policies', async ({ page }) => {
    let lastUpdatePayload: Record<string, unknown> | null = null;
    let updateRequests = 0;

    await page.route('**/xrpc/net.atpassport.verify.update', async (route) => {
      updateRequests += 1;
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

    // Direct sign-in without both policy URLs is rejected before calling verify.update.
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('alert').filter({
      hasText: '直接ログインを有効にするには、利用規約 URL とプライバシーポリシー URL の両方が必要です。',
    })).toBeVisible();
    expect(updateRequests).toBe(0);
    expect(lastUpdatePayload).toBeNull();

    // Providing both policy URLs allows saving with all values in the payload.
    await page.getByLabel('プライバシーポリシー URL').fill('https://test.bsky.social/privacy');
    await page.getByLabel('利用規約 URL').fill('https://test.bsky.social/terms');
    await page.getByRole('button', { name: '保存' }).click();
    await expect.poll(() => lastUpdatePayload).not.toBeNull();
    const saved = lastUpdatePayload as unknown as Record<string, unknown>;
    expect(saved.domain).toBe('test.bsky.social');
    expect(saved.boardingUrl).toBe('https://test.bsky.social/callback');
    expect(saved.privacyPolicyUrl).toBe('https://test.bsky.social/privacy');
    expect(saved.termsOfServiceUrl).toBe('https://test.bsky.social/terms');
    expect(saved.boardingMode).toBeUndefined();
  });
});
