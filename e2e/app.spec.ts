import { expect, test, type Page } from '@playwright/test';

const PGN = `[Event "Casual"]
[White "Ada"]
[Black "Bo"]
[Result "1-0"]

1. e4 e5 2. Nf3 {Develops} Nc6 (2... d6 3. d4) 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 1-0`;

async function sq(page: Page, k: string) {
  const box = (await page.locator('.rq-board').boundingBox())!;
  const flipped = await page.locator('.rq-wrap.orientation-black').count();
  let f = k.charCodeAt(0) - 97, r = +k[1] - 1;
  if (flipped) { f = 7 - f; r = 7 - r; }
  const s = box.width / 8;
  return [box.x + f * s + s / 2, box.y + (7 - r) * s + s / 2] as const;
}

async function click(page: Page, k: string) {
  const [x, y] = await sq(page, k);
  await page.mouse.click(x, y);
  await page.waitForTimeout(40);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/analysis');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.rq-piece');
});

test('analysis fits the screen: square board, no page scroll', async ({ page }) => {
  const m = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight - innerHeight, sw: document.documentElement.scrollWidth - innerWidth }));
  expect(m.sh).toBeLessThanOrEqual(0);
  expect(m.sw).toBeLessThanOrEqual(0);
  const bar = (await page.getByRole('toolbar', { name: 'Navigation' }).boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  const box = (await page.locator('.rq-board').boundingBox())!;
  expect(Math.abs(box.width - box.height)).toBeLessThan(1);
  expect(box.width).toBeGreaterThan(500);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  const side = (await page.locator('nav.side').boundingBox())!;
  expect(box.x).toBeGreaterThan(side.x + side.width);
});

test('play moves by click, then navigate back and forth', async ({ page }) => {
  await click(page, 'e2');
  await click(page, 'e4');
  await click(page, 'e7');
  await click(page, 'e5');
  await expect(page.getByTestId('moves').locator('.move:not(.gap)')).toHaveText(['e4', 'e5']);
  await page.getByTestId('prev').click();
  await expect(page.getByTestId('moves').locator('.move.active')).toHaveText('e4');
  await page.getByTestId('next').click();
  await expect(page.getByTestId('moves').locator('.move.active')).toHaveText('e5');
});

test('paste a PGN with a variation and step through it', async ({ page }) => {
  await page.getByTestId('more').click();
  await page.getByRole('menuitem', { name: 'Paste PGN or FEN' }).click();
  await page.getByTestId('import-text').fill(PGN);
  await page.getByTestId('import-open').click();
  await expect(page.locator('.side .ph h2')).toHaveText('Ada vs Bo');
  await expect(page.getByTestId('moves').locator('.move:not(.gap)')).toHaveCount(10);
  await expect(page.getByTestId('moves').locator('.vmove')).toHaveCount(2);
  await page.getByTestId('moves').locator('.vmove', { hasText: 'd4' }).click();
  await expect(page.getByTestId('fen')).toHaveValue('rnbqkbnr/ppp2ppp/3p4/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R\nb KQkq - 0 3');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('moves').locator('.vmove.active')).toHaveText(/d6/);
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('fen')).toHaveValue('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR\nw KQkq - 0 1');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('moves').locator('.move.active')).toHaveText('Be7');
});

test('FEN box sets a position, flip turns the board, promotion chooser', async ({ page }) => {
  const f = page.getByTestId('fen');
  await page.getByTestId('fen-edit').click();
  await f.fill('8/4P1k1/8/8/8/8/8/4K3 w - - 0 1');
  await f.press('Enter');
  await expect(page.locator('.rq-piece')).toHaveCount(3);
  await page.getByTestId('flip').click();
  await expect(page.locator('.rq-wrap.orientation-black')).toHaveCount(1);
  await page.getByTestId('flip').click();
  await click(page, 'e7');
  await click(page, 'e8');
  await page.getByRole('button', { name: 'Promote to rook' }).click();
  await expect(page.getByTestId('moves').locator('.move:not(.gap)')).toHaveText(['e8=R']);
});

