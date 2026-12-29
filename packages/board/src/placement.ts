import type { Color, Key, Piece, Role } from './types';

export const FILES = 'abcdefgh';
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const ROLE_OF: Record<string, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const LETTER_OF: Record<Role, string> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };

export const keyOf = (file: number, rank: number): Key => FILES[file] + (rank + 1);
export const fileIdx = (k: Key) => k.charCodeAt(0) - 97;
export const rankIdx = (k: Key) => k.charCodeAt(1) - 49;
export const ALL_KEYS: Key[] = [];
for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) ALL_KEYS.push(keyOf(f, r));

/** Read the placement field (stops at a space or "["). "start" = standard set-up. Unknown letters are skipped. */
export function readPlacement(fen: string): Map<Key, Piece> {
  const out = new Map<Key, Piece>();
  const text = fen === 'start' ? START : fen;
  let rank = 7, file = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ' || ch === '[') break;
    if (ch === '/') {
      rank--;
      file = 0;
      if (rank < 0) break;
      continue;
    }
    if (ch === '~') {
      const last = out.get(keyOf(file - 1, rank));
      if (last) last.promoted = true;
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) {
      file += code - 48;
      continue;
    }
    const role = ROLE_OF[ch.toLowerCase()];
    if (!role) continue;
    if (file < 8) out.set(keyOf(file, rank), { role, color: ch === ch.toLowerCase() ? 'black' : 'white' });
    file++;
  }
  return out;
}

export function writePlacement(pieces: ReadonlyMap<Key, Piece>): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = '', empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pieces.get(keyOf(f, r));
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      const l = LETTER_OF[p.role];
      row += (p.color === 'white' ? l.toUpperCase() : l) + (p.promoted ? '~' : '');
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return rows.join('/');
}

export const samePiece = (a?: Piece, b?: Piece) => !!a && !!b && a.color === b.color && a.role === b.role && a.look === b.look;
export const pieceType = (p: Piece) => p.color[0] + p.role + (p.look ?? '');
export const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
