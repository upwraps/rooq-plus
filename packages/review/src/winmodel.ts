/** Expected points from an engine score (docs/spec.md 2.10 step 2, v1: the published lichess Win% curve). */

export interface Score {
  cp?: number;
  /** mate in n; negative = being mated; 0 = side to move is mated */
  mate?: number;
}

/** Win% (0..100) for the side to move. */
export function winPct(s: Score): number {
  if (s.mate !== undefined) return s.mate > 0 ? 100 : 0;
  const cp = Math.max(-4000, Math.min(4000, s.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Expected points (0..1) for the side to move. */
export const expected = (s: Score) => winPct(s) / 100;

/** Flip a score to the other side's point of view. */
export function flip(s: Score): Score {
  if (s.mate !== undefined) return { mate: -s.mate };
  return { cp: -(s.cp ?? 0) };
}

/** Per-move accuracy from Win% before and after the move (mover's view), published lichess formula. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  const d = Math.max(0, winBefore - winAfter);
  const a = 103.1668 * Math.exp(-0.04354 * d) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

/** "+1.4", "−0.3", "M3", "−M3", "0.0". White's point of view. */
export function formatScore(s: Score): string {
  if (s.mate !== undefined) {
    if (s.mate === 0) return '#';
    return (s.mate < 0 ? '\u2212' : '') + 'M' + Math.abs(s.mate);
  }
  const v = (s.cp ?? 0) / 100;
  if (Math.abs(v) < 0.05) return '0.0';
  return (v > 0 ? '+' : '\u2212') + Math.abs(v).toFixed(1);
}
