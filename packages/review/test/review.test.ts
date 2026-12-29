import { describe, expect, it } from 'vitest';
import { parsePgn } from '@rooq/rules';
import {
  OpeningBook, classifyGame, classifyMove, formatScore, gameAccuracy, keyMoments, moveAccuracy, prepare, tacticOf, winPct,
  type PlyMove, type PosEval,
} from '../src';

const ev = (cp: number, pv: string[] = ['a2a3']): PosEval => ({ lines: [{ pv, score: { cp } }] });
const evs = (...lines: [number, string][]): PosEval => ({ lines: lines.map(([cp, m]) => ({ pv: [m], score: { cp } })) });
const mv = (over: Partial<PlyMove> = {}): PlyMove => ({
  ply: 1, color: 'white', uci: 'e2e4', san: 'e4', fenBefore: '', fenAfter: '', legal: 20, book: false, recapture: false, ...over,
});

describe('win model', () => {
  it('follows the lichess curve', () => {
    expect(winPct({ cp: 0 })).toBeCloseTo(50, 6);
    expect(winPct({ cp: 100 })).toBeCloseTo(59.1, 1);
    expect(winPct({ cp: -100 })).toBeCloseTo(40.9, 1);
    expect(winPct({ mate: 3 })).toBe(100);
    expect(winPct({ mate: -2 })).toBe(0);
    expect(winPct({ mate: 0 })).toBe(0);
  });
  it('move accuracy', () => {
    expect(moveAccuracy(50, 50)).toBeCloseTo(100, 2);
    expect(moveAccuracy(50, 40)).toBeCloseTo(64, 0);
    expect(moveAccuracy(50, 30)).toBeCloseTo(40, 0);
    expect(moveAccuracy(50, 60)).toBeCloseTo(100, 2);
  });
  it('formats scores', () => {
    expect(formatScore({ cp: 140 })).toBe('+1.4');
    expect(formatScore({ cp: -30 })).toBe('\u22120.3');
    expect(formatScore({ cp: 2 })).toBe('0.0');
    expect(formatScore({ mate: 3 })).toBe('M3');
    expect(formatScore({ mate: -2 })).toBe('\u2212M2');
  });
});

describe('classification', () => {
  it('top move is Best', () => {
    const r = classifyMove(mv(), evs([30, 'e2e4'], [20, 'd2d4']), ev(-30), undefined);
    expect(r.label).toBe('best');
    expect(r.loss).toBe(0);
  });
  it('uses EP thresholds', () => {
    // played move not among the lines: loss comes from the search after it
    const loss = (cpAfter: number) => classifyMove(mv({ uci: 'g2g4' }), evs([0, 'e2e4']), ev(-cpAfter), undefined);
    expect(loss(-5).label).toBe('excellent');
    expect(loss(-40).label).toBe('good');
    expect(loss(-90).label).toBe('inaccuracy');
    expect(loss(-200).label).toBe('mistake');
    expect(loss(-600).label).toBe('blunder');
  });
  it('prefers the played move\'s own line from the same search', () => {
    const r = classifyMove(mv({ uci: 'd2d4' }), evs([30, 'e2e4'], [25, 'd2d4']), ev(500), undefined);
    expect(r.rank).toBe(1);
    expect(r.label).toBe('excellent');
  });
  it('forced and book', () => {
    expect(classifyMove(mv({ legal: 1 }), ev(0), ev(0), undefined).label).toBe('forced');
    expect(classifyMove(mv({ book: true, uci: 'b1c3' }), ev(0), ev(0), undefined).label).toBe('book');
  });
  it('Miss: opponent gave away >= 0.15 and you gave back half', () => {
    const prev = classifyMove(mv({ ply: 1, uci: 'g2g4' }), evs([0, 'e2e4']), ev(500), undefined); // White blunders
    expect(prev.label).toBe('blunder');
    // Black had +5, plays a move that brings it back to equal
    const r = classifyMove(mv({ ply: 2, color: 'black', uci: 'a7a6' }), evs([500, 'd8h4']), ev(0), prev);
    expect(r.label).toBe('miss');
    // giving back far more than the opponent gave stays a blunder
    const r2 = classifyMove(mv({ ply: 2, color: 'black', uci: 'a7a6' }), evs([500, 'd8h4']), ev(1500), prev);
    expect(r2.label).toBe('blunder');
  });
  it('Great: only move in an undecided position', () => {
    const r = classifyMove(mv({ uci: 'e2e4' }), evs([0, 'e2e4'], [-300, 'd2d4']), ev(0), undefined);
    expect(r.label).toBe('great');
    // already winning: just Best
    expect(classifyMove(mv({ uci: 'e2e4' }), evs([900, 'e2e4'], [100, 'd2d4']), ev(-900), undefined).label).toBe('best');
    // a recapture is not Great
    expect(classifyMove(mv({ uci: 'e2e4', recapture: true }), evs([0, 'e2e4'], [-300, 'd2d4']), ev(0), undefined).label).toBe('best');
  });
  it('accuracy and key moments over a game', () => {
    const moves = [mv({ ply: 1 }), mv({ ply: 2, color: 'black', uci: 'h7h5' }), mv({ ply: 3, uci: 'd2d4' })];
    const evals = [evs([30, 'e2e4']), evs([-30, 'e7e5']), evs([200, 'd2d4']), ev(-200)];
    const rs = classifyGame(moves, evals);
    expect(rs.map((r) => r?.label)).toEqual(['best', 'mistake', 'best']);
    const w = gameAccuracy(rs, 'white')!, b = gameAccuracy(rs, 'black')!;
    expect(w).toBeGreaterThan(95);
    expect(b).toBeLessThan(80);
    expect(keyMoments(rs).map((k) => k.ply)).toEqual([2]);
  });
});

