import { test, expect, type Page } from '@playwright/test';

/**
 * Board marks in Learn must show on light and dark squares alike (the critique found cream fills that vanished on
 * light squares). Each check measures the board's pixels: a marked square against an unmarked square of the same
 * colour, sampled near a corner so pieces and rings stay out of the way.
 */
type Win = { __rqSolver?: { phase: string; ply: number; puzzle: { moves: string[] } | null; move(u: string): boolean } };

async function pixels(page: Page, squares: string[], at = 0.18): Promise<Record<string, number[]>> {
  const board = page.locator('.gs-board').first();
  const box = (await board.boundingBox())!;
  const png = (await board.screenshot()).toString('base64');
  return page.evaluate(async ({ png, squares, w, h, at }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const sx = img.width / w, sy = img.height / h;
    const out: Record<string, number[]> = {};
    for (const s of squares) {
      const f = s.charCodeAt(0) - 97, r = 8 - +s[1];
      // 18 % in from the square's top left: clear of the piece in the middle, the edge letters and a ring's line
      const x = Math.round((f + at) * (w / 8) * sx), y = Math.round((r + at) * (h / 8) * sy);
      out[s] = Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3));
    }
    return out;
  }, { png, squares, w: box.width, h: box.height, at });
}
const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('rq-init')) { localStorage.clear(); sessionStorage.setItem('rq-init', '1'); } });
});

test('Show the answer marks light and dark squares visibly', async ({ page }) => {
  await page.goto('/learn/lesson/u0-rook');
  await page.getByTestId('lesson-continue').click();
  await page.getByTestId('lesson-continue').click();
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-kind', 'squares');
  await page.getByTestId('lesson-solution').click();
  await page.waitForTimeout(250);
  // d1 light and d2 dark are answers; b1 light and c1 dark are empty and unmarked
  const p = await pixels(page, ['d1', 'b1', 'd2', 'c1']);
  expect(apart(p.d1, p.b1), 'answer on a light square').toBeGreaterThan(30);
  expect(apart(p.d2, p.c1), 'answer on a dark square').toBeGreaterThan(30);
});

test('the last move shows on light and dark squares', async ({ page }) => {
  await page.goto('/learn/lesson/u1-back');
  await page.getByTestId('lesson-continue').click();
  await page.waitForFunction(() => (globalThis as unknown as Win).__rqSolver?.phase === 'yours');
  await page.evaluate(() => { const s = (globalThis as unknown as Win).__rqSolver!; s.move(s.puzzle!.moves[s.ply]); });
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-done', '1');
  await page.waitForTimeout(400);
  // Re8: e1 (dark) and e8 (light) are the last move; c1 (dark) and g8 (light) are not
  const p = await pixels(page, ['e1', 'c1', 'e8', 'g8']);
  expect(apart(p.e1, p.c1), 'last move on a dark square').toBeGreaterThan(30);
  expect(apart(p.e8, p.g8), 'last move on a light square').toBeGreaterThan(30);
});

test('a zone frames light and dark squares alike, and each square keeps its own colour', async ({ page }) => {
  await page.goto('/learn/lesson/e-square');
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-kind', 'idea');
  await page.waitForTimeout(250);
  // the board is turned for Black: the zone a4-e8 holds c5 (dark) and b5 (light); g5 (dark) and h5 (light) are outside
  const flipped = (s: string) => String.fromCharCode(97 + 104 - s.charCodeAt(0)) + (9 - +s[1]);
  const q = ['c5', 'g5', 'b5', 'h5'];
  // the frame, 2 % in from the square's edge, shows on both colours
  const p = await pixels(page, q.map(flipped), 0.02);
  const [c5, g5, b5, h5] = q.map((s) => p[flipped(s)]);
  expect(apart(c5, g5), 'zone frame on a dark square').toBeGreaterThan(30);
  expect(apart(b5, h5), 'zone frame on a light square').toBeGreaterThan(30);
  // inside the frame the square is still light or dark ("h1 is always light" must stay visible)
  const m = await pixels(page, q.map(flipped), 0.3);
  const [mc5, mg5, mb5, mh5] = q.map((s) => m[flipped(s)]);
  expect(apart(mc5, mg5), 'a dark square in the zone stays dark').toBeLessThan(40);
  expect(apart(mb5, mh5), 'a light square in the zone stays light').toBeLessThan(40);
});

test('rings show on light squares (a dark halo under the cream)', async ({ page }) => {
  await page.goto('/learn/lesson/u0-board');
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-kind', 'idea');
  await page.waitForTimeout(300);
  // the ring on e4 (light) against c4 (light, no ring): a strip down from the top edge, through the ring's line
  const box = (await page.locator('.gs-board').first().boundingBox())!;
  const png = (await page.locator('.gs-board').first().screenshot()).toString('base64');
  const d = await page.evaluate(async ({ png, w, h }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const sx = img.width / w, sy = img.height / h, sq = w / 8;
    const at = (f: number, r: number) => Array.from(g.getImageData(Math.round(f * sq * sx), Math.round(r * sq * sy), 1, 1).data.slice(0, 3));
    let most = 0;
    for (let k = 1; k <= 16; k++) { const y = 4 + k * 0.01; const a = at(4.5, y), b = at(2.5, y); most = Math.max(most, ...a.map((v, i) => Math.abs(v - b[i]))); }
    return most;
  }, { png, w: box.width, h: box.height });
  expect(d, 'ring on a light square').toBeGreaterThan(40);
});
