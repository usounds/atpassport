import { test, expect } from './coverage';

test.describe('Basic UI Flow', () => {
  // Ensure tests run sequentially to avoid rate limits and state conflicts
  test.describe.configure({ mode: 'serial' });

  test('should load the home page and show the title', async ({ page }) => {
    await page.goto('/en');
    
    // Check if the logo exists in the header
    const header = page.getByRole('banner');
    const logo = header.getByText('@passport').first();
    await expect(logo).toBeVisible();
    
    // A first-time visitor sees the get-started button
    const addButton = page.getByRole('link', { name: 'Register a handle to get started' }).first();
    await expect(addButton).toBeVisible();
  });

  test('should switch language', async ({ page }) => {
    await page.goto('/en');
    await page.waitForTimeout(2000);

    // Find and click language picker
    const langBtn = page.getByRole('button', { name: 'Change language' }).filter({ visible: true }).first();
    await expect(langBtn).toBeVisible();
    await langBtn.click();

    const jaItem = page.getByRole('menuitem', { name: '日本語' });
    await expect(jaItem).toBeVisible();
    await jaItem.click({ force: true });

    // URL should contain /ja
    await expect(page).toHaveURL(/\/ja/);

    // Verify translation change
    await expect(page.locator('body')).toContainText('パスポートひとつで。');
  });

  test('should toggle theme', async ({ page }) => {
    await page.goto('/en');
    await page.waitForTimeout(2000);

    const html = page.locator('html');

    // Initial scheme. The label is "Toggle color scheme" from Nav.toggle_color_scheme
    const themeToggle = page.getByRole('button', { name: 'Toggle color scheme' }).filter({ visible: true }).first();
    await expect(themeToggle).toBeVisible();
    await themeToggle.click();

    // Verify state change on <html>
    await expect(html).toHaveAttribute('data-mantine-color-scheme', /light|dark/);
  });

  test('should navigate to about page', async ({ page }) => {
    await page.goto('/en');
    await page.waitForTimeout(2000);

    // Click the "How it works" link (Nav.about), which opens the about page
    
    // Check if any About link is visible globally (Drawer content is in a Portal outside <header>)
    if (!(await page.getByRole('link', { name: 'How it works' }).filter({ visible: true }).isVisible())) {
      // If not, open the burger menu
      await page.getByRole('button', { name: 'Open menu' }).click();
      // Wait for drawer animation
      await page.waitForTimeout(1000);
    }
    
    const aboutLink = page.getByRole('link', { name: 'How it works' }).filter({ visible: true }).first();
    await expect(aboutLink).toBeVisible({ timeout: 10000 });
    await aboutLink.click();

    await expect(page).toHaveURL(/\/about/);
    // Check for title in the main content of About page
    await expect(page.getByRole('heading').filter({ hasText: /About/i }).first()).toBeVisible();
  });

  test('should register a new handle via modal and show it in the list', async ({ page }) => {
    // 1. Go to Japanese home page
    await page.goto('/ja/handles');
    await page.waitForTimeout(2000);

    // 2. Click "ハンドルを追加" (Add Handle)
    const addBtnJa = page.getByRole('button', { name: /ハンドルを(追加|登録して始める)/ });
    await expect(addBtnJa).toBeVisible();
    await addBtnJa.click();

    // 3. Input handle and press Enter
    const handleInput = page.getByPlaceholder('example.bsky.social');
    await expect(handleInput).toBeVisible({ timeout: 10000 });
    await handleInput.fill('bsky.app');

    // 4. Check the consent checkbox if it exists
    const checkbox = page.getByRole('dialog', { name: 'ハンドルを追加' }).getByRole('checkbox');
    if (await checkbox.isVisible()) {
      await checkbox.check();
    }

    // 5. Submit the form
    await page.getByRole('button', { name: '追加する' }).click();

    // Wait for the modal and backdrop to completely disappear
    await expect(page.getByRole('dialog', { name: 'ハンドルを追加' })).not.toBeVisible({ timeout: 15000 });
    // Force a reload to ensure the list is refreshed from the server
    await page.reload();

    // 6. Verify the handle appears in the list on the main page
    // Use a more specific locator to ensure we find it in the list
    const listElement = page.locator('.picker-item').getByText('@bsky.app', { exact: true }).first();
    await expect(listElement).toBeVisible({ timeout: 20000 });

    // --- NEW: Example App Login Flow ---

    // 7. Navigate to the Example page
    await page.goto('/ja/example');
    await expect(page.getByRole('heading', { name: 'お試しアプリ' })).toBeVisible();

    // 8. Click "@passportでログイン"
    await page.getByRole('button', { name: '@passportでログイン' }).click();

    // 9. Now we should be on the Auth (Account Selection) page
    await expect(page).toHaveURL(/\/ja\/authentication\?callback=/);
    await expect(page.getByRole('heading', { name: 'ハンドルを選択' })).toBeVisible();

    // 10. Select the handle we just registered (bsky.app)
    const accountItem = page.getByTestId('auth-account-select').filter({ hasText: /@bsky\.app/ }).first();
    await expect(accountItem).toBeVisible({ timeout: 10000 });
    await expect(accountItem).toContainText('Bluesky', { timeout: 10000 });
    await accountItem.click();

    // 11. Verify we are back on the Example page and it shows results
    await expect(page).toHaveURL(/\/ja\/example/);
    await expect(page.getByRole('heading', { name: '2. 実行結果' })).toBeVisible();

    // 12. Check if the parameters are correctly returned
    await expect(page.locator('body')).toContainText('bsky.app');
    await expect(page.locator('body')).toContainText('did:plc:'); // DID format
    await expect(page.locator('body')).toContainText('https://'); // PDS URL format

    // 13. Verify device sharing button appears on the handle list
    await page.goto('/ja/handles');
    await page.waitForTimeout(2000);
    const shareBtn = page.getByRole('button', { name: 'デバイス間で共有' }).first();
    await expect(shareBtn).toBeVisible();

    // 14. Verify sharing modal and link generation
    await page.route('**/api/share/create', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ token: 'e2e-mock-token' }),
      });
    });
    await shareBtn.click();
    await expect(page.getByRole('heading', { name: 'デバイス間で共有', exact: true })).toBeVisible();
    await expect(page.getByText(/e2e-mock-token/)).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: 'URLを共有' })).toBeVisible();
    
    // 15. Close modal
    const modal = page.getByRole('dialog', { name: 'デバイス間で共有', exact: true });
    await page.keyboard.press('Escape');
    await expect(modal).not.toBeVisible();
  });

  test('should manage handles (move up/down, delete)', async ({ page }) => {
    // Reproduce the mobile overlap even when the typeahead service is slow.
    await page.route('**/xrpc/app.bsky.actor.searchActorsTypeahead*', route =>
      route.fulfill({ json: { actors: [{ did: 'did:plc:paul', handle: 'paul.bsky.social' }] } })
    );
    await page.goto('/ja/handles');

    // 2. Add first handle: jay.bsky.social
    const addBtn = page.getByRole('button', { name: /ハンドルを(追加|登録して始める)/ });
    await expect(addBtn).toBeVisible();
    await addBtn.click();
    
    const handleInput = page.getByPlaceholder('example.bsky.social');
    await expect(handleInput).toBeVisible({ timeout: 10000 });
    await handleInput.fill('jay.bsky.social');
    const checkbox = page.getByRole('dialog', { name: 'ハンドルを追加' }).getByRole('checkbox');
    if (await checkbox.isVisible()) {
      await checkbox.check();
    }
    await page.getByRole('button', { name: '追加する' }).click();
    await expect(page.getByRole('dialog', { name: 'ハンドルを追加' })).not.toBeVisible({ timeout: 15000 });
    await page.reload();
    await expect(page.locator('.picker-item').getByText('@jay.bsky.social', { exact: true }).first()).toBeVisible({ timeout: 20000 });

    // 3. Add second handle: paul.bsky.social
    await addBtn.click();
    await expect(handleInput).toBeVisible({ timeout: 10000 });
    await handleInput.fill('paul.bsky');
    const option = page.getByRole('option', { name: 'paul.bsky.social' });
    await expect(option).toBeVisible();
    const exactMatch = page.waitForResponse(response =>
      response.url().includes('searchActorsTypeahead') &&
      new URL(response.url()).searchParams.get('q') === 'paul.bsky.social'
    );
    await handleInput.fill('paul.bsky.social');
    await exactMatch;
    await expect(option).toBeHidden();
    if (await checkbox.isVisible()) {
      await checkbox.check();
    }
    await page.getByRole('button', { name: '追加する' }).click();
    await expect(page.getByRole('dialog', { name: 'ハンドルを追加' })).not.toBeVisible({ timeout: 15000 });
    await page.reload();
    await expect(page.locator('.picker-item').getByText('@paul.bsky.social', { exact: true }).first()).toBeVisible({ timeout: 20000 });

    // 4. Verify initial order: jay.bsky.social should be first, paul.bsky.social second
    const items = page.locator('.picker-item');
    await expect(items.nth(0)).toContainText('jay.bsky.social', { timeout: 15000 });
    await expect(items.nth(1)).toContainText('paul.bsky.social', { timeout: 15000 });

    // 5. Move "jay.bsky.social" down
    await items.nth(0).getByRole('button').click();
    await page.getByRole('menuitem', { name: '下に移動' }).click();

    // 6. Verify order changed: paul.bsky.social should be first, jay.bsky.social second
    await expect(items.nth(0)).toContainText('paul.bsky.social', { timeout: 15000 });
    await expect(items.nth(1)).toContainText('jay.bsky.social', { timeout: 15000 });

    // 7. Move "jay.bsky.social" up
    await items.nth(1).getByRole('button').click();
    await page.getByRole('menuitem', { name: '上に移動' }).click();

    // 8. Verify order changed back: jay.bsky.social should be first, paul.bsky.social second
    await expect(items.nth(0)).toContainText('jay.bsky.social', { timeout: 15000 });
    await expect(items.nth(1)).toContainText('paul.bsky.social', { timeout: 15000 });

    // 9. Verify order persistence after reload
    await expect(items.nth(0).getByRole('button')).toBeEnabled();
    await page.reload();
    await expect(items.nth(0)).toContainText('jay.bsky.social', { timeout: 15000 });
    await expect(items.nth(1)).toContainText('paul.bsky.social', { timeout: 15000 });

    // 10. Refresh metadata
    await items.nth(0).getByRole('button').click();
    const refreshItem = page.getByRole('menuitem', { name: 'メタデータを更新' });
    await expect(refreshItem).toBeVisible();
    await refreshItem.click();
    // Wait for the update process to finish (loading state on the action icon disappears)
    await expect(items.nth(0).getByRole('button')).toBeEnabled();

    // 11. Delete "jay.bsky.social"
    await items.nth(0).getByRole('button').click();
    await page.getByRole('menuitem', { name: '削除' }).click();

    // Confirm deletion in modal
    await expect(page.getByRole('heading', { name: '削除の確認' })).toBeVisible();
    await page.getByRole('button', { name: '削除', exact: true }).click();

    // 12. Verify "jay.bsky.social" is gone
    await expect(items).toHaveCount(1);
    await expect(items.nth(0)).toContainText('paul.bsky.social');
  });
});

