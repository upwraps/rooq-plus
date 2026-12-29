/** Captured pieces and material balance from a FEN. */
import type { Color } from '@rooq/rules';

const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const ORDER = ['p', 'n', 'b', 'r', 'q'];

export interface Material { taken: string[]; plus: number }

/** What `by` has captured (opponent pieces missing), as piece codes like "bN", and its lead in points. */
export function material(fen: string, by: Color, base?: string): Material {
  const tally = (f: string) => { const c: Record<string, number> = {}; for (const ch of f.split(' ')[0] ?? '') if (/[pnbrqPNBRQ]/.test(ch)) c[ch] = (c[ch] ?? 0) + 1; return c; };
  const count = tally(fen);
  // a game that began from a set position counts captures from that position, not from the full starting set
  const from = base ? tally(base) : null;
  const startOf = (r: string) => (from ? from[by === 'white' ? r : r.toUpperCase()] ?? 0 : START[r]);
  const theirs = (r: string) => count[by === 'white' ? r : r.toUpperCase()] ?? 0;
  const mine = (r: string) => count[by === 'white' ? r.toUpperCase() : r] ?? 0;
  const taken: string[] = [];
  const oc = by === 'white' ? 'b' : 'w';
  for (const r of ORDER) for (let i = 0; i < Math.max(0, startOf(r) - theirs(r)); i++) taken.push(oc + r.toUpperCase());
  let a = 0, b = 0;
  for (const r of ORDER) { a += mine(r) * VALUE[r]; b += theirs(r) * VALUE[r]; }
  return { taken, plus: a - b };
}
