// Opening results from the lichess game dumps (CC0) -> packages/web/src/data/opening-stats.json
// Input: content/library/lichess-stats.tsv, made  by ~/data/lichess/agg.awk over the first 2 GB of the
// 2026-08, 2026-09 and 2026-10 standard rated dumps (blitz and slower: base + 40 x increment of 180 s or more).
// Output: { lichess opening name: [w, d, b] x 5 rating bands (<1200, 1200-1599, 1600-1999, 2000-2399, 2400+) }
// node scripts/library/stats.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const out = {};
let games = 0;
for (const line of readFileSync('content/library/lichess-stats.tsv', 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const [name, band, w, d, b] = line.split('\t');
  if (name === '?' || !name) continue;
  const row = (out[name] ??= Array(15).fill(0));
  const i = +band * 3;
  row[i] += +w; row[i + 1] += +d; row[i + 2] += +b;
  games += +w + +d + +b;
}
writeFileSync('packages/web/src/data/opening-stats.json', JSON.stringify({ games, names: out }));
console.log(Object.keys(out).length, 'names,', games, 'games');