test('board and piece themes persist', async ({ page }) => {
  await page.getByTestId('more').click();
  await page.getByRole('menuitem', { name: 'Board and pieces' }).click();
  await page.getByRole('radio', { name: 'Oak' }).click();
  await page.getByTestId('pieces-cburnett').click();
  await page.keyboard.press('Escape');
  await page.reload();
  await page.waitForSelector('.rq-piece');
  expect(await page.locator('.board-host').first().getAttribute('style')).toContain('/pieces/cburnett/wP.svg');
  const light = await page.locator('.board-host').first().evaluate((e) => getComputedStyle(e).getPropertyValue('--rq-light').trim());
  expect(light).toBe('#ecd6b1');
});

test('old shared links open the analysis board; Chess960 castling', async ({ page }) => {
  await page.goto('/?fen=7k/8/8/8/8/8/8/RK2R3_w_EA_-_0_1');
  await page.waitForSelector('.rq-piece');
  await expect(page).toHaveURL(/\/analysis\?fen=/);
  await click(page, 'b1');
  await click(page, 'e1');
  await expect(page.getByTestId('moves').locator('.move:not(.gap)')).toHaveText(['O-O']);
});

test('sidebar reaches every section; no dead links', async ({ page }) => {
  for (const [id, url, sel] of [
    ['home', /\/$/, '.hm'],
    ['play', /\/play$/, '[data-testid="play-setup"]'],
    ['puzzles', /\/puzzles$/, '[data-testid="puzzle-hub"]'],
    ['sandbox', /\/sandbox$/, '[data-testid="sandbox-hub"]'],
    ['learn', /\/learn$/, '[data-testid="learn-hub"]'],
    ['bots', /\/bots$/, '[data-testid="bot-cpu"]'],
    ['analysis', /\/analysis$/, '[data-testid="copy-fen"]'],
    ['progress', /\/progress$/, '[data-testid="progress"]'],
    ['settings', /\/settings$/, '[data-testid="name"]'],
  ] as const) {
    await page.getByTestId('nav-' + id).click();
    await expect(page).toHaveURL(url);
    await expect(page.locator(sel)).toBeVisible();
  }
  await page.getByTestId('credits-link').click();
  await expect(page).toHaveURL(/\/credits$/);
  await expect(page.getByRole('link', { name: 'Source' }).first()).toHaveAttribute('href', '/engine/stockfish.js-19.0.1-source.tar.gz');
  await page.getByTestId('nav-review').click();
  await expect(page.getByRole('dialog', { name: 'Review a game' })).toBeVisible();
  for (const href of await page.locator('nav.side a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
    expect(['/', '/today', '/play', '/puzzles', '/sandbox', '/learn', '/bots', '/review', '/analysis', '/progress', '/settings']).toContain(href);
  }
});

test('profile name shows in the top bar; search finds a bot and the CPU', async ({ page }) => {
  await page.goto('/settings');
  await page.getByTestId('name').fill('Sam Taylor');
  await expect(page.getByTestId('me')).toContainText('Sam Taylor');
  await expect(page.locator('body')).not.toContainText('Bot rating');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('felix');
  await expect(page.getByTestId('search-results')).toContainText('Felix');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('play-panel')).toContainText('Felix');
  await page.getByTestId('search').fill('level');
  await expect(page.getByTestId('search-results')).toBeHidden();
  await page.getByTestId('search').fill('cpu');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-panel')).toContainText('CPU');
});

