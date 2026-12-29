import { fileIdx, keyOf, rankIdx } from './placement';
import type { Color, Key, Piece, PremoveContext } from './types';

/**
 * Premove destinations by geometry only: blockers, checks and occupants are ignored.
 */
export function ghostDests(
  key: Key,
  pieces: ReadonlyMap<Key, Piece>,
  color: Color,
  allowCastle: boolean,
  filter?: (ctx: PremoveContext) => boolean,
  lastMove?: Key[],
): Key[] {
  const piece = pieces.get(key);
  if (!piece || piece.color !== color) return [];
  const f = fileIdx(key), r = rankIdx(key);
  const out: [number, number][] = [];
  const add = (df: number, dr: number) => {
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) out.push([nf, nr]);
  };
  const slide = (dirs: [number, number][]) => {
    for (const [df, dr] of dirs) for (let i = 1; i < 8; i++) add(df * i, dr * i);
  };
  const up = color === 'white' ? 1 : -1;
  const home = color === 'white' ? 0 : 7;
  const homeRookFiles: number[] = [];
  for (let file = 0; file < 8; file++) {
    const p = pieces.get(keyOf(file, home));
    if (p && p.role === 'rook' && p.color === color) homeRookFiles.push(file);
  }
  switch (piece.role) {
    case 'pawn': {
      add(0, up);
      const firstTwo = color === 'white' ? r <= 1 : r >= 6;
      if (firstTwo) add(0, 2 * up);
      add(-1, up);
      add(1, up);
      break;
    }
    case 'knight':
      for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const) add(df, dr);
      break;
    case 'bishop':
      slide([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
      break;
    case 'rook':
      slide([[1, 0], [-1, 0], [0, 1], [0, -1]]);
      break;
    case 'queen':
      slide([[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]);
      break;
    case 'king':
      for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) if (df || dr) add(df, dr);
      if (allowCastle && r === home) {
        if (f === 4) {
          if (homeRookFiles.includes(0)) add(-2, 0);
          if (homeRookFiles.includes(7)) add(2, 0);
        }
        for (const rf of homeRookFiles) if (rf !== f) add(rf - f, 0);
      }
      break;
  }
  const seen = new Set<Key>();
  const own: Key[] = [], enemy: Key[] = [];
  if (filter) for (const [k, p] of pieces) (p.color === color ? own : enemy).push(k);
  const result: Key[] = [];
  for (const [nf, nr] of out) {
    const dest = keyOf(nf, nr);
    if (seen.has(dest)) continue;
    seen.add(dest);
    if (filter && !filter({ orig: key, dest, origXY: [f, r], destXY: [nf, nr], role: piece.role, pieces, own, enemy, color, homeRookFiles, lastMove })) continue;
    result.push(dest);
  }
  return result;
}
