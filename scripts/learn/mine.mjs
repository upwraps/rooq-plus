// Pull candidate positions for the Learn path from the lichess puzzle database (CC0).
// Run : zstdcat ~/data/lichess-puzzles/lichess_db_puzzle.csv.zst | node scripts/learn/mine.mjs content/learn/mined.json
// Each bucket keeps the most played, best liked puzzles that match it; nothing here is trusted until verify.ts has run.
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';

const out = process.argv[2];
const BUCKETS = [
  // [name, need all of these themes, none of these, min rating, max rating, keep]
  ['mate1', ['mateIn1'], ['backRankMate', 'smotheredMate'], 400, 1000, 500],
  ['mate1back', ['mateIn1', 'backRankMate'], [], 400, 1100, 80],
  ['mate1smother', ['mateIn1', 'smotheredMate'], [], 400, 1400, 60],
  ['mate2', ['mateIn2'], [], 500, 1100, 80],
  ['hang1', ['hangingPiece', 'oneMove'], [], 400, 1000, 200],
  ['hang2', ['hangingPiece', 'short'], [], 500, 1100, 80],
  ['fork', ['fork', 'short'], ['mate'], 500, 1150, 400],
  ['pin', ['pin', 'short'], ['mate', 'fork'], 500, 1250, 200],
  ['skewer', ['skewer', 'short'], ['mate', 'fork'], 500, 1350, 160],
  ['opening', ['opening', 'short'], ['mate'], 500, 1100, 120],
  ['defend', ['defensiveMove'], ['mate'], 500, 1200, 150],
  ['disc', ['discoveredAttack', 'short'], ['mate'], 600, 1300, 120],
];
const keep = Object.fromEntries(BUCKETS.map((b) => [b[0], []]));
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
let n = 0;
for await (const line of rl) {
  if (n++ === 0) continue;
  const c = line.split(',');
  const [id, fen, moves, rating, rd, pop, plays, themes, url] = c;
  const r = +rating, p = +pop, pl = +plays;
  if (p < 85 || pl < 800 || +rd > 90) continue;
  const ts = themes.split(' ');
  for (const [name, all, none, lo, hi] of BUCKETS) {
    if (r < lo || r > hi) continue;
    if (!all.every((t) => ts.includes(t)) || none.some((t) => ts.includes(t))) continue;
    keep[name].push({ id, fen, moves: moves.split(' '), rating: r, plays: pl, pop: p, themes: ts, game: url });
  }
}
const res = {};
for (const [name, , , , , k] of BUCKETS) {
  res[name] = keep[name].sort((a, b) => b.pop * Math.log(b.plays) - a.pop * Math.log(a.plays) || (a.id < b.id ? -1 : 1)).slice(0, k);
}
writeFileSync(out, JSON.stringify({ source: 'lichess_db_puzzle.csv (CC0), https://database.lichess.org/#puzzles', made: new Date().toISOString(), buckets: res }));
console.log(Object.entries(res).map(([k, v]) => k + ' ' + v.length).join('\n'));
