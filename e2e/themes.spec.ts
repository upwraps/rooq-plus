import { test, expect, type Page } from '@playwright/test';
import { THEMES, ACCENTS, TOKENS, themeVars } from '../packages/web/src/lib/theme';

// Colour themes: every token from one place (src/lib/theme.ts), kept over a reload, painted before the app loads
/** each value as the browser computes it: colours through an element's color, anything else as written (spaces squeezed) */
const resolve = (page: Page, vals: Record<string, string> | null) => page.evaluate(([ks, vals]) => {
  const s = getComputedStyle(document.documentElement);
  const i = document.createElement('i'); document.body.append(i);
  const out = Object.fromEntries(ks.map((k) => {
    const v = (vals ? vals[k] : s.getPropertyValue(k)).trim();
    // --glow (a shadow) is checked by the unit test; engines differ in whether they resolve the var() inside it
    if (k === '--glow') return [k, ''];
    i.style.color = ''; i.style.color = v; return [k, getComputedStyle(i).color];
  }));
  i.remove();
  return out;
}, [[...TOKENS], vals] as const);
const rootVars = (page: Page) => resolve(page, null);
const expected = (page: Page, v: Record<string, string>) => resolve(page, v);

test.beforeEach(async ({ page }) => {
  await page.goto('/settings');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId('theme-black-gold').waitFor();
});

test('Black + gold is app.css itself: no inline colours and nothing stored to paint', async ({ page }) => {
  expect(await page.evaluate(() => document.documentElement.getAttribute('style') ?? '')).toBe('');
  expect(await page.evaluate(() => localStorage.getItem('rooq.theme.v1'))).toBeNull();
  expect(await rootVars(page)).toEqual(await expected(page, themeVars(THEMES[0], ACCENTS[0])));
});

test('every theme and accent sets every token, and keeps it over a reload', async ({ page }) => {
  test.setTimeout(120_000);
  for (const t of THEMES) for (const a of ACCENTS) {
    await page.getByTestId('theme-' + t.id).click();
    await page.getByTestId('accent-' + a.id).click();
    const want = await expected(page, themeVars(t, a));
    expect(await rootVars(page), t.id + ' ' + a.id).toEqual(want);
    // the page itself follows
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(want['--c0']);
  }
  await page.getByTestId('theme-oled').click();
  await page.getByTestId('accent-wine').click();
  await page.reload();
  await expect(page.getByTestId('theme-oled')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('accent-wine')).toHaveAttribute('aria-checked', 'true');
  expect(await rootVars(page)).toEqual(await expected(page, themeVars(THEMES.find((t) => t.id === 'oled')!, ACCENTS.find((a) => a.id === 'wine')!)));
  // back to the default: every inline colour goes
  await page.getByTestId('theme-black-gold').click();
  await page.getByTestId('accent-gold').click();
  expect(await page.evaluate(() => document.documentElement.getAttribute('style') ?? '')).toBe('');
});

test('no flash: the theme is on the root element before the app script runs', async ({ page }) => {
  await page.getByTestId('theme-wine-champagne').click();
  await page.getByTestId('accent-ivory').click();
  // 'interactive' comes before module scripts run: whatever is on the root then was put there by index.html
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      const w = window as unknown as { __early?: unknown };
      if (document.readyState === 'interactive' && !w.__early) w.__early = { c0: getComputedStyle(document.documentElement).getPropertyValue('--c0').trim().toLowerCase(), acc: getComputedStyle(document.documentElement).getPropertyValue('--acc').trim().toLowerCase(), app: document.getElementById('app')?.childElementCount ?? -1 };
    });
  });
  await page.reload();
  await page.getByTestId('theme-wine-champagne').waitFor();
  const early = await page.evaluate(() => (window as unknown as { __early?: { c0: string; acc: string; app: number } }).__early);
  expect(early).toEqual({ c0: '#1d1316', acc: '#eee4cf', app: 0 });
});

test('no flash: the chosen theme is painted before the app has loaded', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'holding the module script back stalls WebKit\'s page; the test above covers WebKit');
  await page.getByTestId('theme-graphite-gold').click();
  await page.getByTestId('accent-champagne').click();
  // hold the app's script back; the page still paints, in the chosen theme
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/(assets\/index-[^/]+\.js|src\/main\.ts)(\?.*)?$/, async (route) => { await held; await route.continue(); });
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => document.body && getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)');
  expect(await page.locator('#app').evaluate((e) => e.childElementCount)).toBe(0);
  const g = themeVars(THEMES.find((t) => t.id === 'graphite-gold')!, ACCENTS.find((a) => a.id === 'champagne')!);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c0').trim().toLowerCase())).toBe(g['--c0']);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acc').trim().toLowerCase())).toBe(g['--acc']);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(27, 27, 28)');
  release();
  await page.getByTestId('theme-graphite-gold').waitFor();
  await expect(page.getByTestId('theme-graphite-gold')).toHaveAttribute('aria-checked', 'true');
});

test('OLED: board squares and piece sets are not touched by the theme', async ({ page }) => {
  await page.getByTestId('theme-oled').click();
  await page.getByRole('radio', { name: 'Oak' }).click();
  await page.getByTestId('pieces-cburnett').click();
  await page.goto('/analysis');
  await page.waitForSelector('.rq-piece');
  const host = page.locator('.board-host').first();
  expect(await host.getAttribute('style')).toContain('/pieces/cburnett/wP.svg');
  expect(await host.evaluate((e) => getComputedStyle(e).getPropertyValue('--rq-light').trim())).toBe('#ecd6b1');
  expect(await host.evaluate((e) => getComputedStyle(e).getPropertyValue('--rq-dark').trim())).toBe('#b68962');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
});
