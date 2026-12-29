import { beforeEach, describe, expect, it } from 'vitest';

// Long synchronous tests starve the worker's RPC channel; give it a turn of the event loop between tests.
beforeEach(() => new Promise<void>((r) => setTimeout(r, 0)));
import { Chess } from 'chess.js';
import { Position, parseSanCode, sanOf, parseSan } from '../src';

// chess.js (BSD-2) is used only here, as a test oracle.

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const strip = (fen: string) => { const p = fen.split(' '); return [p[0], p[1], p[2], p[4], p[5]].join(' '); };

describe('random games against chess.js', () => {
  for (let batch = 0; batch < 10; batch++) it(`legal SAN sets and FENs match, random games batch ${batch + 1} of 10`, () => {
    const rand = rng(42 + batch);
    let plies = 0;
    for (let g = 0; g < 30; g++) {
      const oracle = new Chess();
      const pos = Position.standard();
      for (let ply = 0; ply < 200 && !oracle.isGameOver(); ply++) {
        const theirs = oracle.moves().sort();
        const codes = pos.legalCodes();
        const ours = codes.map((c) => sanOf(pos, c, codes)).sort();
        expect(ours, oracle.fen()).toEqual(theirs);
        expect(strip(pos.fen())).toBe(strip(oracle.fen()));
        expect(pos.inCheck()).toBe(oracle.inCheck());
        const pick = theirs[Math.floor(rand() * theirs.length)];
        oracle.move(pick);
        pos.make(parseSanCode(pos, pick));
        pos.commit();
        plies++;
      }
      expect(pos.isCheckmate()).toBe(oracle.isCheckmate());
      expect(pos.isStalemate()).toBe(oracle.isStalemate());
      expect(pos.isInsufficientMaterial()).toBe(oracle.isInsufficientMaterial());
    }
    expect(plies).toBeGreaterThan(1000);
  });
});

describe('SAN', () => {
  it('every legal move round-trips through SAN in the perft positions', () => {
    const fens = [
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
      'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    ];
    for (const fen of fens) {
      const pos = Position.fromFen(fen);
      const codes = pos.legalCodes();
      for (const c of codes) expect(parseSanCode(pos, sanOf(pos, c, codes))).toBe(c);
    }
  });
  it('disambiguates by file, rank, then square', () => {
    const pos = Position.fromFen('6k1/8/8/8/8/Q7/8/Q1Q1K3 w - - 0 1');
    const sans = pos.legalCodes().map((c) => sanOf(pos, c));
    expect(sans).toContain('Qa1b2');
    expect(sans).toContain('Q3b2');
    expect(sans).toContain('Qcb2');
  });
  it('reads loose input', () => {
    const pos = Position.standard();
    expect(parseSan(pos, 'e4')).toEqual({ from: 'e2', to: 'e4' });
    expect(parseSan(pos, 'Nf3!?')).toEqual({ from: 'g1', to: 'f3' });
    expect(parseSan(pos, 'g1f3')).toEqual({ from: 'g1', to: 'f3' });
    const promo = Position.fromFen('8/4P1k1/8/8/8/8/8/4K3 w - - 0 1');
    expect(parseSan(promo, 'e8Q')).toEqual({ from: 'e7', to: 'e8', promotion: 'queen' });
    expect(parseSan(promo, 'e8=N+')).toEqual({ from: 'e7', to: 'e8', promotion: 'knight' });
    expect(() => parseSan(promo, 'e8')).toThrow(/promotion/);
    const castle = Position.fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(parseSan(castle, '0-0')).toMatchObject({ from: 'e1', to: 'h1', castle: 'king' });
    expect(parseSan(castle, 'O-O-O')).toMatchObject({ from: 'e1', to: 'a1', castle: 'queen' });
    expect(() => parseSan(Position.standard(), 'e5')).toThrow(/Illegal/);
  });
  it('writes check and mate', () => {
    const pos = Position.fromFen('rnbqkbnr/ppppp2p/5p2/6p1/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3');
    const m = parseSanCode(pos, 'Qh5');
    expect(sanOf(pos, m)).toBe('Qh5#');
    pos.make(m);
    expect(pos.isCheckmate()).toBe(true);
  });
});

describe('FEN', () => {
  it('round-trips and validates', () => {
    const fens = [
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3',
    ];
    for (const f of fens) expect(Position.fromFen(f).fen()).toBe(f);
    expect(() => Position.fromFen('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow(/king/);
    expect(() => Position.fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1')).toThrow(/8 ranks/);
    expect(() => Position.fromFen('4k3/8/8/8/8/8/8/4K2X w - - 0 1')).toThrow(/letter/);
    expect(() => Position.fromFen('4k3/4Q3/8/8/8/8/8/4K3 w - - 0 1')).toThrow(/check/);
  });
  it('drops an en passant square no pawn can use', () => {
    expect(Position.fromFen('4k3/8/8/8/4P3/8/8/4K3 b - e3 0 1').fen()).toBe('4k3/8/8/8/4P3/8/8/4K3 b - - 0 1');
  });
  it('drops castling rights with no rook', () => {
    expect(Position.fromFen('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1').fen()).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  });
  it('writes Chess960 inner rooks with file letters', () => {
    const pos = Position.fromFen('1r2k1r1/8/8/8/8/8/8/R2K3R w AHbg - 0 1', true);
    expect(pos.fen().split(' ')[2]).toBe('KQkq');
    const inner = Position.fromFen('rr2k3/8/8/8/8/8/8/4K3 b b - 0 1', true);
    expect(inner.fen().split(' ')[2]).toBe('b');
  });
});
