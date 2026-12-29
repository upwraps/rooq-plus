// Render PNG icons from public/icon.svg: node scripts/icons.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const svg = readFileSync('packages/web/public/icon.svg', 'utf8');
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 600, height: 600 }, deviceScaleFactor: 1 });
for (const [name, size, bg] of [['apple-touch-icon.png', 180, '#0c0b0a'], ['icon-192.png', 192, 'transparent'], ['icon-512.png', 512, '#0c0b0a']]) {
  await p.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;background:${bg}">${svg.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</div></body></html>`);
  await p.screenshot({ path: 'packages/web/public/' + name, clip: { x: 0, y: 0, width: size, height: size }, omitBackground: true });
}
await b.close();
console.log('icons ok');
