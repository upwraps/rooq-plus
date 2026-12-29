import { expect, test, type Page } from '@playwright/test';

interface G { open: number[]; live: { turn: number; b: number[]; duckTurn: boolean; over: unknown }; phase: string; bottom: number; moves: number[]; error: string; you: number; opp: string; thinking: boolean; states: unknown[] }
const peek = (page: Page) => page.evaluate(() => {
  const g = (globalThis as unknown as { __rqSandbox: G }).__rqSandbox;
  return { open: [...g.open], phase: g.phase, bottom: g.bottom, n: g.moves.length, error: g.error, turn: g.live.turn, you: g.you, opp: g.opp, thinking: g.thinking };
});
const errors = (page: Page) => { const out: string[] = []; page.on('pageerror', (e) => out.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') out.push(m.text()); }); return out; };

async function centre(page: Page, sq: number, bottom: number) {
  const b = (await page.getByTestId('sandbox-board').boundingBox())!;
  const f = bottom ? 7 - (sq & 7) : sq & 7, r = bottom ? sq >> 3 : 7 - (sq >> 3);
  return [b.x + ((f + 0.5) * b.width) / 8, b.y + ((r + 0.5) * b.height) / 8] as const;
}
/** make one open move with the mouse */
async function act(page: Page, pick: number) {
  const s = await peek(page);
  const m = s.open[pick % s.open.length], f = m & 63, t = (m >> 6) & 63, promo = (m >> 12) & 7, kind = (m >> 15) & 7;
  if (kind === 5) await page.getByTestId('hand-' + (s.turn ? 'black' : 'white')).getByTestId('hand-' + ' PNBRQ'[f]).click();
  else if (kind !== 6) await page.mouse.click(...(await centre(page, f, s.bottom)));
  await page.mouse.click(...(await centre(page, t, s.bottom)));
  if (promo) await page.locator('.rq-promo-choice').first().click({ timeout: 3000 }).catch(() => undefined);
  await expect.poll(async () => (await peek(page)).n, { timeout: 4000 }).toBeGreaterThan(s.n);
}

test('the list opens every variant, and each one can be played against the CPU', async ({ page }) => {
  test.setTimeout(540_000);
  const bad = errors(page);
  await page.goto('/sandbox');
  await expect(page.getByTestId('sandbox-hub')).toBeVisible();
  const all = await page.locator('a.cell').evaluateAll((a) => [...new Set(a.map((x) => (x as HTMLAnchorElement).pathname.split('/').pop()!))].filter((x) => x !== 'mix' && x !== 'new' && !x.startsWith('my-')));
  expect(all.length).toBeGreaterThan(5);
  // ONLY=duck,ice for a quick look at a few
  const ids = process.env.ONLY ? process.env.ONLY.split(',') : all;
  for (const id of ids) {
    await test.step(id, async () => {
      await page.goto('/sandbox');
      await page.getByTestId('sandbox-' + id).click();
      await expect(page.getByTestId('sandbox-how').locator('li').first()).toBeVisible();
      await page.getByTestId('sandbox-level-easy').click();
      await page.getByTestId('sandbox-start').click();
      let seed = id.length * 31 + 7;
      for (let i = 0; i < 7; i++) {
        await expect.poll(async () => { const s = await peek(page); return s.phase === 'over' || (!s.thinking && s.turn === s.you) || !!s.error; }, { timeout: 12000 }).toBe(true);
        const s = await peek(page);
        expect(s.error).toBe('');
        if (s.phase === 'over') break;
        await act(page, (seed = (seed * 7 + 3) % 1009));
      }
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + id + '.png' });
    });
  }
  expect(bad).toEqual([]);
});

test('a game survives a reload, takes back, resigns, and keeps its tally out of everything rated', async ({ page }) => {
  await page.goto('/sandbox/torpedo');
  const before = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => /history|games|progress|loop|rating/i.test(k)))));
  await page.getByTestId('sandbox-opp-two').click();
  await page.getByTestId('sandbox-start').click();
  for (let i = 0; i < 4; i++) await act(page, 5 + i);
  await page.reload();
  expect((await peek(page)).n).toBe(4);
  await page.getByTestId('sandbox-takeback').click();
  expect((await peek(page)).n).toBe(3);
  await page.getByTestId('sandbox-back').click();
  await page.getByTestId('sandbox-going-torpedo').click();
  expect((await peek(page)).n).toBe(3);
  await page.getByTestId('sandbox-resign').click();
  await page.getByTestId('sandbox-resign').click();
  await expect(page.getByTestId('sandbox-result')).toContainText('won');
  const after = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => /history|games|progress|loop|rating/i.test(k)))));
  expect(after).toBe(before);
});