test.describe('Home page', () => {
  test('explains @passport to first-time visitors', async ({ page }) => {
    await page.goto('/ja');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('パスポートひとつで。');
    await expect(page.getByRole('img', { name: /パスポートに、対応アプリのスタンプ/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: '使い方', level: 2 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'ハンドルを登録して始める' }).first()).toHaveAttribute('href', '/ja/handles?register=1');
    await expect(page.getByRole('heading', { name: 'よくある質問' })).toBeVisible();
    await expect(page.getByText(/skyblur\.uk、rito\.blue/)).toBeVisible();
    await expect(page.getByText('パソコン向け')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Chrome' })).toHaveAttribute('href', /chrome\.google\.com/);
    await expect(page.getByRole('link', { name: 'Firefox' })).toHaveAttribute('href', /addons\.mozilla\.org/);
    // The old reset notice is gone
    await expect(page.getByText('Notice', { exact: true })).toHaveCount(0);
  });

  test('keeps legal and developer links in the footer', async ({ page }) => {
    await page.goto('/ja');
    const footer = page.getByRole('contentinfo');
    for (const name of ['利用規約', 'プライバシー', '拡張機能', '開発者ポータル']) {
      await expect(footer.getByRole('link', { name })).toBeVisible();
    }
  });

  test('opens the app directory from navigation', async ({ page, isMobile }) => {
    await page.goto('/ja');
    if (isMobile) await page.getByRole('button', { name: 'メニューを開く' }).click();
    const nav = page.getByRole(isMobile ? 'dialog' : 'banner');
    await nav.getByRole('link', { name: /アプリ一覧/ }).click();
    await expect(page).toHaveURL(/\/ja\/directory$/);
  });

  test('jumps to the extension section from the footer', async ({ page }) => {
    await page.goto('/ja/about');
    await page.getByRole('contentinfo').getByRole('link', { name: '拡張機能' }).click();
    await expect(page).toHaveURL(/\/ja#extension$/);
    await expect(page.getByRole('heading', { name: 'ブラウザ拡張機能' })).toBeInViewport();
  });

  test('opens the registration dialog from the landing page button', async ({ page }) => {
    await page.goto('/ja');
    await page.getByRole('link', { name: 'ハンドルを登録して始める' }).first().click();
    await expect(page).toHaveURL(/\/ja\/handles\?register=1$/);
    await expect(page.getByRole('dialog', { name: 'ハンドルを追加' })).toBeVisible({ timeout: 15000 });
  });

  test('links to the handle list from the header', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'The header links are in the menu drawer on phones');
    await page.goto('/ja/about');
    await page.getByRole('banner').getByRole('link', { name: 'ハンドル一覧' }).click();
    await expect(page).toHaveURL(/\/ja\/handles$/);
    await expect(page.getByRole('heading', { name: 'ハンドル一覧', level: 1 })).toBeVisible();
  });
});
