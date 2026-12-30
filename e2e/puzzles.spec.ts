import { expect, test, type Page } from '@playwright/test';

test.setTimeout(120_000);

// the puzzle packs are not in the repository (scripts/puzzles/build.py makes them): without them these tests cannot run
test.beforeAll(async ({ request }) => {
  const r = await request.get('/puzzles/v1/index.json');
  test.skip(!r.ok() || !(r.headers()['content-type'] ?? '').includes('json'), 'no puzzle packs in packages/web/public/puzzles (see README)');
});

type S = { moves: string[]; ply: number; phase: string; fen: string; color: string; wrong?: string; id?: string; themes?: string[]; rating?: number };
const state = (page: Page) => page.evaluate(() => {
  const s = (globalThis as unknown as { __rqSolver?: { puzzle: { moves: string[]; id: string; themes: string[]; rating: number } | null; ply: number; phase: string; fen: string; color: string; anyWrong(): string | undefined } }).__rqSolver;
  if (!s) return { moves: [], ply: -1, phase: 'none', fen: '', color: '' } as S;
  return { moves: s.puzzle?.moves ?? [], ply: s.ply, phase: s.phase, fen: s.fen, color: s.color, wrong: s.anyWrong(), id: s.puzzle?.id, themes: s.puzzle?.themes, rating: s.puzzle?.rating } as S;
});