test('an unknown variant shows the list', async ({ page }) => {
  await page.goto('/sandbox/nothing-here');
  await expect(page.getByTestId('sandbox-hub')).toBeVisible();
});

async function rounds(page: Page, n: number, seed: number) {
  for (let i = 0; i < n; i++) {
    await expect.poll(async () => { const s = await peek(page); return s.phase === 'over' || (!s.thinking && s.turn === s.you) || !!s.error; }, { timeout: 12000 }).toBe(true);
    const s = await peek(page);
    expect(s.error).toBe('');
    if (s.phase === 'over') return;
    await act(page, (seed = (seed * 7 + 3) % 1009));
  }
}

test('make a piece, play with it, and find it again', async ({ page }) => {
  const bad = errors(page);
  await page.goto('/sandbox');
  await page.getByTestId('sandbox-maker').click();
  await expect(page.getByTestId('maker-play')).toBeDisabled();
  // jumps three straight every way, and slides diagonally two squares
  await page.getByTestId('cell-0,3').click();
  for (const c of ['0,3', '3,0', '-3,0', '0,-3']) await expect(page.getByTestId('cell-' + c)).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('tool-slide').click();
  await page.getByTestId('cell-2,2').click();
  await expect(page.getByTestId('cell-1,1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('cell-3,3')).toHaveAttribute('aria-pressed', 'false');
  // the same click takes it off again; a click on the edge means all the way
  await page.getByTestId('cell-2,2').click();
  await expect(page.getByTestId('cell-1,1')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('cell-4,4').click();
  // only take, one square, straight ahead
  await page.getByTestId('tool-jump').click();
  await page.getByTestId('for-2').click();
  await page.getByTestId('mirror-off').click();
  await page.getByTestId('cell-0,1').click();
  await page.getByTestId('maker-name').fill('Comet');
  await page.getByTestId('look-turn').click();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/maker.png' });
  await page.reload();
  await expect(page.getByTestId('maker-name')).toHaveValue('Comet');
  await expect(page.getByTestId('cell-0,3')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('maker-slot-n').click();
  await page.getByTestId('maker-play').click();
  await expect(page.getByTestId('mix-slot-n')).toContainText('Comet');
  await page.getByTestId('mix-clear').click();
  await page.getByTestId('mix-slot-n').click();
  await page.locator('[data-testid^="piece-pick-my-"]').click();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/mix-piece.png' });
  await page.getByTestId('sandbox-level-easy').click();
  await page.getByTestId('sandbox-start').click();
  const b1 = (await peek(page)).open.filter((m) => (m & 63) === 1).map((m) => (m >> 6) & 63).sort((a, b) => a - b);
  // from b1: b4 over the pawn, e1 is its own king, the diagonals are blocked by pawns
  expect(b1).toEqual([25]);
  await rounds(page, 6, 11);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/mix-play.png' });
  await page.goto('/sandbox');
  await expect(page.locator('[data-testid^="my-"]')).toContainText('Comet');
  expect(bad).toEqual([]);
});

test('mixes: any rules together can be played, and fog is for one player', async ({ page }) => {
  test.setTimeout(200_000);
  const bad = errors(page);
  await page.goto('/sandbox/mix');
  await page.getByTestId('mix-clear').click();
  await page.getByTestId('mix-fog').click();
  await expect(page.getByTestId('sandbox-opp-two')).toHaveCount(0);
  await page.getByTestId('mix-fog').click();
  await expect(page.getByTestId('sandbox-opp-two')).toBeVisible();
  await page.getByTestId('mix-explode').click();
  await page.getByTestId('mix-rifle').click();
  await expect(page.getByTestId('mix-explode')).toHaveAttribute('aria-checked', 'false');
  for (let i = 0; i < 8; i++) {
    await page.getByTestId('mix-shuffle').click();
    await page.getByTestId('mix-start-' + ['normal', '960', 'armies', 'queens', 'pawns'][i % 5]).click();
    if (i === 0 && process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/mix.png' });
    await page.getByTestId('sandbox-level-easy').click();
    await page.getByTestId('sandbox-start').click();
    await rounds(page, 4, 5 + i);
    if ((await peek(page)).phase !== 'over') { await page.getByTestId('sandbox-resign').click(); await page.getByTestId('sandbox-resign').click(); }
    await page.getByTestId('sandbox-change').click();
  }
  expect(bad).toEqual([]);
});

test('search finds variants', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('atomic');
  await page.getByTestId('search-results').getByText('Every capture is an explosion').click();
  await expect(page).toHaveURL(/\/sandbox\/atomic$/);
  await expect(page.getByTestId('page-title')).toHaveText('Atomic');
});
