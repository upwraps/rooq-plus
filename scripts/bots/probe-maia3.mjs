// Probe Maia-3 Elo conditioning: node scripts/bots/probe-maia3.mjs
import { readFileSync } from 'node:fs';
import { Maia3 } from 'maia3-js/web';
const bytes = readFileSync(new URL('../../node_modules/maia3-js/models/maia3_5m.onnx', import.meta.url));
const maia = new Maia3({ modelBytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), numThreads: 4 });
let t = Date.now();
await maia.load();
console.log('load ms', Date.now() - t);
const fens = [
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  // black queen hangs-ish? white to move can take free knight on e5
  'r1bqkb1r/pppp1ppp/5n2/4n3/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 5',
  'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
];
for (const fen of fens) {
  console.log('\n' + fen);
  for (const elo of [0, 400, 600, 800, 1000, 1100, 1300, 1600, 1900, 2200, 2600]) {
    t = Date.now();
    const [r] = await maia.predictBatch([{ fen, selfElo: elo, oppoElo: elo }], { topK: 0 });
    const top = [...r.moves.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, p]) => m + ' ' + p.toFixed(2)).join(', ');
    let H = 0; for (const p of r.moves.values()) if (p > 0) H -= p * Math.log2(p);
    console.log(String(elo).padStart(5), 'H=' + H.toFixed(2), 'win=' + r.winProbability.toFixed(2), top, (Date.now() - t) + 'ms');
  }
}