async function sq(page: Page, k: string) {
  const board = page.getByTestId('puzzle-board').locator('.rq-board').first();
  const box = (await board.boundingBox())!;
  const flipped = await page.getByTestId('puzzle-board').locator('.rq-wrap.orientation-black').count();
  let f = k.charCodeAt(0) - 97, r = +k[1] - 1;
  if (flipped) { f = 7 - f; r = 7 - r; }
  const s = box.width / 8;
  return [box.x + f * s + s / 2, box.y + (7 - r) * s + s / 2] as const;
}
async function play(page: Page, uci: string) {
  for (const k of [uci.slice(0, 2), uci.slice(2, 4)]) {
    const [x, y] = await sq(page, k);
    await page.mouse.click(x, y);
    await page.waitForTimeout(40);
  }
  if (uci[4]) await page.locator('.rq-promo-choice').nth('qnrb'.indexOf(uci[4])).click();
}
async function yours(page: Page) {
  await expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toMatch(/yours|solved|wrong|shown/);
}
/** play the right moves until the puzzle is solved */
async function solve(page: Page) {
  for (let i = 0; i < 12; i++) {
    await yours(page);
    const s = await state(page);
    if (s.phase !== 'yours') break;
    await play(page, s.moves[s.ply]);
    await expect.poll(async () => (await state(page)).ply, { timeout: 5000 }).toBeGreaterThan(s.ply);
  }
  await expect.poll(async () => (await state(page)).phase, { timeout: 5000 }).toBe('solved');
}
async function wrong(page: Page) {
  await yours(page);
  const s = await state(page);
  await play(page, s.wrong!);
  await expect.poll(async () => (await state(page)).phase, { timeout: 5000 }).toMatch(/wrong|idle|setup|yours/);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('home is a hub: one Play entry, the daily puzzle, the puzzle rating and modes; no bot grid', async ({ page }) => {
  await expect(page.getByTestId('home-hero')).toBeVisible();
  await expect(page.getByTestId('bot-grid')).toHaveCount(0);
  await expect(page.locator('[data-testid^="home-bot-"]')).toHaveCount(0);
  await expect(page.getByTestId('daily-card').locator('.rq-piece').first()).toBeVisible();
  await expect(page.getByTestId('hub-rating')).toHaveText('1500');
  await expect(page.getByTestId('home-puzzles').locator('[data-testid="mode-grid"] .cell')).toHaveCount(4);
  await page.getByTestId('home-how-bot').click();
  await page.getByTestId('home-choose').click();
  await expect(page.getByTestId('play-setup')).toBeVisible();
  await expect(page.getByTestId('bot-grid')).toBeVisible();
});

test('home: the two top panels and the puzzle panel line up, no panel taller than its neighbour', async ({ page }) => {
  const a = (await page.getByTestId('home-hero').boundingBox())!;
  const b = (await page.getByTestId('daily-card').locator('..').boundingBox())!;
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
  const p = (await page.getByTestId('home-puzzles').boundingBox())!;
  expect(Math.abs(p.x - a.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(p.x + p.width - (b.x + b.width))).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('home-play')).toBeInViewport({ ratio: 1 });
});

test('rated: solving raises the rating, a wrong move shows the answer, retry and the solution', async ({ page }) => {
  await page.goto('/puzzles/rated');
  await solve(page);
  await expect(page.getByTestId('puzzle-status')).toContainText('Solved');
  const r = Number((await page.getByTestId('puzzle-rating').textContent())!);
  expect(r).toBeGreaterThan(1500);
  await expect(page.getByTestId('puzzle-status')).toContainText('Rating 1500 to ' + r);
  await expect(page.getByTestId('puzzle-info')).toContainText('Rated');
  await expect(page.getByTestId('puzzle-why')).toBeVisible();
  // the timer stopped at the solve
  const t = await page.getByTestId('puzzle-timer').textContent();
  await page.waitForTimeout(1200);
  await expect(page.getByTestId('puzzle-timer')).toHaveText(t!);
  await page.getByTestId('puzzle-next').click();
  await wrong(page);
  await expect(page.getByTestId('puzzle-status')).toContainText('Not the move');
  // the miss counts at once (20 Nov critique, as on lichess): the rating drops and the session row is there now
  await expect(page.getByTestId('puzzle-status')).toContainText('Retry, or see the solution');
  await expect(page.getByTestId('puzzle-session').locator('.srow:not(.sh)')).toHaveCount(2);
  await expect.poll(async () => Number(await page.getByTestId('puzzle-rating').textContent())).toBeLessThan(r);
  // retry is the main button after a miss; hint is gone
  await expect(page.getByTestId('puzzle-retry')).toHaveClass(/primary/);
  await expect(page.getByTestId('puzzle-hint')).toHaveCount(0);
  await page.getByTestId('puzzle-retry').click();
  await expect.poll(async () => (await state(page)).phase).toBe('yours');
  await page.getByTestId('puzzle-solution').click();
  await expect.poll(async () => (await state(page)).phase).toBe('shown');
  await expect(page.getByTestId('puzzle-status')).toContainText(/Rating \d+ to \d+/);
  await expect(page.getByTestId('puzzle-session').locator('.srow:not(.sh)')).toHaveCount(2);
  // kept on the device
  await expect.poll(async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('rooq.puzzles.v1')!))).log.length).toBe(2);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rooq.puzzles.v1')!));
  expect(saved.v).toBe(1);
});

test('difficulty: harder asks for higher rated puzzles', async ({ page }) => {
  await page.goto('/puzzles');
  await page.getByTestId('hub-diff-harder').click();
  await expect(page.getByTestId('diff-target')).toContainText('1800');
  await page.getByTestId('solve-puzzles').click();
  await yours(page);
  await solve(page);
  const first = (await state(page)).id;
  await page.getByTestId('puzzle-next').click();
  await expect.poll(async () => { const s = await state(page); return s.id !== first && s.phase === 'yours'; }, { timeout: 20_000 }).toBe(true);
  expect((await state(page)).rating).toBeGreaterThan(1650);
});

test('hint: first rings the piece, then shows the move, and the puzzle does not count as solved', async ({ page }) => {
  await page.goto('/puzzles/rated');
  await yours(page);
  await page.getByTestId('puzzle-hint').click();
  await expect(page.getByTestId('puzzle-hint')).toHaveText(/Show the move/);
  await page.getByTestId('puzzle-hint').click();
  await expect(page.getByTestId('puzzle-board').locator('svg line, svg path').first()).toBeAttached();
  await solve(page);
  await expect(page.getByTestId('puzzle-status')).toContainText('Solved with a hint');
  await expect(page.getByTestId('puzzle-hint')).toHaveCount(0);
});

