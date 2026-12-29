import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { Position, STANDARD_FEN } from '@rooq/rules';
import { classifyMove, type PlyMove, type PosEval } from '@rooq/review';
import { encode, decode, eloBucket, flipUci, PLANES } from '../src/maia2';
import { shaped, slipMoves, choose, mulberry32, sample } from '../src/choose';
import { moveFacts } from '../src/hang';
import { Book } from '../src/book';
import { thinkMs } from '../src/timing';
import { LADDER, personaAt, styleOf } from '../src/ladder';
import { MODEL, MODELS, activeModel } from '../src/config';
import { createRunner } from '../src/runners';
import type { Policy } from '../src/types';

describe('config', () => {
  it('has one switch with a working fallback', () => {
    expect(['maia3', 'maia2']).toContain(MODEL);
    expect(activeModel('').id).toBe(MODEL);
    expect(activeModel('?model=maia2').id).toBe('maia2');
    expect(MODELS.maia2.parts.length).toBe(2);
  });
});

describe('ladder', () => {
  it('runs 400 to 2200 in 100s with plain names and calibrated styles', () => {
    expect(LADDER.map((p) => p.band)).toEqual(Array.from({ length: 19 }, (_, i) => 400 + i * 100));
    for (const p of LADDER) {
      expect(p.line.length).toBeLessThan(48);
      for (const m of ['maia3', 'maia2'] as const) {
        const s = styleOf(p, m);
        expect(s.temperature).toBeGreaterThan(0.3);
        expect(s.temperature).toBeLessThan(3.1);
        expect(s.slip).toBeGreaterThanOrEqual(0);
      }
    }
    expect(personaAt(1234).band).toBe(1200);
    expect(personaAt(100).band).toBe(400);
  });
});

describe('maia-2 encoding', () => {
  it('buckets ratings like maia2', () => {
    expect(eloBucket(400)).toBe(0);
    expect(eloBucket(1099)).toBe(0);
    expect(eloBucket(1100)).toBe(1);
    expect(eloBucket(1999)).toBe(9);
    expect(eloBucket(2600)).toBe(10);
  });
  it('encodes the start position from White', () => {
    const t = new Float32Array(PLANES);
    expect(encode(STANDARD_FEN, t)).toBe(false);
    expect(t[0 * 64 + 8]).toBe(1); // own pawn a2
    expect(t[6 * 64 + 48]).toBe(1); // opponent pawn a7
    expect(t[5 * 64 + 4]).toBe(1); // own king e1
    expect(t.slice(12 * 64, 13 * 64).every((x) => x === 1)).toBe(true);
    expect(t.slice(13 * 64, 17 * 64).every((x) => x === 1)).toBe(true);
  });
  it('mirrors when Black is to move', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const t = new Float32Array(PLANES);
    expect(encode(fen, t)).toBe(true);
    expect(t[0 * 64 + 8]).toBe(1); // black pawn a7 seen as own pawn a2
    expect(t[6 * 64 + (3 * 8 + 4) ^ 56]).toBe(1); // white pawn e4 seen on e5
    expect(t[17 * 64 + ((2 * 8 + 4) ^ 56)]).toBe(1); // ep square e3 seen as e6
    expect(flipUci('e7e5')).toBe('e2e4');
  });
  it('decodes legal moves only, summing to 1', () => {
    const logits = new Float32Array(1880).fill(0);
    const p = decode(STANDARD_FEN, logits, 0.2);
    expect(p.moves.length).toBe(20);
    expect(p.moves.reduce((a, [, x]) => a + x, 0)).toBeCloseTo(1, 6);
    expect(p.win).toBeCloseTo(0.6, 6);
  });
});

const pol = (moves: [string, number][]): Policy => ({ moves, win: 0.5 });

describe('choice', () => {
  it('temperature 1 with a steady bot keeps the policy', () => {
    const p = pol([['e2e4', 0.6], ['d2d4', 0.3], ['g1f3', 0.1]]);
    const s = shaped(p, { temperature: 1, slip: 0, temperament: 'steady' });
    expect(s.map(([, x]) => +x.toFixed(6))).toEqual([0.6, 0.3, 0.1]);
    const hot = shaped(p, { temperature: 2, slip: 0, temperament: 'steady' });
    expect(hot[2][1]).toBeGreaterThan(0.1);
  });
  it('is reproducible with a seed', () => {
    const p = pol([['e2e4', 0.5], ['d2d4', 0.5]]);
    const a = Array.from({ length: 20 }, (_, i) => choose(p, { temperature: 1, slip: 0, temperament: 'steady' }, mulberry32(i)).uci);
    const b = Array.from({ length: 20 }, (_, i) => choose(p, { temperature: 1, slip: 0, temperament: 'steady' }, mulberry32(i)).uci);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(2);
    expect(sample([['x', 1]], () => 0.99)).toBe('x');
  });
  it('slips are moves that leave material hanging', () => {
    const fen = 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 1 3';
    const facts = new Map(moveFacts(fen).map((f) => [f.uci, f]));
    expect(facts.get('d1g4')!.loses).toBe(9); // the knight on f6 takes the queen
    expect(facts.get('g1f3')!.loses).toBe(0);
    expect(facts.get('g1f3')!.threat).toBeGreaterThan(0); // attacks e5
    const p = pol([['g1f3', 0.9], ['d1g4', 0.05], ['a2a3', 0.05]]);
    const s = slipMoves(p, facts);
    expect(s.map(([u]) => u)).toEqual(['d1g4']);
    const c = choose(p, { temperature: 1, slip: 1, temperament: 'steady' }, mulberry32(1), facts);
    expect(c).toEqual({ uci: 'd1g4', kind: 'slip' });
  });
  it('an aggressive bot leans to checks and captures', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4';
    const facts = new Map(moveFacts(fen).map((f) => [f.uci, f]));
    const p = pol([['b1c3', 0.5], ['c4f7', 0.5]]);
    const s = shaped(p, { temperature: 1, slip: 0, temperament: 'aggressive' }, facts);
    expect(s.find(([u]) => u === 'c4f7')![1]).toBeGreaterThan(0.5);
  });
});

