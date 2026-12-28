import { test, expect } from './coverage';

test.describe('Error pages', () => {
  test('shows a localized 404 page for unknown URLs', async ({ page }) => {
    const response = await page.goto('/ja/no-such-page');
    expect(response?.status()).toBe(404);

    await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
    // The normal header and footer are still there
    await expect(page.getByRole('banner')).toBeVisible();

    await page.getByRole('link', { name: 'ホームに戻る' }).click();
    await expect(page).toHaveURL(/\/ja$/);
  });

  test('uses the language of the URL', async ({ page }) => {
    const response = await page.goto('/de/does/not/exist');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();
  });
});
