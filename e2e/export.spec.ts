import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const PGN = `[Event "Casual"]
[Date "2026.12.29"]
[White "Ada"]
[Black "Bo"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 1-0`;

test('the board menu downloads the game as a PGN file named after the players', async ({ page }) => {
  await page.goto('/analysis');
  await page.waitForSelector('.rq-piece');
  await page.getByTestId('more').click();
  await page.getByRole('menuitem', { name: 'Paste PGN or FEN' }).click();
  await page.getByTestId('import-text').fill(PGN);
  await page.getByTestId('import-open').click();
  await page.getByTestId('more').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Download PGN' }).click()]);
  expect(dl.suggestedFilename()).toBe('Ada-vs-Bo-2026-12-29.pgn');
  const text = readFileSync((await dl.path())!, 'utf8');
  expect(text).toContain('[White "Ada"]');
  expect(text).toContain('2. Nf3 Nc6');
});

test('Settings saves every played game in one PGN file, and the button waits for a first game', async ({ page }) => {
  await page.goto('/settings');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('export-games')).toBeDisabled();
  const game = (id: string, at: number, moves: string) => ({ id, at, opp: 'b1', oppName: 'Bot', oppRating: 1200, engine: false, you: 'white', result: '*', outcome: 'draw', reason: '', tc: '', moves: 1, pgn: `[White "You"]\n[Black "Bot"]\n[Result "*"]\n\n${moves} *` });
  await page.evaluate((games) => localStorage.setItem('rooq.games.v1', JSON.stringify(games)), [game('b', 2, '1. d4'), game('a', 1, '1. e4')]);
  await page.reload();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-games').click()]);
  expect(dl.suggestedFilename()).toMatch(/^rooq-games-\d{4}-\d{2}-\d{2}\.pgn$/);
  const text = readFileSync((await dl.path())!, 'utf8');
  expect(text.indexOf('1. e4')).toBeLessThan(text.indexOf('1. d4'));
});
