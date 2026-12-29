/**
 * The weakness model and the mastery map (docs/spec.md 3.2, 2.12), from what this device knows: the Mistake Deck
 * (your games, missed puzzles, missed lesson steps), puzzle results by theme, lessons done, the skills the review saw
 * you play in real games, and the drills. Pure, so it is tested on its own.
 */
import type { DeckCard } from './deck.svelte';
import { LADDER } from '../learn/drills';
import { SKILLS, type Skill } from './skills';

export interface Input {
  cards: DeckCard[];
  /** puzzle theme -> tries and right first time */
  themes: Record<string, { n: number; ok: number }>;
  /** every lesson with the skills it teaches */
  lessons: { id: string; skills: string[]; done: boolean; mastered: boolean }[];
  used: Record<string, { n: number; at: number }>;
  drills: Record<string, { best: number }>;
  now?: number;
}

export interface SkillState extends Skill {
  /** 0 not started to 5 mastered */
  level: number;
  /** what the level is made of */
  puzzles: { n: number; ok: number };
  /** Mistake Deck cards from your games in the last 60 days */
  misses: number;
  /** puzzle and lesson cards */
  slips: number;
  cards: number;
  /** cards whose memory holds a month or more */
  held: number;
  used: number;
  lessons: { of: number; done: number; mastered: number };
  drillBest?: number;
  drillTarget?: number;
  /** how much working on it now should help: higher first, 0 for nothing to go on */
  priority: number;
}

const DAY = 86_400_000;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function drillLevel(best: number | undefined, target: number): number {
  if (!best) return 0;
  const r = best / target;
  return r >= 1.5 ? 5 : r >= 1.25 ? 4 : r >= 1 ? 3 : r >= 0.5 ? 2 : 1;
}

export function model(i: Input): SkillState[] {
  const now = i.now ?? Date.now();
  return SKILLS.map((sk): SkillState => {
    if (sk.drill) {
      const d = LADDER.find((x) => x.id === sk.drill)!;
      const best = i.drills[sk.drill]?.best;
      return { ...sk, level: drillLevel(best, d.target), puzzles: { n: 0, ok: 0 }, misses: 0, slips: 0, cards: 0, held: 0, used: 0, lessons: { of: 0, done: 0, mastered: 0 }, drillBest: best, drillTarget: d.target, priority: 0 };
    }
    const pz = i.themes[sk.key] ?? { n: 0, ok: 0 };
    const cs = i.cards.filter((c) => c.themes.includes(sk.key));
    const misses = cs.filter((c) => c.src === 'game' && now - c.at < 60 * DAY).length;
    const recent = cs.filter((c) => c.src === 'game' && now - c.at < 30 * DAY).length;
    const slips = cs.filter((c) => c.src !== 'game').length;
    const reviewed = cs.filter((c) => c.f.reps > 0);
    const held = reviewed.filter((c) => c.f.s >= 30).length;
    const used = i.used[sk.key]?.n ?? 0;
    const ls = i.lessons.filter((l) => l.skills.includes(sk.key));
    const lessons = { of: ls.length, done: ls.filter((l) => l.done).length, mastered: ls.filter((l) => l.mastered).length };
    const seen = pz.n > 0 || cs.length > 0 || used > 0 || lessons.done > 0;
    let pts = 0;
    // puzzles: up to 2, by the share right first time, in full after 20 tries
    if (pz.n) pts += 2 * (pz.ok / pz.n) * Math.min(1, pz.n / 20);
    // lessons: up to 1
    if (lessons.of) pts += lessons.mastered ? 1 : lessons.done ? 0.5 : 0;
    // the deck: up to 1, by how long its cards are now remembered
    if (reviewed.length) pts += reviewed.reduce((s, c) => s + Math.min(1, c.f.s / 30), 0) / reviewed.length;
    // real games: the biggest step, up to 1.5
    pts += Math.min(1.5, used * 0.5);
    // a recent miss in a real game holds it back
    pts -= Math.min(1.5, recent * 0.5);
    const level = seen ? clamp(Math.floor(pts), 1, 5) : 0;
    const pzWeak = pz.n >= 3 ? (1 - pz.ok / pz.n) * Math.min(pz.n, 20) / 4 : 0;
    const lapses = cs.reduce((s, c) => s + c.f.lapses, 0);
    // strong puzzle evidence moves the priority: 90% right over 20 puzzles is not a weakness, 40% right is
    const share = pz.n ? pz.ok / pz.n : 0;
    const pzFactor = pz.n >= 10 ? clamp((1 - share) * 2.5, 0.3, 1) : 1;
    const raw = (misses * 3 + pzWeak + slips + lapses * 0.5) * pzFactor;
    return { ...sk, level, puzzles: pz, misses, slips, cards: cs.length, held, used, lessons, priority: raw * (1 - (level / 5) * 0.8) };
  });
}

/** the top three to work on: the Daily Session and the recommended lesson follow them */
export function weakest(states: SkillState[], n = 3): SkillState[] {
  // phases (opening, middlegame, endgame) and time trouble are not something one practises on its own
  return states.filter((s) => s.priority > 0 && !s.drill && s.group !== 'Phases').sort((a, b) => b.priority - a.priority || a.level - b.level).slice(0, n);
}

/** the puzzle theme for today: the weakest skill with puzzles of its own, else the theme you miss most, else one of the core motifs by the day */
export function todayTheme(states: SkillState[], fallback: string[], day: number): string {
  const w = weakest(states, 6).find((s) => s.theme);
  if (w) return w.theme!;
  const PHASES = ['opening', 'middlegame', 'endgame'];
  const f = fallback.find((t) => !PHASES.includes(t));
  if (f) return f;
  const core = ['fork', 'pin', 'skewer', 'discoveredAttack', 'hangingPiece', 'mateIn2', 'backRankMate'];
  return core[day % core.length];
}
