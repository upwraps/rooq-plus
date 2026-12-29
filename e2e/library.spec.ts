import { expect, test, type Page } from '@playwright/test';

/** the Library (queue 3e, fix 1, fix 2): browsing, deep links, the board, analysis, review, lessons, puzzles and search */
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  // WebKit reports a fetch cut short by a reload (the sounds load after the first paint) as a page error
  page.on('pageerror', (e) => { if (!/access control checks/.test(e.message)) errors.push(e.message); });
  await page.goto('/learn/library');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('library')).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));

const entry = (page: Page) => page.getByTestId('lib-entry');
/** move inside the app (no reload), as a click on a link would */
const nav = (page: Page, path: string) => page.evaluate((p) => { history.pushState(null, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
async function sq(page: Page, k: string) {
  const box = (await page.locator('[data-testid=lib-board] .rq-board').boundingBox())!;
  const flipped = await page.locator('[data-testid=lib-board] .rq-wrap.orientation-black').count();
  let f = k.charCodeAt(0) - 97, r = +k[1] - 1;
  if (flipped) { f = 7 - f; r = 7 - r; }
  const s = box.width / 8;
  return [box.x + f * s + s / 2, box.y + (7 - r) * s + s / 2] as const;
}
async function click(page: Page, k: string) { const [x, y] = await sq(page, k); await page.mouse.click(x, y); await page.waitForTimeout(60); }

test('the overview: the most played openings read down each column, no catch-all families; the tabs open a section', async ({ page }) => {
  await expect(page.getByTestId('page-title')).toHaveText('Library');
  await expect(page.getByTestId('lib-sec-index')).toHaveText('Overview');
  await expect(page.getByTestId('lib-tiles')).toHaveCount(0);
  const most = page.getByTestId('lib-most');
  await expect(most.locator('.mhead').first()).toContainText('Games');
  // most played: in order of the counts shown, reading down the first column and then the second
  const counts = (await page.locator('.mrow .mg').allTextContents()).map((t) => +t.replace(/,/g, ''));
  expect(counts.length).toBe(30);
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
  const b1 = (await page.locator('.mrow').nth(0).boundingBox())!, b2 = (await page.locator('.mrow').nth(1).boundingBox())!, b16 = (await page.locator('.mrow').nth(15).boundingBox())!;
  expect(b2.x).toBe(b1.x);
  expect(b2.y).toBeGreaterThan(b1.y);
  expect(b16.x).toBeGreaterThan(b1.x);
  for (const name of ["Queen's Pawn Game", "King's Pawn Game", 'Indian Defence', "Van't Kruijs Opening", 'Horwitz Defence']) await expect(most.getByText(name, { exact: true })).toHaveCount(0);
  // the list fills the page: nothing left under it
  const box = (await most.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan((page.viewportSize()!.height) - 40);
  await page.getByTestId('lib-sec-endgames').click();
  await expect(page).toHaveURL(/\/learn\/library\/endgames$/);
  await expect(entry(page)).toBeVisible();
  await expect(page.getByTestId('lib-sec-endgames')).toHaveClass(/on/);
  // the sidebar keeps Learn lit
  await expect(page.getByTestId('nav-learn')).toHaveAttribute('aria-current', 'page');
});

test('every section deep-links and shows an entry; the top bar keeps one title', async ({ page }) => {
  for (const [path, title] of [
    ['openings/sicilian-defence-najdorf-variation', 'Sicilian Defence: Najdorf Variation'],
    ['traps/legal', 'Légal Trap'],
    ['endgames/philidor', 'Philidor position'],
    ['checkmates/smothered', 'Smothered mate'],
    ['tactics/fork', 'Fork'],
    ['glossary/fianchetto', 'Fianchetto'],
    ['rules/en-passant', 'En passant'],
    ['games/immortal-game', 'The Immortal Game'],
  ]) {
    await nav(page, '/learn/library/' + path);
    await expect(page.getByTestId('lib-title')).toContainText(title);
    await expect(page.getByTestId('page-title')).toHaveText('Library');
    await expect(entry(page)).toHaveAttribute('data-id', path.split('/')[1]);
  }
});

test('an opening: moves, board, next moves, plans, results, lines under it', async ({ page }) => {
  await page.goto('/learn/library/openings/italian-game');
  const board = page.getByTestId('lib-board');
  await expect(board).toHaveAttribute('data-fen', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3');
  await expect(board).toHaveAttribute('data-ply', '5');
  await page.getByTestId('lib-prev').click();
  await expect(board).toHaveAttribute('data-ply', '4');
  await page.getByTestId('lib-moves').getByRole('button', { name: '1. e4' }).click();
  await expect(board).toHaveAttribute('data-ply', '1');
  await page.keyboard.press('ArrowRight');
  await expect(board).toHaveAttribute('data-ply', '2');
  await page.keyboard.press('End');
  await page.getByTestId('lib-moves').getByRole('button', { name: '3. Bc4' }).click();
  // the explorer: what was played next, each column named, a game count on every move
  const next = page.getByTestId('lib-next-moves');
  await expect(next).toContainText('3... Nf6');
  await expect(next).toContainText('3... Bc5');
  await expect(next.locator('.nh')).toHaveText(/Move\s*Games\s*White\s*Draw\s*Black/);
  await expect(next.locator('.nx').first().locator('.r')).toHaveText(/^[\d,]+$/);
  await expect(next.locator('.nx').first().locator('.nums i')).toHaveCount(3);
  // the header names the opening and its code on one line of text; Save says what it does
  await expect(page.getByTestId('lib-title')).toHaveText('Italian GameC50');
  await expect(page.getByTestId('lib-save')).toHaveText('Save');
  // the board's own actions sit with the step buttons
  await expect(page.getByTestId('lib-board').getByTestId('lib-analyse')).toBeVisible();
  await expect(page.getByTestId('lib-plans')).toContainText('f7');
  await expect(page.getByTestId('lib-stats')).toContainText(/[\d,]+ games/);
  await expect(page.getByTestId('lib-stats')).toContainText(/White wins \d+%.*Draws \d+%.*Black wins \d+%/);
  await expect(page.getByTestId('lib-kids')).toContainText('Two Knights');
  await expect(page.getByTestId('lib-kids').locator('small').first()).toHaveText(/^[\d,]+$/);
  // a next move that has a name opens that line
  await next.getByRole('button', { name: /3\.\.\. Nf6/ }).click();
  await expect(page).toHaveURL(/italian-game-two-knights-defence$/);
});

test('a plan shows its line from the first move, and Main line goes back', async ({ page }) => {
  await page.goto('/learn/library/openings/french-defence');
  await page.getByTestId('lib-plans').getByRole('button').first().click();
  await expect(page.getByTestId('lib-mainline')).toBeVisible();
  await expect(page.getByTestId('lib-board')).toHaveAttribute('data-fen', /3p4\/3PP3/);
  await expect(page.getByTestId('lib-moves').getByRole('button').first()).toHaveText('1. e4');
  await expect(page.getByTestId('lib-moves').getByRole('button', { name: '2. d4' })).toBeVisible();
  await page.getByTestId('lib-mainline').click();
  await expect(page.getByTestId('lib-mainline')).toHaveCount(0);
});

test('the opening tree: follows the moves, counts whole branches, most played first, folds, first-move groups, traps by opening', async ({ page }) => {
  await page.goto('/learn/library/openings/sicilian-defence-najdorf-variation');
  // the line on show is open in the tree, picked out and in view
  const on = page.locator('.trow.sel');
  await expect(on).toContainText('Najdorf Variation');
  await expect(on).toBeInViewport();
  // the family row is not repeated as a line under itself
  await expect(page.locator('.kids.top').first().getByTestId('lib-row').first()).not.toHaveText(/^Sicilian Defence/);
  // lines under a name, most played first
  const counts = await page.locator('.kids.top').first().locator(':scope > .trow small').allTextContents();
  const n = counts.map((t) => +t.replace(/,/g, ''));
  expect(counts.every((t) => /^[\d,]+$/.test(t))).toBe(true);
  expect(n.slice(0, 8)).toEqual([...n.slice(0, 8)].sort((a, b) => b - a));
  // the Najdorf sits in the 2...d6 lines, under the line it grows from, and counts its own lines too
  const najdorf = page.locator('.trow', { hasText: 'Najdorf Variation' }).first();
  const own = +((await najdorf.locator('small').textContent()) ?? '').replace(/,/g, '');
  expect(own).toBeGreaterThan(30000);
  await expect(page.locator('.kids', { has: page.locator('.trow.sel') }).last().locator('xpath=preceding-sibling::div[1]')).toContainText('Main Line');
  // a gambit and the gambit accepted: one under the other
  await page.getByRole('button', { name: 'Open Smith-Morra Gambit', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open Smith-Morra Gambit Accepted' })).toBeVisible();
  // a line with lines under it folds
  await page.getByRole('button', { name: 'Fold Najdorf Variation' }).click();
  await expect(page.getByRole('button', { name: 'Open Najdorf Variation' })).toBeVisible();
  // first moves are headings in the tree, not a second row of buttons
  await expect(page.getByRole('button', { name: '1. d4' })).toHaveCount(0);
  await expect(page.locator('.glabel', { hasText: 'Other first moves' })).toHaveCount(1);
  await page.getByTestId('lib-traps-tab').click();
  await expect(page).toHaveURL(/library\/traps$/);
  await expect(page.getByTestId('lib-row').filter({ hasText: "Scholar's Mate" })).toContainText('for White');
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Kieninger Trap' })).toContainText('Budapest Gambit');
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Damiano Defence Trap' })).toContainText('Damiano Defence ·');
  await expect(page.locator('.list .glabel')).toHaveCount(0);
});

test('one search: the top bar finds library entries and lists them all', async ({ page }) => {
  await expect(page.getByTestId('lib-find')).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('gambit');
  const res = page.getByTestId('search-results');
  await res.getByRole('option', { name: /See all .* in the library/ }).dispatchEvent('mousedown');
  await expect(page).toHaveURL(/\/learn\/library$/);
  const results = page.getByTestId('lib-results');
  await expect(results).toContainText('Results for “gambit”');
  // the word itself first, then the openings by how often they are played
  await expect(page.getByTestId('lib-hit').first()).toContainText('Gambit');
  await expect(page.getByTestId('lib-hit').first()).toContainText('A pawn given up');
  await expect(results.locator('.rg').first()).toHaveText('Glossary');
  await expect(results.locator('.ph')).toContainText('results');
  // the search box says what was searched for, and no tab is lit
  await expect(page.getByTestId('search')).toHaveValue('gambit');
  await expect(page.getByTestId('lib-sec-index')).not.toHaveClass(/\bon\b/);
  // openings: by family, the lines of a family most played first, three columns
  await expect(results.locator('.rcol')).toHaveCount(3);
  const fam = results.locator('.rfam').first();
  const ns = (await fam.locator('.row.sub small').allTextContents()).map((t) => +t.replace(/,/g, ''));
  expect(ns).toEqual([...ns].sort((a, b) => b - a));
  await expect(page.getByTestId('lib-rare')).toBeVisible();
  await page.getByTestId('lib-clear').click();
  await expect(page.getByTestId('lib-most')).toBeVisible();
  await expect(page.getByTestId('search')).toHaveValue('');
  // the glossary: one line each and a letter to jump to
  await page.goto('/learn/library/glossary');
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Fianchetto' })).toContainText('A bishop on b2 or g2');
  await page.getByRole('button', { name: 'Z', exact: true }).click();
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Zugzwang' })).toBeInViewport();
  // the review's words are their own list, not a letter
  await page.getByTestId('lib-review-tab').click();
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Blunder' })).toBeVisible();
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Fianchetto' })).toHaveCount(0);
});

test('open in analysis, and back to the library', async ({ page }) => {
  await page.goto('/learn/library/openings/italian-game');
  await page.getByTestId('lib-analyse').click();
  await expect(page).toHaveURL(/\/analysis/);
  await expect(page.getByTestId('opening')).toHaveText('Italian Game');
  await expect(page.getByTestId('fen')).toHaveValue(/2B1P3/);
  await expect(page.getByTestId('fen-text')).toHaveText(/2B1P3/);
  // the FEN sits behind its buttons
  await expect(page.getByTestId('fen')).toBeHidden();
  // the explorer under the moves: a next move plays onto the board
  await expect(page.getByTestId('next-moves')).toContainText('3... Nf6');
  await page.getByTestId('next-moves').getByRole('button', { name: /3\.\.\. Bc5/ }).click();
  await expect(page.getByTestId('moves').locator('.move.active')).toHaveText('Bc5');
  await page.getByTestId('back-to-lesson').click();
  await expect(page).toHaveURL(/\/learn\/library\/openings\/italian-game$/);
});

test('an endgame: the tablebase result, the next move as an arrow, the lesson, play it out', async ({ page }) => {
  await page.goto('/learn/library/endgames/lucena');
  await expect(page.getByTestId('lib-result')).toHaveText('White to move wins.');
  // one arrow at a time: the move about to be played
  await expect(page.locator('[data-testid=lib-board] svg line, [data-testid=lib-board] svg path').first()).toBeAttached();
  // the line goes on to the bridge: the rook steps in on b4
  await page.keyboard.press('End');
  await expect(page.getByTestId('lib-board')).toHaveAttribute('data-fen', /^8\/1P2k3\/8\/1K6\/1R6\//);
  await page.getByTestId('lib-lesson').click();
  await expect(page).toHaveURL(/\/learn\/lesson\/e-lucena$/);
  await page.goto('/learn/library/endgames/kq-k');
  // no moves to step through: no step buttons, and Flip shares its row with Analyse
  await expect(page.getByTestId('lib-next')).toHaveCount(0);
  await expect(page.locator('[data-testid=lib-board] .nav button')).toHaveCount(2);
  await page.goto('/learn/library/endgames/two-knights');
  await expect(page.getByTestId('lib-result')).toHaveText('White to move draws.');
  await page.getByTestId('lib-practise').click();
  await expect(page).toHaveURL(/\/play$/);
});

test('a famous game starts at move one, has notes, and opens in review', async ({ page }) => {
  await page.goto('/learn/library/games/opera-game');
  await expect(page.getByTestId('lib-title')).toHaveText('The Opera Game');
  // the list: players by surname and the year, two lines on every row
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Morphy vs Brunswick, Isouard' })).toContainText('1858');
  await expect(entry(page)).toContainText('Paul Morphy');
  await expect(entry(page)).toContainText('Morphy won');
  await expect(page.getByTestId('lib-board')).toHaveAttribute('data-ply', '0');
  await page.getByTestId('lib-notes').getByRole('button').filter({ hasText: 'Qb8+' }).click();
  await expect(page.getByTestId('lib-board')).toHaveAttribute('data-ply', '31');
  await page.getByTestId('lib-review').click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByTestId('page-title')).toContainText('Paul Morphy');
});

test('a tactic is solved on the board; a checkmate builds up to mate', async ({ page }) => {
  await page.goto('/learn/library/tactics/fork');
  const p = page.getByTestId('lib-puzzle');
  await expect(p).toContainText('White to move');
  await click(page, 'b3');
  await click(page, 'b4');
  await expect(p).toContainText('Not that one');
  await click(page, 'c4');
  await click(page, 'e3');
  // the king steps away by itself, then the knight takes the rook
  await expect(page.getByTestId('lib-board')).toHaveAttribute('data-ply', '3');
  await click(page, 'e3');
  await click(page, 'd1');
  await expect(p).toContainText('Solved');
  await page.getByTestId('lib-puzzles').click();
  await expect(page).toHaveURL(/\/puzzles\/theme\/fork$/);
  await page.goto('/learn/library/checkmates/back-rank');
  await expect(page.getByTestId('lib-board')).toHaveAttribute('data-ply', '0');
  await page.keyboard.press('End');
  await expect(page.getByTestId('lib-board')).toHaveAttribute('data-fen', /^4R1k1\/5ppp\//);
});

test('a jump of many moves leaves no faded pieces on the board', async ({ page }) => {
  await page.goto('/learn/library/games/immortal-game');
  await expect(page.getByTestId('lib-board')).toHaveAttribute('data-ply', '0');
  await page.getByRole('button', { name: 'End', exact: true }).click();
  await expect(page.getByTestId('lib-board')).not.toHaveAttribute('data-ply', '0');
  expect(await page.locator('[data-testid=lib-board] .rq-fades .rq-piece').count()).toBe(0);
  // the analysis board's End and Start too
  await page.getByTestId('lib-analyse').click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  expect(await page.locator('.rq-fades .rq-piece').count()).toBe(0);
  await page.getByRole('button', { name: 'End', exact: true }).click();
  expect(await page.locator('.rq-fades .rq-piece').count()).toBe(0);
});

test('the library remembers: saved and recent on the overview', async ({ page }) => {
  await page.goto('/learn/library/rules/castling');
  await page.getByTestId('lib-save').click();
  await expect(page.getByTestId('lib-save')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('lib-save')).toHaveText('Saved');
  await page.getByTestId('lib-sec-index').click();
  await expect(page.getByTestId('lib-saved')).toContainText('Castling');
  await expect(page.getByTestId('lib-recent')).toContainText('Castling');
});

test('Learn links to the library', async ({ page }) => {
  await page.goto('/learn');
  await expect(page.getByTestId('learn-library-rules')).toContainText('Castling');
  await page.getByTestId('learn-library-rules').click();
  await expect(page).toHaveURL(/\/learn\/library\/rules\/castling$/);
  await expect(page.getByTestId('lib-title')).toHaveText('Castling');
  await page.goto('/learn');
  await page.getByTestId('learn-library-open').click();
  await expect(page).toHaveURL(/\/learn\/library$/);
});

test('Ctrl K finds openings and library entries, once each, and opens again at once', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('najdorf');
  const res = page.getByTestId('search-results');
  await expect(res).toContainText('Openings');
  await expect(res).toContainText('Sicilian Defence: Najdorf Variation');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/learn\/library\/openings\/sicilian-defence-najdorf-variation$/);
  // straight after picking a result, Ctrl K opens with results showing
  await page.keyboard.press('Control+k');
  await expect(res).toBeVisible();

  // the lesson and the Library page, each once
  await page.keyboard.type('lucena');
  await expect(res.getByRole('option').filter({ hasText: /Lucena position/ })).toHaveCount(2);
  await page.keyboard.press('Escape');
  // well-known lines come first
  await page.keyboard.press('Control+k');
  await page.keyboard.type('sicilian');
  await expect(res).toContainText('Najdorf');
  await page.keyboard.press('Escape');

  await page.keyboard.press('Control+k');
  await page.keyboard.type('library');
  await expect(res.getByRole('option', { name: /^Library/ })).toBeVisible();
});

test('analysis from a famous game keeps its players and one title', async ({ page }) => {
  await page.goto('/learn/library/games/immortal-game');
  await page.getByTestId('lib-analyse').click();
  await expect(page).toHaveURL(/\/analysis/);
  await expect(page.getByTestId('page-title')).toHaveText('Analysis: The Immortal Game');
  await expect(page.getByTestId('opening')).toHaveText('The Immortal Game');
  await expect(page.locator('.gs-col')).toContainText('Adolf Anderssen');
  await expect(page.locator('.gs-col')).toContainText('Lionel Kieseritzky');
});

test('nothing scrolls sideways: every Library entry type and the main pages', async ({ page }) => {
  test.setTimeout(150_000);
  const paths = ['/learn/library', '/learn/library/openings/sicilian-defence-najdorf-variation', '/learn/library/openings/italian-game', '/learn/library/traps/kieninger',
    '/learn/library/endgames/lucena', '/learn/library/checkmates/smothered', '/learn/library/tactics/fork', '/learn/library/glossary/outpost', '/learn/library/glossary/engine',
    '/learn/library/rules/castling', '/learn/library/games/immortal-game', '/learn/library/games/opera-game', '/', '/play', '/puzzles', '/learn', '/today', '/progress', '/bots', '/analysis', '/review', '/settings'];
  for (const path of paths) {
    await page.goto(path);
    await page.waitForTimeout(700);
    const wide = await page.evaluate(() => {
      const out: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page ' + document.documentElement.scrollWidth);
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const ox = getComputedStyle(el).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push((el.className || el.tagName) + ' ' + el.scrollWidth + '>' + el.clientWidth);
      }
      return out;
    });
    expect(wide, path).toEqual([]);
  }
  // the search results too
  await page.goto('/learn/library');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('gambit');
  await page.getByTestId('search-results').getByRole('option', { name: /See all .* in the library/ }).dispatchEvent('mousedown');
  await expect(page.getByTestId('lib-results')).toBeVisible();
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')].filter((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1).length)).toBe(0);
});

test('an endgame is played out against the CPU at Max, straight away', async ({ page }) => {
  await page.goto('/learn/library/endgames/kq-k');
  await page.getByTestId('lib-practise').click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('play-setup')).toHaveCount(0);
  await expect(page.getByTestId('play-board')).toHaveAttribute('data-fen', /^8\/8\/8\/3k4\/8\/8\/8\/K5Q1 w/);
  await expect(page.locator('.gs-col')).toContainText('CPU');
  await expect(page.locator('.gs-col')).toContainText('Max');
});

test('practising an opening trap: a short list, each opponent by how it plays', async ({ page }) => {
  await page.goto('/learn/library/traps/legal');
  await page.getByTestId('lib-practise').click();
  const list = page.getByTestId('practise-list');
  await expect(list).toBeVisible();
  await expect(list.locator('.sr')).toHaveCount(7);
  await expect(page.getByTestId('practise-cpu')).toContainText('Plays the best move');
  await expect(list.locator('.sr').nth(1)).toContainText(/Plays like a \d+/);
  await page.getByTestId('practise-all').click();
  await expect(page.getByTestId('bot-grid')).toBeVisible();
});
