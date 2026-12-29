import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';

// Online play between two guests, through a real deployment (BASE_URL), each in its own browser context.
test.skip(!process.env.BASE_URL, 'needs a deployment with the game server');
test.setTimeout(180_000);

async function guest(browser: Browser, info: TestInfo, name: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: info.project.use.viewport, baseURL: process.env.BASE_URL });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const page = await ctx.newPage();
  await page.goto('/online');
  await page.getByTestId('guest-name').fill(name);
  await page.getByTestId('guest-name').blur();
  return page;
}

async function sq(page: Page, k: string) {
  const box = (await page.locator('.rq-board').boundingBox())!;
  const flipped = await page.locator('.rq-wrap.orientation-black').count();
  let f = k.charCodeAt(0) - 97, r = +k[1] - 1;
  if (flipped) { f = 7 - f; r = 7 - r; }
  const s = box.width / 8;
  return [box.x + f * s + s / 2, box.y + (7 - r) * s + s / 2] as const;
}
async function move(page: Page, uci: string) {
  for (const k of [uci.slice(0, 2), uci.slice(2, 4)]) {
    const [x, y] = await sq(page, k);
    await page.mouse.click(x, y);
    await page.waitForTimeout(60);
  }
}
const moves = (page: Page) => page.getByTestId('play-moves').locator('.mc');
const status = (page: Page) => page.getByTestId('online-game');

async function friendGame(browser: Browser, info: TestInfo, tc: string, side = 'white') {
  const a = await guest(browser, info, 'Alice');
  await a.getByTestId('online-side-' + side).click();
  await a.getByTestId('online-tc').click();
  await a.getByTestId('online-tc-' + tc).click();
  await a.getByTestId('create-invite').click();
  await expect(a.getByTestId('invite')).toBeVisible();
  const link = 'https://' + (await a.getByTestId('invite-link').inputValue());
  const code = (await a.getByTestId('invite-code').innerText()).trim();
  expect(link.endsWith('/online/' + code)).toBe(true);
  const b = await guest(browser, info, 'Bob');
  await b.goto(link);
  await expect(status(a)).toHaveAttribute('data-status', 'playing');
  await expect(status(b)).toHaveAttribute('data-status', 'playing');
  return { a, b, link, code };
}

/** plays moves, each by the side to move, checking both boards follow */
async function play(white: Page, black: Page, ucis: string[]) {
  for (const u of ucis) {
    const n = await moves(white).count();
    await move(n % 2 === 0 ? white : black, u);
    await expect(moves(white)).toHaveCount(n + 1);
    await expect(moves(black)).toHaveCount(n + 1);
  }
}

test('friend game: link, moves, clocks, leaving and coming back, takeback, draw, rematch, resign, review', async ({ browser }, info) => {
  const { a, b, link, code } = await friendGame(browser, info, '5+3');
  await expect(a.getByTestId('opp-row')).toContainText('Bob');
  await expect(b.getByTestId('opp-row')).toContainText('Alice');
  await expect(a.getByTestId('first-move')).toContainText('Your first move');
  await play(a, b, ['e2e4', 'e7e5', 'g1f3']);
  await expect(moves(b)).toHaveText(['e4', 'e5', 'Nf3']);
  // Bob's clock runs on both screens; Alice's got the increment
  await a.waitForTimeout(1500);
  const bobClock = await b.getByTestId('clock-you').innerText();
  expect(bobClock < '5:00' || bobClock.startsWith('4:')).toBe(true);
  await expect(a.getByTestId('clock-you')).toHaveText(/^5:0[0-3]$/);

  // Bob leaves; Alice sees it with the claim countdown; Bob comes back where he was
  await b.close();
  await expect(a.getByTestId('opp-away')).toContainText('left the game');
  await expect(a.getByTestId('opp-row')).toContainText('Away');
  const b2 = await b.context().newPage();
  await b2.goto(link);
  await expect(moves(b2)).toHaveText(['e4', 'e5', 'Nf3']);
  await expect(a.getByTestId('opp-away')).toHaveCount(0);
  await expect(b2.locator('.rq-wrap.orientation-black')).toHaveCount(1);

  // takeback: Bob asks, Alice accepts
  await play(a, b2, ['b8c6']);
  await b2.getByTestId('takeback').click();
  await expect(a.getByTestId('takeback-offer')).toBeVisible();
  await a.getByTestId('takeback-accept').click();
  await expect(moves(a)).toHaveCount(3);
  await expect(moves(b2)).toHaveCount(3);

  // quick messages
  await b2.getByTestId('say-gl').click();
  await expect(a.getByTestId('say')).toContainText('Good luck');

  // draw: Alice offers, Bob accepts
  await a.getByTestId('offer-draw').click();
  await expect(b2.getByTestId('draw-offer')).toContainText('Alice offers a draw');
  await b2.getByTestId('draw-accept').click();
  await expect(a.getByTestId('result')).toContainText('Draw');
  await expect(b2.getByTestId('result')).toContainText('Draw agreed');
  const saved = await a.evaluate(() => JSON.parse(localStorage.getItem('rooq.games.v1') ?? '[]'));
  expect(saved[0].id).toBe('online-' + code + '-1');
  expect(saved[0].oppName).toBe('Bob');
  expect(saved[0].pgn).toContain('[%clk');

  // rematch: colours swap
  await b2.getByTestId('rematch').click();
  await expect(a.getByTestId('rematch-offer')).toBeVisible();
  await a.getByTestId('rematch-accept').click();
  await expect(moves(a)).toHaveCount(0);
  await expect(a.locator('.rq-wrap.orientation-black')).toHaveCount(1);
  await expect(b2.locator('.rq-wrap.orientation-black')).toHaveCount(0);
  await play(b2, a, ['d2d4', 'd7d5']);
  await b2.getByTestId('resign').click();
  await b2.getByTestId('resign').click();
  await expect(a.getByTestId('result')).toContainText('You won');
  await expect(b2.getByTestId('result')).toContainText('Alice won');
  await expect(a.getByTestId('series')).toContainText('You 1½ – ½ Bob');

  // straight into Review
  await a.getByTestId('review-game').click();
  await expect(a).toHaveURL(/\/review/);
  await expect(a.getByText('d4').first()).toBeVisible();
});

