import { expect, test, type Page } from '@playwright/test';

test.setTimeout(120_000);

const TRAP = `[Event "Casual"]
[White "Ada"]
[Black "Bo"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1`;

const withClocks = (white: string, black: string, result: string) => `[Event "Live Chess"]
[Site "Chess.com"]
[White "${white}"]
[Black "${black}"]
[Result "${result}"]
[WhiteElo "1500"]
[BlackElo "1490"]

1. e4 {[%clk 0:02:59.9]} e5 {[%clk 0:02:58.1]} 2. Nf3 {[%clk 0:02:57]} Nc6 {[%clk 0:02:55]} 3. Bc4 {[%clk 0:02:50]} Nd4 {[%clk 0:02:49]} 4. Nxe5 {[%clk 0:02:40]} Qg5 {[%clk 0:02:39]} 5. Nxf7 {[%clk 0:02:30]} Qxg2 {[%clk 0:02:29]} 6. Rf1 {[%clk 0:02:20]} Qxe4+ {[%clk 0:02:19]} 7. Be2 {[%clk 0:02:10]} Nf3# {[%clk 0:02:09]} ${result}`;

async function fresh(page: Page) {
  await page.goto('/review');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('rooq.review.v1', JSON.stringify({ nodes: 30000 }));
    indexedDB.deleteDatabase('rooq');
  });
  await page.reload();
  await page.waitForSelector('.rq-piece');
}

async function pasteGame(page: Page, pgn = TRAP) {
  await page.getByTestId('tab-pgn').click();
  await page.getByTestId('review-pgn').fill(pgn);
  await page.getByTestId('review-open').click();
}

const ACC = /^\d{1,3}\.\d$/;

test.beforeEach(async ({ page }) => {
  await fresh(page);
});

test('review a pasted game: accuracy, counts, key moments, coach', async ({ page }) => {
  await expect(page.getByRole('dialog', { name: 'Review a game' })).toBeVisible();
  await pasteGame(page);
  await expect(page.getByTestId('acc-white')).toHaveText(ACC, { timeout: 90_000 });
  await expect(page.getByTestId('acc-black')).toHaveText(ACC);
  const w = parseFloat((await page.getByTestId('acc-white').textContent())!);
  const b = parseFloat((await page.getByTestId('acc-black').textContent())!);
  expect(b).toBeGreaterThan(w);
  await expect(page.getByTestId('counts')).toBeVisible();
  await expect(page.getByTestId('moments').locator('li')).not.toHaveCount(0);
  await expect(page.getByTestId('game-type')).toBeVisible();
  await expect(page.getByTestId('summary-line')).not.toBeEmpty();
  await page.getByTestId('start-review').click();
  await expect(page.getByTestId('label')).toHaveAttribute('data-label', 'book');
  await expect(page.getByTestId('coach-text')).toContainText(/book|theory/i);
  // Nxe5 walks into the trap
  for (let i = 0; i < 6; i++) await page.getByTestId('next').click();
  await expect(page.getByTestId('label')).toHaveText(/^Nxe5 is /);
  await expect(page.getByTestId('coach-text')).not.toBeEmpty();
  await expect(page.getByTestId('line').locator('.chip')).not.toHaveCount(0);
  // last move is mate
  await page.keyboard.press('End');
  // the title is the mating move; the text says who won, without repeating "checkmate"
  await expect(page.getByTestId('label')).toContainText('#');
  await expect(page.getByTestId('coach-text')).toHaveText(/wins|over|finish/i);
  await expect(page.getByTestId('coach-text')).not.toHaveText(/checkmate/i);
  // marks in the move list and a badge on the board
  expect(await page.locator('[data-testid="moves"] .mark').count()).toBeGreaterThan(0);
  // Be2 walks into mate; the best move opens as a variation and the live engine answers
  await page.getByTestId('prev').click();
  // already lost, so only a small expected-points loss, but the coach names the mate
  await expect(page.getByTestId('label')).toHaveText(/^Be2 is /);
  await expect(page.getByTestId('coach-text')).toHaveText(/mate/);
  await expect(page.getByTestId('coach-text')).not.toHaveText(/[+\u2212-]\d|\d\.\d/);
  await page.getByRole('button', { name: /^Show .+ on the board$/ }).click();
  await expect(page.getByTestId('coach').locator('h3')).toHaveText(/ is best$/);
  await expect(page.getByTestId('coach').getByTestId('line').locator('.chip')).not.toHaveCount(0, { timeout: 30_000 });
});

test('retry a key moment and find the best move', async ({ page }) => {
  await pasteGame(page);
  await expect(page.getByTestId('acc-white')).toHaveText(ACC, { timeout: 90_000 });
  await page.getByTestId('retry').first().click();
  await expect(page.getByTestId('coach')).toContainText('Find a better move');
  await page.getByRole('button', { name: 'Show best' }).click();
  await expect(page.getByTestId('retry-result')).toHaveText(/^(Found it|That is it|Yes|Correct)/, { timeout: 30_000 });
  await expect(page.getByText('With retries')).toBeVisible();
});

