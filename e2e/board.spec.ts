import { expect, test, type Page } from '@playwright/test';

// Interactive vectors from docs/cleanroom/chessground/spec.md section 21, on a 400x400 board at (0,0).

const C = (k: string, side: 'white' | 'black' = 'white'): [number, number] => {
  const f = k.charCodeAt(0) - 97, r = +k[1] - 1;
  return side === 'white' ? [f * 50 + 25, (7 - r) * 50 + 25] : [(7 - f) * 50 + 25, r * 50 + 25];
};

async function mount(page: Page, opts: object) {
  await page.evaluate((o) => window.mount(o as never), opts);
  await page.waitForTimeout(30);
}
const log = (page: Page) => page.evaluate(() => window.log);
const names = async (page: Page) => (await log(page)).map((e) => e[0]);
const fen = (page: Page) => page.evaluate(() => window.board.getFen());
const sel = (page: Page) => page.evaluate(() => window.board.selectedKey ?? null);
async function click(page: Page, k: string) {
  const [x, y] = C(k);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(20);
}
async function drag(page: Page, a: string | [number, number], b: string | [number, number]) {
  const [x1, y1] = typeof a === 'string' ? C(a) : a;
  const [x2, y2] = typeof b === 'string' ? C(b) : b;
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.waitForTimeout(20);
  await page.mouse.move(x2, y2, { steps: 6 });
  await page.waitForTimeout(40);
  await page.mouse.up();
  await page.waitForTimeout(20);
}
const GAME = { moves: { free: false, player: 'white' }, turn: 'white', legalObj: { e2: ['e3', 'e4'], d2: ['d3', 'd4'], g1: ['f3', 'h3'] }, motion: { ms: 200 } };

test.beforeEach(async ({ page }) => {
  await page.goto('/harness/index.html');
  await page.waitForSelector('body[data-ready="1"]');
});

test('geometry: point to square, both orientations (1, 2)', async ({ page }) => {
  const r = await page.evaluate(() => [window.board.squareAt(0, 0), window.board.squareAt(399, 399), window.board.squareAt(400, 200) ?? null, window.board.squareAt(-1, 10) ?? null]);
  expect(r).toEqual(['a8', 'h1', null, null]);
  await mount(page, { orientation: 'black' });
  expect(await page.evaluate(() => [window.board.squareAt(0, 0), window.board.squareAt(399, 399)])).toEqual(['h1', 'a8']);
});

test('scroll clears the cached rectangle (5)', async ({ page }) => {
  await page.evaluate(() => { const b = document.getElementById('b')!; b.style.top = '300px'; });
  await page.evaluate(() => window.board.squareAt(10, 10));
  await page.evaluate(() => window.scrollTo(0, 100));
  await page.waitForFunction(() => window.scrollY === 100);
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => window.board.squareAt(225, 300 - 100 + 325))).toBe('e2');
});

test('click-click move, events and animation (6, 7)', async ({ page }) => {
  await mount(page, GAME);
  await click(page, 'e2');
  expect(await sel(page)).toBe('e2');
  await expect(page.locator('.rq-mark.dest')).toHaveCount(2);
  await page.evaluate(() => (window.log = []));
  await click(page, 'e4');
  await page.waitForTimeout(60);
  const moving = await page.locator('.rq-piece.moving').count();
  expect(moving).toBe(1);
  await page.waitForTimeout(250);
  expect(await names(page)).toEqual(['press', 'moved', 'changed', 'userMove']);
  const um = (await log(page)).find((e) => e[0] === 'userMove')!;
  expect(um.slice(1, 3)).toEqual(['e2', 'e4']);
  expect((um[3] as { premove: boolean }).premove).toBe(false);
  expect(await page.evaluate(() => window.board.turn)).toBe('black');
  expect(await sel(page)).toBeNull();
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  await expect(page.locator('.rq-mark.last')).toHaveCount(2);
});

