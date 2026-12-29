import { fileIdx, rankIdx, samePiece } from './placement';
import type { Key, Piece } from './types';

export interface MotionPlan {
  /** dest key -> origin offset in squares [file, rank] */
  slides: Map<Key, [number, number]>;
  fades: { key: Key; piece: Piece }[];
  /** more squares changed than one move can change (castling changes four): a jump, shown at once with no motion */
  jump?: boolean;
}

/** Work out which pieces slide and which fade between two positions. */
export function planMotion(before: ReadonlyMap<Key, Piece>, after: ReadonlyMap<Key, Piece>): MotionPlan | undefined {
  const appear: Key[] = [];
  const vanish: { key: Key; piece: Piece }[] = [];
  const keys = new Set<Key>([...before.keys(), ...after.keys()]);
  for (const k of keys) {
    const a = before.get(k), b = after.get(k);
    if (samePiece(a, b)) continue;
    if (b) appear.push(k);
    if (a) vanish.push({ key: k, piece: a });
  }
  if (!appear.length && !vanish.length) return undefined;
  if (new Set([...appear, ...vanish.map((v) => v.key)]).size > 4) return { slides: new Map(), fades: [], jump: true };
  const used = new Set<number>();
  const slides = new Map<Key, [number, number]>();
  // board order a1..h8 so ties are stable
  appear.sort((x, y) => rankIdx(x) * 8 + fileIdx(x) - (rankIdx(y) * 8 + fileIdx(y)));
  for (const k of appear) {
    const p = after.get(k)!;
    let best = -1, bestD = Infinity;
    vanish.forEach((v, i) => {
      if (used.has(i) || !samePiece(v.piece, p)) return;
      const d = (fileIdx(v.key) - fileIdx(k)) ** 2 + (rankIdx(v.key) - rankIdx(k)) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) {
      used.add(best);
      const v = vanish[best];
      slides.set(k, [fileIdx(v.key), rankIdx(v.key)]);
    }
  }
  return { slides, fades: vanish.filter((_, i) => !used.has(i)) };
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
