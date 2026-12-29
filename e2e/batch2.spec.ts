import { expect, test, type Page } from '@playwright/test';

async function fresh(page: Page, path: string) {
  await page.goto(path);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

test('analysis: engine lines, eval bar and best-move arrow; the toggle turns it off and is remembered', async ({ page }) => {
  await fresh(page, '/analysis');
  await page.waitForSelector('.rq-piece');
  await expect(page.getByTestId('engine-lines').locator('li .mv').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('evalbar')).toBeVisible();
  await expect(page.locator('[data-testid="board"] svg line, [data-testid="board"] svg path').first()).toBeAttached();
  // the depth is not shown (it means nothing to most players); the engine reports it on the element
  await expect(page.getByTestId('engine-depth')).toHaveAttribute('data-depth', /^[1-9]\d*$/);
  await expect(page.getByTestId('engine-depth')).toHaveText('');
  // a line move plays onto the board
  await page.getByTestId('engine-lines').locator('li .mv').first().click();
  await expect(page.getByTestId('moves').locator('.move:not(.gap)')).toHaveCount(1);
  await page.getByTestId('engine-toggle').click();
  await expect(page.getByTestId('engine-lines')).toHaveCount(0);
  await expect(page.getByTestId('evalbar')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('engine-toggle')).toHaveAttribute('aria-checked', 'false');
});

test('analysis: opening name in the panel title, side labels instead of placeholder players', async ({ page }) => {
  await fresh(page, '/analysis?fen=rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R_b_KQkq_-_1_2');
  await page.waitForSelector('.rq-piece');
  await expect(page.getByTestId('opening')).not.toHaveText('Analysis');
  // no players: each side is a plain white or black disc
  await expect(page.locator('.gs-col .pl .av')).toHaveCount(2);
  await expect(page.locator('.gs-col .pl .av').first()).toHaveText('');
  await expect(page.locator('.gs-col .pl').filter({ hasText: 'To move' })).toContainText('Black');
  await expect(page.getByTestId('review-this')).toHaveCount(0);
});

test('board editor: clear, place two kings and a rook, pick the side, open it', async ({ page }) => {
  await fresh(page, '/analysis');
  await page.waitForSelector('.rq-piece');
  await page.getByTestId('edit-board').click();
  await page.getByTestId('clear-board').click();
  await page.getByTestId('pal-wK').click();
  await page.locator('[data-sq="e1"]').click();
  await page.getByTestId('pal-bK').click();
  await page.locator('[data-sq="e8"]').click();
  await page.getByTestId('pal-wR').click();
  await page.locator('[data-sq="a1"]').click();
  await page.getByTestId('turn-b').click();
  await expect(page.getByTestId('editor-fen')).toHaveText('4k3/8/8/8/8/8/8/R3K3 b Q - 0 1');
  await page.getByTestId('editor-open').click();
  await expect(page.getByTestId('fen')).toHaveValue('4k3/8/8/8/8/8/8/R3K3\nb Q - 0 1');
});

test('board editor refuses a position without kings', async ({ page }) => {
  await fresh(page, '/analysis');
  await page.waitForSelector('.rq-piece');
  await page.getByTestId('edit-board').click();
  await page.getByTestId('clear-board').click();
  // Done waits, and says why
  await expect(page.getByTestId('editor-open')).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('no king');
});

test('paste from a picture: a screenshot of a board opens in the editor for checking', async ({ page }) => {
  test.setTimeout(90_000);
  await fresh(page, '/analysis');
  await page.waitForSelector('.rq-piece');
  // the classic set: the reader misread Staunty's black rook once in WebKit (the editor marks squares to check anyway)
  await page.getByTestId('more').click();
  await page.getByRole('menuitem', { name: 'Board and pieces' }).click();
  await page.getByTestId('pieces-cburnett').click();
  await page.keyboard.press('Escape');
  await page.getByTestId('engine-toggle').click();
  await page.waitForTimeout(300);
  const png = await page.locator('.rq-board').screenshot();
  await page.goto('/review');
  await page.getByTestId('tab-pgn').click();
  await page.locator('input[type=file]').setInputFiles({ name: 'board.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByTestId('editor')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('editor-fen')).toContainText('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  // the side to move is asked, not guessed
  await expect(page.getByTestId('editor-open')).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('side to move');
  await page.getByTestId('turn-w').click();
  await page.getByTestId('editor-open').click();
  await expect(page.getByTestId('fen')).toHaveValue('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR\nw KQkq - 0 1');
});

test('settings: sound, colours, red reset, shortcuts and credits as links', async ({ page }) => {
  await fresh(page, '/settings');
  await page.getByTestId('sound-off').click();
  await page.getByTestId('theme-wine-champagne').click();
  const c0 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c0').trim().toLowerCase());
  expect(c0).toBe('#1d1316');
  await page.getByTestId('accent-bronze').click();
  await page.reload();
  await expect(page.getByTestId('theme-wine-champagne')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('sound-off')).toHaveAttribute('aria-checked', 'true');
  // the delete button looks like every other button until it asks to be confirmed, then it turns red
  await expect(page.getByTestId('reset-games')).not.toHaveClass(/armed/);
  await page.getByTestId('reset-games').click();
  const red = await page.getByTestId('reset-games').evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(red).toBe('rgb(201, 66, 79)');
  const order = await page.getByRole('radiogroup', { name: 'Animation' }).locator('button').allTextContents();
  expect(order).toEqual(['Off', 'Slow', 'Normal', 'Fast']);
  await page.getByTestId('keys-link').click();
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});

test('home: one Play entry, the time menu is one control, the opponents live on Play', async ({ page }) => {
  await fresh(page, '/');
  await page.waitForSelector('.hm .rq-piece');
  await expect(page.locator('[data-testid^="home-level-"]')).toHaveCount(0);
  await page.getByTestId('home-how-bot').click();
  await page.getByTestId('home-tc').click();
  await page.getByTestId('home-tc-15+10').click();
  await expect(page.getByTestId('home-tc')).toContainText('15 + 10');
  await page.getByTestId('home-choose').click();
  await expect(page.getByTestId('play-setup')).toBeVisible();
  await expect(page.getByTestId('bot-grid')).toBeVisible();
});

