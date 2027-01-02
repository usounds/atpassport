import { test, expect } from './coverage';

/**
 * Apps built with @atpassport/client 0.2.x send only `callback` and
 * `atpstate` (no `return_errors`). They must keep receiving the same success
 * callback, because they are not updated together with atpassport.
 */
test.describe('Compatibility with @atpassport/client 0.2.x', () => {
  test('a legacy client gets the same success callback parameters', async ({ page }) => {
    const callback = encodeURIComponent('http://localhost:3111/ja/example?returnTo=%2Fhome');
    await page.goto(`/ja/add?handle=test.bsky.social&callback=${callback}&atpstate=atpstate-legacy`);

    await page.getByRole('checkbox', { name: /利用規約およびプライバシーポリシーに同意します/ }).check();
    await page.getByRole('button', { name: /登録して進む/ }).click();
    await expect(page).toHaveURL(/\/ja\/example\?/, { timeout: 15000 });

    const back = new URL(page.url());
    expect(Object.fromEntries(back.searchParams)).toEqual({
      returnTo: '/home',
      username: 'test.bsky.social',
      handle: 'test.bsky.social',
      did: 'did:plc:mock',
      pdsurl: expect.stringMatching(/^https?:\/\//),
      atpstate: 'atpstate-legacy',
    });
  });
});
