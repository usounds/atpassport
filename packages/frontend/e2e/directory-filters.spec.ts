import type { Locator, Page } from '@playwright/test';
import { test, expect } from './coverage';

const SEARCH_LABEL = 'アプリ名・ドメイン・説明で検索...';

async function openPage(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('load');
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
}

function appCard(page: Page, name: string) {
  return page.locator('article', { hasText: name });
}

async function readFilterParams(page: Page) {
  return page.evaluate(() => {
    const params = new URL(window.location.href).searchParams;
    return {
      q: params.get('q'),
      categories: params.getAll('category'),
      tags: params.getAll('tag'),
    };
  });
}

const FILTER_TRIGGER_NAME: Record<'カテゴリ' | 'タグ', RegExp> = {
  カテゴリ: /^カテゴリで絞り込み/,
  タグ: /^タグで絞り込み/,
};

async function openFilterPopover(page: Page, label: 'カテゴリ' | 'タグ') {
  const trigger = page.getByRole('button', { name: FILTER_TRIGGER_NAME[label] });
  const dialog = page.getByRole('dialog', { name: label, exact: true });
  await expect(async () => {
    if (!(await dialog.isVisible())) await trigger.click();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10000 });
  return dialog;
}

async function closeFilterPopover(dialog: Locator) {
  const closeButton = dialog.getByRole('button', { name: '閉じる', exact: true });
  // On mobile WebKit, Playwright can scroll far enough to bring the close button
  // into view that the popover trigger leaves the viewport, causing Mantine's
  // hideDetached behavior to hide the popover. Scroll the minimum needed instead.
  await closeButton.evaluate((element) => element.scrollIntoView({ block: 'nearest' }));
  await closeButton.click();
  await expect(dialog).toHaveCount(0);
}

