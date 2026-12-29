import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { Position } from '../packages/rules/src/index';

/** stand-in for the lichess tablebase: White to move is winning, Black answers with its first legal move; a white queen on the 8th rank "lets the win go" */
async function fakeTablebase(page: Page) {
  await page.route('https://tablebase.lichess.ovh/**', async (route) => {
    const fen = new URL(route.request().url()).searchParams.get('fen')!;
    const pos = Position.fromFen(fen);
    const moves = pos.legalCodes().map((c) => ({ uci: pos.uci(c), san: pos.uci(c), category: 'loss', dtz: 1, dtm: 3, checkmate: false, stalemate: false }));
    const white = fen.split(' ')[1] === 'w';
    const lost = !white && fen.split(' ')[0].split('/')[0].includes('Q');
    const category = white ? 'win' : lost ? 'draw' : 'loss';
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ category, dtz: 9, dtm: 17, checkmate: false, stalemate: false, moves }) });
  });
}

type Win = { __rqLesson?: { step: { t: string; id: string; squares?: string[]; options?: { ok: boolean }[] }; done: boolean; k: number }; __rqSolver?: { phase: string; ply: number; puzzle: { moves: string[] } | null; move(u: string): boolean } };

/** answer whatever step is on screen correctly, then press Continue */
async function solveStep(page: Page, next = true) {
  const kind = await page.getByTestId('lesson').getAttribute('data-kind');
  if (kind === 'squares') {
    const sq = await page.evaluate(() => (globalThis as unknown as Win).__rqLesson!.step.squares!);
    for (const s of sq) await page.locator('[data-testid="learn-board"] .cell[data-sq="' + s + '"]').click();
  } else if (kind === 'choose') {
    await page.locator('[data-testid="lesson-option"][data-ok="1"]').first().click();
  } else if (kind === 'find') {
    for (let i = 0; i < 12; i++) {
      await page.waitForFunction(() => { const s = (globalThis as unknown as Win).__rqSolver; return !!s && (s.phase === 'yours' || s.phase === 'solved'); });
      const ph = await page.evaluate(() => { const s = (globalThis as unknown as Win).__rqSolver!; if (s.phase === 'yours') s.move(s.puzzle!.moves[s.ply]); return s.phase; });
      if (ph === 'solved') break;
      await page.waitForTimeout(80);
    }
  }
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-done', '1');
  if (next) await page.getByTestId('lesson-continue').click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('rq-init')) { localStorage.clear(); sessionStorage.setItem('rq-init', '1'); } });
});

test('Learn is in the sidebar, and the hub shows the path, endgames and visualisation', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-learn').click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByTestId('learn-hub')).toBeVisible();
  await expect(page.getByTestId('learn-unit')).toHaveCount(5);
  await expect(page.getByTestId('learn-lesson').first()).toHaveAttribute('data-state', 'open');
  await expect(page.locator('[data-testid="learn-lesson"][data-lesson="u0-rook"]')).toHaveAttribute('data-state', 'locked');
  await expect(page.getByTestId('learn-endgame')).toHaveCount(9);
  await expect(page.locator('[data-testid="learn-drill"][data-drill="coords"]')).toHaveAttribute('data-open', '1');
  await expect(page.locator('[data-testid="learn-drill"][data-drill="colours"]')).toHaveAttribute('data-open', '0');
  await expect(page.getByTestId('learn-testout').first()).toBeVisible();
});

test('the first lesson runs start to finish and opens the next one', async ({ page }) => {
  await page.goto('/learn');
  await page.getByTestId('learn-start').click();
  await expect(page).toHaveURL(/\/learn\/lesson\/u0-board$/);
  for (let i = 0; i < 20; i++) {
    if (await page.getByTestId('lesson-summary').isVisible()) break;
    const kind = await page.getByTestId('lesson').getAttribute('data-kind');
    if (kind === 'idea') await page.getByTestId('lesson-continue').click();
    else await solveStep(page);
  }
  await expect(page.getByTestId('lesson-status')).toContainText(/Lesson (done|mastered)/);
  await expect(page.getByTestId('lesson-summary')).toContainText('/');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rooq.learn.v1') ?? '{}'));
  expect(saved.v).toBe(1);
  expect(saved.lessons['u0-board'].times).toBe(1);
  await page.getByTestId('lesson-next').click();
  await expect(page).toHaveURL(/u0-rook$/);
  await page.getByTestId('lesson-back').click();
  await expect(page.locator('[data-testid="learn-lesson"][data-lesson="u0-board"]')).toHaveAttribute('data-state', 'ok');
  await expect(page.locator('[data-testid="learn-lesson"][data-lesson="u0-rook"]')).toHaveAttribute('data-state', 'open');
});