test('switch selection, illegal click, toggle off (8, 9, 10)', async ({ page }) => {
  await mount(page, GAME);
  await click(page, 'e2');
  await click(page, 'd2');
  expect(await sel(page)).toBe('d2');
  await click(page, 'e5');
  expect(await sel(page)).toBeNull();
  await click(page, 'e2');
  await click(page, 'e2');
  expect(await sel(page)).toBeNull();
});

test('enemy piece is not selectable on your turn (12)', async ({ page }) => {
  await mount(page, GAME);
  await click(page, 'e7');
  expect(await sel(page)).toBeNull();
});

test('drag legal: instant, last move was a drag (19)', async ({ page }) => {
  await mount(page, GAME);
  await drag(page, 'e2', 'e4');
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  await expect(page.locator('.rq-piece.moving')).toHaveCount(0);
  await page.waitForTimeout(20);
  expect(await names(page)).toContain('userMove');
});

test('drag illegal snaps back, off board snaps back, trash deletes (20, 21, 22)', async ({ page }) => {
  await mount(page, GAME);
  await drag(page, 'e2', 'e5');
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  expect(await sel(page)).toBeNull();
  await drag(page, 'e2', [460, 325]);
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  expect(await sel(page)).toBeNull();
  await mount(page, { drag: { trashOffBoard: true } });
  await drag(page, 'e2', [460, 325]);
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPP1PPP/RNBQKBNR');
  await page.waitForTimeout(20);
  expect(await names(page)).toContain('changed');
  expect(await names(page)).not.toContain('moved');
});

test('drag away and back deselects; dragged piece is centred on the pointer (23, 24, 27)', async ({ page }) => {
  await mount(page, GAME);
  const [x, y] = C('e2');
  await page.mouse.move(x - 20, y);
  await page.mouse.down();
  await page.mouse.move(x - 20, y - 60, { steps: 4 });
  await page.waitForTimeout(40);
  const box = await page.locator('.rq-piece.dragging').boundingBox();
  expect(Math.round(box!.x + box!.width / 2)).toBe(x - 20);
  expect(Math.round(box!.y + box!.height / 2)).toBe(y - 60);
  await expect(page.locator('.rq-piece.ghost')).toBeVisible();
  await page.mouse.move(x, y, { steps: 4 });
  await page.waitForTimeout(40);
  await page.mouse.up();
  await page.waitForTimeout(20);
  expect(await sel(page)).toBeNull();
});

test('host removes the dragged piece: drag cancelled (25)', async ({ page }) => {
  await mount(page, GAME);
  const [x, y] = C('e2');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 40, { steps: 3 });
  await page.evaluate(() => window.board.set({ fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPP1PPP/RNBQKBNR' }));
  await page.waitForTimeout(50);
  await page.mouse.up();
  expect(await sel(page)).toBeNull();
  await expect(page.locator('.rq-piece.dragging')).toHaveCount(0);
});

test('castling by king step and king onto rook (30, 31)', async ({ page }) => {
  for (const target of ['g1', 'h1']) {
    await mount(page, { fen: 'r3k2r/8/8/8/8/8/8/R3K2R', moves: { free: false, player: 'white' }, turn: 'white', legalObj: { e1: ['f1', 'g1', 'h1'] } });
    await click(page, 'e1');
    await click(page, target);
    await page.waitForTimeout(260);
    expect(await fen(page)).toBe('r3k2r/8/8/8/8/8/8/R4RK1');
    const marks = await page.locator('.rq-mark.last').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.transform));
    expect(marks.sort()).toEqual(['translate(200px, 350px)', 'translate(300px, 350px)'].sort());
  }
});

test('king-onto-rook off trims the rook square (32)', async ({ page }) => {
  await mount(page, { fen: 'r3k2r/8/8/8/8/8/8/R3K2R', moves: { free: false, player: 'white', kingOntoRook: false }, turn: 'white', legalObj: { e1: ['f1', 'g1', 'h1'] } });
  await click(page, 'e1');
  await expect(page.locator('.rq-mark.dest')).toHaveCount(2);
});

