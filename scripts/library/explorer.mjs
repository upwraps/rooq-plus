// Next moves for the opening explorer, from the lichess game dumps (CC0) -> packages/web/src/data/opening-moves.json
// Input: ~/data/lichess/moves/{08,09,10}.tsv , made by scripts/library/lichess-moves.awk over the first
// 1.5 GB of the 2026-08, 2026-09 and 2026-10 standard rated dumps (blitz and slower, as for the results), counting the
// move played after every prefix of a named line (targets.txt: every prefix of every line in openings.json).
// Output: { games, p: { "e4 c5": [[san, white wins, draws, black wins], ...] } }, moves by games, a prefix kept when 50
// or more games reached it, a move when it has 1% of them (at least 5 games), at most 8.
// node scripts/library/explorer.mjs [dir]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const dir = process.argv[2] ?? process.env.HOME + '/data/lichess/moves';
const acc = new Map();
let games = 0;
for (const f of readdirSync(dir).filter((x) => /^\d\d\.tsv$/.test(x))) {
  for (const line of readFileSync(dir + '/' + f, 'utf8').split('\n')) {
    if (!line) continue;
    const [pre, mv, w, d, b] = line.split('\t');
    let m = acc.get(pre); if (!m) acc.set(pre, (m = new Map()));
    const r = m.get(mv) ?? [0, 0, 0];
    r[0] += +w; r[1] += +d; r[2] += +b;
    m.set(mv, r);
  }
  const t = readFileSync(dir + '/' + f.replace('.tsv', '.total'), 'utf8').match(/TOTAL\t(\d+)/);
  games += t ? +t[1] : 0;
}
const p = {};
for (const [pre, m] of acc) {
  const rows = [...m].map(([mv, r]) => [mv, ...r]).sort((a, b) => b[1] + b[2] + b[3] - (a[1] + a[2] + a[3]));
  const total = rows.reduce((s, r) => s + r[1] + r[2] + r[3], 0);
  if (total < 50) continue;
  p[pre] = rows.filter((r) => r[1] + r[2] + r[3] >= Math.max(5, total * 0.01)).slice(0, 8);
}
writeFileSync('packages/web/src/data/opening-moves.json', JSON.stringify({ games, p }));
console.log(Object.keys(p).length, 'positions,', games, 'games');
