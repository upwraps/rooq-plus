import { expect, test, type Page } from '@playwright/test';

/** data that is not in the repository: tests that need it skip without it (see README) */
async function hasData(request: import('@playwright/test').APIRequestContext, url: string) {
  const r = await request.get(url);
  return r.ok() && !(r.headers()['content-type'] ?? '').includes('text/html');
}


test.setTimeout(150_000);

const TRAP = `[Event "Casual"]
[White "You"]
[Black "Bo"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1`;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

type S = { moves: string[]; ply: number; phase: string; id?: string; alsoGood?: string };
const state = (page: Page) => page.evaluate(() => {
  const s = (globalThis as unknown as { __rqSolver?: { puzzle: { moves: string[]; id: string } | null; ply: number; phase: string; alsoGood: string } }).__rqSolver;
  if (!s) return { moves: [], ply: -1, phase: 'none' } as S;
  return { moves: s.puzzle?.moves ?? [], ply: s.ply, phase: s.phase, id: s.puzzle?.id, alsoGood: s.alsoGood } as S;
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
  for (const k of [uci.slice(0, 2), uci.slice(2, 4)]) { const [x, y] = await sq(page, k); await page.mouse.click(x, y); await page.waitForTimeout(40); }
  if (uci[4]) await page.locator('.rq-promo-choice').nth('qnrb'.indexOf(uci[4])).click();
}
async function yours(page: Page) {
  await expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toBe('yours');
}
async function solve(page: Page) {
  for (let i = 0; i < 12; i++) {
    await expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toMatch(/yours|solved/);
    const s = await state(page);
    if (s.phase !== 'yours') break;
    await play(page, s.moves[s.ply]);
    // a click that lands while the board is still settling is tried once more
    const moved = await expect.poll(async () => (await state(page)).ply, { timeout: 3000 }).toBeGreaterThan(s.ply).then(() => true, () => false);
    if (!moved) { await play(page, s.moves[s.ply]); await expect.poll(async () => (await state(page)).ply, { timeout: 5000 }).toBeGreaterThan(s.ply); }
  }
  await expect.poll(async () => (await state(page)).phase, { timeout: 5000 }).toBe('solved');
}

const day = (n = 0) => { const d = new Date(Date.now() + n * 86_400_000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const sched = (due: number) => ({ due, s: 0, d: 0, el: 0, sch: 0, ls: 0, reps: 0, lapses: 0, st: 0 });
function card(id: string, fen: string, best: string, extra: Record<string, unknown> = {}) {
  return { id, src: 'game', fen, moves: [best], start: 0, ok: [], bad: [], themes: ['opening'], from: 'You vs Bo, move 1', played: 'f3', label: 'Mistake', at: Date.now() - 3_600_000, f: sched(Date.now() - 60_000), log: [], ...extra };
}
async function seed(page: Page, o: { cards?: unknown[]; acts?: Record<string, unknown>; themes?: Record<string, unknown> } = {}) {
  await page.goto('/');
  await page.evaluate((o) => {
    localStorage.clear();
    const cards = Object.fromEntries((o.cards ?? []).map((c) => [(c as { id: string }).id, c]));
    localStorage.setItem('rooq.deck.v1', JSON.stringify({ v: 1, device: 't', updated: 0, cards }));
    localStorage.setItem('rooq.loop.v1', JSON.stringify({ v: 1, device: 't', updated: 0, acts: o.acts ?? {}, used: {}, games: [], reminder: { on: false, at: '18:00' } }));
    if (o.themes) localStorage.setItem('rooq.puzzles.v1', JSON.stringify({ v: 1, themes: o.themes }));
  }, o);
  await page.reload();
}
const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

test('mistakes in a reviewed game go into the Mistake Deck by themselves, and come back there', async ({ page }) => {
  await page.goto('/review');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('rooq.review.v1', JSON.stringify({ nodes: 30000 })); indexedDB.deleteDatabase('rooq'); });
  await page.reload();
  await page.waitForSelector('.rq-piece');
  await page.getByTestId('tab-pgn').click();
  await page.getByTestId('review-pgn').fill(TRAP);
  await page.getByTestId('review-open').click();
  await expect(page.getByTestId('acc-white')).toHaveText(/^\d{1,3}\.\d$/, { timeout: 90_000 });
  await expect.poll(async () => Object.keys((await stored(page, 'rooq.deck.v1'))?.cards ?? {}).length, { timeout: 60_000 }).toBeGreaterThan(0);
  const deck = await stored(page, 'rooq.deck.v1');
  const cards = Object.values(deck.cards) as { id: string; src: string; fen: string; moves: string[]; bad: string[]; from: string; label: string; f: { due: number } }[];
  expect(cards.every((c) => c.src === 'game' && c.id.startsWith('g'))).toBe(true);
  // only White's moves (you): Nxf7 threw the game away
  expect(cards.some((c) => c.bad.includes('e5f7') && c.label === 'Blunder' && c.from === 'You vs Bo, move 5')).toBe(true);
  expect(cards.every((c) => /^You vs Bo, move \d+$/.test(c.from))).toBe(true);
  // the review counted once, for XP and the streak
  const loop = await stored(page, 'rooq.loop.v1');
  expect(loop.acts[day()].review).toBe(1);

  await page.goto('/learn/deck');
  await yours(page);
  const s = await state(page);
  const c = cards.find((x) => x.id === s.id)!;
  await expect(page.getByTestId('puzzle-from')).toContainText('You vs Bo');
  // the move from the game is known to be worse: no engine check, wrong at once
  await play(page, c.bad[0]);
  await expect.poll(async () => (await state(page)).phase, { timeout: 5000 }).toBe('wrong');
  // the result is kept when the card ends
  await page.getByTestId('puzzle-solution').click();
  await expect.poll(async () => ((await stored(page, 'rooq.deck.v1')).cards[c.id].log as unknown[]).length).toBe(1);
  const after = (await stored(page, 'rooq.deck.v1')).cards[c.id];
  expect(after.log[0].g).toBe(1);
  expect(after.f.due).toBeGreaterThan(Date.now());
});

test('a move as good as the best counts after an engine check; a worse one does not', async ({ page }) => {
  await seed(page, { cards: [card('ga', START, 'e2e4'), card('gb', START, 'e2e4', { at: Date.now() - 7_200_000, f: sched(Date.now() - 120_000) })], acts: { [day(-1)]: { step: 1 } } });
  await page.goto('/learn/deck');
  await yours(page);
  await expect(page.getByTestId('puzzle-progress')).toContainText('1 of 2');
  await play(page, 'd2d4');
  await expect.poll(async () => (await state(page)).phase, { timeout: 60_000 }).toBe('solved');
  expect((await state(page)).alsoGood).toBe('d4');
  await expect(page.getByTestId('puzzle-status')).toContainText('d4 is as good as the best move');
  const first = (await state(page)).id!;
  expect((await stored(page, 'rooq.deck.v1')).cards[first].ok).toContain('d2d4');
  await page.getByTestId('puzzle-next').click();
  await yours(page);
  await play(page, 'f2f3');
  await expect.poll(async () => (await state(page)).phase, { timeout: 60_000 }).toBe('wrong');
  const second = (await state(page)).id!;
  expect((await stored(page, 'rooq.deck.v1')).cards[second].bad).toContain('f2f3');
});

test('Today: first on Home while something is left, cards then targeted puzzles, the session shrinks', async ({ page, request }) => {
  test.skip(!(await hasData(request, '/puzzles/v1/index.json')), 'needs the puzzle packs');
  await seed(page, { cards: [card('ga', START, 'e2e4', { themes: [] })], acts: { [day(-1)]: { step: 1 } }, themes: { pin: { n: 10, ok: 2, g: { r: 1500, rd: 350, vol: 0.06 } } } });
  // the Daily Session is the first thing on Home
  await expect(page.locator('.hm > :first-child')).toHaveAttribute('data-testid', 'home-today');
  await expect(page.getByTestId('home-today-part')).toHaveCount(4);
  await expect(page.locator('[data-testid="home-today-part"][data-part="cards"]')).toContainText('1 card due');
  await expect(page.locator('[data-testid="home-today-part"][data-part="puzzles"]')).toContainText('5 puzzles: pin');
  await page.getByTestId('home-today-start').click();
  await expect(page).toHaveURL(/\/today#cards$/);
  await yours(page);
  await solve(page);
  await page.getByTestId('puzzle-next').click().catch(() => {});
  await expect(page.getByTestId('puzzle-then')).toContainText('Next: 5 puzzles: pin');
  await page.getByTestId('puzzle-then').click();
  await expect(page).toHaveURL(/\/today#puzzles$/);
  await expect(page.getByTestId('puzzle-solve')).toHaveAttribute('data-source', 'today');
  await solve(page);
  await page.goto('/today');
  await expect(page.locator('[data-testid="today-part"][data-part="cards"]')).toHaveAttribute('data-done', '1');
  await expect(page.locator('[data-testid="today-part"][data-part="puzzles"]')).toContainText('4 puzzles: pin');
  await expect(page.getByTestId('today-weak').first()).toContainText('Pin');
});

test('Progress: XP by day, the streak with an earned freeze, the mastery map, one optional reminder', async ({ page, context }) => {
  const acts: Record<string, unknown> = {};
  for (let i = 9; i >= 2; i--) acts[day(-i)] = { step: 2 };
  acts[day(-1)] = {};
  acts[day()] = { step: 1, card: 5, solved: 4 };
  void context;
  // headless browsers say no to notifications: stand in for the browser's own
  await page.addInitScript(() => {
    class N { static permission = 'default'; static async requestPermission() { N.permission = 'granted'; return 'granted'; } constructor() { (globalThis as unknown as { __notes: number }).__notes = ((globalThis as unknown as { __notes?: number }).__notes ?? 0) + 1; } }
    (globalThis as unknown as { Notification: unknown }).Notification = N;
  });
  await seed(page, { acts, themes: { fork: { n: 20, ok: 19, g: { r: 1500, rd: 350, vol: 0.06 } } } });
  await page.goto('/progress');
  await expect(page.getByTestId('nav-progress')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('xp-today')).toHaveText('32 XP');
  // 8 days, a missed day covered by the freeze the 7th day earned, then today
  await expect(page.getByTestId('streak-days')).toHaveText('9 days');
  await expect(page.getByTestId('streak-freezes')).toHaveText('0 of 3');
  await expect(page.getByTestId('skill')).not.toHaveCount(0);
  await expect(page.locator('[data-testid="skill"][data-skill="fork"]')).toHaveAttribute('data-level', '1');
  await page.getByTestId('reminder-on').click();
  await expect.poll(async () => (await stored(page, 'rooq.loop.v1')).reminder.on).toBe(true);
  await page.getByTestId('reminder-at').selectOption('20:00');
  await expect.poll(async () => (await stored(page, 'rooq.loop.v1')).reminder.at).toBe('20:00');
  await page.locator('[data-testid="skill"][data-skill="fork"]').click();
  await expect(page).toHaveURL(/\/puzzles\/theme\/fork$/);
});

test('a missed rated puzzle becomes a card; streak runs do not', async ({ page, request }) => {
  test.skip(!(await hasData(request, '/puzzles/v1/index.json')), 'needs the puzzle packs');
  await seed(page);
  await page.goto('/puzzles/rated');
  await yours(page);
  const w = await page.evaluate(() => (globalThis as unknown as { __rqSolver: { anyWrong(): string } }).__rqSolver.anyWrong());
  const id = (await state(page)).id!;
  await play(page, w);
  await expect.poll(async () => (await state(page)).phase, { timeout: 5000 }).toBe('wrong');
  await page.getByTestId('puzzle-solution').click();
  await expect.poll(async () => Object.keys((await stored(page, 'rooq.deck.v1'))?.cards ?? {}), { timeout: 10_000 }).toContain('p' + id);
  const c = (await stored(page, 'rooq.deck.v1')).cards['p' + id];
  expect(c.src).toBe('puzzle');
  expect(c.from).toBe('Rated puzzle');
});
