// Social card from the live review UI: node scripts/og.mjs <baseUrl> <out.png>
import { chromium } from '@playwright/test';
const [base, out] = process.argv.slice(2);
const PGN = `[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.goto(base + '/review');
await p.evaluate((pgn) => localStorage.setItem('rooq.analysis.v1', JSON.stringify({ pgn, path: [], orientation: 'white' })), PGN);
await p.reload();
await p.waitForFunction(() => /\d+\.\d/.test(document.querySelector('[data-testid="acc-black"]')?.textContent ?? ''), null, { timeout: 180000 });
for (let i = 0; i < 19; i++) await p.getByTestId('next').click();
await p.waitForTimeout(500);
await p.screenshot({ path: out });
await b.close();
console.log('og ok');
