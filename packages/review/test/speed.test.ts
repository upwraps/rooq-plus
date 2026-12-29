import { describe, expect, it } from 'vitest';
import { parsePgn } from '@rooq/rules';
import { FLAGS, brilliantCandidate, expected, classifyMove, fenKey, needsHistory, prepare, type HumanView, type PlyMove, type PosEval } from '../src';

const mv = (over: Partial<PlyMove> = {}): PlyMove => ({
  ply: 21, color: 'white', uci: 'e2e4', san: 'e4', fenBefore: '', fenAfter: '', legal: 20, book: false, recapture: false, ...over,
});
const evs = (...lines: [number, string][]): PosEval => ({ lines: lines.map(([cp, m]) => ({ pv: [m], score: { cp } })) });

describe('needsHistory', () => {
  it('is false for a game without repeats', () => {
    const p = prepare(parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *')[0]);
    expect(needsHistory(p.fens).some(Boolean)).toBe(false);
  });
  it('turns on once a position in the reversible stretch occurs twice, and off after a pawn move', () => {
    const p = prepare(parsePgn('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. e4 *')[0]);
    const h = needsHistory(p.fens);
    // positions 0..3 are all different; position 4 is the start again
    expect(h.slice(0, 4)).toEqual([false, false, false, false]);
    expect(h[4]).toBe(true);
    expect(h[6]).toBe(true);
    // after e4 the clock resets: nothing before it can repeat
    expect(h[7]).toBe(false);
  });
  it('keys drop the move number only', () => {
    expect(fenKey('8/8/8/8/8/8/8/K1k5 w - - 3 40')).toBe('8/8/8/8/8/8/8/K1k5 w - - 3');
  });
});

describe('brilliantCandidate', () => {
  const after = (cp: number): PosEval => ({ lines: [{ pv: ['a7a6'], score: { cp: -cp } }] });
  it('matches every Brilliant the model can give (no false negatives)', () => {
    expect(FLAGS.brilliant).toBe(true);
    const cases: [PosEval, PlyMove, number][] = [];
    for (const top of [0, 50, 150, 300])
      for (const gap of [0, 40, 120, 400])
        for (const played of ['e2e4', 'd2d4', 'g1f3', 'h2h4'])
          cases.push([evs([top, 'e2e4'], [top - gap, 'd2d4'], [top - 2 * gap, 'g1f3']), mv({ uci: played }), top]);
    let brilliant = 0;
    for (const [before, m, top] of cases) {
      const a = after(m.uci === 'h2h4' ? top - 500 : top);
      const cand = brilliantCandidate(m, before, a);
      // the model's favourite is valued at one of the engine's lines (review.svelte.ts humanViews)
      for (const prob of [0.01, 0.5]) for (const topEp of before.lines.map((l) => expected(l.score))) {
        const h: HumanView = { prob, topEp };
        const r = classifyMove(m, before, a, undefined, { human: () => h });
        if (r.label === 'brilliant') { brilliant++; expect(cand).toBe(true); }
      }
    }
    // these are quiet moves: never Brilliant now (only a sound sacrifice is; refine.test.ts has those)
    expect(brilliant).toBe(0);
  });
  it('skips plain moves', () => {
    expect(brilliantCandidate(mv(), evs([20, 'e2e4'], [10, 'd2d4'], [5, 'g1f3']), after(20))).toBe(false);
  });
});