test('storm: a solve scores, a wrong move takes 10 seconds off', async ({ page }) => {
  await page.goto('/puzzles/storm');
  await expect(page.getByTestId('rush-start')).toHaveText(/Start/, { timeout: 20_000 });
  // no best shown before there is one
  await expect(page.getByTestId('rush-best')).toHaveCount(0);
  await page.getByTestId('rush-start').click();
  await expect(page.getByTestId('rush-count')).toBeVisible();
  await expect(page.getByTestId('puzzle-rush')).toHaveAttribute('data-phase', 'run', { timeout: 5000 });
  await solve(page);
  await expect(page.getByTestId('rush-live-score')).toHaveText('1');
  await expect.poll(async () => (await state(page)).phase, { timeout: 5000 }).toBe('yours');
  const before = await page.getByTestId('storm-clock').textContent();
  await wrong(page);
  const toSec = (t: string) => { const [m, s] = t.split(':').map(Number); return m * 60 + s; };
  await expect.poll(async () => toSec(before!) - toSec((await page.getByTestId('storm-clock').textContent())!)).toBeGreaterThanOrEqual(9);
  await page.getByTestId('rush-end').click();
  await expect(page.getByTestId('rush-score')).toHaveText('1');
  await expect(page.getByTestId('rush-best')).toHaveText('Your first run');
  // the miss can be looked at again
  await page.getByTestId('rush-review').click();
  await expect(page.getByTestId('rush-look')).toBeVisible();
  await expect(page.getByTestId('puzzle-board')).toBeVisible();
});

test('survival ends after three strikes; streak after one', async ({ page }) => {
  await page.goto('/puzzles/survival');
  await expect(page.getByTestId('rush-start')).toHaveText(/Start/, { timeout: 20_000 });
  await page.getByTestId('rush-start').click();
  for (let i = 0; i < 3; i++) {
    await expect.poll(async () => (await state(page)).phase, { timeout: 10_000 }).toBe('yours');
    await wrong(page);
  }
  await expect(page.getByTestId('puzzle-rush')).toHaveAttribute('data-phase', 'over', { timeout: 5000 });
  await page.goto('/puzzles/streak');
  await expect(page.getByTestId('rush-start')).toHaveText(/Start/, { timeout: 20_000 });
  await page.getByTestId('rush-start').click();
  await expect.poll(async () => (await state(page)).phase, { timeout: 10_000 }).toBe('yours');
  await wrong(page);
  await expect(page.getByTestId('puzzle-rush')).toHaveAttribute('data-phase', 'over', { timeout: 5000 });
});

test('daily puzzle: solve it and Home says so', async ({ page }) => {
  await page.getByTestId('daily-open').click();
  await expect(page).toHaveURL(/\/puzzles\/daily$/);
  await expect(page.getByTestId('puzzle-hearts').locator('i')).toHaveCount(3);
  await solve(page);
  await expect(page.getByTestId('daily-next')).toContainText('next daily puzzle');
  await page.getByTestId('puzzle-done').click();
  await expect(page).toHaveURL(/\/puzzles\/rated$/);
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('daily-state')).toContainText('Solved today');
  await expect(page.getByTestId('daily-state')).toContainText('1 day in a row');
});

test('themes: every group, a theme gives puzzles of that theme, stats after a try', async ({ page }) => {
  await page.goto('/puzzles/themes');
  // every group open (no folded group); the source tags are not themes
  await expect(page.locator('[data-testid^="theme-"]')).toHaveCount(70);
  await page.getByTestId('theme-fork').click();
  await expect(page).toHaveURL(/\/puzzles\/theme\/fork$/);
  await yours(page);
  expect((await state(page)).themes).toContain('fork');
  await solve(page);
  await page.goto('/puzzles/themes');
  await expect(page.getByTestId('theme-fork')).toContainText('1 tried · 100% right');
});

