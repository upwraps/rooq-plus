/**
 * Maia-2 (CSSLab, MIT) input encoding and output decoding, written for Rooq from the published
 * description of the model's inputs (see docs/cleanroom/bots-build-log.md).
 *
 * Input [18, 8, 8], index = plane * 64 + rank * 8 + file, from the side to move's view
 * (Black to move: ranks flipped and colours swapped):
 *   0-5 own P N B R Q K, 6-11 opponent P N B R Q K, 12 all ones, 13-16 castling K Q k q, 17 en passant square.
 * Output: logits over a 1880-move vocabulary (in the flipped frame) and a value in -1..1.
 */
import VOCAB from './maia2-moves.json';
import { Position } from '@rooq/rules';
import type { Policy, PolicyInput } from './types';

export const PLANES = 18 * 64;
const MOVE_INDEX = new Map<string, number>((VOCAB as string[]).map((m, i) => [m, i]));
const CH: Record<string, number> = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };

/** Maia-2 rating buckets: below 1100 = 0, then one per 100 points, 2000 and up = 10. */
export function eloBucket(elo: number): number {
  if (elo < 1100) return 0;
  if (elo >= 2000) return 10;
  return Math.floor((elo - 1100) / 100) + 1;
}

const flipSq = (name: string) => name[0] + String(9 - Number(name[1]));
export const flipUci = (u: string) => flipSq(u.slice(0, 2)) + flipSq(u.slice(2, 4)) + u.slice(4);

export function encode(fen: string, out: Float32Array, offset = 0): boolean {
  const [placement, turn, castling = '-', ep = '-'] = fen.trim().split(/\s+/);
  const black = turn === 'b';
  const board: string[] = new Array(64).fill('');
  placement.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') f += +ch;
      else board[(7 - i) * 8 + f++] = ch;
    }
  });
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p) continue;
    const white = p === p.toUpperCase();
    const own = white !== black;
    const t = black ? sq ^ 56 : sq;
    out[offset + (CH[p.toLowerCase()] + (own ? 0 : 6)) * 64 + t] = 1;
  }
  out.fill(1, offset + 12 * 64, offset + 13 * 64);
  // a right counts only while king and rook stand on their first squares
  const has = (flag: string) => {
    if (!castling.includes(flag)) return false;
    const white = flag === flag.toUpperCase();
    const back = white ? 0 : 56;
    return board[back + 4] === (white ? 'K' : 'k') && board[back + (flag.toLowerCase() === 'k' ? 7 : 0)] === (white ? 'R' : 'r');
  };
  const rights = black ? [has('k'), has('q'), has('K'), has('Q')] : [has('K'), has('Q'), has('k'), has('q')];
  rights.forEach((r, i) => { if (r) out.fill(1, offset + (13 + i) * 64, offset + (14 + i) * 64); });
  if (ep !== '-') {
    const sq = (ep.charCodeAt(0) - 97) + (ep.charCodeAt(1) - 49) * 8;
    out[offset + 17 * 64 + (black ? sq ^ 56 : sq)] = 1;
  }
  return black;
}

/** Legal moves with probabilities from one row of logits. */
export function decode(fen: string, logits: Float32Array, value: number): Policy {
  const pos = Position.fromFen(fen);
  const black = pos.turn === 1;
  const legal = pos.legalCodes().map((c) => pos.uci(c));
  const idx = legal.map((u) => MOVE_INDEX.get(black ? flipUci(u) : u) ?? -1);
  let max = -Infinity;
  for (const i of idx) if (i >= 0) max = Math.max(max, logits[i]);
  const ex = idx.map((i) => (i >= 0 ? Math.exp(logits[i] - max) : 0));
  const sum = ex.reduce((a, b) => a + b, 0) || 1;
  const moves = legal.map((u, k) => [u, ex[k] / sum] as [string, number]).sort((a, b) => b[1] - a[1]);
  return { moves, win: Math.min(1, Math.max(0, value / 2 + 0.5)) };
}

interface OrtLike {
  Tensor: new (type: string, data: Float32Array | BigInt64Array, dims: number[]) => unknown;
}
interface SessionLike {
  run(feeds: Record<string, unknown>): Promise<Record<string, { data: unknown }>>;
}

export async function predictMaia2(ort: OrtLike, session: SessionLike, inputs: PolicyInput[]): Promise<Policy[]> {
  const n = inputs.length;
  if (!n) return [];
  const boards = new Float32Array(n * PLANES);
  const self = new BigInt64Array(n), oppo = new BigInt64Array(n);
  inputs.forEach((inp, i) => {
    encode(inp.fen, boards, i * PLANES);
    self[i] = BigInt(eloBucket(inp.selfElo));
    oppo[i] = BigInt(eloBucket(inp.oppoElo));
  });
  const out = await session.run({
    boards: new ort.Tensor('float32', boards, [n, 18, 8, 8]),
    elo_self: new ort.Tensor('int64', self, [n]),
    elo_oppo: new ort.Tensor('int64', oppo, [n]),
  });
  const logits = out.logits.data as Float32Array;
  const value = out.value.data as Float32Array;
  return inputs.map((inp, i) => decode(inp.fen, logits.subarray(i * 1880, (i + 1) * 1880), value[i]));
}
