// Turns the lichess extract + calibration into the files the site ships:
//   packages/bots/src/data/calib.json   temperature + slip per model and band (3-band median), with the fit's stats
//   packages/bots/src/data/timing.json  think-time model per band, speed and phase: [median log(spent/clock), spread]
//   packages/web/public/bots/book-<band>.json  opening continuations
// usage: node scripts/bots/build-data.mjs ~/scratch/lichess-out ~/scratch/calib
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [dataDir, calibDir] = process.argv.slice(2);
const root = new URL('../../', import.meta.url).pathname;
const BANDS = []; for (let b = 400; b <= 2200; b += 100) BANDS.push(b);
const med3 = (a, b, c) => [a, b, c].sort((x, y) => x - y)[1];

const raw = JSON.parse(readFileSync(calibDir + '/calib.json', 'utf8'));
const calib = { source: 'lichess rapid+classical, Oct 2026 (CC0), 500 positions per band, Stockfish 19 lite depth 8', models: {} };
for (const m of ['maia3', 'maia2']) {
  const r = raw[m];
  calib.models[m] = {};
  BANDS.forEach((b, i) => {
    const prev = r[BANDS[Math.max(0, i - 1)]], cur = r[b], next = r[BANDS[Math.min(BANDS.length - 1, i + 1)]];
    const round = (x) => Math.round(x * 1000) / 1000;
    calib.models[m][b] = {
      T: med3(prev.T, cur.T, next.T),
      slip: med3(prev.slip, cur.slip, next.slip),
      human: { loss: round(cur.human.loss), blunder40: round(cur.human.blunder40), hung40: round(cur.human.hung40) },
      bot: { loss: round(cur.bot.loss), blunder40: round(cur.bot.blunder40), hung40: round(cur.bot.hung40), match: round(cur.bot.match) },
    };
  });
}
mkdirSync(root + 'packages/bots/src/data', { recursive: true });
writeFileSync(root + 'packages/bots/src/data/calib.json', JSON.stringify(calib, null, 1));

const t = JSON.parse(readFileSync(dataDir + '/timing.json', 'utf8'));
const q = (hist, p) => { const n = hist.reduce((a, b) => a + b, 0); let acc = 0; for (let i = 0; i < hist.length; i++) { acc += hist[i]; if (acc >= p * n) return t.HMIN + (i + 0.5) * t.HSTEP; } return 0; };
const timing = {};
for (const [key, v] of Object.entries(t.timing)) {
  const [band, speed, phase] = key.split('|');
  if (v.n < 200) continue;
  const mu = q(v.hist, 0.5), spread = (q(v.hist, 0.75) - q(v.hist, 0.25)) / 1.349;
  ((timing[band] ??= {})[speed] ??= {})[phase] = [Math.round(mu * 100) / 100, Math.round(spread * 100) / 100];
}
writeFileSync(root + 'packages/bots/src/data/timing.json', JSON.stringify(timing));

const books = JSON.parse(readFileSync(dataDir + '/books.json', 'utf8'));
mkdirSync(root + 'packages/web/public/bots', { recursive: true });
for (const b of BANDS) writeFileSync(root + 'packages/web/public/bots/book-' + b + '.json', JSON.stringify(books[b] ?? {}));
console.log('ok', Object.keys(timing).length, 'timing bands');
