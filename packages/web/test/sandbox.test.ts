import { describe, expect, it } from 'vitest';
import { Position } from '@rooq/rules';
import * as E from '../src/lib/sandbox/engine';
import { VARIANTS, MIX_STARTS, SWITCHES, mixRules, toggle, variantOf } from '../src/lib/sandbox/variants';
import { choose } from '../src/lib/sandbox/ai';
import { FAIRIES, fairy } from '../src/lib/sandbox/pieces';

const CHESS: E.Rules = { start: 'normal', royal: 'check', castle: true };
/** lets the test runner hear from a long test */
const breathe = () => new Promise((r) => setTimeout(r));
const uci = (m: number) => E.sqName(E.mFrom(m)) + E.sqName(E.mTo(m)) + (E.mPromo(m) ? ' pnbrqk'[E.mPromo(m)] : '');
const rulesOf = (id: string) => variantOf(id)!.rules;
/** a position from a FEN placement */
function at(id: string | E.Rules, fen: string, turn: E.Side = 0, more: Partial<E.State> = {}): [E.State, E.Rules] {
  const r = { ...(typeof id === 'string' ? rulesOf(id) : id), castle: false };
  const s = E.setup({ ...r, start: 'pawns', swap: undefined, portals: false, dice: false }, 1);
  s.b.fill(0);
  fen.split('/').forEach((row, k) => { let f = 0; for (const c of row) { if (/\d/.test(c)) f += +c; else { const lo = c.toLowerCase(); s.b[(7 - k) * 8 + f++] = (' pnbrqk'.indexOf(lo) > 0 ? ' pnbrqk'.indexOf(lo) : E.X | (r.pieces!.findIndex((d) => d.l === lo) << 8)) | (c === lo ? E.BLACK : 0); } } });
  s.turn = turn; s.over = null; s.left = r.moves?.[turn] ?? 1; s.ply = 10 + turn; s.hand = new Uint8Array(E.HAND * 2);
  s.types = [0, 0];
  for (const p of s.b) if (p) s.types[E.sideOf(p)] |= 1 << E.typeOf(p);
  s.royal = r.royal === 'none' ? [false, false] : [!!(s.types[0] & 64), !!(s.types[1] & 64)];
  return [Object.assign(s, more), r];
}
const play = (s: E.State, r: E.Rules, mv: string) => {
  const m = E.legal(s, r).find((x) => uci(x) === mv);
  if (m === undefined) throw new Error(mv + ' is not legal: ' + E.legal(s, r).map(uci).join(' '));
  return E.advance(s, r, m);
};
const dests = (s: E.State, r: E.Rules, from: string) => E.legal(s, r).filter((m) => E.mKind(m) < E.DROP && E.sqName(E.mFrom(m)) === from).map((m) => E.sqName(E.mTo(m))).sort();
const fenOf = (s: E.State) => E.placement(s, CHESS);
const pc = (s: E.State, q: string) => s.b[E.sqOf(q)];

function perft(s: E.State, r: E.Rules, d: number): number {
  if (!d) return 1;
  const ms = E.legal(s, r);
  if (d === 1) return ms.length;
  let n = 0;
  for (const m of ms) n += perft(E.make(s, r, m, true), r, d - 1);
  return n;
}