test('import by username from chess.com (mocked API)', async ({ page }) => {
  await page.route('https://api.chess.com/pub/player/testuser/games/archives', (r) =>
    r.fulfill({ json: { archives: ['https://api.chess.com/pub/player/testuser/games/2026/11'] }, headers: { 'access-control-allow-origin': '*' } }));
  await page.route('https://api.chess.com/pub/player/testuser/games/2026/11', (r) =>
    r.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        games: [
          { uuid: 'g1', pgn: withClocks('testuser', 'Opp', '0-1'), rules: 'chess', time_class: 'blitz', end_time: 1794990000, white: { username: 'testuser', rating: 1500, result: 'checkmated' }, black: { username: 'Opp', rating: 1490, result: 'win' } },
          { uuid: 'g2', pgn: withClocks('Opp', 'TestUser', '0-1'), rules: 'chess', time_class: 'rapid', end_time: 1794995000, white: { username: 'Opp', rating: 1490, result: 'checkmated' }, black: { username: 'TestUser', rating: 1500, result: 'win' } },
          { uuid: 'g3', pgn: '[Event "x"]\n\n1. e4 *', rules: 'crazyhouse', time_class: 'blitz', end_time: 1794996000, white: { username: 'a' }, black: { username: 'b' } },
        ],
      },
    }));
  await page.getByTestId('tab-chess.com').click();
  await page.getByTestId('username').fill('testuser');
  await page.getByTestId('find').click();
  const rows = page.getByTestId('games').locator('li');
  await expect(rows).toHaveCount(2);
  // newest first: the game where testuser had Black
  await rows.first().click();
  await expect(page.locator('.rq-wrap.orientation-black')).toHaveCount(1);
  await expect(page.getByTestId('acc-black')).toHaveText(ACC, { timeout: 90_000 });
  await expect(page.locator('.acc')).toContainText('You');
  // clock comments are gone
  await expect(page.getByTestId('moves')).not.toContainText('%clk');
});

test('import by username from lichess (mocked API)', async ({ page }) => {
  const game = {
    id: 'abcdefgh', variant: 'standard', speed: 'rapid', lastMoveAt: 1794990000000, winner: 'black', status: 'mate',
    players: { white: { user: { name: 'Opp' }, rating: 1600 }, black: { user: { name: 'tester' }, rating: 1650 } },
    pgn: withClocks('Opp', 'tester', '0-1'),
  };
  let accept = '';
  await page.route(/https:\/\/lichess\.org\/api\/games\/user\/tester.*/, (r) => {
    accept = r.request().headers()['accept'] ?? '';
    return r.fulfill({ body: JSON.stringify(game) + '\n', headers: { 'content-type': 'application/x-ndjson', 'access-control-allow-origin': '*' } });
  });
  await page.getByTestId('tab-lichess').click();
  await page.getByTestId('username').fill('tester');
  await page.getByTestId('find').click();
  await expect(page.getByTestId('games').locator('li')).toHaveCount(1);
  expect(accept).toContain('ndjson');
  await page.getByTestId('games').locator('li').first().click();
  await expect(page.getByTestId('acc-white')).toHaveText(ACC, { timeout: 90_000 });
});

test('unknown chess.com user shows a plain error', async ({ page }) => {
  await page.route('https://api.chess.com/pub/player/nobody_here/games/archives', (r) => r.fulfill({ status: 404, json: { message: 'not found' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.getByTestId('tab-chess.com').click();
  await page.getByTestId('username').fill('nobody_here');
  await page.getByTestId('find').click();
  await expect(page.getByRole('alert')).toHaveText('No chess.com player called nobody_here.');
});

test('a reviewed game reopens from the cache', async ({ page }) => {
  await pasteGame(page);
  await expect(page.getByTestId('acc-white')).toHaveText(ACC, { timeout: 90_000 });
  const first = await page.getByTestId('acc-white').textContent();
  await page.reload();
  await expect(page.getByTestId('acc-white')).toHaveText(first!, { timeout: 4_000 });
});

test('review layout fits the screen without page scroll', async ({ page }) => {
  await pasteGame(page);
  await expect(page.getByTestId('acc-white')).toHaveText(ACC, { timeout: 90_000 });
  const m = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight - innerHeight, sw: document.documentElement.scrollWidth - innerWidth }));
  expect(m.sh).toBeLessThanOrEqual(0);
  expect(m.sw).toBeLessThanOrEqual(0);
  const bar = (await page.getByRole('toolbar', { name: 'Navigation' }).boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  const board = (await page.locator('.rq-board').boundingBox())!;
  const graph = (await page.getByTestId('graph').boundingBox())!;
  expect(graph.height).toBeGreaterThan(30);
  expect(board.width).toBeGreaterThan(500);
  const moves = (await page.getByTestId('moves').boundingBox())!;
  expect(moves.height).toBeGreaterThan(100);
  const text = await page.locator('body').innerText();
  for (const bad of ['Maia', '≈', 'expected points']) expect(text).not.toContain(bad);
});

test('credits link the engine licence and source', async ({ page, request }) => {
  await page.goto('/settings');
  await page.getByTestId('credits-link').click();
  const src = page.getByRole('link', { name: 'Source' }).first();
  await expect(src).toHaveAttribute('href', '/engine/stockfish.js-19.0.1-source.tar.gz');
  for (const p of ['/engine/stockfish.js-19.0.1-source.tar.gz', '/engine/COPYING.txt', '/engine/README.txt', '/engine/stockfish-19-lite-single.wasm']) {
    const r = await request.get(p);
    expect(r.status(), p).toBe(200);
  }
});
