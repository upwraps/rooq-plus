import { beforeEach, describe, expect, it } from 'vitest';

// Long synchronous tests starve the worker's RPC channel; give it a turn of the event loop between tests.
beforeEach(() => new Promise<void>((r) => setTimeout(r, 0)));
import { readFileSync } from 'node:fs';
import { Position, chess960Fen, STANDARD_FEN } from '../src';

const SLOW = !!process.env.SLOW;

// Published perft counts (chessprogramming.org "Perft Results" positions 1-6, plus well-known edge-case positions).
const SUITE: [string, string, number[]][] = [
  ['start', STANDARD_FEN, [20, 400, 8902, 197281, 4865609, 119060324]],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862, 4085603, 193690690]],
  ['pos3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624, 11030083]],
  ['pos4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333, 15833292]],
  ['pos4 mirrored', 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', [6, 264, 9467, 422333, 15833292]],
  ['pos5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379, 2103487, 89941194]],
  ['pos6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890, 3894594, 164075551]],
];

// [name, fen, depth, nodes]
const EDGES: [string, string, number, number][] = [
  ['illegal ep 1', '3k4/3p4/8/K1P4r/8/8/8/8 b - - 0 1', 6, 1134888],
  ['illegal ep 2', '8/8/4k3/8/2p5/8/B2P2K1/8 w - - 0 1', 6, 1015133],
  ['ep gives check', '8/8/1k6/2b5/2pP4/8/5K2/8 b - d3 0 1', 6, 1440467],
  ['short castle check', '5k2/8/8/8/8/8/8/4K2R w K - 0 1', 6, 661072],
  ['long castle check', '3k4/8/8/8/8/8/8/R3K3 w Q - 0 1', 6, 803711],
  ['castle rights', 'r3k2r/1b4bq/8/8/8/8/7B/R3K2R w KQkq - 0 1', 4, 1274206],
  ['castle prevented', 'r3k2r/8/3Q4/8/8/5q2/8/R3K2R b KQkq - 0 1', 4, 1720476],
  ['promote out of check', '2K2r2/4P3/8/8/8/8/8/3k4 w - - 0 1', 6, 3821001],
  ['discovered check', '8/8/1P2K3/8/2n5/1q6/8/5k2 b - - 0 1', 5, 1004658],
  ['promote to give check', '4k3/1P6/8/8/8/8/K7/8 w - - 0 1', 6, 217342],
  ['under-promote check', '8/P1k5/K7/8/8/8/8/8 w - - 0 1', 6, 92683],
  ['self stalemate', 'K1k5/8/P7/8/8/8/8/8 w - - 0 1', 6, 2217],
  ['stalemate and checkmate', '8/k1P5/8/1K6/8/8/8/8 w - - 0 1', 7, 567584],
  ['double check', '8/8/2k5/5q2/5n2/8/5K2/8 b - - 0 1', 4, 23527],
];

describe('perft: standard suite', () => {
  for (const [name, fen, counts] of SUITE) {
    const max = SLOW ? counts.length : Math.min(counts.length, name === 'start' ? 5 : 4);
    it(`${name} to depth ${max}`, () => {
      const pos = Position.fromFen(fen);
      for (let d = 1; d <= max; d++) expect(pos.perft(d), `${name} d${d}`).toBe(counts[d - 1]);
      expect(pos.fen()).toBe(Position.fromFen(fen).fen()); // make/unmake leaves no trace
    });
  }
});

describe('perft: edge cases', () => {
  for (const [name, fen, depth, nodes] of EDGES) {
    it(name, () => expect(Position.fromFen(fen).perft(depth)).toBe(nodes));
  }
});

describe('perft: Chess960 (960 positions, chessprogramming.org)', () => {
  const rows: { fen: string; counts: number[] }[] = JSON.parse(readFileSync(new URL('./fixtures/perft960.json', import.meta.url), 'utf8'));
  const depth = SLOW ? 4 : 3;
  for (let start = 0; start < rows.length; start += 60) {
    it(`positions ${start + 1}-${start + 60} to depth ${depth}`, () => {
      const bad: string[] = [];
      for (const r of rows.slice(start, start + 60)) {
        const n = Position.fromFen(r.fen, true).perft(depth);
        if (n !== r.counts[depth - 1]) bad.push(`${r.fen}: ${n} != ${r.counts[depth - 1]}`);
      }
      expect(bad).toEqual([]);
    });
  }
  for (const r of rows.slice(0, SLOW ? 60 : 2)) {
    it(`depth 5: ${r.fen}`, () => expect(Position.fromFen(r.fen, true).perft(5)).toBe(r.counts[4]));
  }
  it('Shredder-FEN castling survives a round trip', () => {
    for (const r of rows.slice(0, 200)) {
      const pos = Position.fromFen(r.fen, true);
      const again = Position.fromFen(pos.fen(), true);
      expect(again.perft(2)).toBe(r.counts[1]);
    }
  });
});

describe('Chess960 start positions', () => {
  it('518 is the standard setup', () => expect(chess960Fen(518)).toBe(STANDARD_FEN));
  it('all 960 are distinct, legal and have 2 bishops on opposite colours', () => {
    const seen = new Set<string>();
    for (let n = 0; n < 960; n++) {
      const fen = chess960Fen(n);
      seen.add(fen);
      const back = fen.split('/')[7].split(' ')[0];
      const b = [...back].map((c, i) => (c === 'B' ? i % 2 : -1)).filter((x) => x >= 0);
      expect(b.sort()).toEqual([0, 1]);
      const k = back.indexOf('K');
      expect(back.indexOf('R')).toBeLessThan(k);
      expect(back.lastIndexOf('R')).toBeGreaterThan(k);
      expect(Position.fromFen(fen, true).perft(1)).toBeGreaterThan(0);
    }
    expect(seen.size).toBe(960);
  });
  it('known numbers', () => {
    expect(chess960Fen(0).split('/')[0]).toBe('bbqnnrkr');
    expect(chess960Fen(959).split('/')[0]).toBe('rkrnnqbb');
  });
});
