import { expect, test, type Browser, type Page } from '@playwright/test';

// needs the game server: BASE_URL=https://rooq.pages.dev (or a preview)
test.skip(!process.env.BASE_URL || /127\.0\.0\.1|localhost/.test(process.env.BASE_URL), 'needs the game server');

const peek = (page: Page) => page.evaluate(() => {
  const g = (globalThis as never as { __rqSandbox: { open: number[]; live: { turn: number; b: ArrayLike<number> }; phase: string; bottom: number; moves: number[]; you: number; yourTurn: boolean; sans: string[]; states: unknown[] } }).__rqSandbox;
  return { open: [...g.open], phase: g.phase, bottom: g.bottom, n: g.states.length - 1, turn: g.live?.turn ?? -1, you: g.you, mine: !!g.live && g.yourTurn, b: Array.from(g.live?.b ?? []), sans: [...g.sans] };
});
async function act(page: Page, pick: number) {
  const s = await peek(page), box = (await page.getByTestId('sandbox-board').boundingBox())!;
  const at = (sq: number) => { const f = s.bottom ? 7 - (sq & 7) : sq & 7, r = s.bottom ? sq >> 3 : 7 - (sq >> 3); return [box.x + ((f + 0.5) * box.width) / 8, box.y + ((r + 0.5) * box.height) / 8] as const; };
  const quiet = s.open.filter((m) => !((m >> 12) & 7) && ((m >> 15) & 7) !== 5), m = quiet[pick % quiet.length];
  if (((m >> 15) & 7) !== 6) await page.mouse.click(...at(m & 63));
  await page.mouse.click(...at((m >> 6) & 63));
}
/** two people at one variant: Ann makes the game and plays White, Bob opens the link */
async function pair(browser: Browser, path: string, prepare?: (p: Page) => Promise<void>) {
  const a = await (await browser.newContext()).newPage(), b = await (await browser.newContext()).newPage();
  const bad: string[] = [];
  for (const p of [a, b]) p.on('pageerror', (e) => bad.push(String(e)));
  await a.goto(path);
  if (prepare) await prepare(a);
  await a.getByTestId('sandbox-opp-net').click();
  await a.getByTestId('sandbox-side-white').click();
  await a.getByTestId('sandbox-online').click();
  await expect(a.getByTestId('sandbox-invite')).toBeVisible({ timeout: 15000 });
  const link = a.url();
  expect(link).toMatch(/\/sandbox\/play\/[A-Z0-9]{6}$/);
  await b.goto(link);
  for (const p of [a, b]) await expect(p.getByTestId('sandbox-table')).toHaveAttribute('data-phase', 'playing', { timeout: 15000 });
  return { a, b, link, bad };
}
async function turns(a: Page, b: Page, n: number, seed = 3) {
  for (let i = 0; i < n; i++) {
    const sa = await peek(a);
    if (sa.phase === 'over') return;
    const p = sa.turn === sa.you ? a : b, o = p === a ? b : a;
    await expect.poll(async () => (await peek(p)).mine && (await peek(p)).open.length > 0).toBe(true);
    const k = (await peek(p)).n;
    await act(p, (seed = (seed * 7 + 5) % 997));
    for (const q of [p, o]) await expect.poll(async () => (await peek(q)).n, { timeout: 8000 }).toBe(k + 1);
  }
}

test('a whole game with a friend: moves, reload, takeback, draw, rematch, resign', async ({ browser }) => {
  test.setTimeout(120_000);
  const { a, b, link, bad } = await pair(browser, '/sandbox/total-chaos');
  await turns(a, b, 6);
  expect((await peek(a)).b).toEqual((await peek(b)).b);
  await b.reload();
  await expect.poll(async () => (await peek(b)).n).toBe(6);
  expect((await peek(a)).b).toEqual((await peek(b)).b);
  // Black asks for the last move back
  await b.getByTestId('sandbox-takeback').click();
  await expect(a.getByTestId('sandbox-ask-takeback')).toBeVisible();
  await a.getByTestId('sandbox-yes').click();
  for (const p of [a, b]) await expect.poll(async () => (await peek(p)).n).toBe(5);
  if (process.env.SHOTS) await a.screenshot({ path: process.env.SHOTS + '/net.png' });
  // a third person cannot sit down
  const c = await (await browser.newContext()).newPage();
  await c.goto(link);
  await expect(c.getByTestId('sandbox-off')).toContainText('already has two players');
  await a.getByTestId('sandbox-draw').click();
  await b.getByTestId('sandbox-yes').click();
  for (const p of [a, b]) await expect(p.getByTestId('sandbox-result')).toContainText('Draw');
  await a.getByTestId('sandbox-rematch').click();
  await expect(b.getByTestId('sandbox-rematch')).toContainText('Accept');
  await b.getByTestId('sandbox-rematch').click();
  for (const p of [a, b]) await expect(p.getByTestId('sandbox-table')).toHaveAttribute('data-phase', 'playing');
  await expect(a.getByTestId('sandbox-table')).toHaveAttribute('data-you', '1');
  await turns(a, b, 2);
  await b.getByTestId('sandbox-resign').click();
  await b.getByTestId('sandbox-resign').click();
  await expect(a.getByTestId('sandbox-result')).toContainText('You won');
  await expect(b.getByTestId('sandbox-result')).toContainText('You lost');
  if (process.env.SHOTS) await a.screenshot({ path: process.env.SHOTS + '/net-over.png' });
  expect(bad).toEqual([]);
});

test('fog online: each side only gets what it can see', async ({ browser }) => {
  const frames: string[] = [];
  const { a, b, bad } = await pair(browser, '/sandbox/fog-of-war');
  b.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
  await b.reload();
  await expect.poll(async () => (await peek(b)).phase).toBe('playing');
  await turns(a, b, 8, 11);
  const A = await peek(a), B = await peek(b);
  // neither page holds all 32 pieces, and the other side's moves are question marks
  for (const s of [A, B]) { expect(s.b.filter(Boolean).length).toBeLessThan(32); expect(s.sans.filter((x, i) => i % 2 !== s.you && !x.startsWith('?'))).toEqual([]); }
  expect(frames.length).toBeGreaterThan(3);
  for (const f of frames) if (f.includes('"playing"')) { expect(f).not.toContain('"moves":['); expect(f).not.toMatch(/"v?"?seed":[1-9]/); }
  if (process.env.SHOTS) await b.screenshot({ path: process.env.SHOTS + '/net-fog.png' });
  expect(bad).toEqual([]);
});

test('a mix with a made-up piece, online', async ({ browser }) => {
  const { a, b, bad } = await pair(browser, '/sandbox/pieces/new', async (p) => {
    await p.getByTestId('cell-0,3').click();
    await p.getByTestId('maker-name').fill('Comet');
    await p.getByTestId('maker-play').click();
    await p.getByTestId('mix-portals').click();
    await p.getByTestId('mix-duck').click();
  });
  await turns(a, b, 6);
  expect((await peek(a)).b).toEqual((await peek(b)).b);
  await b.getByTestId('sandbox-rules').click();
  await expect(b.getByTestId('sandbox-guide')).toContainText('Comet');
  expect(bad).toEqual([]);
});

test('a link to nowhere says so', async ({ page }) => {
  await page.goto('/sandbox/play/ZZZZZZ');
  await expect(page.getByTestId('sandbox-off')).toContainText('No game with this link');
});