test('en passant removes the victim (33)', async ({ page }) => {
  await mount(page, { fen: '8/8/8/3pP3/8/8/8/8', moves: { free: false, player: 'white' }, turn: 'white', legalObj: { e5: ['d6', 'e6'] } });
  await drag(page, 'e5', 'd6');
  expect(await fen(page)).toBe('8/8/3P4/8/8/8/8/8');
});

test('built-in promotion chooser then piece swap (34, 17.2)', async ({ page }) => {
  await mount(page, { fen: '8/4P3/8/8/8/8/8/8', moves: { free: false, player: 'white' }, turn: 'white', legalObj: { e7: ['e8'] } });
  await drag(page, 'e7', 'e8');
  const choice = page.evaluate(() => window.board.askPromotion('e8', 'white'));
  await page.locator('.rq-promo-choice').nth(1).click();
  expect(await choice).toBe('knight');
  await page.evaluate(() => window.board.diff({ e8: { role: 'knight', color: 'white' } }));
  await page.waitForTimeout(260);
  expect(await fen(page)).toBe('4N3/8/8/8/8/8/8/8');
});

test('duration under 70 ms means no animation (35)', async ({ page }) => {
  await mount(page, { ...GAME, motion: { ms: 60 } });
  await click(page, 'e2');
  await click(page, 'e4');
  await expect(page.locator('.rq-piece.moving')).toHaveCount(0);
});