test('custom set: theme, range and count; progress is kept', async ({ page }) => {
  await page.goto('/puzzles/custom');
  await page.getByTestId('set-theme').selectOption('pin');
  await page.getByTestId('set-lo').selectOption('1200');
  await page.getByTestId('set-hi').selectOption('1600');
  await page.getByTestId('set-count-10').click();
  await page.getByTestId('set-create').click();
  await expect(page.getByTestId('puzzle-solve')).toHaveAttribute('data-source', /^set\//);
  await yours(page);
  const s = await state(page);
  expect(s.themes).toContain('pin');
  await solve(page);
  await page.getByTestId('puzzle-next').click();
  await page.goto('/puzzles/custom');
  await expect(page.getByTestId('set-row')).toContainText('1 of 10 done');
});

test('woodpecker: a fixed set, cycle 1 counts through it', async ({ page }) => {
  await page.goto('/puzzles/woodpecker');
  await page.getByTestId('wood-size-50').click();
  await page.getByTestId('wood-create').click();
  await expect(page.getByTestId('puzzle-solve')).toHaveAttribute('data-source', /^wood\//);
  await expect(page.getByTestId('puzzle-solve').locator('.ph h2')).toHaveText('Cycle 1');
  await expect(page.getByTestId('puzzle-progress')).toContainText('1 of 50');
  await expect(page.getByTestId('puzzle-timer')).toBeVisible();
  await solve(page);
  await page.getByTestId('puzzle-next').click();
  await expect(page.getByTestId('puzzle-progress')).toContainText('2 of 50');
});

test('blind tactics: the board stays put and clicking the answer scores', async ({ page }) => {
  await page.goto('/puzzles/blind');
  await page.getByTestId('blind-1').click();
  await page.getByTestId('blind-start').click();
  await expect(page.getByTestId('puzzle-blind')).toHaveAttribute('data-phase', 'ask', { timeout: 20_000 });
  await expect(page.getByTestId('blind-moves').locator('li')).toHaveCount(1);
  const ans = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="puzzle-board"]') as HTMLElement;
    return el.dataset.fen;
  });
  expect(ans).toBeTruthy();
  // the answer is the puzzle's second move; read it from the shard the page fetched
  const mv = await page.evaluate(() => (globalThis as unknown as { __rqBlind?: string }).__rqBlind);
  await page.locator('[data-sq="' + mv!.slice(0, 2) + '"]').click();
  await page.locator('[data-sq="' + mv!.slice(2, 4) + '"]').click();
  await expect(page.getByTestId('puzzle-blind')).toHaveAttribute('data-phase', 'right');
});

