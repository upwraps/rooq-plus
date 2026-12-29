import { describe, expect, it } from 'vitest';
import { parsePgn } from '@rooq/rules';
import { classifyMove, coach, prepare, settle, type PosEval } from '../src';

// The 20 Nov critique (docs/feedback/2026-11-20-rooq-critique.md): the Opera game, with the browser engine's real
// 150k-node results for the positions around 15...Nxd7 (scripts/review-regress results, crit-before).
const OPERA = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';
const p = prepare(parsePgn(OPERA)[0]);
const nxd7 = p.moves[29];
const before: PosEval = { lines: [{ pv: ['f6d7', 'b3b7'], score: { cp: -335 } }, { pv: ['e6d7', 'b3b8', 'e8e7', 'd1d7'], score: { cp: -969 } }, { pv: ['e8e7', 'b3a3'], score: { cp: -2610 } }] };
const after: PosEval = { lines: [{ pv: ['b3b8', 'd7b8', 'd1d8'], score: { mate: 2 } }, { pv: ['b3b7'], score: { cp: 290 } }] };

describe('a move that walks into mate (15...Nxd7, Opera game)', () => {
  it('is the move the game has', () => expect(nxd7.san).toBe('Nxd7'));
  it('settle: the mate found after the move beats the line before it, and the lines are put in order again', () => {
    const s = settle(before, after, nxd7.uci);
    expect(s.lines[0].pv[0]).toBe('e6d7');
    expect(s.lines.find((l) => l.pv[0] === 'f6d7')!.score).toEqual({ mate: -2 });
  });
  it('is a Blunder, not Best, and Qxd7 is named as the best move', () => {
    const r = classifyMove(nxd7, before, after, undefined);
    expect(r.label).toBe('blunder');
    expect(r.best).toBe('e6d7');
    expect(r.rank).not.toBe(0);
  });
  it('the coach says it allows mate', () => {
    const r = classifyMove(nxd7, before, after, undefined);
    const c = coach({ move: nxd7, review: r, before, after });
    expect(c.headline).toBe('Allowed mate');
    expect(c.bestSan).toBe('Qxd7');
  });
  it('settle leaves a position alone when the line already saw the mate', () => {
    const seen: PosEval = { lines: [{ pv: ['e6d7'], score: { cp: -969 } }, { pv: ['f6d7'], score: { mate: -2 } }] };
    expect(settle(seen, after, nxd7.uci)).toBe(seen);
  });
  it('a long mate in a lost position follows the expected points (no Blunder floor past mate in 3)', () => {
    const far: PosEval = { lines: [{ pv: ['b3b8'], score: { mate: 7 } }] };
    const lost: PosEval = { lines: [{ pv: ['e6d7'], score: { cp: -1300 } }, { pv: ['f6d7'], score: { mate: -7 } }] };
    const r = classifyMove(nxd7, lost, far, undefined);
    expect(r.label).not.toBe('blunder');
  });
});

describe('the coach on a move as good as the top move (6.Bc4)', () => {
  it('does not offer another "best line" for a Best move', () => {
    const bc4 = p.moves[10];
    expect(bc4.san).toBe('Bc4');
    const b: PosEval = { lines: [{ pv: ['f3b3', 'd8d7'], score: { cp: 120 } }, { pv: ['f1c4', 'g8f6'], score: { cp: 120 } }] };
    const a: PosEval = { lines: [{ pv: ['g8f6'], score: { cp: -120 } }] };
    const r = classifyMove(bc4, b, a, undefined);
    expect(r.label).toBe('best');
    const c = coach({ move: bc4, review: r, before: b, after: a });
    expect(c.bestLine).toBeUndefined();
  });
});

describe('castling claims follow the line (7...Bc5 8.Bxf7+)', () => {
  it('does not say a move clears the way to castle when the best line takes castling away', async () => {
    const { ideasOf } = await import('../src');
    const qe7 = p.moves[13];
    expect(qe7.san).toBe('Qe7');
    const ideas = ideasOf(qe7.fenBefore, 'f8c5', ['c4f7', 'e8f7']);
    expect(ideas.some((i) => i.key === 'preparesCastle')).toBe(false);
  });
});
