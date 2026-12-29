import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.hm .rq-piece');
});

test('a bad address shows a not-found page', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByTestId('not-found')).toBeVisible();
  // the card says it once; the top bar does not repeat it
  await expect(page.getByTestId('not-found')).toContainText('Page not found');
  await expect(page.getByTestId('page-title')).toHaveText('');
  await page.getByTestId('not-found').getByRole('button', { name: 'Home' }).click();
  await expect(page.getByTestId('home-hero')).toBeVisible();
});

test('Ctrl K opens the search with something in it', async ({ page }) => {
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('search-results')).toBeVisible();
  await expect(page.getByTestId('search-results')).toContainText('Analysis');
  await page.keyboard.type('mara');
  await expect(page.getByTestId('search-results')).toContainText('Mara');
});

test('home at 1920: play, the daily puzzle and every puzzle mode without scrolling; time menu in full view', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(page.getByTestId('home-play')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('daily-open')).toBeInViewport({ ratio: 1 });
  // WebKit rounds the last row a fraction of a pixel inside the panel's clip
  await expect(page.getByTestId('mode-mine')).toBeInViewport({ ratio: 0.98 });
  await page.getByTestId('home-how-bot').click();
  await page.getByTestId('home-tc').click();
  await expect(page.getByTestId('home-tc-none')).toBeInViewport({ ratio: 1 });
  // nothing covers the last choice
  const b = (await page.getByTestId('home-tc-none').boundingBox())!;
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('data-testid'), [b.x + b.width / 2, b.y + b.height / 2]);
  expect(hit).toBe('home-tc-none');
});

test('focus mode shows the game, and resigning before your first move aborts', async ({ page }) => {
  await page.goto('/play');
  await page.getByTestId('pick-mara').click();
  await page.getByTestId('side-white').click();
  await page.getByTestId('play-start').click();
  await page.getByTestId('focus').click();
  await expect(page.locator('nav.side')).toBeHidden();
  const board = (await page.locator('.gs .rq-board').first().boundingBox())!;
  expect(board.width).toBeGreaterThan(400);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('resign')).toHaveCount(0);
  await page.getByTestId('abort').click();
  await expect(page.getByTestId('play-setup')).toBeVisible();
});

test('piece sets: at least 15, Staunty by default, live preview, credits for each', async ({ page }) => {
  await page.goto('/settings');
  const sets = page.locator('[data-testid^="pieces-"]:not([data-testid="pieces-preview"])');
  expect(await sets.count()).toBeGreaterThanOrEqual(15);
  await expect(page.getByTestId('pieces-staunty')).toHaveAttribute('aria-checked', 'true');
  for (const banned of ['merida', 'pirouetti', 'letter', 'pixel', 'mpchess', 'alpha', 'leipzig', 'companion']) await expect(page.getByTestId('pieces-' + banned)).toHaveCount(0);
  await page.getByTestId('pieces-california').hover();
  await expect(page.getByTestId('pieces-preview').locator('.board-host')).toHaveAttribute('style', /pieces\/california\/wK\.svg/);
  await page.getByTestId('pieces-california').click();
  await page.mouse.move(5, 5);
  await expect(page.getByTestId('pieces-preview').locator('.board-host')).toHaveAttribute('style', /pieces\/california\/wK\.svg/);
  await page.goto('/credits');
  const rows = page.getByTestId('credits-pieces').locator('tbody tr');
  expect(await rows.count()).toBeGreaterThanOrEqual(15);
  await expect(page.getByTestId('credits-pieces')).toContainText('non-commercial');
  const svg = await page.request.get('/pieces/staunty/bK.svg');
  expect(svg.ok()).toBe(true);
});