test('from your games: a found position plays as a puzzle where you move first', async ({ page }) => {
  await page.goto('/puzzles/mine');
  await expect(page.getByTestId('puzzle-mine')).toContainText('Review a game');
  await page.evaluate(() => {
    const doc = { v: 1, device: 'x', updated: Date.now(), rating: { r: 1500, rd: 350, vol: 0.06 }, themes: {}, log: [], runs: [], best: {}, daily: {}, sets: [], wood: [],
      mine: [{ id: 'gtest', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', moves: ['a1a8'], start: 0, rating: 0, rd: 0, themes: [], plays: 0, game: 'You vs Mara', from: 'You vs Mara, move 20', at: Date.now() }],
      prefs: { difficulty: 'normal', blind: 1, stormLen: 3 } };
    localStorage.setItem('rooq.puzzles.v1', JSON.stringify(doc));
  });
  await page.reload();
  await page.getByTestId('mine-start').click();
  await yours(page);
  await play(page, 'a1a8');
  await expect.poll(async () => (await state(page)).phase).toBe('solved');
  await expect(page.getByTestId('puzzle-info')).toContainText('You vs Mara, move 20');
});

test('puzzle pages: sidebar item, search finds the modes, credits name the data', async ({ page }) => {
  await page.getByTestId('nav-puzzles').click();
  await expect(page.getByTestId('puzzle-hub')).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('storm');
  await expect(page.getByTestId('search-results')).toContainText('Puzzle Storm');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/puzzles\/storm$/);
  await page.goto('/credits');
  await expect(page.locator('body')).toContainText('Lichess puzzle database');
});

for (const [w, h] of [[1440, 900], [1920, 1080]] as const) {
  test('puzzle screen at ' + w + ': board and panel end on one line, no page scroll', async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/puzzles/rated');
    await yours(page);
    const col = (await page.locator('.gs-col').boundingBox())!;
    const side = (await page.locator('.gs-side').boundingBox())!;
    expect(Math.abs(col.y + col.height - (side.y + side.height))).toBeLessThanOrEqual(1);
    expect(Math.abs(col.y - side.y)).toBeLessThanOrEqual(1);
    expect(col.y + col.height).toBeLessThanOrEqual(h);
    // 0.99: WebKit clips a fraction of a pixel at the button group's rounded edge
    await expect(page.getByTestId('puzzle-solution')).toBeInViewport({ ratio: 0.99 });
  });
}

test('the move list has the move that set the puzzle up, with the game\'s move numbers', async ({ page }) => {
  await page.goto('/puzzles/rated');
  await yours(page);
  const fen = await page.evaluate(() => (globalThis as unknown as { __rqSolver: { puzzle: { fen: string } } }).__rqSolver.puzzle.fen);
  const no = fen.split(' ')[5];
  await expect(page.getByTestId('puzzle-moves').locator('.n').first()).toHaveText(no);
  await expect(page.getByTestId('puzzle-moves').locator('.m.setup')).toHaveCount(1);
  await expect(page.getByTestId('puzzle-timer')).toBeVisible();
});

test('after a puzzle: analyse opens it on the analysis board; history keeps it to solve again', async ({ page }) => {
  await page.goto('/puzzles/rated');
  await solve(page);
  await page.getByTestId('puzzle-analyse').click();
  await expect(page).toHaveURL(/\/analysis/);
  await page.goto('/puzzles/history');
  await expect(page.getByTestId('puzzle-history').locator('button.row')).toHaveCount(1);
  await page.getByTestId('puzzle-history').locator('button.row').first().click();
  await expect(page.getByTestId('puzzle-solve')).toHaveAttribute('data-source', 'again');
  await solve(page);
});

test('custom sets: a weak theme that is also a quick set shows once', async ({ page }) => {
  await page.evaluate(() => {
    const st = { n: 4, ok: 1, g: { r: 1400, rd: 200, vol: 0.06 } };
    const doc = { v: 1, device: 'x', updated: Date.now(), rating: { r: 1500, rd: 350, vol: 0.06 }, themes: { fork: st }, log: [], runs: [], best: {}, daily: {}, sets: [], wood: [], mine: [], prefs: { difficulty: 'normal', blind: 1, stormLen: 3, dailyHard: false } };
    localStorage.setItem('rooq.puzzles.v1', JSON.stringify(doc));
  });
  await page.goto('/puzzles/custom');
  await expect(page.getByTestId('set-create')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Fork/ })).toHaveCount(1);
});

test('daily puzzle hard mode: one try, no hints', async ({ page }) => {
  await page.goto('/puzzles');
  await page.getByTestId('daily-hard').click();
  await page.getByTestId('daily-open').click();
  await yours(page);
  await expect(page.getByTestId('puzzle-hint')).toHaveCount(0);
  await expect(page.getByTestId('puzzle-hearts').locator('i')).toHaveCount(1);
  await wrong(page);
  await expect.poll(async () => (await state(page)).phase, { timeout: 8000 }).toBe('shown');
  await page.goto('/puzzles');
  await expect(page.getByTestId('daily-state')).toContainText('Missed today in hard mode');
});
