import { expect, test, type Page } from '@playwright/test';

/** Edit mode (20 Nov): the analysis board itself is edited in place, no separate window */
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  // WebKit reports a fetch cut short by a reload (the sounds load after the first paint) as a page error
  page.on('pageerror', (e) => { if (!/access control checks/.test(e.message)) errors.push(e.message); });
  await page.goto('/analysis');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.rq-piece');
});
test.afterEach(() => expect(errors).toEqual([]));

const fen = (page: Page) => page.getByTestId('editor-fen');
async function centre(page: Page, sel: string) { const b = (await page.locator(sel).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; }
async function drag(page: Page, from: string, to: string | [number, number]) {
  const [x1, y1] = await centre(page, from);
  const [x2, y2] = typeof to === 'string' ? await centre(page, to) : to;
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 });
  await page.mouse.move(x2, y2, { steps: 4 });
  await page.mouse.up();
}

test('edit mode: in place, move, take off, add from the spare pieces, Done, and the engine analyses it', async ({ page }) => {
  test.setTimeout(90_000);
  const col = (await page.locator('.gs-col').boundingBox())!;
  const board = (await page.locator('.gs-board').boundingBox())!;
  await page.getByTestId('edit-board').click();
  await expect(page.getByTestId('editor')).toBeVisible();
  await expect(page.getByTestId('edit-board-grid')).toBeVisible();
  await expect(page.getByTestId('spares-w')).toBeVisible();
  await expect(page.getByTestId('spares-b')).toBeVisible();
  // nothing else on the page moves: the column and the board keep their place and size, and no window opens
  expect(await page.locator('.gs-col').boundingBox()).toEqual(col);
  expect(await page.locator('.gs-board').boundingBox()).toEqual(board);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // move a piece by dragging it
  await drag(page, '[data-sq="e2"]', '[data-sq="e4"]');
  await expect(fen(page)).toContainText('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  // right-click takes one off; dragging one off the board takes it off too
  await page.locator('[data-sq="d7"]').click({ button: 'right' });
  await expect(fen(page)).toContainText('rnbqkbnr/ppp1pppp/');
  await drag(page, '[data-sq="a7"]', [col.x + col.width + 120, col.y + 200]);
  await expect(fen(page)).toContainText('rnbqkbnr/1pp1pppp/');
  // a piece from the spare pieces, dragged on (two pawns are gone, so two extra queens are possible)
  await drag(page, '[data-testid="pal-bQ"]', '[data-sq="d5"]');
  await expect(fen(page)).toContainText('rnbqkbnr/1pp1pppp/8/3q4/4P3/');
  // a click on a spare piece arms it; a click on a square then places it
  await page.getByTestId('pal-bQ').click();
  await page.locator('[data-sq="h5"]').click();
  await expect(fen(page)).toContainText('/3q3q/');
  await page.keyboard.press('Escape');
  await page.getByTestId('editor-open').click();
  await expect(page.getByTestId('editor')).toHaveCount(0);
  await expect(page.getByTestId('fen')).toHaveValue(/^rnbqkbnr\/1pp1pppp\/8\/3q3q\/4P3\//);
  if ((await page.getByTestId('engine-toggle').getAttribute('aria-checked')) !== 'true') await page.getByTestId('engine-toggle').click();
  // the engine's first line starts with a move of the new position (a black queen can take on e4 or h2, and so on)
  await expect(page.getByTestId('engine-lines').locator('li .mv').first()).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('engine-depth')).toHaveAttribute('data-depth', /^[1-9]\d*$/);
});

test('Esc is Done; Cancel leaves the position as it was', async ({ page }) => {
  await page.getByTestId('edit-board').click();
  await page.locator('[data-sq="e2"]').click({ button: 'right' });
  await page.getByTestId('editor-cancel').click();
  await expect(page.getByTestId('editor')).toHaveCount(0);
  await expect(page.getByTestId('fen')).toHaveValue(/^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\//);
  await page.getByTestId('edit-board').click();
  await page.locator('[data-sq="e2"]').click({ button: 'right' });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('editor')).toHaveCount(0);
  await expect(page.getByTestId('fen')).toHaveValue(/PPPP1PPP/);
});
