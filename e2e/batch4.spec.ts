import { test, expect, type Page } from '@playwright/test';

test.setTimeout(180_000);

const MORPHY = `[Event "Paris"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8
13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.hm .rq-piece');
});

async function reviewMorphy(page: Page) {
  await page.goto('/review');
  await page.getByTestId('tab-pgn').click();
  await page.getByTestId('review-pgn').fill(MORPHY);
  await page.getByTestId('review-open').click();
  await expect(page.getByTestId('acc-white')).toHaveText(/^\d{1,3}\.\d$/, { timeout: 120_000 });
}
async function toPly(page: Page, n: number) {
  await page.keyboard.press('Home');
  for (let i = 0; i < n; i++) await page.keyboard.press('ArrowRight');
}

test('board editor: all eight ranks the same height, coordinates as on the board, counters kept', async ({ page }) => {
  await page.goto('/analysis');
  await page.getByTestId('fen-edit').click();
  await page.getByTestId('fen').fill('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
  await page.getByTestId('fen').press('Enter');
  await page.getByTestId('edit-board').click();
  const heights = await page.locator('[data-testid="edit-board-grid"] .sq').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);
  expect(heights).toHaveLength(1);
  expect(heights[0]).toBeGreaterThan(40);
  await expect(page.getByTestId('editor-fen')).toContainText(' 1 3');
  // ranks on the right-hand file, files on the bottom rank
  await expect(page.locator('[data-sq="h6"] .rk')).toHaveText('6');
  await expect(page.locator('[data-sq="a1"] .fl')).toHaveText('a');
});

test('review: no better-move arrow through a piece that is not there before the move; no inaccuracy called a hung piece', async ({ page }) => {
  await reviewMorphy(page);
  // 7... Qe7: the better move Bc5 would cross e7 on the board after the move
  await toPly(page, 14);
  await expect(page.getByTestId('label')).toHaveText(/^Qe7 /);
  await expect(page.locator('.rq-wrap line[marker-end]')).toHaveCount(0);
  // the summary and the coach name the same opening
  await page.keyboard.press('Home');
  const opening = (await page.locator('[data-testid="coach"] .opening').textContent())!.trim();
  for (let i = 1; i <= 6; i++) {
    await toPly(page, i);
    const t = (await page.getByTestId('coach-text').textContent()) ?? '';
    const m = t.match(/in the (.+?)(\.|,| now)/);
    if (m && /Opening|Defen[cs]e|Game|Gambit/.test(m[1])) expect(opening).toContain(m[1].split(':')[0].replace(/^the /i, ''));
  }
  const tags = await page.getByTestId('moments').locator('li').allTextContents();
  for (const t of tags) if (/\?!/.test(t)) expect(t).not.toContain('Hung a piece');
});

test('game: resign asks with a cancel, focus mode says how to leave', async ({ page }) => {
  await page.goto('/play');
  await page.getByTestId('pick-nell').click();
  await page.getByTestId('side-white').click();
  await page.getByTestId('tc').click();
  await page.getByTestId('tc-none').click();
  await page.getByTestId('play-start').click();
  const box = (await page.locator('.gs .rq-board').boundingBox())!;
  const s = box.width / 8;
  await page.mouse.click(box.x + 4.5 * s, box.y + 6.5 * s);
  await page.mouse.click(box.x + 4.5 * s, box.y + 4.5 * s);
  await expect(page.getByTestId('resign')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('resign').click();
  await expect(page.getByTestId('resign')).toHaveText(/Resign game/);
  await page.getByTestId('resign-cancel').click();
  await expect(page.getByTestId('resign')).toHaveText(/^Resign$/);
  await page.getByTestId('focus').click();
  await expect(page.getByTestId('focus')).toHaveText(/Leave focus/);
  await page.getByTestId('focus').click();
  await expect(page.locator('nav.side')).toBeVisible();
});

test('home at 1440 x 900: time, Play, the daily puzzle and the puzzle modes in view; You, never Guest', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId('home-how-bot').click();
  await expect(page.getByTestId('home-tc')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('home-play')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('daily-open')).toBeInViewport({ ratio: 1 });
  // 0.99: WebKit clips a fraction of a pixel at the rounded panel's edge
  await expect(page.getByTestId('mode-mine')).toBeInViewport({ ratio: 0.99 });
  const cut = await page.locator('[data-testid="home-puzzles"] b, [data-testid="home-hero"] b').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
  expect(cut).toBe(0);
  await expect(page.getByTestId('me')).toHaveText(/You/);
  await expect(page.locator('body')).not.toContainText('Guest');
  await page.goto('/play');
  await expect(page.getByTestId('play-setup')).not.toContainText('Guest');
  // the panel and the board column end on the same line
  const col = (await page.locator('.gs-col').boundingBox())!;
  const side = (await page.locator('.gs-side').boundingBox())!;
  expect(Math.abs(col.y + col.height - (side.y + side.height))).toBeLessThanOrEqual(1);
});