test('a wrong square counts as a miss, and Show the answer marks the rest', async ({ page }) => {
  await page.goto('/learn/lesson/u0-rook');
  await page.getByTestId('lesson-continue').click();
  await page.getByTestId('lesson-continue').click();
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-kind', 'squares');
  await page.locator('[data-testid="learn-board"] .cell[data-sq="a1"]').click();
  await expect(page.getByTestId('lesson-head')).toHaveText('Not right');
  await expect(page.getByTestId('lesson-status')).toContainText('That is a1');
  await page.getByTestId('lesson-solution').click();
  await expect(page.getByTestId('lesson-head')).toHaveText('The answer');
  await expect(page.getByTestId('lesson-continue')).toBeVisible();
});

test('a wrong move in a find step can be retried, and the solution shown', async ({ page }) => {
  await page.goto('/learn/lesson/u1-back');
  await page.getByTestId('lesson-continue').click();
  await solveStep(page);
  await page.waitForFunction(() => (globalThis as unknown as Win).__rqSolver?.phase === 'yours');
  await page.evaluate(() => { const s = (globalThis as unknown as Win & { __rqSolver: { anyWrong(): string } }).__rqSolver; s.move(s.anyWrong()); });
  await expect(page.getByTestId('lesson-retry')).toBeVisible();
  await expect(page.getByTestId('lesson-head')).toHaveText('Not right');
  await page.getByTestId('lesson-retry').click();
  await page.getByTestId('lesson-hint').click();
  await page.getByTestId('lesson-solution').click();
  await expect(page.getByTestId('lesson-head')).toHaveText('The answer');
  await expect(page.getByTestId('lesson-analyse')).toBeVisible();
  await expect(page.getByTestId('lesson-playout')).toBeVisible();
});

test('choose: a wrong answer says why, the right one ends the step', async ({ page }) => {
  await page.goto('/learn/lesson/u0-mate');
  await page.getByTestId('lesson-continue').click();
  await page.getByTestId('lesson-continue').click();
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-kind', 'choose');
  await page.locator('[data-testid="lesson-option"][data-ok="0"]').first().click();
  await expect(page.getByTestId('lesson-head')).toHaveText('Not right');
  await expect(page.getByTestId('lesson-status')).toContainText('?');
  await page.locator('[data-testid="lesson-option"][data-ok="1"]').click();
  // a miss without a hint is a second try, not help; the map says the same
  await expect(page.getByTestId('lesson-head')).toHaveText('Right, on another try');
  await expect(page.getByTestId('lesson-why')).toBeVisible();
  await expect(page.locator('[data-testid="lesson-map"] li[data-state="retry"]')).toHaveCount(1);
});

test('the lesson map stays on screen after a right answer, and one progress counter is shown', async ({ page }) => {
  await page.goto('/learn/lesson/u1-back');
  await page.getByTestId('lesson-continue').click();
  await solveStep(page, false);
  await expect(page.getByTestId('lesson-map')).toBeVisible();
  await expect(page.locator('[data-testid="lesson-map"] li[data-state="ok"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="lesson-map"] li[data-state="seen"]')).toHaveCount(1);
  await expect(page.getByTestId('lesson-count')).toHaveCount(0);
});

