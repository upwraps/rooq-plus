/** Sandbox pieces as the board component takes them. */
import type { Piece, Role } from '@rooq/board';
import { X, type Rules, type State } from './engine';
import { lookOf } from './pieces';

const ROLES: Role[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const BY_LETTER: Record<string, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
/** a piece as the board draws it */
export function drawn(p: number, r: Rules, disguise = false): Piece {
  const color = p & 8 ? 'black' : 'white';
  if (disguise) return { color, role: 'pawn' };
  if ((p & 7) !== X) return { color, role: ROLES[(p & 7) - 1] };
  const d = r.pieces![p >> 8], l = lookOf(d.look);
  return { color, role: BY_LETTER[l.base], look: 'fx t' + l.turn + ' x' + (p >> 8) };
}
export function drawAll(s: State, r: Rules, only?: Set<number>, disguise = false): Map<string, Piece> {
  const out = new Map<string, Piece>();
  for (let i = 0; i < 64; i++) if (s.b[i] && (!only || only.has(i))) out.set('abcdefgh'[i & 7] + ((i >> 3) + 1), drawn(s.b[i], r, disguise));
  return out;
}
