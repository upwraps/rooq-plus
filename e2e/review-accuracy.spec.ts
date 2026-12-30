import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

// Queue 3e1 (Sayer, 20 Nov): 24.Rxd4 was "good, Nc6+ was a bit stronger" and 24...cxd4? got a Best star.
// Real review settings here (no node override): full pass, then the refine pass on the moves it cannot settle.
test.setTimeout(240_000);

// the game is not in the repository (scripts/review-regress was left out), so the test runs only where it exists
const FILE = new URL('../scripts/review-regress/rxd4.pgn', import.meta.url);
const PGN = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
test.skip(!PGN, 'scripts/review-regress/rxd4.pgn is not in the repository');

test('24.Rxd4 is a sacrifice that holds, 24...cxd4 is not the best move, and no label changes once shown', async ({ page }) => {
  await page.goto('/review');
  await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('rooq'); });
  await page.reload();
  await page.getByTestId('tab-pgn').click();
  await page.getByTestId('review-pgn').fill(PGN);
  await page.getByTestId('review-open').click();
  await page.waitForFunction(() => (window as unknown as { __rqReview?: { full?: number } }).__rqReview?.full, null, { timeout: 230_000, polling: 250 });
  const t = await page.evaluate(() => (window as unknown as { __rqReview: Record<string, number> }).__rqReview);
  expect(t.changed).toBe(0);
  expect(t.refined).toBeGreaterThan(0);
  await expect(page.getByTestId('acc-white')).toHaveText(/^\d{1,3}\.\d$/);

  const moves = page.getByTestId('moves').locator('.move');
  await moves.filter({ hasText: /^\s*Rxd4/ }).nth(1).click();
  const coach = page.getByTestId('coach');
  await expect(coach).toContainText(/Rxd4 is (brilliant|great)/);
  await expect(coach).toContainText('rook on d4');
  await expect(coach).not.toContainText(/stronger|was the top move/);

  await moves.filter({ hasText: /^\s*cxd4/ }).first().click();
  await expect(coach).toContainText(/cxd4 is (an inaccuracy|a mistake|a blunder)/);
  await expect(coach).toContainText('Kb6');
});
