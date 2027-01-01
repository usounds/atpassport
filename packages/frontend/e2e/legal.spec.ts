import { test, expect } from './coverage';

test.describe('Legal Pages E2E', () => {
  test('should show Privacy Policy page', async ({ page }) => {
    await page.goto('/ja/privacy');
    // The page title is rendered as an H1 by StaticArticle
    await expect(page.getByRole('heading', { level: 1, name: /プライバシーポリシー/ })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 2, name: /1\. 収集する情報/ })).toBeVisible();
    await expect(page.locator('main ul, main ol').first()).toBeVisible();
    await expect(page.locator('body')).toContainText(/プライバシー/);
  });

  test('should show Terms of Service page', async ({ page }) => {
    await page.goto('/ja/terms');
    // The page title is rendered as an H1 by StaticArticle
    await expect(page.getByRole('heading', { level: 1, name: /利用規約/ })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 2, name: /1\. 利用規約への同意/ })).toBeVisible();
    await expect(page.locator('main ul, main ol').first()).toBeVisible();
    await expect(page.locator('body')).toContainText(/規約/);
  });

  test('should be accessible from footer if it exists', async ({ page }) => {
    await page.goto('/ja');
    
    // Check for links in footer or navigation
    const privacyLink = page.getByRole('link', { name: /プライバシー/i });
    if (await privacyLink.isVisible()) {
      await privacyLink.click();
      await expect(page).toHaveURL(/\/privacy/);
    }

    await page.goto('/ja');
    const termsLink = page.getByRole('link', { name: /利用規約/i });
    if (await termsLink.isVisible()) {
      await termsLink.click();
      await expect(page).toHaveURL(/\/terms/);
    }
  });
});