test('home: real data only, empty state, no model names or formulas', async ({ page }) => {
  await page.goto('/');
  // first visit: no empty "your games" panel and no 0-0-0 record
  await expect(page.getByTestId('home-games')).toHaveCount(0);
  await expect(page.getByTestId('home-won')).toHaveCount(0);
  await expect(page.getByTestId('home-hero')).toContainText('Play');
  await expect(page.getByTestId('home-hero').locator('.rq-board')).toBeVisible();
  const text = await page.locator('body').innerText();
  // "rating" is allowed now: the puzzle rating on Home is real data (M3)
  for (const bad of ['Maia', '≈', 'expected points', 'Win%', 'Match me']) expect(text).not.toContain(bad);
  await page.getByTestId('home-how-bot').click();
  await page.getByTestId('home-tc').click();
  await page.getByTestId('home-tc-5+3').click();
  // the time shows once, on the time button; the Play button names the opponent
  await expect(page.getByTestId('home-tc')).toContainText('5 + 3');
  await expect(page.getByTestId('home-play')).toContainText('Mara');
});

test('sidebar folds to a rail and remembers it', async ({ page }) => {
  const w0 = (await page.locator('nav.side').boundingBox())!.width;
  await page.getByTestId('rail').click();
  const w1 = (await page.locator('nav.side').boundingBox())!.width;
  expect(w1).toBeLessThan(90);
  expect(w0).toBeGreaterThan(180);
  await page.reload();
  await page.waitForSelector('.rq-piece');
  expect((await page.locator('nav.side').boundingBox())!.width).toBeLessThan(90);
  const box = (await page.locator('.rq-board').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test('FEN box shows the whole FEN and copies it; a FEN opens from the review sheet', async ({ page, context }) => {
  const long = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 10 12';
  const f = page.getByTestId('fen');
  await page.getByTestId('fen-edit').click();
  await f.fill(long);
  await f.press('Enter');
  await expect(f).toHaveValue(long.replace(' ', '\n'));
  // Enter sets the position and folds the box away; open it again to see the whole FEN
  await expect(f).toBeHidden();
  await page.getByTestId('fen-edit').click();
  const fits = await f.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1);
  expect(fits).toBe(true);
  await page.getByTestId('nav-review').click();
  await page.getByTestId('tab-pgn').click();
  await page.getByTestId('review-pgn').fill('8/4P1k1/8/8/8/8/8/4K3 w - - 0 1');
  await page.getByTestId('review-open').click();
  await expect(page).toHaveURL(/\/analysis/);
  await expect(page.locator('.rq-piece')).toHaveCount(3);
  const resize = await page.evaluate(() => [...document.querySelectorAll('textarea')].map((t) => getComputedStyle(t).resize));
  for (const r of resize) expect(r).toBe('none');
});

test('board coordinates are lower case', async ({ page }) => {
  await expect(page.locator('.rq-coord.file').first()).toHaveText(/^[a-h]$/);
});

test('Home: Play starts online by default (quick pair), with Friend and Bot in the same control', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('home-how-online')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('home-play')).toContainText('Play online');
  await page.getByTestId('home-how-friend').click();
  await expect(page.getByTestId('home-play')).toContainText('Create invite link');
  await page.getByTestId('home-how-bot').click();
  await expect(page.getByTestId('home-play')).toContainText('Play ');
  await page.reload();
  await expect(page.getByTestId('home-how-bot')).toHaveAttribute('aria-selected', 'true');
});

test('Settings: Report a bug sends a note with the recent events and shows the report id', async ({ page }) => {
  let body: { kind?: string; note?: string; events?: { k: string }[] } = {};
  await page.route('**/api/log', async (r) => { body = JSON.parse(r.request().postData() ?? '{}'); await r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'ab12cd34' }) }); });
  await page.goto('/');
  await page.getByTestId('nav-puzzles').click();
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('bug-link').click();
  await page.getByTestId('bug-note').fill('The clock jumped');
  await page.getByTestId('bug-send').click();
  await expect(page.getByTestId('bug-id')).toHaveText('ab12cd34');
  expect(body.kind).toBe('report');
  expect(body.note).toBe('The clock jumped');
  expect((body.events ?? []).some((e) => e.k === 'route')).toBe(true);
});
