/**
 * The CPU: Stockfish as one opponent you tune yourself (strength 800-3200 or Max, think time, style).
 * Weak settings use Skill Level and small node caps, the middle uses UCI_Elo, Max is the full engine.
 */
import { LADDER, type Persona } from '@rooq/bots';

export interface EngineSpec {
  /** Skill Level 0-20 (used when elo is not set) */
  skill?: number;
  /** UCI_Elo with UCI_LimitStrength (1320 and up) */
  elo?: number;
  /** node cap per move */
  nodes: number;
  /** extra pause so quick replies do not feel instant, ms */
  pause: [number, number];
  style: CpuStyle;
}

export type CpuThink = 'quick' | 'normal' | 'long';
export type CpuStyle = 'balanced' | 'aggressive' | 'solid';
export interface CpuSetup { /** 800-3200 in steps of 100; 0 = Max */ elo: number; think: CpuThink; style: CpuStyle }

export const CPU_MIN = 800, CPU_MAX = 3200;
export const DEFAULT_CPU: CpuSetup = { elo: 1400, think: 'normal', style: 'balanced' };
export const THINK: { id: CpuThink; name: string; pause: [number, number] }[] = [
  { id: 'quick', name: 'Quick', pause: [150, 500] },
  { id: 'normal', name: 'Normal', pause: [600, 1600] },
  { id: 'long', name: 'Long', pause: [1800, 4000] },
];
export const STYLES: { id: CpuStyle; name: string }[] = [
  { id: 'balanced', name: 'Balanced' },
  { id: 'aggressive', name: 'Aggressive' },
  { id: 'solid', name: 'Solid' },
];

export interface Opponent extends Persona {
  engine?: EngineSpec;
}

const lerp = (pts: [number, number][], x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x0, y0] = pts[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
};

/** Engine settings for a CPU setup. */
export function cpuSpec(s: CpuSetup): EngineSpec {
  const pause = (THINK.find((t) => t.id === s.think) ?? THINK[1]).pause;
  if (!s.elo) {
    const nodes = s.think === 'quick' ? 400_000 : s.think === 'long' ? 4_000_000 : 1_500_000;
    return { nodes, pause: s.think === 'quick' ? [0, 200] : pause, style: s.style };
  }
  const e = Math.max(CPU_MIN, Math.min(CPU_MAX, s.elo));
  if (e < 1320) {
    return {
      skill: Math.round(lerp([[800, 0], [950, 2], [1100, 4], [1250, 7], [1320, 8]], e)),
      nodes: Math.round(lerp([[800, 60], [950, 300], [1100, 1200], [1250, 4000], [1320, 8000]], e)),
      pause, style: s.style,
    };
  }
  return {
    elo: Math.min(3190, e),
    nodes: Math.round(lerp([[1320, 60_000], [1400, 80_000], [1600, 120_000], [1800, 160_000], [2000, 200_000], [2300, 300_000], [2600, 450_000], [3200, 800_000]], e)),
    pause, style: s.style,
  };
}

/** The CPU's strength, written one way everywhere: "Level 5 · 1400" or "Max". */
export const strengthText = (s: { elo: number }) => (s.elo ? levelName(s.elo) + ' · ' + s.elo : 'Max');

/** One description of the CPU, used everywhere. */
export const CPU_LINE = 'The engine.';

/** The CPU as an opponent for a setup. band 3300 stands for Max. */
export function cpu(s: CpuSetup = DEFAULT_CPU): Opponent {
  return {
    id: 'cpu',
    name: 'CPU',
    band: s.elo || 3300,
    line: CPU_LINE,
    temperament: 'steady',
    engine: cpuSpec(s),
  };
}

/** Old engine levels (Stockfish 1 to Max) map onto CPU strengths. */
export const OLD_LEVELS: Record<string, number> = {
  sf1: 800, sf2: 950, sf3: 1100, sf4: 1250, sf5: 1400, sf6: 1600, sf7: 1800, sf8: 2000, sf9: 2300, sf10: 2600, sfmax: 0,
};

/** The engine levels picker: Level 1 to 10 and Max, each a CPU strength (Level 1 = 800 ... Level 10 = 2600). */
export const LEVELS: { id: string; name: string; elo: number }[] = [
  ...Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1), name: String(i + 1), elo: OLD_LEVELS['sf' + (i + 1)] })),
  { id: 'max', name: 'Max', elo: 0 },
];
/** The level a CPU strength sits on, if it is one of them. */
export const levelOf = (elo: number) => LEVELS.find((l) => l.elo === elo);
/** The nearest level to a strength (old saved setups could hold any step of 100). */
export const snapLevel = (elo: number) => (elo ? LEVELS.filter((l) => l.elo).reduce((a, l) => (Math.abs(l.elo - elo) < Math.abs(a.elo - elo) ? l : a)).elo : 0);
/** "Level 5" or "Max" */
export const levelName = (elo: number) => { const l = levelOf(elo); return l ? (l.elo ? 'Level ' + l.name : 'Max') : String(elo); };

export const ALL_OPPONENTS: Opponent[] = [...LADDER, cpu()];

export function opponentById(id: string): Opponent | undefined {
  if (id === 'cpu') return cpu();
  return LADDER.find((p) => p.id === id);
}

export const isEngine = (p: Persona): p is Opponent & { engine: EngineSpec } => !!(p as Opponent).engine;

/** Rating text for an opponent: a bot's level, the CPU's strength or Max. */
export const bandText = (p: { band: number }) => (p.band >= 3300 ? 'Max' : String(p.band));

/** UCI options for a level. */
export function uciOptions(e: EngineSpec): Record<string, string> {
  return e.elo
    ? { 'UCI_LimitStrength': 'true', 'UCI_Elo': String(e.elo), 'Skill Level': '20' }
    : { 'UCI_LimitStrength': 'false', 'Skill Level': String(e.skill ?? 20) };
}

/** In a game played here ("Rooq bot game"), you are the side that is not a bot or the engine. */
export function youInBotGame(white?: string, black?: string, event?: string): 'white' | 'black' | undefined {
  if (event !== 'Rooq bot game') return undefined;
  const bot = (n?: string) => !!n && (n === 'CPU' || n.startsWith('Stockfish') || ALL_OPPONENTS.some((p) => p.name.toLowerCase() === n.trim().toLowerCase()));
  if (bot(black) && !bot(white)) return 'white';
  if (bot(white) && !bot(black)) return 'black';
  return undefined;
}
