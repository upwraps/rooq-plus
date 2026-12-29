/** Natural think times, from %clk data of CC0 lichess games at each band (scripts/bots/build-data.mjs). */
import TIMING from './data/timing.json';
import type { Rng } from './choose';

export type Speed = 'blitz' | 'rapid' | 'classical';
type Table = Record<string, Partial<Record<Speed, { open?: [number, number]; mid?: [number, number] }>>>;
const T = TIMING as unknown as Table;

export function speedOf(baseSec: number, incSec: number): Speed {
  const est = baseSec + 40 * incSec;
  return est < 480 ? 'blitz' : est < 1500 ? 'rapid' : 'classical';
}

function gauss(rng: Rng): number {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface ThinkCtx {
  band: number;
  /** bot's clock in ms; undefined = untimed game */
  clockMs?: number;
  incMs: number;
  baseMs: number;
  ply: number;
  book: boolean;
  legal: number;
  /** probability of the model's favourite move */
  topP: number;
  /** policy entropy in bits */
  entropy: number;
}

function model(band: number, speed: Speed, phase: 'open' | 'mid'): [number, number] {
  for (const b of [band, band + 100, band - 100, 1500]) {
    const row = T[String(b)];
    const m = row?.[speed]?.[phase] ?? row?.rapid?.[phase] ?? row?.blitz?.[phase];
    if (m) return m;
  }
  return [-4.2, 1.1];
}

/**
 * The longest a bot thinks over one move, by strength: a beginner bot answers within about 3 s (the clock data of
 * 400-rated humans has minute-long thinks that read as a frozen bot), a 2000 within about 11 s.
 */
export function longest(band: number): number {
  return 3000 + Math.max(0, band - 600) * 6;
}

/** How long the bot should appear to think, in ms. */
export function thinkMs(c: ThinkCtx, rng: Rng): number {
  if (c.legal <= 1) return 350 + rng() * 400;
  const untimed = c.clockMs === undefined;
  const speed = untimed ? 'rapid' : speedOf(c.baseMs / 1000, c.incMs / 1000);
  const [mu, sd] = model(c.band, speed, c.ply < 20 ? 'open' : 'mid');
  // sharper positions (spread-out policy) take longer, obvious ones less
  let z = gauss(rng) * 0.8 + Math.max(-1.2, Math.min(1.2, (c.entropy - 1.6) * 0.45));
  if (c.topP > 0.85) z -= 0.8;
  if (c.book) z -= 0.6;
  const clock = untimed ? 600_000 : c.clockMs!;
  let ms = clock * Math.exp(mu + sd * z);
  if (untimed) ms = Math.min(ms, 7000);
  const floor = c.book ? 300 : 500;
  const cap = Math.min(untimed ? 7000 : clock < 15_000 ? clock / 12 : Math.min(clock * 0.2, 90_000), longest(c.band));
  return Math.max(floor, Math.min(ms, cap));
}
