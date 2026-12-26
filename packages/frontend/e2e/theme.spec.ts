import { test, expect } from './coverage';

for (const scheme of ['light', 'dark'] as const) {
  test(`primary buttons and active navigation share the brand color (${scheme})`, async ({ page, isMobile }) => {
    await page.addInitScript(value => localStorage.setItem('mantine-color-scheme-value', value), scheme);
    await page.goto('/ja/handles');
    const navy = 'rgb(25, 57, 99)';
    await page.getByRole('checkbox').check();
    const register = page.getByRole('button', { name: 'ハンドルを登録して始める' });
    await expect(register).toBeEnabled();
    await expect(register).toHaveCSS('background-color', navy);
    await expect(register).toHaveCSS('color', 'rgb(255, 255, 255)');
    if (isMobile) await page.getByRole('button', { name: 'メニューを開く' }).click();
    const nav = page.getByRole(isMobile ? 'dialog' : 'banner');
    await expect(nav.getByRole('link', { name: /ハンドル一覧/ })).toHaveCSS('background-color', navy);
  });
}