describe('fact detectors', () => {
  it('knight fork', () => {
    const t = tacticOf('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7', 'e8d7', 'c7a8']);
    expect(t?.kind).toBe('fork');
    if (t?.kind === 'fork') expect(t.targets.map((x) => x.role).sort()).toEqual(['king', 'rook']);
  });
  it('fork that does not pay is not a fork', () => {
    // the rook is defended by the king's move and nothing is won in the line
    expect(tacticOf('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7', 'e8d8'])?.kind).not.toBe('fork');
  });
  it('free capture', () => {
    const t = tacticOf('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', ['d1d5']);
    expect(t).toEqual({ kind: 'wins', target: { role: 'knight', sq: 'd5' } });
  });
  it('defended capture is not a win', () => {
    expect(tacticOf('4k3/8/4p3/3n4/8/8/8/3QK3 w - - 0 1', ['d1d5', 'e6d5'])).toBeUndefined();
  });
  it('skewer', () => {
    const t = tacticOf('3q4/8/8/3k4/8/8/8/R3K3 w - - 0 1', ['a1d1', 'd5e5', 'd1d8']);
    expect(t?.kind).toBe('skewer');
  });
  it('absolute pin', () => {
    const t = tacticOf('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', ['f1b5', 'e8e7', 'b5c6']);
    expect(t).toMatchObject({ kind: 'pin', absolute: true, pinned: { role: 'knight', sq: 'c6' } });
  });
  it('back-rank mate', () => {
    expect(tacticOf('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'])).toEqual({ kind: 'mate', backRank: true });
  });
  it('a check is not a trap', () => {
    // Bxd7+ hits the queen on e6, but only because Black must answer the check
    const t = tacticOf('3k4/3r4/4q3/1B6/8/8/8/3RK3 w - - 0 1', ['b5d7', 'e6d7', 'd1d7']);
    expect(t?.kind).not.toBe('trapped');
  });
  it('discovered attack', () => {
    // bishop b2 behind the knight on d4; the knight jumps and the bishop hits the rook on h8
    const t = tacticOf('k6r/8/8/8/3N4/8/1B6/K7 w - - 0 1', ['d4f5', 'a8b8', 'b2h8']);
    expect(t?.kind).toBe('discovered');
  });
});

describe('prepare', () => {
  it('marks book moves and the opening name', () => {
    const [g] = parsePgn('1. e4 c5 2. Nf3 d6 3. a4 a5 *');
    const book = new OpeningBook([['B20', 'Sicilian Defense', 'e4 c5'], ['B50', 'Sicilian Defense', 'e4 c5 Nf3 d6'], ['C20', "King's Pawn Game", 'e4']]);
    const p = prepare(g, book);
    expect(p.moves.map((m) => m.book)).toEqual([true, true, false, false, false, false]);
    expect(p.opening?.name).toBe('Sicilian Defense');
    expect(p.fens.length).toBe(7);
  });
  it('recaptures and terminal positions', () => {
    const [g] = parsePgn('1. e4 d5 2. exd5 Qxd5 3. Qh5 Qxh5 *');
    const p = prepare(g);
    expect(p.moves.map((m) => m.recapture)).toEqual([false, false, false, true, false, false]);
    const [mate] = parsePgn('1. f3 e5 2. g4 Qh4# 0-1');
    expect(prepare(mate).terminal.at(-1)).toBe('checkmate');
  });
});
