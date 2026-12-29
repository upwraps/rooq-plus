import { chromium } from '@playwright/test';
const [base, out, ...urls] = process.argv.slice(2);
const W = +(process.env.SHOT_W ?? 1440), H = +(process.env.SHOT_H ?? 900);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let i = 0;
for (const u of urls) {
  const [path, actions] = u.split('#');
  await p.goto(base + path); await p.waitForTimeout(1200);
  for (const a of (actions ?? '').split(',').filter(Boolean)) { if (a.startsWith('click:')) await p.getByTestId(a.slice(6)).first().click(); else if (a.startsWith('wait')) await p.waitForTimeout(+a.slice(4)); else if (a.startsWith('eval:')) await p.evaluate(a.slice(5)); await p.waitForTimeout(250); }
  await p.waitForTimeout(400);
  const full = await p.evaluate(() => { const el = document.querySelector('.lh'); return el ? el.scrollHeight - el.clientHeight : 0; });
  if (full > 0) await p.setViewportSize({ width: W, height: H + full });
  await p.screenshot({ path: out + '/q' + (i++) + '.png' });
  if (full > 0) await p.setViewportSize({ width: W, height: H });
}
console.log('errors', errs.join('\n') || 'none');
await b.close();
