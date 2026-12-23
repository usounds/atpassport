import { test, expect } from './coverage';

/**
 * Cancel flow: @atpassport/client >= 1.0 sends `return_errors=1`, @passport
 * shows "Cancel and return", and the app receives `error=access_denied`,
 * which parseCallback reports as AtPassportError `access_denied` after
 * verifying atpstate.
 */
test.describe('Cancel and return to the app', () => {
  test('returns from the account chooser and the SDK reports access_denied', async ({ page }) => {
    await page.goto('/ja/example');
    await page.getByRole('button', { name: '@passportでログイン' }).click();

    await expect(page).toHaveURL(/\/ja\/authentication\?/);
    expect(new URL(page.url()).searchParams.get('return_errors')).toBe('1');

    await page.getByRole('link', { name: 'キャンセルして localhost に戻る' }).click();

    await expect(page).toHaveURL(/\/ja\/example\?/);
    const back = new URL(page.url());
    expect(back.searchParams.get('error')).toBe('access_denied');
    expect(back.searchParams.get('atpstate')).toMatch(/^atpstate-/);
    expect(back.searchParams.has('username')).toBe(false);
    // Custom params set on the example page survive the cancel round trip
    expect(back.searchParams.get('sample')).toBe('hello');

    const alert = page.getByTestId('example-callback-error');
    await expect(alert).toContainText('キャンセルされました');
    await expect(alert).toContainText('code: access_denied');
  });

  test('returns from the add-handle page and the SDK reports access_denied', async ({ page }) => {
    await page.goto('/ja/example');
    await page.getByRole('tab', { name: '直接登録' }).click();
    await page.getByLabel('登録するハンドル').fill('test.bsky.social');
    await page.getByRole('button', { name: '@passportにハンドルを追加' }).click();

    await expect(page).toHaveURL(/\/ja\/add\?/);
    await page.getByRole('link', { name: 'キャンセルして localhost に戻る' }).click();

    await expect(page).toHaveURL(/\/ja\/example\?.*error=access_denied/);
    await expect(page.getByTestId('example-callback-error')).toContainText('code: access_denied');
  });

  test('rejects a forged cancel whose atpstate was never issued', async ({ page }) => {
    // No atpstate cookie exists, so the state check fails before the cancel is honoured.
    await page.goto('/ja/example?error=access_denied&atpstate=atpstate-forged');

    const alert = page.getByTestId('example-callback-error');
    await expect(alert).toContainText('コールバックの検証に失敗しました');
    await expect(alert).toContainText('code: missing_state');
  });

  test('rejects a cancel carrying the state of another login attempt', async ({ page, context }) => {
    await context.addCookies([{ name: 'atpstate', value: 'atpstate-mine', url: 'http://localhost:3001' }]);
    await page.goto('/ja/example?error=access_denied&atpstate=atpstate-someone-else');

    await expect(page.getByTestId('example-callback-error')).toContainText('code: state_mismatch');
  });

  test('does not offer cancel to clients that did not opt in (SDK 0.2.x)', async ({ page }) => {
    const callback = encodeURIComponent('http://localhost:3001/ja/example');
    await page.goto(`/ja/authentication?callback=${callback}&atpstate=atpstate-legacy`);

    await expect(page.getByRole('heading', { name: 'ハンドルを選択してください' })).toBeVisible();
    await expect(page.getByRole('link', { name: /キャンセルして .* に戻る/ })).toHaveCount(0);
  });

  test('does not offer cancel on the add page to clients that did not opt in', async ({ page }) => {
    const callback = encodeURIComponent('http://localhost:3001/ja/example');
    await page.goto(`/ja/add?handle=test.bsky.social&callback=${callback}&atpstate=atpstate-legacy`);

    await expect(page.getByRole('button', { name: /登録して進む/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /キャンセルして .* に戻る/ })).toHaveCount(0);
  });

  test('does not offer cancel without an atpstate even if the client opted in', async ({ page }) => {
    const callback = encodeURIComponent('http://localhost:3001/ja/example');
    await page.goto(`/ja/authentication?callback=${callback}&return_errors=1`);

    await expect(page.getByRole('heading', { name: 'ハンドルを選択してください' })).toBeVisible();
    await expect(page.getByRole('link', { name: /キャンセルして .* に戻る/ })).toHaveCount(0);
  });
});
