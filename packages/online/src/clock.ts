/**
 * Lag compensation, reconstructed from lichess's scalachess LagTracker (MIT, (c) lichess.org, see Credits).
 * The server times every move itself and gives back up to the lag the client reports, from a quota: steady lag is
 * forgiven in full, spikes are rationed. All times in ms.
 */
export interface Lag {
  /** quota added per move */
  gain: number;
  quota: number;
  max: number;
  /** decaying mean and deviation of the reported lag */
  mean: number;
  dev: number;
  moves: number;
  /** total given back */
  total: number;
}

/** base and increment in seconds */
export function newLag(base: number, inc: number): Lag {
  const est = base + 40 * inc;
  // quotaGain = (estimated seconds x 0.4 + 15) centiseconds, at most 1 s: 1+0 0.39 s, 3+0 0.87 s, 10+0 1 s
  const gain = Math.min(1000, (est * 0.4 + 15) * 10);
  return { gain, quota: gain * 3, max: gain * 7, mean: 0, dev: 0, moves: 0, total: 0 };
}

const DECAY = 0.9;

/** One move with this reported lag: what to give back. Updates the quota and the estimate. */
export function compensate(l: Lag, reported: number): number {
  const lag = Math.min(2000, Math.max(0, Number.isFinite(reported) ? reported : 0));
  const comp = Math.min(lag, l.quota);
  l.quota = Math.min(l.quota + l.gain - comp, l.max);
  if (l.moves === 0) { l.mean = lag; l.dev = 40; } else {
    const d = l.mean - lag;
    l.mean = lag + DECAY * d;
    l.dev = DECAY * l.dev + (1 - DECAY) * Math.abs(d);
  }
  l.moves++;
  l.total += comp;
  return comp;
}

/** A low guess of the next move's compensation, so the opponent's clock waits instead of jumping back. */
export function compEstimate(l: Lag): number {
  if (!l.moves) return 0;
  return Math.round(Math.max(0, Math.min(l.mean - 0.8 * l.dev, l.quota)));
}

/** Extra time allowed before calling a flag with no move in hand (the move may be on its way). */
export function flagGrace(l: Lag): number {
  return Math.min(l.quota, 2000);
}
