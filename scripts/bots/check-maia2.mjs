// node scripts/bots/.out/check-maia2.mjs : Maia-2 sanity (README example: Nf1 ~0.66 at 1500)
import { readFileSync } from 'node:fs';
import * as ort from 'onnxruntime-web';
import { createRunner } from '../../packages/bots/src/runners';
ort.env.wasm.numThreads = 1;
for (const f of ['maia2-rapid.onnx', 'maia2-rapid.q8f16.onnx']) {
  const r = await createRunner('maia2', ort, new Uint8Array(readFileSync(process.env.HOME + '/scratch/maia2dl/' + f)));
  const out = await r.predict([
    { fen: 'r1b2rk1/2q1bppp/p2p1n2/np2p3/3PP3/5N1P/PPBN1PP1/R1BQR1K1 w - - 0 13', history: [], selfElo: 1500, oppoElo: 1500 },
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', history: [], selfElo: 1500, oppoElo: 1500 },
    { fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', history: [], selfElo: 1500, oppoElo: 1500 },
  ]);
  console.log(f, out.map((p) => p.moves.slice(0, 4).map(([u, x]) => u + ' ' + x.toFixed(3)).join(', ') + ' | win ' + p.win.toFixed(3)).join('\n  '));
}
