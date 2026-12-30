import { expect, test, type Page } from '@playwright/test';

/** data that is not in the repository: tests that need it skip without it (see README) */
async function hasData(request: import('@playwright/test').APIRequestContext, url: string) {
  const r = await request.get(url);
  return r.ok() && !(r.headers()['content-type'] ?? '').includes('text/html');
}


test.setTimeout(180_000);

async function sq(page: Page, k: string) {
  const box = (await page.locator('.rq-board').boundingBox())!;
  const flipped = await page.locator('.rq-wrap.orientation-black').count();
  let f = k.charCodeAt(0) - 97, r = +k[1] - 1;
  if (flipped) { f = 7 - f; r = 7 - r; }
  const s = box.width / 8;
  return [box.x + f * s + s / 2, box.y + (7 - r) * s + s / 2] as const;
}

async function move(page: Page, from: string, to: string) {
  for (const k of [from, to]) {
    const [x, y] = await sq(page, k);
    await page.mouse.click(x, y);
    await page.waitForTimeout(60);
  }
}

const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const moves = (page: Page) => page.getByTestId('play-moves').locator('.mc:not(.gap)');

test.beforeEach(async ({ page }) => {
  await page.goto('/bots');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('bots page: groups, unique marks, the CPU, no model names', async ({ page }) => {
  await expect(page.locator('.card')).toHaveCount(19 + 1);
  await expect(page.locator('section h2')).toHaveText(['Beginner', 'Intermediate', 'Club', 'Advanced', 'Master', 'CPU']);
  await expect(page.getByTestId('bot-nell')).toContainText('400');
  await expect(page.getByTestId('bot-max')).toContainText('2200');
  const marks = await page.locator('.card [data-mark]').evaluateAll((els) => els.map((e) => e.getAttribute('data-mark')));
  expect(new Set(marks).size).toBe(marks.length);
  const text = await page.locator('body').innerText();
  for (const bad of ['Maia', '≈', 'UCI', 'Skill Level', 'Match me', '…']) expect(text).not.toContain(bad);
  expect(await noHScroll(page)).toBeLessThanOrEqual(0);
  // no description is cut off
  const cut = await page.locator('.card .line').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
  expect(cut).toBe(0);
  await page.getByTestId('bot-otto').click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('play-panel')).toContainText('Otto');
  await page.getByTestId('pick-cpu').click();
  await expect(page.getByTestId('play-panel')).toContainText('CPU');
  // one control for the CPU's strength everywhere: levels 1 to 10 and Max
  await page.getByTestId('level-menu').click();
  await page.getByTestId('level-max').click();
  await expect(page.getByTestId('cpu-strength')).toHaveText('Max');
  await page.getByTestId('level-menu').click();
  await page.getByTestId('level-7').click();
  await expect(page.getByTestId('cpu-strength')).toHaveText('Level 7 · 1800');
  await page.getByTestId('think-quick').click();
  await page.getByTestId('style-aggressive').click();
  await page.reload();
  await expect(page.getByTestId('cpu-strength')).toHaveText('Level 7 · 1800');
  await expect(page.getByTestId('style-aggressive')).toHaveAttribute('aria-checked', 'true');
  const go = (await page.getByTestId('play-start').boundingBox())!;
  expect(go.y + go.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test('play a bot as Black, resign, review the game, see it on Home', async ({ page, request }) => {
  test.skip(!(await hasData(request, '/models/maia2-rapid-q8f16.part1.bin')), 'needs the bot models (scripts/bots/fetch-models.sh)');
  await page.getByTestId('bot-nell').click();
  await page.getByTestId('side-black').click();
  await page.getByTestId('tc').click();
  await page.getByTestId('tc-none').click();
  await page.getByTestId('play-start').click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('bot-row')).toContainText('Nell');
  await expect(moves(page)).toHaveCount(1, { timeout: 90_000 });
  await move(page, 'g8', 'f6');
  await expect(moves(page)).toHaveCount(2);
  await expect(moves(page)).toHaveCount(3, { timeout: 60_000 });
  expect(await noHScroll(page)).toBeLessThanOrEqual(0);
  // take back, then play again
  await page.getByTestId('takeback').click();
  await expect(moves(page)).toHaveCount(1);
  await move(page, 'b8', 'c6');
  await expect(moves(page)).toHaveCount(3, { timeout: 60_000 });
  await page.getByTestId('resign').click();
  await page.getByTestId('resign').click();
  await expect(page.getByTestId('result')).toContainText('Nell won');
  await expect(page.getByTestId('result')).toContainText('You resigned');
  for (const id of ['review-game', 'rematch', 'new-game']) {
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  }
  await page.getByTestId('review-game').click();
  await expect(page).toHaveURL(/\/review$/);
  // three book moves and a resignation: too short for an accuracy, and the summary says what happened
  await expect(page.getByTestId('acc-black')).toHaveText('–', { timeout: 120_000 });
  await expect(page.getByText('Too few moves out of the opening book to rate accuracy.')).toBeVisible();
  await expect(page.locator('.acc')).toContainText('You');
  await expect(page.getByTestId('summary-line')).toContainText('You resigned after');
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('home-games')).toContainText('Nell');
  await expect(page.getByTestId('home-games')).toContainText('Lost');
  // the panel has its full height, not what is left under the board
  expect((await page.getByTestId('home-games').boundingBox())!.height).toBeGreaterThan(100);
});

test('CPU at 800: same game screen, engine answers, hint shows an arrow', async ({ page }) => {
  // the Bots page's CPU levels pick the CPU at that level and open Play
  await page.getByTestId('bots-level-1').click();
  await page.getByTestId('side-white').click();
  await page.getByTestId('tc').click();
  await page.getByTestId('tc-5+3').click();
  await page.getByTestId('play-start').click();
  await expect(page.getByTestId('bot-row')).toContainText('CPU');
  await expect(page.getByTestId('clock-you')).toHaveText('5:00');
  await expect(page.getByTestId('clock-you')).toHaveClass(/on/);
  // the first press marks the piece, the second shows the move
  await page.getByTestId('hint').click();
  await expect(page.getByTestId('hint')).toHaveText(/Show move/, { timeout: 30_000 });
  await page.getByTestId('hint').click();
  await expect(page.locator('.rq-wrap line[marker-end]').first()).toBeAttached({ timeout: 30_000 });
  await move(page, 'e2', 'e4');
  await expect(moves(page)).toHaveCount(2, { timeout: 60_000 });
  await move(page, 'd2', 'd4');
  await expect(moves(page)).toHaveCount(4, { timeout: 60_000 });
  // the board fits beside the sidebar and the panel
  const vp = page.viewportSize()!;
  const board = (await page.locator('.rq-board').boundingBox())!;
  expect(board.y + board.height).toBeLessThanOrEqual(vp.height);
  const acts = (await page.getByRole('toolbar', { name: 'Game controls' }).boundingBox())!;
  expect(acts.y + acts.height).toBeLessThanOrEqual(vp.height);
  // focus mode hides the shell; Esc brings it back
  await page.getByTestId('focus').click();
  await expect(page.locator('nav.side')).toBeHidden();
  // the board grows as the shell goes away, so wait for its size rather than measuring once
  await expect.poll(async () => (await page.locator('.rq-board').boundingBox())!.width).toBeGreaterThan(board.width);
  await page.keyboard.press('Escape');
  await expect(page.locator('nav.side')).toBeVisible();
});

test('abort a game: nothing is kept', async ({ page }) => {
  await page.getByTestId('bot-nell').click();
  await page.getByTestId('tc').click();
  await page.getByTestId('tc-none').click();
  await page.getByTestId('play-start').click();
  // before your first move there is Abort and no Resign
  await expect(page.getByTestId('resign')).toHaveCount(0);
  await page.getByTestId('abort').click();
  await expect(page.getByTestId('play-setup')).toBeVisible();
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('home-games')).toHaveCount(0);
});

test('Play this out from a position, with the fallback bot model', async ({ page, request }) => {
  test.skip(!(await hasData(request, '/models/maia2-rapid-q8f16.part1.bin')), 'needs the bot models (scripts/bots/fetch-models.sh)');
  // Italian game middlegame, White to move; out of book, so the model has to answer
  const fen = 'r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1_w_-_-_6_6';
  await page.goto('/analysis?model=maia2&fen=' + fen);
  await page.waitForSelector('.rq-piece');
  await page.getByTestId('more').click();
  await page.getByRole('menuitem', { name: 'Play this out vs a bot' }).click();
  await expect(page).toHaveURL(/\/play/);
  await expect(page.getByText('From a position')).toBeVisible();
  // practising from a position shows the short list first; Felix is under All opponents
  await page.getByTestId('practise-all').click();
  await page.getByTestId('pick-felix').click();
  await page.getByTestId('tc').click();
  await page.getByTestId('tc-none').click();
  await page.getByTestId('play-start').click();
  await expect(page).toHaveURL(/\/play$/);
  await move(page, 'c1', 'g5');
  await expect(moves(page)).toHaveCount(2, { timeout: 90_000 });
});

test('Home quick play starts a game with the chosen time', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('home-how-bot').click();
  await page.getByTestId('home-tc').click();
  await page.getByTestId('home-tc-15+10').click();
  await page.getByTestId('home-play').click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('clock-you')).toHaveText('15:00');
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('home-play')).toContainText('Continue');
  await expect(page.getByTestId('home-hero')).toContainText('You vs');
});
