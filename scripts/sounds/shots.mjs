// Screens of Settings > Sounds and the Credits entry. Usage: node scripts/sounds/shots.mjs <base url> <out dir>
import { chromium, webkit } from '@playwright/test';
const [base, out] = process.argv.slice(2);
for (const [name, type] of [['chromium', chromium], ['webkit', webkit]]) {
  const browser = await type.launch({ args: name === 'chromium' ? ['--mute-audio'] : [] });
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    if (name === 'webkit' && w === 1920) continue;
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(base + '/settings');
    await page.waitForSelector('[data-testid="sound-wood"]');
    await page.screenshot({ path: `${out}/settings-${name}-${w}.png` });
    await page.getByTestId('sound-crisp').hover();
    await page.locator('.snds').screenshot({ path: `${out}/sounds-row-${name}-${w}.png` });
    await page.goto(base + '/credits');
    await page.waitForSelector('[data-testid="credits-sounds"]');
    await page.getByTestId('credits-sounds').screenshot({ path: `${out}/credits-sounds-${name}-${w}.png` });
    await page.close();
  }
  await browser.close();
}
