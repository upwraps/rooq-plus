/** Small board geometry for the fact detectors: attacks, x-rays and static exchange. Square 0 = a1, 63 = h8. */
import type { Color } from './types';

export type RoleName = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
export const ROLE_OF: Record<string, RoleName> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** 64 entries: '' or a FEN letter. */
export type Bd = string[];

export const sqName = (s: number) => 'abcdefgh'[s & 7] + ((s >> 3) + 1);
export const sqIdx = (n: string) => (n.charCodeAt(0) - 97) + (n.charCodeAt(1) - 49) * 8;

export function boardOf(fen: string): Bd {
  const b: Bd = new Array(64).fill('');
  const rows = fen.split(' ')[0].split('/');
  for (let i = 0; i < 8; i++) {
    let f = 0;
    for (const ch of rows[i] ?? '') {
      if (ch >= '1' && ch <= '8') f += +ch;
      else { b[(7 - i) * 8 + f] = ch; f++; }
    }
  }
  return b;
}

export const colorOf = (p: string): Color => (p === p.toUpperCase() ? 'white' : 'black');
export const lower = (p: string) => p.toLowerCase();
export const valueOf = (p: string) => VALUE[lower(p)] ?? 0;
export const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KG = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const DIAG = [[1, 1], [-1, 1], [1, -1], [-1, -1]];

export function dirsOf(role: string): number[][] {
  if (role === 'b') return DIAG;
  if (role === 'r') return ORTHO;
  if (role === 'q') return [...ORTHO, ...DIAG];
  return [];
}

/** Squares the piece on sq attacks (sliders stop at the first piece, which is included). */
export function attacksFrom(b: Bd, sq: number): number[] {
  const p = b[sq];
  if (!p) return [];
  const r = lower(p);
  const f = sq & 7, k = sq >> 3;
  const out: number[] = [];
  const add = (ff: number, kk: number) => { if (ff >= 0 && ff < 8 && kk >= 0 && kk < 8) out.push(kk * 8 + ff); };
  if (r === 'p') {
    const d = colorOf(p) === 'white' ? 1 : -1;
    add(f - 1, k + d); add(f + 1, k + d);
  } else if (r === 'n') for (const [a, c] of KN) add(f + a, k + c);
  else if (r === 'k') for (const [a, c] of KG) add(f + a, k + c);
  else for (const [a, c] of dirsOf(r)) {
    let ff = f + a, kk = k + c;
    while (ff >= 0 && ff < 8 && kk >= 0 && kk < 8) {
      const s = kk * 8 + ff;
      out.push(s);
      if (b[s]) break;
      ff += a; kk += c;
    }
  }
  return out;
}

export function attackersOf(b: Bd, sq: number, by: Color): number[] {
  const out: number[] = [];
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (p && colorOf(p) === by && attacksFrom(b, s).includes(sq)) out.push(s);
  }
  return out;
}

/** Best material gain for side `by` starting captures on sq (0 when it should not capture). */
export function seeSquare(b: Bd, sq: number, by: Color): number {
  const target = b[sq];
  if (!target || colorOf(target) === by) return 0;
  const atk = attackersOf(b, sq, by);
  if (!atk.length) return 0;
  atk.sort((x, y) => valueOf(b[x]) - valueOf(b[y]));
  return Math.max(0, seeMove(b, atk[0], sq));
}

/** Material result of the capture from -> to followed by the best exchange sequence. */
export function seeMove(b: Bd, from: number, to: number): number {
  const target = b[to];
  if (!target) return 0;
  const c = b.slice();
  const mover = c[from];
  c[to] = mover;
  c[from] = '';
  if (lower(target) === 'k') return 100;
  return valueOf(target) - seeSquare(c, to, other(colorOf(mover)));
}

/** Walk a ray from sq, returning the occupied squares met in order. */
export function rayPieces(b: Bd, sq: number, d: number[]): number[] {
  const out: number[] = [];
  let f = (sq & 7) + d[0], k = (sq >> 3) + d[1];
  while (f >= 0 && f < 8 && k >= 0 && k < 8) {
    const s = k * 8 + f;
    if (b[s]) out.push(s);
    f += d[0]; k += d[1];
  }
  return out;
}

/** Is m strictly between a and b on a straight line? */
export function between(a: number, m: number, b: number): boolean {
  const af = a & 7, ak = a >> 3, bf = b & 7, bk = b >> 3, mf = m & 7, mk = m >> 3;
  const df = Math.sign(bf - af), dk = Math.sign(bk - ak);
  if (!(af === bf || ak === bk || Math.abs(bf - af) === Math.abs(bk - ak))) return false;
  let f = af + df, k = ak + dk;
  while (f !== bf || k !== bk) {
    if (f === mf && k === mk) return true;
    f += df; k += dk;
  }
  return false;
}