describe('book and timing', () => {
  it('picks book moves by frequency', () => {
    const b = new Book({ '': 'e4 90,d4 10', 'e4': 'e5 1' });
    expect(b.pick([], () => 0.5)).toBe('e4');
    expect(b.pick([], () => 0.95)).toBe('d4');
    expect(b.pick(['e4'], () => 0.1)).toBe('e5');
    expect(b.pick(['h4'], () => 0.1)).toBeUndefined();
  });
  it('thinks a human-like time inside the clock', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 200; i++) {
      const t = thinkMs({ band: 1200, clockMs: 600_000, incMs: 0, baseMs: 600_000, ply: 30, book: false, legal: 30, topP: 0.4, entropy: 2 }, rng);
      expect(t).toBeGreaterThanOrEqual(500);
      expect(t).toBeLessThanOrEqual(120_000);
      const low = thinkMs({ band: 1200, clockMs: 6_000, incMs: 0, baseMs: 600_000, ply: 60, book: false, legal: 30, topP: 0.4, entropy: 2 }, rng);
      expect(low).toBeLessThanOrEqual(600);
      const untimed = thinkMs({ band: 800, incMs: 0, baseMs: 0, ply: 12, book: false, legal: 30, topP: 0.4, entropy: 2 }, rng);
      expect(untimed).toBeLessThanOrEqual(7000);
    }
  });
});

describe('Brilliant (review, with a human-move view)', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const m: PlyMove = { ply: 5, color: 'white', uci: 'f1b5', san: 'Bb5', fenBefore: fen, fenAfter: fen, legal: 30, book: false, recapture: false };
  const before: PosEval = { lines: [{ pv: ['f1b5'], score: { cp: 40 } }, { pv: ['f1c4'], score: { cp: -40 } }, { pv: ['b1c3'], score: { cp: -60 } }] };
  const after: PosEval = { lines: [{ pv: ['a7a6'], score: { cp: -40 } }] };
  // 20 Nov critique (21.h3 kicking a knight was Brilliant): Brilliant needs a real sacrifice; a quiet move the model
  // finds unlikely stays Best (sacrifices: packages/review/test/refine.test.ts)
  it('is not given to a quiet move, however unlikely the model finds it', () => {
    const r = classifyMove(m, before, after, undefined, { human: () => ({ prob: 0.04, topEp: 0.4 }) });
    expect(r.label).toBe('best');
  });
  it('is not given for a likely move', () => {
    const r = classifyMove(m, before, after, undefined, { human: () => ({ prob: 0.3, topEp: 0.4 }) });
    expect(r.label).not.toBe('brilliant');
  });
});

// Real models (files from scripts/bots/fetch-models.sh); skipped when absent
const models = new URL('../../web/public/models/', import.meta.url).pathname;
const haveModels = existsSync(models + 'maia3-5m.onnx') && existsSync(models + 'maia2-rapid-q8f16.part1.bin');
describe.skipIf(!haveModels)('models in node', () => {
  const load = async (id: 'maia3' | 'maia2') => {
    const ort = await import('onnxruntime-web');
    ort.env.wasm.numThreads = 1;
    const bytes = id === 'maia3'
      ? new Uint8Array(readFileSync(models + 'maia3-5m.onnx'))
      : new Uint8Array(Buffer.concat(MODELS.maia2.parts.map((p) => readFileSync(models + p.split('/').pop()!))));
    return createRunner(id, ort, bytes);
  };
  it('maia2 matches the published example (Ruy Lopez, Chigorin: Nf1 about 0.66 at 1500)', async () => {
    const r = await load('maia2');
    const [p] = await r.predict([{ fen: 'r1b2rk1/2q1bppp/p2p1n2/np2p3/3PP3/5N1P/PPBN1PP1/R1BQR1K1 w - - 0 13', history: [], selfElo: 1500, oppoElo: 1500 }]);
    expect(p.moves[0][0]).toBe('d2f1');
    expect(p.moves[0][1]).toBeGreaterThan(0.6);
    expect(p.moves[0][1]).toBeLessThan(0.75);
  });
  // Maia-2 was not trained on the first moves of games (the bots use the opening book there), so only Maia-3 is asked about move 1
  for (const id of ['maia3'] as const) {
    it(id + ' plays e4 or d4 at the start and answers for Black', async () => {
      const r = await load(id);
      const [a, b] = await r.predict([
        { fen: STANDARD_FEN, history: [], selfElo: 1500, oppoElo: 1500 },
        { fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', history: [STANDARD_FEN], selfElo: 1500, oppoElo: 1500 },
      ]);
      expect(['e2e4', 'd2d4']).toContain(a.moves[0][0]);
      expect(a.moves.length).toBe(20);
      const legal = Position.fromFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1').legalCodes().length;
      expect(b.moves.length).toBe(legal);
      expect(['e7e5', 'c7c5', 'e7e6', 'c7c6', 'd7d5']).toContain(b.moves[0][0]);
      expect(b.win).toBeGreaterThan(0.2);
      expect(b.win).toBeLessThan(0.8);
    });
  }
});
