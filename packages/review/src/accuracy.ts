import type { Color, MoveReview } from './types';

/**
 * Game accuracy for one side: the mean of a volatility-weighted mean and a harmonic mean of the
 * side's move accuracies (the public description of the lichess method, docs/spec.md 2.10 step 7).
 * Weights are the spread of White's expected points in a window around each move, so calm
 * stretches count less than sharp ones. Forced moves are left out.
 */
export function gameAccuracy(reviews: (MoveReview | undefined)[], color: Color): number | undefined {
  const all = reviews.filter((r): r is MoveReview => !!r);
  if (!all.length) return undefined;
  // White's EP after each ply, starting with the position before ply 1
  const first = all[0];
  const series: number[] = [first.color === 'white' ? first.epBest : 1 - first.epBest];
  for (const r of all) series.push(r.color === 'white' ? r.epAfter : 1 - r.epAfter);
  const win = Math.max(2, Math.min(8, Math.round(all.length / 10)));
  let wSum = 0, wAcc = 0, hSum = 0, n = 0;
  all.forEach((r, i) => {
    if (r.color !== color || r.label === 'forced') return;
    const lo = Math.max(0, i + 1 - win), hi = Math.min(series.length, i + 2);
    const part = series.slice(lo, hi);
    const mean = part.reduce((a, b) => a + b, 0) / part.length;
    const sd = Math.sqrt(part.reduce((a, b) => a + (b - mean) ** 2, 0) / part.length) * 100;
    const w = Math.max(0.5, Math.min(12, sd));
    wSum += w;
    wAcc += w * r.accuracy;
    hSum += 1 / Math.max(1, r.accuracy);
    n++;
  });
  if (!n) return undefined;
  const weighted = wAcc / wSum;
  const harmonic = n / hSum;
  return Math.max(0, Math.min(100, (weighted + harmonic) / 2));
}

export type Counts = Record<MoveReview['label'], number>;

export function countLabels(reviews: (MoveReview | undefined)[], color: Color): Counts {
  const c: Counts = { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0, forced: 0 };
  for (const r of reviews) if (r && r.color === color) c[r.label]++;
  return c;
}

export interface KeyMoment {
  ply: number;
  color: Color;
  loss: number;
}

/** The biggest expected-points swings (max 3), in game order. Only one side when given. */
export function keyMoments(reviews: (MoveReview | undefined)[], color?: Color, max = 3): KeyMoment[] {
  return reviews
    .filter((r): r is MoveReview => !!r && (!color || r.color === color) && r.loss >= 0.08 && r.label !== 'forced' && r.label !== 'book')
    .sort((a, b) => b.loss - a.loss)
    .slice(0, max)
    .sort((a, b) => a.ply - b.ply)
    .map((r) => ({ ply: r.ply, color: r.color, loss: r.loss }));
}
