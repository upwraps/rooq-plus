// Bot calibration (runs ):
//   node .out/calibrate.mjs <lichess-out dir> <work dir> <stage: sf | fit | parity> [perBand]
// sf:  replays sampled human positions, scores every legal move with Stockfish (lite, depth 8, all moves)
// fit: for each band and model, finds temperature + slip rate so the bot's mean expected-points loss and
//      blunder rate on the same positions match the humans' (same engine for both)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { Position, parseSan } from '@rooq/rules';
import { expected } from '@rooq/review';
import { createRunner } from '../../packages/bots/src/runners';
import { moveFacts, type MoveFacts } from '../../packages/bots/src/hang';
import { shaped, slipMoves } from '../../packages/bots/src/choose';
import type { Policy, PolicyInput } from '../../packages/bots/src/types';

const [dataDir, work, stage, perBandArg] = process.argv.slice(2);
const PER_BAND = Number(perBandArg ?? 500);
mkdirSync(work, { recursive: true });
const BANDS: number[] = []; for (let b = 400; b <= 2200; b += 100) BANDS.push(b);
const ONLY = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null;
const CALIB = work + '/calib' + (process.env.TAG ? '-' + process.env.TAG : '') + '.json';

interface Sample { fen: string; history: string[]; human: string; elo: number; opp: number; ply: number }
function loadSamples(): Record<number, Sample[]> {
  const raw = JSON.parse(readFileSync(dataDir + '/positions.json', 'utf8'));
  const out: Record<number, Sample[]> = {};
  for (const b of BANDS) {
    out[b] = [];
    for (const s of (raw[b] ?? []).slice(0, PER_BAND)) {
      try {
        const pos = Position.standard();
        const fens: string[] = [pos.fen()];
        for (const san of s.moves.split(' ')) { pos.play(parseSan(pos, san)); fens.push(pos.fen()); }
        const fen = fens.pop()!;
        if (!pos.legalCodes().length) continue;
        const mv = parseSan(pos, s.human);
        const code = pos.findCode(mv)!;
        out[b].push({ fen, history: fens.slice(-8), human: pos.uci(code), elo: s.elo, opp: s.opp, ply: s.ply });
      } catch { /* skip unreadable */ }
    }
  }
  return out;
}

// ---- Stockfish pool (node build of the same lite engine the site uses) ----
const SF = process.env.HOME + '/scratch/sf/stockfish-19-lite-single.js';
class Sf {
  p = spawn('node', [SF]);
  buf = '';
  waiters: ((l: string) => void)[] = [];
  lines: string[] = [];
  constructor() {
    this.p.stdout.on('data', (d) => {
      this.buf += d;
      const ls = this.buf.split('\n'); this.buf = ls.pop()!;
      for (const l of ls) { this.lines.push(l); if (l.startsWith('bestmove') || l === 'readyok') { const w = this.waiters.shift(); w?.(l); } }
    });
    this.p.stdin.write('uci\nsetoption name MultiPV value 256\nsetoption name Hash value 16\n');
  }
  send(s: string) { this.p.stdin.write(s + '\n'); }
  wait() { return new Promise<string>((r) => this.waiters.push(r)); }
  async scoreAll(fen: string, depth: number): Promise<Record<string, number>> {
    this.lines = [];
    this.send('ucinewgame'); this.send('isready'); await this.wait();
    this.lines = [];
    this.send('position fen ' + fen); this.send('go depth ' + depth);
    await this.wait();
    const ep: Record<string, number> = {};
    for (const l of this.lines) {
      const m = / depth (\d+) .*? multipv \d+ score (cp|mate) (-?\d+)(?: (?:upperbound|lowerbound))? .*? pv (\S+)/.exec(l);
      if (!m || +m[1] !== depth) continue;
      const s = m[2] === 'cp' ? { cp: +m[3] } : { mate: +m[3] };
      ep[m[4]] = expected(s);
    }
    return ep;
  }
}

async function stageSf() {
  const samples = loadSamples();
  const N = 22;
  const pool = Array.from({ length: N }, () => new Sf());
  for (const b of BANDS) {
    const file = work + '/sf-' + b + '.json';
    if (existsSync(file)) continue;
    const list = samples[b];
    const res: Record<string, number>[] = new Array(list.length);
    let next = 0;
    await Promise.all(pool.map(async (sf) => {
      while (next < list.length) { const i = next++; res[i] = await sf.scoreAll(list[i].fen, 8); }
    }));
    writeFileSync(file, JSON.stringify(list.map((s, i) => ({ ...s, ep: res[i] }))));
    console.log('sf band', b, list.length);
  }
  pool.forEach((s) => s.p.kill());
}

interface Scored extends Sample { ep: Record<string, number> }
const lossOf = (s: Scored) => { const best = Math.max(...Object.values(s.ep)); return (u: string) => (u in s.ep ? Math.max(0, best - s.ep[u]) : undefined); };

async function loadModel(id: 'maia3' | 'maia2') {
  const ort = await import('onnxruntime-web');
  ort.env.wasm.numThreads = 1;
  const path = id === 'maia3' ? process.env.HOME + '/dev/rooq/node_modules/maia3-js/models/maia3_5m.onnx' : process.env.HOME + '/scratch/maia2dl/' + (process.env.M2FILE ?? 'maia2-rapid.q8f16.onnx');
  return createRunner(id, ort, new Uint8Array(readFileSync(path)));
}