test('Analyse leaves the lesson and Back to the lesson returns to the same step', async ({ page }) => {
  await page.goto('/learn/lesson/u1-back');
  await page.getByTestId('lesson-continue').click();
  await solveStep(page);
  await solveStep(page, false);
  const k = await page.evaluate(() => (globalThis as unknown as Win).__rqLesson!.k);
  await page.getByTestId('lesson-analyse').click();
  await expect(page).toHaveURL(/\/analysis/);
  await expect(page.getByTestId('nav-learn')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('back-to-lesson').click();
  await expect(page).toHaveURL(/u1-back$/);
  expect(await page.evaluate(() => (globalThis as unknown as Win).__rqLesson!.k)).toBe(k);
});

test('Play this out opens the play setup from the lesson position', async ({ page }) => {
  await page.goto('/learn/lesson/u4-white');
  await page.getByTestId('lesson-continue').click();
  await solveStep(page, false);
  await page.getByTestId('lesson-playout').click();
  await expect(page).toHaveURL(/\/play$/);
});

test('an opening line step accepts another good move and names the line move', async ({ page }) => {
  // "As White: develop a piece." accepts other developing moves and names Bc4
  await page.goto('/learn/lesson/u4-develop');
  await page.getByTestId('lesson-continue').click();
  await solveStep(page);
  await page.waitForFunction(() => (globalThis as unknown as Win).__rqSolver?.phase === 'yours');
  const alt = await page.evaluate(() => { const s = (globalThis as unknown as Win & { __rqSolver: { alts: string[]; move(u: string): boolean } }).__rqSolver; const a = s.alts[0]; if (a) s.move(a); return a ?? ''; });
  test.skip(!alt, 'no other move within tolerance in this position');
  await expect(page.getByTestId('lesson-head')).toHaveText('Also good');
  await expect(page.getByTestId('lesson-status')).toContainText('but here we play Bc4');
});

test('a named opening accepts only its own move', async ({ page }) => {
  await page.goto('/learn/lesson/u4-white');
  await page.getByTestId('lesson-continue').click();
  await page.waitForFunction(() => (globalThis as unknown as Win).__rqSolver?.phase === 'yours');
  const alts = await page.evaluate(() => (globalThis as unknown as Win & { __rqSolver: { alts: string[] } }).__rqSolver.alts.length);
  expect(alts).toBe(0);
});

test('endgame against the tablebase: moves count, a losing move can be taken back', async ({ page }) => {
  await fakeTablebase(page);
  await page.goto('/learn/lesson/u1-kq');
  await page.getByTestId('lesson-continue').click();
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-kind', 'play');
  await expect(page.getByTestId('lesson-head')).toHaveText('Mate the king.');
  await expect(page.getByTestId('lesson-status')).toContainText('The other side defends as well as it can.');
  await expect(page.getByTestId('play-moves')).toContainText('0 moves played');
  const box = (await page.locator('[data-testid="learn-board"] .board-host').boundingBox())!;
  const sq = (s: string) => ({ x: box.x + (s.charCodeAt(0) - 97 + 0.5) * box.width / 8, y: box.y + (8 - +s[1] + 0.5) * box.height / 8 });
  await page.mouse.click(sq('d1').x, sq('d1').y);
  await page.mouse.click(sq('a4').x, sq('a4').y);
  await expect(page.getByTestId('play-moves')).toContainText('1 move played');
  await page.waitForFunction(() => (globalThis as unknown as { __rqLesson: { game: { phase: string } } }).__rqLesson.game.phase === 'yours');
  await page.mouse.click(sq('a4').x, sq('a4').y);
  await page.mouse.click(sq('a8').x, sq('a8').y);
  await expect(page.getByTestId('lesson-takeback')).toBeVisible();
  await expect(page.getByTestId('lesson-head')).toHaveText('That throws the win away');
  await page.getByTestId('lesson-takeback').click();
  await expect(page.getByTestId('play-moves')).toContainText('1 move played');
});

test('holding a draw: the other side is the one that attacks', async ({ page }) => {
  await fakeTablebase(page);
  await page.goto('/learn/lesson/e-hold');
  await page.getByTestId('lesson-continue').click();
  await expect(page.getByTestId('lesson-status')).toContainText('The other side attacks as well as it can.');
});

test('coordinates drill: the named square scores', async ({ page }) => {
  await page.goto('/learn/drill/coords');
  await page.getByTestId('drill-start').click();
  for (let i = 0; i < 3; i++) {
    const t = (await page.getByTestId('drill-prompt').textContent())!.replace('Click ', '').trim();
    await page.locator('[data-testid="learn-board"] .cell[data-sq="' + t + '"]').click();
    await expect(page.getByTestId('drill-score')).toContainText((i + 1) + ' right');
  }
  await page.getByTestId('drill-stop').click();
  await expect(page.getByTestId('drill')).toHaveAttribute('data-phase', 'over');
  await expect(page.getByTestId('drill-best')).toContainText('Best 3');
});

test('square colours drill: the board is hidden and the answers count', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rooq.learn.v1', JSON.stringify({ v: 1, device: 't', updated: 1, lessons: {}, cards: {}, drills: { coords: { best: 15, runs: [] }, 'coords-black': { best: 15, runs: [] } }, endgames: {} })));
  await page.goto('/learn/drill/colours');
  await page.getByTestId('drill-start').click();
  await expect(page.getByTestId('drill-veil')).toBeVisible();
  const sq = (await page.getByTestId('drill-square').textContent())!.trim();
  const dark = (sq.charCodeAt(0) - 96 + +sq[1]) % 2 === 0;
  await page.getByTestId(dark ? 'drill-dark' : 'drill-light').click();
  await expect(page.getByTestId('drill-score')).toContainText('1 right');
});