test('abort before the second move; a watch link only watches', async ({ browser }, info) => {
  const { a, b, link } = await friendGame(browser, info, 'none', 'black');
  const c = await guest(browser, info, 'Cleo');
  await c.goto(link + '/watch');
  await expect(c.getByTestId('watching')).toBeVisible();
  await expect(a.locator('.rq-wrap.orientation-black')).toHaveCount(1);
  await move(b, 'e2e4');
  await expect(moves(c)).toHaveText(['e4']);
  await expect(c.getByTestId('resign')).toHaveCount(0);
  await expect(c.getByTestId('abort')).toHaveCount(0);
  await expect(a.getByTestId('copy-watch')).toBeVisible();
  await expect(a.getByText('1 watching')).toBeVisible();
  await a.getByTestId('abort').click();
  await expect(a.getByTestId('result')).toContainText('Game aborted');
  await expect(b.getByTestId('result')).toContainText('Game aborted');
  await expect(c.getByTestId('result')).toContainText('Game aborted');
  // an aborted game is not kept
  expect(await a.evaluate(() => (JSON.parse(localStorage.getItem('rooq.games.v1') ?? '[]') as { id: string }[]).filter((g) => g.id.startsWith('online-')).length)).toBe(0);
  // a third person on the invite link watches
  const d = await guest(browser, info, 'Dee');
  await d.goto(link);
  await expect(d.getByTestId('watching')).toBeVisible();
  // a code that is no game
  await d.goto('/online/ZZZZZZ');
  await expect(d.getByTestId('online-gone')).toContainText('No game with this code');
});

test('quick pair: one waits at a clock, the other sees it and they are paired', async ({ browser }, info) => {
  // the lobby is shared: each project waits at its own clock so parallel runs do not pair across
  const tc = info.project.name.includes('1920') ? '5+3' : info.project.name.includes('webkit') ? '2+1' : '3+2';
  const a = await guest(browser, info, 'Alice');
  await a.goto('/online#quick');
  await expect(a.getByTestId('online-count')).not.toHaveText(/Connecting/);
  await expect(a.getByTestId('nobody')).toBeVisible();
  await a.getByTestId('seek-' + tc).click();
  await expect(a.getByTestId('seeking')).toContainText(tc.replace('+', ' + '));
  const b = await guest(browser, info, 'Bob');
  await b.goto('/online#quick');
  await expect(b.getByTestId('seek-' + tc)).toContainText('1 waiting');
  await expect(b.getByTestId('online-count')).toContainText('online');
  await b.getByTestId('seek-' + tc).click();
  await expect(a).toHaveURL(/\/online\/[A-Z0-9]{6}$/);
  await expect(b).toHaveURL(a.url());
  await expect(status(a)).toHaveAttribute('data-status', 'playing');
  await expect(status(b)).toHaveAttribute('data-status', 'playing');
  const white = (await a.locator('.rq-wrap.orientation-black').count()) ? b : a;
  const black = white === a ? b : a;
  await play(white, black, ['e2e4', 'c7c5']);
  await white.getByTestId('resign').click();
  await white.getByTestId('resign').click();
  await expect(black.getByTestId('result')).toContainText('You won');
});

test('a player who leaves for good: the other claims the win', async ({ browser }, info) => {
  const { a, b } = await friendGame(browser, info, '3+0');
  await play(a, b, ['e2e4', 'e7e5']);
  await b.context().close();
  await expect(a.getByTestId('opp-away')).toContainText('claim the win in');
  await expect(a.getByTestId('claim-win')).toBeVisible({ timeout: 45_000 });
  await a.getByTestId('claim-win').click();
  await expect(a.getByTestId('result')).toContainText('You won');
  await expect(a.getByTestId('result')).toContainText('Bob left the game');
});

test('the server calls the flag when a clock runs out', async ({ browser }, info) => {
  const { a, b } = await friendGame(browser, info, '1+0');
  await play(a, b, ['e2e4', 'e7e5']);
  await expect(a.getByTestId('result')).toContainText('Bob won', { timeout: 75_000 });
  await expect(a.getByTestId('result')).toContainText('On time');
  await expect(b.getByTestId('result')).toContainText('You won');
  await expect(a.getByTestId('clock-you')).toHaveText('0:00.0');
});