async function policies(id: 'maia3' | 'maia2', list: PolicyInput[]): Promise<Policy[]> {
  const m = await loadModel(id);
  const out: Policy[] = [];
  for (let i = 0; i < list.length; i += 64) out.push(...(await m.predict(list.slice(i, i + 64))));
  return out;
}

async function stageFit() {
  const result: Record<string, Record<number, unknown>> = existsSync(CALIB) ? JSON.parse(readFileSync(CALIB, 'utf8')) : { maia3: {}, maia2: {} };
  const Ts: number[] = []; for (let t = 0.5; t <= 3.001; t += 0.1) Ts.push(+t.toFixed(2));
  const Ss: number[] = []; for (let s = 0; s <= 0.4001; s += 0.01) Ss.push(+s.toFixed(2));
  for (const b of BANDS) {
    if (result.maia3[b] && result.maia2[b]) continue;
    if (ONLY && !ONLY.includes(b)) continue;
    const list: Scored[] = JSON.parse(readFileSync(work + '/sf-' + b + '.json', 'utf8'));
    const facts: Map<string, MoveFacts>[] = list.map((s) => new Map(moveFacts(s.fen).map((f) => [f.uci, f])));
    // humans
    let hl = 0, hb = 0, hh = 0, hn = 0;
    list.forEach((s, i) => {
      const l = lossOf(s)(s.human);
      if (l === undefined) return;
      hn++; hl += l; if (l > 0.2) hb++;
      if ((facts[i].get(s.human)?.loses ?? 0) >= 2) hh++;
    });
    const human = { loss: hl / hn, blunder40: (40 * hb) / hn, hung40: (40 * hh) / hn, n: hn };
    for (const id of ['maia3', 'maia2'] as const) {
      const pols = await policies(id, list.map((s) => ({ fen: s.fen, history: s.history, selfElo: b, oppoElo: b })));
      // per position: loss vector and blunder/hung indicators under any style
      const evalStyle = (T: number, slip: number) => {
        let L = 0, Bl = 0, H = 0, n = 0, top = 0;
        list.forEach((s, i) => {
          const lf = lossOf(s);
          const dist = shaped(pols[i], { temperature: T, slip: 0, temperament: 'steady' });
          const sl = slipMoves(pols[i], facts[i]);
          const mix = sl.length ? slip : 0;
          let l = 0, bl = 0, h = 0;
          for (const [u, p] of dist) { const x = lf(u) ?? 0; l += (1 - mix) * p * x; if (x > 0.2) bl += (1 - mix) * p; if ((facts[i].get(u)?.loses ?? 0) >= 2) h += (1 - mix) * p; }
          for (const [u, p] of sl) { const x = lf(u) ?? 0; l += mix * p * x; if (x > 0.2) bl += mix * p; h += mix * p; }
          L += l; Bl += bl; H += h; n++;
          if (pols[i].moves[0]?.[0] === s.human) top++;
        });
        return { loss: L / n, blunder40: (40 * Bl) / n, hung40: (40 * H) / n, match: top / n };
      };
      let best = { T: 1, slip: 0, err: Infinity, stats: evalStyle(1, 0) };
      const plain = best.stats;
      for (const T of Ts) for (const slip of Ss) {
        const st = evalStyle(T, slip);
        const err = (st.loss / human.loss - 1) ** 2 + (st.blunder40 / human.blunder40 - 1) ** 2 + 0.01 * Math.abs(T - 1) + 0.2 * slip;
        if (err < best.err) best = { T, slip, err, stats: st };
      }
      result[id][b] = { T: best.T, slip: best.slip, bot: best.stats, plain, human };
      console.log(id, b, 'T', best.T, 'slip', best.slip, 'human', JSON.stringify(human), 'bot', JSON.stringify(best.stats), 'plain', JSON.stringify(plain));
    }
    writeFileSync(CALIB, JSON.stringify(result, null, 1));
  }
}

async function stageParity() {
  const list: Scored[] = JSON.parse(readFileSync(work + '/sf-1500.json', 'utf8')).concat(JSON.parse(readFileSync(work + '/sf-800.json', 'utf8')));
  const inputs = list.map((s) => ({ fen: s.fen, history: s.history, selfElo: s.elo, oppoElo: s.opp }));
  process.env.M2FILE = 'maia2-rapid.onnx';
  const a = await policies('maia2', inputs);
  process.env.M2FILE = 'maia2-rapid.q8f16.onnx';
  const q = await policies('maia2', inputs);
  let agree = 0, maxd = 0, humanA = 0, humanQ = 0;
  a.forEach((p, i) => {
    if (p.moves[0][0] === q[i].moves[0][0]) agree++;
    const m = new Map(q[i].moves);
    for (const [u, x] of p.moves) maxd = Math.max(maxd, Math.abs(x - (m.get(u) ?? 0)));
    if (p.moves[0][0] === list[i].human) humanA++;
    if (q[i].moves[0][0] === list[i].human) humanQ++;
  });
  console.log(JSON.stringify({ n: a.length, top1Agree: agree / a.length, maxProbDiff: maxd, humanMatchFp32: humanA / a.length, humanMatchQ: humanQ / a.length }));
  const m3 = await policies('maia3', inputs);
  console.log('maia3 human match', m3.filter((p, i) => p.moves[0][0] === list[i].human).length / m3.length);
}

if (stage === 'sf') await stageSf();
else if (stage === 'fit') await stageFit();
else if (stage === 'parity') await stageParity();
process.exit(0);