test('host position slides; flip mid-animation lands pieces (36, 39)', async ({ page }) => {
  await mount(page, { motion: { ms: 200 } });
  await page.evaluate(() => window.board.set({ fen: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R' }));
  await page.waitForTimeout(40);
  await expect(page.locator('.rq-piece.moving')).toHaveCount(1);
  await page.evaluate(() => window.board.flip());
  await expect(page.locator('.rq-piece.moving')).toHaveCount(0);
  expect(await page.evaluate(() => window.board.orientation)).toBe('black');
});

test('premoves: set, cancel by empty click, play, reject (41, 44, 48, 49)', async ({ page }) => {
  const PRE = { moves: { free: false, player: 'white' }, turn: 'black' };
  await mount(page, PRE);
  await click(page, 'e2');
  await expect(page.locator('.rq-mark.pdest')).toHaveCount(4);
  await click(page, 'e4');
  expect(await page.evaluate(() => window.board.queuedPremove)).toEqual(['e2', 'e4']);
  await expect(page.locator('.rq-mark.pre')).toHaveCount(2);
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  await click(page, 'h5');
  expect(await page.evaluate(() => window.board.queuedPremove ?? null)).toBeNull();
  await page.waitForTimeout(10);
  expect(await names(page)).toContain('premoveUnset');

  await click(page, 'e2');
  await click(page, 'e4');
  const ok = await page.evaluate(() => {
    window.board.set({ turn: 'white', moves: { legal: new Map([['e2', ['e3', 'e4']]]) } });
    return window.board.playPremove();
  });
  expect(ok).toBe(true);
  await page.waitForTimeout(260);
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');

  await mount(page, PRE);
  await click(page, 'e2');
  await click(page, 'e4');
  const bad = await page.evaluate(() => {
    window.board.set({ turn: 'white', moves: { legal: new Map([['e2', ['e3']]]) } });
    return window.board.playPremove();
  });
  expect(bad).toBe(false);
  await expect(page.locator('.rq-mark.pre')).toHaveCount(0);
});

test('premove survives ctrl+right drawing, not plain right drawing (46, 47)', async ({ page }) => {
  await mount(page, { moves: { free: false, player: 'white' }, turn: 'black' });
  await click(page, 'e2');
  await click(page, 'e4');
  const [x, y] = C('d4');
  await page.keyboard.down('Control');
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await page.keyboard.up('Control');
  expect(await page.evaluate(() => window.board.queuedPremove)).toEqual(['e2', 'e4']);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  expect(await page.evaluate(() => window.board.queuedPremove ?? null)).toBeNull();
});

async function rdrag(page: Page, a: string, b: string | [number, number], mods: string[] = []) {
  for (const m of mods) await page.keyboard.down(m);
  const [x1, y1] = C(a);
  const [x2, y2] = typeof b === 'string' ? C(b) : b;
  await page.mouse.move(x1, y1);
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(30);
  await page.mouse.move(x2, y2, { steps: 5 });
  await page.waitForTimeout(40);
  await page.mouse.up({ button: 'right' });
  for (const m of mods) await page.keyboard.up(m);
  await page.waitForTimeout(20);
}
const shapes = (page: Page) => page.evaluate(() => window.board.userShapes);

test('arrows: draw, toggle, recolour, circle, clear (53, 54, 55, 57, 62)', async ({ page }) => {
  await rdrag(page, 'e2', 'e4');
  expect(await shapes(page)).toEqual([{ orig: 'e2', dest: 'e4', brush: 'green' }]);
  await expect(page.locator('.rq-ink.above line')).toHaveCount(1);
  await rdrag(page, 'e2', 'e4', ['Shift']);
  expect(await shapes(page)).toEqual([{ orig: 'e2', dest: 'e4', brush: 'red' }]);
  await rdrag(page, 'e2', 'e4', ['Shift']);
  expect(await shapes(page)).toEqual([]);
  await rdrag(page, 'd4', 'd4');
  expect(await shapes(page)).toEqual([{ orig: 'd4', brush: 'green' }]);
  await rdrag(page, 'e2', 'e4', ['Alt']);
  expect((await shapes(page)).at(-1)!.brush).toBe('blue');
  await click(page, 'e5');
  expect(await shapes(page)).toEqual([]);
});

test('snap to lines and knight jumps, freehand after leaving the board (58, 59, 60)', async ({ page }) => {
  await rdrag(page, 'a1', 'b4');
  const s = (await shapes(page))[0];
  expect(s.dest).not.toBe('b4');
  await page.evaluate(() => window.board.setShapes([]));
  const [x1, y1] = C('a1');
  await page.mouse.move(x1, y1);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(460, 300, { steps: 4 });
  await page.waitForTimeout(40);
  const [x2, y2] = C('b4');
  await page.mouse.move(x2, y2, { steps: 4 });
  await page.waitForTimeout(40);
  await page.mouse.up({ button: 'right' });
  expect(await shapes(page)).toEqual([{ orig: 'a1', dest: 'b4', brush: 'green' }]);
  await rdrag(page, 'e2', [460, 300]);
  expect((await shapes(page)).length).toBe(1);
});

test('right-click while dragging cancels the drag (26)', async ({ page }) => {
  await mount(page, GAME);
  const [x, y] = C('e2');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 60, { steps: 3 });
  await page.waitForTimeout(30);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await page.mouse.up();
  await page.waitForTimeout(30);
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  expect(await shapes(page)).toEqual([]);
});

test('view-only ignores presses but animates (73) and stop freezes input (74)', async ({ page }) => {
  await mount(page, { readOnly: true });
  await click(page, 'e2');
  expect(await sel(page)).toBeNull();
  await page.evaluate(() => window.board.set({ fen: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R' }));
  await page.waitForTimeout(40);
  await expect(page.locator('.rq-piece.moving')).toHaveCount(1);
  await mount(page, GAME);
  await page.evaluate(() => window.board.stop());
  await click(page, 'e2');
  expect(await sel(page)).toBeNull();
});

test('keyboard: arrows, Enter to select and move, Escape cancels', async ({ page }) => {
  await mount(page, GAME);
  await page.locator('.rq-wrap').focus();
  await page.keyboard.press('Enter');
  expect(await sel(page)).toBe('e2');
  await page.keyboard.press('Escape');
  expect(await sel(page)).toBeNull();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(260);
  expect(await fen(page)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  await expect(page.locator('.rq-sr')).toHaveText(/e2 to e4/);
});

test('coordinates: 16 edge labels with light/dark parity', async ({ page }) => {
  await expect(page.locator('.rq-coord')).toHaveCount(16);
  const one = page.locator('.rq-coord.rank', { hasText: '1' });
  await expect(one).toHaveClass(/light/);
  const a = page.locator('.rq-coord.file', { hasText: 'a' });
  await expect(a).toHaveClass(/dark/);
});