test('hang check: picking the hanging pieces and checking scores the position', async ({ page }) => {
  await page.goto('/learn/drill/hang');
  await page.getByTestId('drill-start').click();
  const pack = await page.evaluate(() => fetch('/learn/v1/pack.json').then((r) => r.json()));
  const fen = await page.getByTestId('learn-board').getAttribute('data-fen');
  const item = pack.drills.hang.find((h: { fen: string }) => h.fen === fen);
  for (const s of item.hanging) await page.locator('[data-testid="learn-board"] .cell[data-sq="' + s + '"]').click();
  await page.getByTestId('drill-check').click();
  await expect(page.getByTestId('drill-prompt')).toHaveText('Right');
  await expect(page.getByTestId('drill-score')).toContainText('1 right');
});

test('Home has a Learn row that opens the next lesson', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('home-learn')).toBeVisible();
  await page.getByTestId('home-learn-start').click();
  await expect(page).toHaveURL(/\/learn\/lesson\/u0-board$/);
});

test('review: exercises from a finished lesson come back when due', async ({ page }) => {
  const pack = JSON.parse(readFileSync('packages/web/public/learn/v1/pack.json', 'utf8'));
  const ids: string[] = pack.units[1].lessons[0].steps.filter((s: { t: string }) => s.t !== 'idea').slice(0, 2).map((s: { id: string }) => s.id);
  const cards = Object.fromEntries(ids.map((id) => [id, { lesson: 'u1-back', level: 0, due: 1, at: 1 }]));
  await page.addInitScript((cards) => localStorage.setItem('rooq.learn.v1', JSON.stringify({ v: 1, device: 't', updated: 1, lessons: { 'u1-back': { first: 1, last: 1, times: 1, right: 1, of: 2, best: 0.5 } }, cards, drills: {}, endgames: {} })), cards);
  await page.goto('/learn');
  await expect(page.getByTestId('learn-due')).toHaveText('2');
  await page.getByTestId('learn-review').click();
  await expect(page).toHaveURL(/\/learn\/review$/);
  await solveStep(page);
  await solveStep(page);
  await expect(page.getByTestId('lesson-status')).toContainText('Practice done');
});

test('a checkpoint starts with what it asks, and a failed one offers the missed ones again', async ({ page }) => {
  await page.goto('/learn/lesson/u1-check');
  await expect(page.getByTestId('lesson-intro')).toBeVisible();
  await expect(page.getByTestId('lesson-head')).toContainText('Get 8 right first time');
  await page.getByTestId('lesson-begin').click();
  for (let i = 0; i < 10; i++) {
    await page.waitForFunction(() => (globalThis as unknown as Win).__rqSolver?.phase === 'yours');
    if (i < 3) await page.getByTestId('lesson-solution').click();
    else await solveStep(page, false);
    await expect(page.getByTestId('lesson')).toHaveAttribute('data-done', '1');
    await page.getByTestId('lesson-continue').click();
  }
  await expect(page.getByTestId('lesson-status')).toContainText('Test not passed');
  await page.getByTestId('lesson-retry-missed').click();
  // the map keeps all ten, with the retried ones still to do
  await expect(page.locator('[data-testid="lesson-map"] li')).toHaveCount(10);
  await expect(page.locator('[data-testid="lesson-map"] li[data-state="cur"]')).toHaveCount(1);
  for (let i = 0; i < 3; i++) {
    await solveStep(page, false);
    await page.getByTestId('lesson-continue').click();
  }
  // retries are not first-time answers
  await expect(page.getByTestId('lesson-score-line')).toHaveText('7 right first time, 3 more on the retry. A pass needs 8 first time.');
  await expect(page.getByTestId('lesson-status')).toContainText('Test not passed');
});
