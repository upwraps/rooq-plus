import { test, expect, type Page } from '@playwright/test';

/** The sound hooks in src/lib/sound.ts (window.__rqSound). */
type Hook = {
  log: { kind: string; file: string; at: number; when: number; ctxTime: number; lead: number; base: number; out: number }[];
  clips: Map<string, unknown>;
  kinds: string[];
  filesOf: (t: string, k: string) => string[];
  load: (t: string) => Promise<void>;
  play: (k: string, t?: string, v?: number) => void;
  ctx: AudioContext | null;
  ext: string | null;
};
declare global { interface Window { __rqSound: Hook } }

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.evaluate(() => { localStorage.clear(); });
  await page.goto(path);
}

/** every 4xx/5xx under /sounds/ */
function watch404(page: Page) {
  const bad: string[] = [];
  page.on('response', (r) => { if (r.url().includes('/sounds/') && r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  page.on('requestfailed', (r) => { if (r.url().includes('/sounds/')) bad.push('failed ' + r.url()); });
  return bad;
}

test('every sound of Wood and Crisp loads, decodes and plays; nothing 404s', async ({ page }) => {
  const bad = watch404(page);
  await open(page, '/settings');
  await page.locator('body').click({ position: { x: 5, y: 5 } }); // a click lets audio start
  const res = await page.evaluate(async () => {
    const h = window.__rqSound;
    const out: Record<string, string[]> = {};
    for (const t of ['wood', 'crisp']) {
      await h.load(t);
      const missing: string[] = [];
      for (const k of h.kinds) for (const f of h.filesOf(t, k)) if (!h.clips.has(f)) missing.push(k + ':' + f);
      out[t] = missing;
      for (const k of h.kinds) h.play(k, t, 0.01);
    }
    return { out, played: h.log.length, kinds: h.kinds.length, state: h.ctx?.state, ext: h.ext };
  });
  expect(res.out.wood).toEqual([]);
  expect(res.out.crisp).toEqual([]);
  expect(res.played).toBeGreaterThanOrEqual(Math.min(50, res.kinds * 2));
  expect(bad).toEqual([]);
  test.info().annotations.push({ type: 'format', description: String(res.ext) + ' ' + res.state });
});

test('moves pick a random take, never the same twice in a row', async ({ page }) => {
  await open(page, '/settings');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  const files = await page.evaluate(async () => {
    const h = window.__rqSound;
    await h.load('wood');
    h.log.length = 0;
    for (let i = 0; i < 30; i++) h.play('move', 'wood', 0.01);
    return h.log.map((x) => x.file);
  });
  expect(files.length).toBe(30);
  expect(new Set(files).size).toBeGreaterThanOrEqual(2);
  for (let i = 1; i < files.length; i++) expect(files[i]).not.toBe(files[i - 1]);
});

test('settings: the sound set and volume survive a reload; each set has a preview', async ({ page }) => {
  const bad = watch404(page);
  await open(page, '/settings');
  await page.getByTestId('sound-crisp').click();
  await page.getByTestId('volume').fill('0.4');
  await expect(page.getByTestId('sound-crisp')).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByTestId('sound-crisp')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('volume')).toHaveValue('0.4');
  await page.evaluate(() => { window.__rqSound.log.length = 0; });
  await page.getByTestId('sound-preview-wood').click();
  await expect.poll(() => page.evaluate(() => window.__rqSound.log.map((x) => x.file).join(' ')), { timeout: 5000 }).toMatch(/wood\/move-\d wood\/capture-\d wood\/check/);
  // the chosen set stays Crisp: preview only plays
  await expect(page.getByTestId('sound-crisp')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('sound-preview-off')).toHaveCount(0);
  await page.getByTestId('sound-off').click();
  await page.evaluate(() => { window.__rqSound.log.length = 0; });
  await page.reload();
  await expect(page.getByTestId('sound-off')).toHaveAttribute('aria-checked', 'true');
  expect(bad).toEqual([]);
});

test('latency: a move on the analysis board to its sound', async ({ page, browserName }) => {
  await open(page, '/analysis');
  await page.waitForSelector('.rq-piece');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.evaluate(() => window.__rqSound.load('wood'));
  const box = (await page.locator('.rq-board, [data-testid="board"]').first().boundingBox())!;
  const sq = box.width / 8;
  const samples: { js: number; out: number; lead: number }[] = [];
  // e2-e4, then back to the start, a few times; the board is white at the bottom
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => {
      (window as unknown as { __up: number }).__up = 0;
      window.addEventListener('pointerup', () => { (window as unknown as { __up: number }).__up = performance.now(); }, { once: true, capture: true });
      window.__rqSound.log.length = 0;
    });
    const from = { x: box.x + sq * 4.5, y: box.y + sq * 6.5 }, to = { x: box.x + sq * 4.5, y: box.y + sq * 4.5 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    const r = await page.waitForFunction(() => {
      const l = window.__rqSound.log.at(-1);
      const up = (window as unknown as { __up: number }).__up;
      return l && up ? { js: l.when - up, out: (l.base + l.out) * 1000, lead: l.lead * 1000 } : null;
    }).then((h) => h.jsonValue());
    samples.push(r!);
    await page.keyboard.press('ArrowUp'); // back to the start
    await page.waitForTimeout(150);
  }
  const med = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const js = med(samples.map((s) => s.js)), out = med(samples.map((s) => s.out)), lead = med(samples.map((s) => s.lead));
  // the silence each format decodes to before the hit (an MP3 encoder adds some; it is skipped at play time)
  const leads = await page.evaluate(async () => {
    const c = window.__rqSound.ctx!, out: Record<string, number> = {};
    for (const e of ['webm', 'mp3']) {
      try {
        const b = await c.decodeAudioData(await (await fetch('/sounds/v1/wood/move-1.' + e)).arrayBuffer());
        const d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) <= 0.004) i++;
        out[e] = (i / b.sampleRate) * 1000;
      } catch { out[e] = -1; }
    }
    return { ...out, ext: window.__rqSound.ext, rate: c.sampleRate };
  });
  console.log(`[latency] ${browserName}: pointer up to start() ${js.toFixed(1)} ms; the context's base + output latency ${out.toFixed(1)} ms; lead skipped ${lead.toFixed(1)} ms; format ${leads.ext} at ${leads.rate} Hz; silence before the hit as decoded: webm ${leads.webm.toFixed(1)} ms, mp3 ${leads.mp3.toFixed(1)} ms`);
  expect(js).toBeLessThan(50);
});
