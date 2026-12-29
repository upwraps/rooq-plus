/** Move choice: policy, temperament, temperature and slips. Pure, seeded by the caller's rng. */
import type { MoveFacts } from './hang';
import type { Policy, Style } from './types';

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How much a temperament likes a move (applied before the temperature). */
export function temperamentFactor(t: Style['temperament'], f: MoveFacts | undefined, p: number): number {
  if (!f || p < 0.02) return 1;
  switch (t) {
    case 'aggressive': return (f.check ? 1.5 : 1) * (f.capture ? 1.3 : 1);
    case 'solid': return f.check || f.capture ? 0.9 : 1.2;
    case 'trappy': return f.threat >= 2 && f.loses === 0 ? 1.6 : 1;
    default: return 1;
  }
}

/** The distribution the bot samples from when it does not slip. */
export function shaped(policy: Policy, style: Style, facts?: Map<string, MoveFacts>): [string, number][] {
  const inv = 1 / Math.max(0.05, style.temperature);
  const w = policy.moves.map(([u, p]) => [u, Math.pow(p * temperamentFactor(style.temperament, facts?.get(u), p), inv)] as [string, number]);
  const sum = w.reduce((a, [, x]) => a + x, 0) || 1;
  return w.map(([u, x]) => [u, x / sum]);
}

/** Moves a careless player might make: they leave two or more points hanging. Weighted by how human they look. */
export function slipMoves(policy: Policy, facts: Map<string, MoveFacts>): [string, number][] {
  const out: [string, number][] = [];
  for (const [u, p] of policy.moves) {
    const f = facts.get(u);
    if (f && f.loses >= 2) out.push([u, Math.sqrt(p)]);
  }
  const sum = out.reduce((a, [, x]) => a + x, 0);
  return sum > 0 ? out.map(([u, x]) => [u, x / sum]) : [];
}

export function sample(dist: [string, number][], rng: Rng): string {
  let r = rng();
  for (const [u, p] of dist) {
    r -= p;
    if (r <= 0) return u;
  }
  return dist[dist.length - 1][0];
}

export interface Choice { uci: string; kind: 'model' | 'slip' }

export function choose(policy: Policy, style: Style, rng: Rng, facts?: Map<string, MoveFacts>): Choice {
  if (style.slip > 0 && facts && rng() < style.slip) {
    const s = slipMoves(policy, facts);
    if (s.length) return { uci: sample(s, rng), kind: 'slip' };
  }
  return { uci: sample(shaped(policy, style, facts), rng), kind: 'model' };
}