describe('the plain rules are chess', () => {
  it('perft from the start', () => {
    const s = E.setup(CHESS, 1);
    expect([1, 2, 3, 4].map((d) => perft(s, CHESS, d))).toEqual([20, 400, 8902, 197281]);
  });
  it('agrees with the main rules package move for move in random games', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let g = 0; g < 60; g++) {
      let s = E.setup(CHESS, 1);
      const pos = Position.fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
      for (let i = 0; i < 140 && !s.over; i++) {
        const mine = E.legal(s, CHESS);
        const theirs = [...pos.dests()].flatMap(([f, ts]) => ts.map((t) => f + t));
        const a = new Set(mine.map((m) => uci(m).slice(0, 4)));
        const b = new Set(theirs.filter((x) => a.has(x) || !(['e1a1', 'e1h1', 'e8a8', 'e8h8'].includes(x) && pos.pieceAt(x.slice(0, 2))?.role === 'king')));
        expect([...a].sort()).toEqual([...b].sort());
        const m = mine[Math.floor(rnd() * mine.length)];
        const u = uci(m);
        pos.play({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] ? ({ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' } as const)[u[4] as 'q'] : undefined });
        s = E.advance(s, CHESS, m);
      }
    }
  });
});

describe('published counts', () => {
  // racing kings, horde, atomic, antichess, three-check, crazyhouse: counts from the start position as published for these variants
  it.each([
    ['racing-kings', [21, 421, 11264]],
    ['horde', [8, 128, 1274, 23310]],
    ['atomic', [20, 400, 8902, 197326]],
    ['antichess', [20, 400, 8067, 153299]],
    ['three-check', [20, 400, 8902, 197281]],
    ['crazyhouse', [20, 400, 8902, 197281]],
    ['shatranj', [16, 256, 4176, 68122]],
    ['makruk', [23, 529, 12012, 273026]],
    ['knightmate', [18, 324, 6765, 139774]],
  ])('%s', (id, want) => {
    const r = rulesOf(id), s = E.setup(r, 1);
    expect(want.map((_, i) => perft(s, r, i + 1))).toEqual(want);
  });
});

describe('each rule does what it says', () => {
  it('no castling', () => { const s = E.setup(rulesOf('no-castling'), 1); expect(s.castle).toEqual([-1, -1, -1, -1]); });
  it('chess960: bishops on opposite colours, king between the rooks, castling ends on the normal squares', () => {
    const r = rulesOf('chess960');
    for (let i = 1; i < 60; i++) {
      const s = E.setup(r, i * 977), row = [...s.b.slice(0, 8)].map((p) => p & 7);
      const bs = row.map((p, f) => (p === E.B ? f : -1)).filter((f) => f >= 0);
      expect((bs[0] + bs[1]) % 2).toBe(1);
      expect(row.indexOf(E.R) < row.indexOf(E.K) && row.indexOf(E.K) < row.lastIndexOf(E.R)).toBe(true);
      // clear everything but king and rooks and castle both ways
      for (let f = 0; f < 8; f++) if (row[f] !== E.K && row[f] !== E.R) s.b[f] = 0;
      const cs = E.legal(s, r).filter((m) => E.mKind(m) === E.CASTLE_K || E.mKind(m) === E.CASTLE_Q);
      // a rook next to the king can stand where the other one has to land
      expect(cs.length).toBeGreaterThan(0);
      for (const m of cs) { const n = E.make(s, r, m); const short = E.mKind(m) === E.CASTLE_K; expect(n.b[short ? 6 : 2] & 7).toBe(E.K); expect(n.b[short ? 5 : 3] & 7).toBe(E.R); }
    }
  });
  it('pocket knight: one drop each', () => {
    const r = rulesOf('pocket-knight'); let s = E.setup(r, 1);
    const d = E.legal(s, r).filter((m) => E.mKind(m) === E.DROP); expect(d.length).toBe(32);
    s = E.advance(s, r, d[0]); expect(s.hand[E.N]).toBe(0); expect(s.hand[E.HAND + E.N]).toBe(1);
  });
  it('torpedo', () => { const [s, r] = at('torpedo', '4k3/8/8/8/4P3/8/8/4K3'); expect(dests(s, r, 'e4')).toEqual(['e5', 'e6']); });
  it('pawn race: promoting wins', () => { const [s, r] = at('pawn-race', '8/P7/8/8/8/8/k7/4K3'); expect(play(s, r, 'a7a8q').over).toEqual({ winner: 0, why: 'promotion' }); });
  it('three-check: the third check wins', () => { const [s, r] = at('three-check', '4k3/8/8/8/8/8/8/R3K3', 0, { checks: [2, 0] }); expect(play(s, r, 'a1a8').over).toEqual({ winner: 0, why: 'checks' }); });
  it('king of the hill', () => { const [s, r] = at('king-of-the-hill', 'k7/8/8/8/8/3K4/8/8'); expect(play(s, r, 'd3d4').over).toEqual({ winner: 0, why: 'hill' }); });
  it('racing kings: Black gets one more move', () => {
    const [s, r] = at('racing-kings', '8/K6k/8/8/8/8/8/8');
    const n = play(s, r, 'a7a8'); expect(n.over).toBeNull();
    expect(play(n, r, 'h7h8').over).toEqual({ winner: -1, why: 'race' });
    expect(play(n, r, 'h7h6').over).toEqual({ winner: 0, why: 'race' });
  });
  it('horde: taking the last pawn wins', () => { const [s, r] = at('horde', 'r3k3/8/8/8/8/8/8/P7', 1); expect(play(s, r, 'a8a1').over).toEqual({ winner: 1, why: 'wiped' }); });
  it('antichess: captures are forced, losing everything wins', () => {
    const [s, r] = at('antichess', '8/8/8/3p4/4P3/8/8/R7');
    expect(E.legal(s, r).map(uci)).toEqual(['e4d5']);
    const [t] = at('antichess', '8/8/8/8/8/1p6/P7/8', 1);
    expect(play(t, r, 'b3a2').over).toEqual({ winner: 0, why: 'gave' });
  });
  it('extinction: the last knight', () => { const [s, r] = at('extinction', 'n3k3/8/8/8/8/8/8/R3K3'); expect(play(s, r, 'a1a8').over).toEqual({ winner: 0, why: 'extinct' }); });
  it('monster: White moves twice', () => { const r = rulesOf('monster'); let s = E.setup(r, 1); s = play(s, r, 'e2e4'); expect(s.turn).toBe(0); s = play(s, r, 'e4e5'); expect(s.turn).toBe(1); s = play(s, r, 'a7a6'); expect(s.turn).toBe(0); });
  it('amazons', () => { const r = rulesOf('amazons'); expect(dests(E.setup(r, 1), r, 'd1')).toEqual(['c3', 'e3']); });
  it('berolina', () => { const [s, r] = at('berolina', '4k3/8/8/8/8/4p3/4P3/4K3'); expect(dests(s, r, 'e2')).toEqual(['c4', 'd3', 'e3', 'f3', 'g4']); });
  it('cylinder: a rook goes round', () => { const [s, r] = at('cylinder', '4k3/8/8/8/R7/8/8/4K3'); expect(dests(s, r, 'a4').filter((x) => x[1] === '4').length).toBe(7); const [t] = at('cylinder', '4k3/8/8/8/RP6/8/8/4K3'); expect(dests(t, r, 'a4')).toContain('h4'); });
  it('crazyhouse: a capture goes to the hand, and a promoted piece comes back a pawn', () => {
    const [s, r] = at('crazyhouse', '4k3/8/8/8/8/8/8/Rq2K3'); s.b[E.sqOf('b1')] |= E.PROMOTED;
    expect(play(s, r, 'a1b1').hand[E.P]).toBe(1);
    const [t] = at('crazyhouse', '4k3/8/8/8/8/8/8/Rn2K3'); expect(play(t, r, 'a1b1').hand[E.N]).toBe(1);
  });
  it('absorb', () => { const [s, r] = at('absorb', '4k3/8/8/8/8/8/8/Rn2K3'); const n = play(s, r, 'a1b1'); expect(E.powers(pc(n, 'b1'))).toBe(E.XR | E.XN); });
  it('turncoat', () => { const [s, r] = at('turncoat', '4k3/8/8/8/n7/8/8/R3K3'); const n = play(s, r, 'a1a4'); expect(pc(n, 'a4') & 15).toBe(E.R | E.BLACK); });
  it('rifle: the shooter stays', () => { const [s, r] = at('rifle', '4k3/8/8/8/n7/8/8/R3K3'); const n = play(s, r, 'a1a4'); expect(pc(n, 'a4')).toBe(0); expect(pc(n, 'a1') & 7).toBe(E.R); });
  it('kamikaze: both go, and kings cannot take', () => { const [s, r] = at('kamikaze', '4k3/8/8/8/n7/8/8/R3K3'); const n = play(s, r, 'a1a4'); expect(pc(n, 'a4')).toBe(0); expect(pc(n, 'a1')).toBe(0); const [t] = at('kamikaze', '4k3/8/8/8/8/8/4p3/4K3'); expect(dests(t, r, 'e1')).not.toContain('e2'); });
  it('mind control: attacked pieces change sides, nothing is taken', () => {
    const [s, r] = at('mind-control', '4k3/8/8/n7/8/8/8/1R2K3'); const n = play(s, r, 'b1a1'); expect(pc(n, 'a5') & 8).toBe(0);
    const [t] = at('mind-control', '4k3/8/8/8/8/8/8/R5K1'); expect(play(t, r, 'a1e1').over).toEqual({ winner: 0, why: 'king' });
  });
  it('atomic: the neighbours go, pawns stay, the king can be blown up', () => {
    const [s, r] = at('atomic', '3nk3/3p4/8/8/8/8/8/3RK3'); const n = play(s, r, 'd1d7');
    expect(pc(n, 'd7')).toBe(0); expect(n.over).toEqual({ winner: 0, why: 'king' });
    const [t] = at('atomic', 'k7/8/8/2np4/3n4/8/8/3RK3'); const u = play(t, r, 'd1d4'); expect(fenOf(u)).toBe('k7/8/8/3p4/8/8/8/4K3');
  });
  it('fog: you see your moves and nothing else', () => { const r = rulesOf('fog-of-war'), v = E.sees(E.setup(r, 1), r, 0); expect(v.has(E.sqOf('e4'))).toBe(true); expect(v.has(E.sqOf('e5'))).toBe(false); expect(v.size).toBe(32); });
  it('duck: blocks, and must move', () => {
    const r = rulesOf('duck'); let s = E.setup(r, 1); s = play(s, r, 'e2e4'); expect(s.duckTurn).toBe(true); expect(s.turn).toBe(0);
    const d = E.legal(s, r).find((m) => E.mTo(m) === E.sqOf('e6'))!; s = E.advance(s, r, d); expect(s.turn).toBe(1);
    expect(dests(s, r, 'e7')).toEqual([]);
    s = play(s, r, 'a7a6'); expect(E.legal(s, r).some((m) => E.mTo(m) === E.sqOf('e6'))).toBe(false);
  });
  it('double move: one, then two each', () => { const r = rulesOf('double-move'); let s = E.setup(r, 1); s = play(s, r, 'e2e4'); expect(s.turn).toBe(1); s = play(s, r, 'a7a6'); expect(s.turn).toBe(1); s = play(s, r, 'b7b6'); expect(s.turn).toBe(0); });
  it('dice: only the rolled kinds move', () => { const r = rulesOf('dice'); for (let i = 1; i < 30; i++) { const s = E.setup(r, i); expect(s.dice).toBeGreaterThan(0); for (const m of E.legal(s, r)) expect(s.dice & (1 << E.moverType(s, m))).toBeTruthy(); } });
  it('ice: a rook goes to the end', () => { const [s, r] = at('ice', '4k3/8/8/8/8/8/8/R3K3'); expect(dests(s, r, 'a1')).toEqual(['a8', 'd1']); });
  it('portals: in one, out of the other, taking what is there', () => {
    const [s, r] = at('portals', '4k3/8/8/6n1/8/8/8/R3K3', 0, { portal: [E.sqOf('a4'), E.sqOf('g5')] });
    const n = play(s, r, 'a1a4'); expect(pc(n, 'a4')).toBe(0); expect(pc(n, 'g5') & 15).toBe(E.R);
    expect(dests(s, r, 'a1')).toContain('a8');
    // a king on one portal is in check from a piece that can step into the other
    const [t] = at('portals', '4k3/8/8/6K1/8/8/8/r7', 1, { portal: [E.sqOf('a4'), E.sqOf('g5')] });
    expect(E.inCheck(t, r, 0)).toBe(true);
  });
  it('crates upgrade', () => { const [s, r] = at('crates', '4k3/8/8/8/8/P7/8/R3K3', 0, { crates: [E.sqOf('a4'), E.sqOf('b1')] }); expect(pc(play(s, r, 'a3a4'), 'a4') & 7).toBeGreaterThan(E.P); const q = pc(play(s, r, 'a1b1'), 'b1'); expect(q & (E.XN | E.XB)).toBeTruthy(); });
  it('meteors land when marked', () => { const [s, r] = at('meteors', 'k7/8/8/8/3n4/8/8/R3K3', 0, { ply: 12, meteor: E.sqOf('d4'), meteorAt: 13 }); const n = play(s, r, 'a1a2'); expect(pc(n, 'd4')).toBe(0); });
  it('battle royale: the edge falls with what is on it', () => { const [s, r] = at('battle-royale', 'r7/3k4/8/8/8/8/4K3/R7', 0, { ply: E.FALLS[0] - 1 }); const n = play(s, r, 'a1a2'); expect(n.ring).toBe(1); expect(fenOf(n)).toBe('8/3k4/8/8/8/8/4K3/8'); expect(dests(n, r, 'd7').some((x) => x[1] === '8')).toBe(false); });
});

describe('fairy pieces', () => {
  it('grasshopper: over one piece, right behind it, taking there', () => {
    const [s, r] = at('grasshoppers', '4k3/8/8/8/8/8/1P6/G1n1K3'); expect(dests(s, r, 'a1')).toEqual(['c3', 'd1']);
    const [t] = at('grasshoppers', '4k3/8/8/8/8/8/8/Gnn1K3'); expect(dests(t, r, 'a1')).toEqual(['c1']);
  });
  it('nightrider: repeats the jump until something is in the way', () => {
    const [s, r] = at('nightriders', '4k3/8/8/8/2p5/8/8/H3K3'); expect(dests(s, r, 'a1')).toEqual(['b3', 'c2', 'c5', 'd7', 'e3', 'g4']);
  });
  it('cannon: slides, and takes over exactly one piece', () => {
    const [s, r] = at('cannons', '4k3/n7/8/p7/8/8/8/O3K3'); expect(dests(s, r, 'a1')).toEqual(['a2', 'a3', 'a4', 'a7', 'b1', 'c1', 'd1']);
    const [t] = at('cannons', 'o3k3/8/8/8/8/8/8/K7', 0); expect(E.inCheck(t, r, 0)).toBe(false);
    const [u] = at('cannons', 'o3k3/8/8/p7/8/8/8/K7', 0); expect(E.inCheck(u, r, 0)).toBe(true);
  });
  it('hoppel-poppel and new zealand: move one way, take another', () => {
    const [s, r] = at('hoppel-poppel', '4k3/8/8/8/8/2p5/8/H3K3'); expect(dests(s, r, 'a1')).toEqual(['b3', 'c2', 'c3']);
    const [t, q] = at('new-zealand', '4k3/8/8/8/n7/1n6/8/O3K3'); expect(dests(t, q, 'a1')).toEqual(['a2', 'a3', 'b1', 'b3', 'c1', 'd1']);
  });
  it('makruk: pawns become a met on the sixth', () => { const [s, r] = at('makruk', '4k3/8/8/P7/8/8/8/4K3'); const n = play(s, r, E.legal(s, r).map(uci).find((x) => x.startsWith('a5a6'))!); expect(E.typeOf(pc(n, 'a6'))).toBe(E.X); });
  it('shatranj: baring the king wins', () => { const [s, r] = at('shatranj', '4k3/8/8/8/n7/8/8/R3K3'); expect(play(s, r, 'a1a4').over).toEqual({ winner: 0, why: 'bared' }); });
  it('orda: a king on the far rank wins', () => { const [s, r] = at('orda', '7k/K7/8/8/8/8/8/8'); expect(play(s, r, 'a7a8').over).toEqual({ winner: 0, why: 'camp' }); });
  it('black’s pieces go the other way', () => { const r = rulesOf('makruk'); const s = E.setup(r, 1); const w = E.legal(s, r).map(uci); s.turn = 1; const b = E.legal(s, r).map(uci); expect(b.length).toBe(w.length); });
  it('worth is sensible', () => {
    expect(E.strength(fairy('chancellor'))).toBeGreaterThan(700); expect(E.strength(fairy('amazon'))).toBeGreaterThan(1050);
    for (const d of FAIRIES) { expect(E.strength(d)).toBeGreaterThan(150); expect(E.strength(d)).toBeLessThan(1300); }
    expect(new Set(FAIRIES.map((d) => d.l)).size).toBe(FAIRIES.length);
    for (const v of VARIANTS) if (v.rules.pieces) { const ls = v.rules.pieces.map((d) => d.l); expect(new Set(ls).size).toBe(ls.length); expect(ls.some((l) => 'pnbrqk'.includes(l))).toBe(false); expect(new Set(v.rules.pieces.map((d) => d.look)).size).toBe(ls.length); }
  });
});

describe('random starts', () => {
  it.each(['chess960', 'random-armies', 'different-armies', 'fairy-lottery', 'portals'])('%s: nobody starts in check, everyone can move', async (id) => {
    const r = rulesOf(id);
    for (let i = 1; i <= 250; i++) { const s = E.setup(r, i * 131); expect(E.inCheck(s, r, 0) || E.inCheck(s, r, 1)).toBe(false); expect(E.legal(s, r).length).toBeGreaterThan(0); if (i % 20 === 0) await breathe(); }
  });
});

/** random games: no crash, every game replays to the same end from its seed and moves, and nothing impossible appears */
function soak(r: E.Rules, seed: number, plies = 300) {
  let x = seed;
  const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
  let s = E.setup(r, seed);
  const ms: number[] = [];
  for (let i = 0; i < plies && !s.over; i++) {
    const all = E.legal(s, r);
    if (!all.length) throw new Error('no moves but not over');
    const m = all[Math.floor(rnd() * all.length)];
    const n = E.advance(s, r, m);
    expect(E.notate(s, r, m, n, all)).toMatch(/^[A-Za-z@=x#+0-9-]+$/);
    ms.push(m);
    s = n;
    for (let q = 0; q < 64; q++) if (s.b[q] && (q === s.duck || E.ringOf(q) < s.ring)) throw new Error('a piece where none can stand: ' + E.sqName(q));
  }
  let t = E.setup(r, seed);
  for (const m of ms) t = E.advance(t, r, m);
  expect(E.keyOf(t)).toBe(E.keyOf(s));
  return s;
}
describe('every variant', () => {
  it.each(VARIANTS.map((v) => [v.id]))('%s: random games hold together and can end', async (id) => {
    const r = rulesOf(id);
    let ended = 0;
    for (let i = 1; i <= 60 && (i <= 10 || !ended); i++) { if (soak(r, i * 7919).over) ended++; await breathe(); }
    expect(ended).toBeGreaterThan(0);
  });
  it.each(VARIANTS.map((v) => [v.id]))('%s: the bot always has a legal move', (id) => {
    const r = rulesOf(id);
    let s = E.setup(r, 42);
    for (let i = 0; i < 24 && !s.over; i++) { const m = choose(s, r, 'easy'); expect(E.legal(s, r)).toContain(m); s = E.advance(s, r, m); }
  });
  it('names, words and pictures are complete', () => {
    expect(new Set(VARIANTS.map((v) => v.id)).size).toBe(VARIANTS.length);
    for (const v of VARIANTS) { expect(v.art.length).toBe(3); for (const a of v.art) expect(a.length).toBe(3); expect(v.how.length).toBeGreaterThan(0); }
  });
});
describe('mixes', () => {
  it('only one capture rule and one pawn rule at a time', () => { expect(toggle(['explode', 'duck'], 'rifle')).toEqual(['duck', 'rifle']); expect(toggle(['torpedo'], 'berolina')).toEqual(['berolina']); expect(toggle(['duck'], 'duck')).toEqual([]); });
  it('random mixes hold together', async () => {
    let x = 99;
    const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 120; i++) {
      let keys: string[] = [];
      await breathe();
      for (let k = 0; k < 1 + rnd() * 6; k++) { const s = SWITCHES[Math.floor(rnd() * SWITCHES.length)].key; if (!keys.includes(s)) keys = toggle(keys, s); }
      // and, half the time, one or two made-up pieces in place of ordinary ones
      const made = rnd() < 0.5 ? Array.from({ length: 1 + Math.floor(rnd() * 2) }, (_, j): E.Fairy => ({ id: 'm' + j, l: 'ac'[j], name: 'M' + j, look: 'n180', pawn: rnd() < 0.3, steps: Array.from({ length: 1 + Math.floor(rnd() * 6) }, (): E.Step => ({ x: Math.floor(rnd() * 5) - 2, y: 1 + Math.floor(rnd() * 3), n: rnd() < 0.4 ? 7 : 1, on: ([1, 2, 3, 3] as const)[Math.floor(rnd() * 4)], ...(rnd() < 0.2 ? { n: 7, hop: rnd() < 0.5 ? 'over' as const : 'cannon' as const } : {}) })) })) : [];
      const r = mixRules(MIX_STARTS[Math.floor(rnd() * MIX_STARTS.length)][0], keys, made.length > 0);
      if (made.length) { const row = [-1, -1, -1, -1, -1, -1]; made.forEach((_, j) => (row[1 + Math.floor(rnd() * 5)] = j)); r.pieces = made; r.swap = rnd() < 0.5 ? [row, row] : [row, [-1, -1, -1, -1, -1, -1]]; if (rnd() < 0.2) r.kingAs = [0, 0]; const s0 = E.setup(r, 1); if (s0.over || E.inCheck(s0, r, 0) || E.inCheck(s0, r, 1)) continue; }
      try { const s = soak(r, 1 + Math.floor(rnd() * 1e9), 160); if (i % 8 === 0 && !s.over) expect(E.legal(s, r)).toContain(choose(s, r, 'easy')); } catch (e) { throw new Error(keys.join('+') + ' ' + r.start + ': ' + (e as Error).message); }
    }
  });
});
describe('the bot is not silly', () => {
  it('takes a king, mates in one, and does not hang its queen at normal', () => {
    const [s, r] = at('duck', '4k3/8/8/8/8/8/8/4RK2'); expect(uci(choose(s, r, 'normal'))).toBe('e1e8');
    const [t, q] = at(CHESS, '6k1/5ppp/8/8/8/8/8/R5K1'); expect(uci(choose(t, q, 'normal'))).toBe('a1a8');
    const [a, b] = at('antichess', '8/8/8/8/8/1p6/P7/8'); expect(uci(choose(a, b, 'normal'))).toBe('a2b3');
    const [h, i] = at('king-of-the-hill', 'k7/8/8/8/8/3K4/8/8'); expect(['d4', 'e4']).toContain(E.sqName(E.mTo(choose(h, i, 'normal'))));
  });
});
