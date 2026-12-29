import { describe, expect, it } from 'vitest';
import { parsePgn } from '@rooq/rules';
import {
  REFINE, Voice, classifyMove, classifyRefined, coach, gameAccuracy, lineFor, needsOwnLine, pairFor, prepare, refineJob, refinePositions,
  sacrificeOf, unsure, type PlyMove, type PosEval,
} from '../src';
import fx from './fixtures/rxd4.json';

// the game Sayer reported on 20 Nov (docs/queue.md 3e1), from move 14 (moves 1-13 rebuilt to reach the same position)
const PGN = `[SetUp "1"]
[FEN "2kr3r/1bpnqp1p/p2p1np1/1p2p3/3PP3/P1N1QP2/1PPN2PP/1K1R1B1R w - - 0 14"]

14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5
23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ *`;
const prep = prepare(parsePgn(PGN)[0]);
const RXD4 = 20, CXD4 = 21;
const full = fx.full as PosEval[], deep = fx.deep as PosEval[];

describe('the 24.Rxd4 game', () => {
  it('reaches the reported position', () => {
    expect(prep.fens[RXD4]).toBe('b2r3r/k4p1p/p2q1np1/NppP4/3p1Q2/P4PPB/1PP4P/1K1RR3 w - - 1 24');
    expect(prep.moves[RXD4].san).toBe('Rxd4');
  });
  it('the full pass alone gets both moves wrong (what Sayer saw)', () => {
    expect(classifyMove(prep.moves[RXD4], full[0], full[1], undefined).label).toBe('good');
    expect(classifyMove(prep.moves[CXD4], full[1], full[2], undefined).label).toBe('best');
  });
  it('marks both moves for the refine pass, and the reply to the sacrifice too', () => {
    const why = unsure(prep.moves[RXD4], full[0], full[1]);
    expect(why).toBe('sacrifice');
    const pos = refinePositions([...new Array(RXD4).fill(undefined), why], prep.terminal);
    expect([...pos.keys()]).toEqual([RXD4, RXD4 + 1]);
    expect(pos.get(RXD4)).toBe(REFINE.sacrificeScale);
  });
  it('after the refine pass: Rxd4 is Great (a sacrifice that holds), cxd4 is a mistake or an inaccuracy', () => {
    const f = [...new Array(RXD4).fill(undefined), ...full];
    const d = [...new Array(RXD4).fill(undefined), ...deep];
    const rs = classifyRefined(prep.moves, f, d);
    expect(rs[RXD4]?.label).toBe('great');
    expect(rs[RXD4]?.sac).toBeGreaterThanOrEqual(REFINE.sacrifice);
    expect(['inaccuracy', 'mistake']).toContain(rs[CXD4]?.label);
    expect(rs[CXD4]?.best).toBe('a7b6');
  });
  it('the coach never says another move was stronger than the Great move', () => {
    const f = [...new Array(RXD4).fill(undefined), ...full];
    const d = [...new Array(RXD4).fill(undefined), ...deep];
    const rs = classifyRefined(prep.moves, f, d);
    const [b, a] = pairFor(RXD4, f, d);
    for (const seed of [0, 1, 2, 3]) {
      const c = coach({ move: prep.moves[RXD4], review: rs[RXD4]!, before: b!, after: a!, voice: new Voice(seed), you: 'white' });
      expect(c.text).not.toMatch(/stronger|better|top move was/i);
      expect(c.text).toMatch(/rook on d4/);
      expect(c.tags).toContain('sacrifice');
    }
    const [b2, a2] = pairFor(CXD4, f, d);
    const c2 = coach({ move: prep.moves[CXD4], review: rs[CXD4]!, before: b2!, after: a2!, voice: new Voice(0) });
    expect(c2.headline).not.toBe('');
    expect(c2.bestSan).toBe('Kb6');
  });
});

const mv = (o: Partial<PlyMove>): PlyMove => ({ ply: 21, color: 'white', uci: 'e2e4', san: 'e4', fenBefore: '', fenAfter: '', legal: 20, book: false, recapture: false, ...o });
const evs = (...lines: [number, string][]): PosEval => ({ lines: lines.map(([cp, m]) => ({ pv: [m], score: { cp } })) });