test.describe('Directory category and tag filters', () => {
  test('filters by a parent category searched in the popover, including its descendants', async ({ page }) => {
    await openPage(page, '/ja/directory');
    await expect(page.getByRole('textbox', { name: SEARCH_LABEL })).toBeVisible();

    const dialog = await openFilterPopover(page, 'カテゴリ');
    const search = dialog.getByRole('textbox', { name: 'カテゴリを検索' });
    await search.fill('Bluesky');
    await expect(dialog.getByRole('checkbox', { name: 'Bluesky', exact: true })).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: 'Bluesky / Client', exact: true })).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: 'Bluesky / Moderation', exact: true })).toBeVisible();

    await dialog.getByRole('checkbox', { name: 'Bluesky', exact: true }).click();
    await expect(appCard(page, 'Bluesky Client App')).toBeVisible();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(appCard(page, 'PDS Developer Tool')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'カテゴリを解除: Bluesky', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'カテゴリで絞り込み（1件選択中）', exact: true })).toBeVisible();
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: null,
      categories: ['apps/bluesky'],
      tags: [],
    });

    await closeFilterPopover(dialog);
    await page.getByRole('button', { name: 'カテゴリを解除: Bluesky', exact: true }).click();
    await expect(page.getByRole('button', { name: 'カテゴリを解除: Bluesky', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'カテゴリで絞り込み', exact: true })).toBeVisible();
    await expect(appCard(page, 'PDS Developer Tool')).toBeVisible();
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: null,
      categories: [],
      tags: [],
    });
  });

  test('combines categories and tags with OR, intersects category and tag, and applies search q', async ({ page }) => {
    await openPage(page, '/ja/directory');
    await expect(page.getByRole('textbox', { name: SEARCH_LABEL })).toBeVisible();

    let dialog = await openFilterPopover(page, 'カテゴリ');
    await dialog.getByRole('checkbox', { name: 'Bluesky', exact: true }).click();
    await dialog.getByRole('checkbox', { name: 'PDS', exact: true }).click();
    await expect(appCard(page, 'Bluesky Client App')).toBeVisible();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(appCard(page, 'PDS Developer Tool')).toBeVisible();
    await expect(appCard(page, 'Rich Catalog App')).toHaveCount(0);
    await expect(page.locator('article')).toHaveCount(3);
    await closeFilterPopover(dialog);

    dialog = await openFilterPopover(page, 'タグ');
    await dialog.getByRole('checkbox', { name: 'developer', exact: true }).click();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(appCard(page, 'PDS Developer Tool')).toBeVisible();
    await expect(appCard(page, 'Bluesky Client App')).toHaveCount(0);
    await expect(appCard(page, 'Rich Catalog App')).toHaveCount(0);
    await dialog.getByRole('checkbox', { name: 'social', exact: true }).click();
    await expect(appCard(page, 'Bluesky Client App')).toBeVisible();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(appCard(page, 'PDS Developer Tool')).toBeVisible();
    await closeFilterPopover(dialog);

    await expect.poll(() => readFilterParams(page)).toEqual({
      q: null,
      categories: ['apps/bluesky', 'protocol/pds'],
      tags: ['developer', 'social'],
    });

    const search = page.getByRole('textbox', { name: SEARCH_LABEL });
    await search.fill('Client');
    await expect(appCard(page, 'Bluesky Client App')).toBeVisible();
    await expect(page.locator('article')).toHaveCount(1);
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: 'Client',
      categories: ['apps/bluesky', 'protocol/pds'],
      tags: ['developer', 'social'],
    });
    await search.fill('');

    await page.getByRole('button', { name: 'カテゴリを解除: プロトコル / PDS', exact: true }).click();
    await expect(appCard(page, 'PDS Developer Tool')).toHaveCount(0);
    await expect(appCard(page, 'Bluesky Client App')).toBeVisible();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await page.getByRole('button', { name: 'タグを解除: social', exact: true }).click();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(appCard(page, 'Bluesky Client App')).toHaveCount(0);
    await expect(appCard(page, 'PDS Developer Tool')).toHaveCount(0);
    await expect(appCard(page, 'Rich Catalog App')).toHaveCount(0);

    await search.fill('Moderation');
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(page.locator('article')).toHaveCount(1);
    await search.fill('Client');
    await expect(page.getByText('条件に一致するアプリがありません。')).toBeVisible();
    await expect(page.locator('article')).toHaveCount(0);
  });

  test('removes chips individually and clears selections while keeping the search query', async ({ page }) => {
    await openPage(page, '/ja/directory?q=Bluesky&category=apps%2Fbluesky&tag=developer');
    const search = page.getByRole('textbox', { name: SEARCH_LABEL });
    const activeFilters = page.getByRole('group', { name: '選択中のフィルター' });

    await expect(search).toHaveValue('Bluesky');
    await expect(activeFilters.getByRole('button', { name: 'カテゴリを解除: Bluesky', exact: true })).toBeVisible();
    await expect(activeFilters.getByRole('button', { name: 'タグを解除: developer', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'カテゴリで絞り込み（1件選択中）', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'タグで絞り込み（1件選択中）', exact: true })).toBeVisible();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(page.locator('article')).toHaveCount(1);

    await activeFilters.getByRole('button', { name: 'タグを解除: developer', exact: true }).click();
    await expect(activeFilters.getByRole('button', { name: 'タグを解除: developer', exact: true })).toHaveCount(0);
    await expect(activeFilters.getByRole('button', { name: 'カテゴリを解除: Bluesky', exact: true })).toBeVisible();
    await expect(search).toHaveValue('Bluesky');
    await expect(appCard(page, 'Bluesky Client App')).toBeVisible();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(page.locator('article')).toHaveCount(2);
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: 'Bluesky',
      categories: ['apps/bluesky'],
      tags: [],
    });

    await activeFilters.getByRole('button', { name: '選択をクリア', exact: true }).click();
    await expect(page.getByRole('group', { name: '選択中のフィルター' })).toHaveCount(0);
    await expect(search).toHaveValue('Bluesky');
    await expect(page.getByRole('button', { name: 'カテゴリで絞り込み', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'タグで絞り込み', exact: true })).toBeVisible();
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: 'Bluesky',
      categories: [],
      tags: [],
    });
    await expect(appCard(page, 'Bluesky Client App')).toBeVisible();
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(appCard(page, 'PDS Developer Tool')).toHaveCount(0);
  });

  test('restores repeated URL filters on reload and popstate', async ({ page }) => {
    await openPage(
      page,
      '/ja/directory?category=apps%2Fbluesky&category=protocol%2Fpds&tag=developer&tag=social',
    );

    const assertAllFilters = async () => {
      await expect(page.getByRole('button', { name: 'カテゴリを解除: Bluesky', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'カテゴリを解除: プロトコル / PDS', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'タグを解除: developer', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'タグを解除: social', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'カテゴリで絞り込み（2件選択中）', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'タグで絞り込み（2件選択中）', exact: true })).toBeVisible();
      await expect(appCard(page, 'Bluesky Client App')).toBeVisible();
      await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
      await expect(appCard(page, 'PDS Developer Tool')).toBeVisible();
      await expect(appCard(page, 'Rich Catalog App')).toHaveCount(0);
      await expect(page.locator('article')).toHaveCount(3);
      await expect.poll(() => readFilterParams(page)).toEqual({
        q: null,
        categories: ['apps/bluesky', 'protocol/pds'],
        tags: ['developer', 'social'],
      });
    };

    await assertAllFilters();

    await page.reload();
    await page.waitForLoadState('load');
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await assertAllFilters();

    await page.evaluate(() => {
      window.history.pushState(null, '', '/ja/directory?category=apps%2Fbluesky&tag=developer');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByRole('button', { name: 'カテゴリを解除: Bluesky', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'カテゴリを解除: プロトコル / PDS', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'タグを解除: developer', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'タグを解除: social', exact: true })).toHaveCount(0);
    await expect(appCard(page, 'Bluesky Moderation App')).toBeVisible();
    await expect(appCard(page, 'Bluesky Client App')).toHaveCount(0);
    await expect(page.locator('article')).toHaveCount(1);
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: null,
      categories: ['apps/bluesky'],
      tags: ['developer'],
    });

    await page.goBack();
    await assertAllFilters();
  });

  test('toggles filters from card category and tag badges with aria-pressed', async ({ page }) => {
    await openPage(page, '/ja/directory');
    await expect(page.getByRole('textbox', { name: SEARCH_LABEL })).toBeVisible();

    const moderation = appCard(page, 'Bluesky Moderation App');
    const categoryBadge = moderation.getByRole('button', { name: 'Bluesky / Moderation', exact: true });
    const tagBadge = moderation.getByRole('button', { name: 'social', exact: true });

    await expect(categoryBadge).toHaveAttribute('aria-pressed', 'false');
    await expect(tagBadge).toHaveAttribute('aria-pressed', 'false');

    await categoryBadge.click();
    await expect(categoryBadge).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('article')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'カテゴリを解除: Bluesky / Moderation', exact: true })).toBeVisible();
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: null,
      categories: ['apps/bluesky/moderation'],
      tags: [],
    });

    await tagBadge.click();
    await expect(tagBadge).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'タグを解除: social', exact: true })).toBeVisible();
    await expect(page.locator('article')).toHaveCount(1);
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: null,
      categories: ['apps/bluesky/moderation'],
      tags: ['social'],
    });

    await tagBadge.click();
    await expect(tagBadge).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('button', { name: 'タグを解除: social', exact: true })).toHaveCount(0);
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: null,
      categories: ['apps/bluesky/moderation'],
      tags: [],
    });

    await categoryBadge.click();
    await expect(categoryBadge).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('group', { name: '選択中のフィルター' })).toHaveCount(0);
    await expect(page.locator('article')).toHaveCount(8);
    await expect.poll(() => readFilterParams(page)).toEqual({
      q: null,
      categories: [],
      tags: [],
    });
  });

  test('shows category and tag badges non-interactively on the detail page without the filter toolbar', async ({ page }) => {
    await openPage(page, '/ja/directory/bluesky-moderation.example');
    const card = page.locator('article');
    await expect(card.getByRole('heading', { level: 1, name: 'Bluesky Moderation App' })).toBeVisible();
    await expect(card).toHaveCount(1);

    await expect(page.getByRole('textbox', { name: SEARCH_LABEL })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /カテゴリで絞り込み|タグで絞り込み/ })).toHaveCount(0);
    await expect(page.getByRole('group', { name: '選択中のフィルター' })).toHaveCount(0);

    const categoryLabel = card.getByText('カテゴリ', { exact: true });
    const categoryBadge = card.getByText('Bluesky / Moderation', { exact: true });
    const tagLabel = card.getByText('タグ', { exact: true });
    const tagBadge = card.getByText('social', { exact: true });
    for (const item of [categoryLabel, categoryBadge, tagLabel, tagBadge, card.getByText('developer', { exact: true })]) {
      await expect(item).toBeVisible();
    }
    await expect(card.getByRole('button', { name: 'Bluesky / Moderation', exact: true })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'social', exact: true })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'developer', exact: true })).toHaveCount(0);

    const categoryLabelBox = await categoryLabel.boundingBox();
    const categoryBadgeBox = await categoryBadge.boundingBox();
    const tagLabelBox = await tagLabel.boundingBox();
    expect(categoryBadgeBox!.x).toBeGreaterThan(categoryLabelBox!.x);
    expect(tagLabelBox!.y).toBeGreaterThan(categoryLabelBox!.y);
  });
});
