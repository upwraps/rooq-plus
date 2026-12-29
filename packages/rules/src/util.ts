import type { Color, Role } from './types';

export const FILES = 'abcdefgh';
export const ROLES: Role[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
export const LETTERS = ' pnbrqk';

export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const BLACK_BIT = 8;

export const fileOf = (sq: number) => sq & 7;
export const rankOf = (sq: number) => sq >> 3;
export const sqName = (sq: number) => FILES[sq & 7] + ((sq >> 3) + 1);

export function parseSq(name: string): number {
  if (name.length !== 2) return -1;
  const f = name.charCodeAt(0) - 97;
  const r = name.charCodeAt(1) - 49;
  if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
  return r * 8 + f;
}

export const roleCode = (role: Role) => ROLES.indexOf(role) + 1;
export const codeRole = (code: number): Role => ROLES[(code & 7) - 1];
export const codeColor = (code: number): Color => (code & BLACK_BIT ? 'black' : 'white');
export const colorIdx = (c: Color) => (c === 'white' ? 0 : 1);
export const idxColor = (i: number): Color => (i === 0 ? 'white' : 'black');

/** Squares reached from sq by repeated (df, dr) steps until the edge. */
function ray(sq: number, df: number, dr: number): number[] {
  const out: number[] = [];
  let f = fileOf(sq) + df, r = rankOf(sq) + dr;
  while (f >= 0 && f < 8 && r >= 0 && r < 8) {
    out.push(r * 8 + f);
    f += df; r += dr;
  }
  return out;
}

function jumps(sq: number, deltas: [number, number][]): number[] {
  const out: number[] = [];
  for (const [df, dr] of deltas) {
    const f = fileOf(sq) + df, r = rankOf(sq) + dr;
    if (f >= 0 && f < 8 && r >= 0 && r < 8) out.push(r * 8 + f);
  }
  return out;
}

const KNIGHT_D: [number, number][] = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_D: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export const ORTHO: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const DIAG: [number, number][] = [[1, 1], [-1, 1], [1, -1], [-1, -1]];

export const KNIGHT_JUMPS: number[][] = [];
export const KING_STEPS: number[][] = [];
export const ORTHO_RAYS: number[][][] = [];
export const DIAG_RAYS: number[][][] = [];
/** PAWN_HITS[c][sq] = squares a pawn of colour index c on sq attacks. */
export const PAWN_HITS: number[][][] = [[], []];

for (let sq = 0; sq < 64; sq++) {
  KNIGHT_JUMPS.push(jumps(sq, KNIGHT_D));
  KING_STEPS.push(jumps(sq, KING_D));
  ORTHO_RAYS.push(ORTHO.map(([f, r]) => ray(sq, f, r)));
  DIAG_RAYS.push(DIAG.map(([f, r]) => ray(sq, f, r)));
  PAWN_HITS[0].push(jumps(sq, [[-1, 1], [1, 1]]));
  PAWN_HITS[1].push(jumps(sq, [[-1, -1], [1, -1]]));
}