describe('sacrifices', () => {
  // White knight to f7 where the king and the queen... a plain one: Bxh7+ in the Greek gift
  const before = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R2QK2R w KQ - 0 8';
  const after = 'r1bq1rk1/pppn1ppB/4p3/3pP3/1b1P4/2N2N2/PPP2PPP/R2QK2R b KQ - 0 8';
  const greek = mv({ uci: 'd3h7', san: 'Bxh7+', fenBefore: before, fenAfter: after });
  it('measures what a move leaves to be taken', () => {
    expect(sacrificeOf(greek)).toBe(2); // bishop for a pawn
    expect(sacrificeOf(mv({ uci: 'e2e4', fenBefore: '', fenAfter: '' }))).toBe(0);
    // a knight for a defended pawn gives two
    expect(sacrificeOf(mv({ uci: 'c3d5', san: 'Nxd5', fenBefore: before, fenAfter: 'r1bq1rk1/pppn1ppp/4p3/3NP3/1b1P4/3B1N2/PPP2PPP/R2QK2R b KQ - 0 8' }))).toBe(2);
    // a rook to a square nothing attacks gives nothing
    expect(sacrificeOf(mv({ uci: 'a1b1', san: 'Rb1', fenBefore: before, fenAfter: 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/1R1QK2R b K - 1 8' }))).toBe(0);
  });
  it('a sacrifice that holds is Great; one that loses, or one in a decided game, is not', () => {
    const top = evs([60, 'd3h7'], [50, 'a2a3']);
    expect(classifyMove(greek, top, evs([-60, 'g8h7']), undefined).label).toBe('great');
    // worse than the best by more than Excellent: not praised
    expect(classifyMove(greek, evs([200, 'a2a3'], [190, 'h2h3']), evs([-60, 'g8h7']), undefined).label).not.toBe('great');
    // already winning: Best
    expect(classifyMove(greek, evs([900, 'd3h7'], [850, 'a2a3']), evs([-900, 'g8h7']), undefined).label).toBe('best');
    // losing after it: Best
    expect(classifyMove(greek, evs([-300, 'd3h7'], [-320, 'a2a3']), evs([300, 'g8h7']), undefined).label).toBe('best');
  });
  it('Brilliant when the human-move model finds the sacrifice unlikely', () => {
    const top = evs([60, 'd3h7'], [50, 'a2a3']);
    expect(classifyMove(greek, top, evs([-60, 'g8h7']), undefined, { human: () => ({ prob: 0.05, topEp: 0.55 }) }).label).toBe('brilliant');
    expect(classifyMove(greek, top, evs([-60, 'g8h7']), undefined, { human: () => ({ prob: 0.6, topEp: 0.58 }) }).label).toBe('great');
  });
});

describe('refine pass', () => {
  it('a played move searched alone at the same strength decides its value, not the search after it', () => {
    const before: PosEval = { ...evs([50, 'e2e4'], [40, 'd2d4'], [30, 'g1f3']), extra: [{ pv: ['h2h4'], score: { cp: 45 } }] };
    const r = classifyMove(mv({ uci: 'h2h4' }), before, evs([300, 'a7a6']), undefined);
    expect(r.label).toBe('excellent');
    expect(lineFor(before, 'h2h4')?.score.cp).toBe(45);
    expect(needsOwnLine(0, [mv({ uci: 'h2h4' })], before)).toBeUndefined();
    expect(needsOwnLine(0, [mv({ uci: 'h2h4' })], evs([50, 'e2e4']))).toBe('h2h4');
  });
  it('the deep search covers the full lines and the played move', () => {
    const j = refineJob(0, [mv({ uci: 'h2h4' })], evs([50, 'e2e4'], [40, 'd2d4'], [30, 'g1f3']));
    expect(j).toEqual({ multipv: 4, searchmoves: ['e2e4', 'd2d4', 'g1f3', 'h2h4'] });
    expect(refineJob(0, [mv({ uci: 'd2d4' })], evs([50, 'e2e4'], [40, 'd2d4'])).multipv).toBe(2);
  });
  it('leaves settled moves alone', () => {
    // the top move, the score after agreeing
    expect(unsure(mv({}), evs([30, 'e2e4'], [25, 'd2d4']), evs([-30, 'e7e5']))).toBeUndefined();
    // book and forced moves
    expect(unsure(mv({ book: true, uci: 'h2h4' }), evs([30, 'e2e4']), evs([200, 'e7e5']))).toBeUndefined();
    // a big blunder stays a blunder at any depth
    expect(unsure(mv({ uci: 'h2h4' }), evs([30, 'e2e4']), evs([900, 'e7e5']))).toBeUndefined();
    // a game already decided
    expect(unsure(mv({ uci: 'h2h4', san: 'h4' }), evs([1500, 'e2e4'], [1400, 'h2h4']), evs([-1400, 'e7e5']))).toBeUndefined();
  });
  it('checks unsure ones', () => {
    expect(unsure(mv({ uci: 'h2h4' }), evs([30, 'e2e4']), evs([120, 'e7e5']))).toBe('bad');
    // the line said fine, the search after the move disagrees: the horizon moved (off by default)
    expect(unsure(mv({}), evs([30, 'e2e4'], [20, 'd2d4']), evs([60, 'e7e5']))).toBeUndefined();
    const was = REFINE.unstable;
    REFINE.unstable = 0.05;
    expect(unsure(mv({}), evs([30, 'e2e4'], [20, 'd2d4']), evs([60, 'e7e5']))).toBe('unstable');
    REFINE.unstable = was;
  });
  it('labels follow the refined results, the accuracy with them', () => {
    const moves = [mv({ uci: 'd2d4', san: 'd4' }), mv({ ply: 22, color: 'black', uci: 'e7e5', san: 'e5' })];
    const f = [evs([30, 'e2e4'], [20, 'd2d4']), evs([-20, 'e7e5'], [-30, 'd7d5']), evs([20, 'a2a3'])];
    const d: (PosEval | undefined)[] = [evs([25, 'd2d4'], [20, 'e2e4']), undefined, undefined];
    const a = classifyRefined(moves, f, []), b = classifyRefined(moves, f, d);
    expect(a[0]?.label).toBe('excellent');
    expect(b[0]?.label).toBe('best');
    expect(gameAccuracy(b, 'white')).toBeGreaterThanOrEqual(gameAccuracy(a, 'white')!);
  });
});
