/**
 * The daily loop's rules, kept free of storage and UI so they can be tested: local days, XP with daily caps per
 * source, what counts toward the streak, and the streak itself with earned freezes.
 */

export const DAY = 86_400_000;
/** a local day, YYYY-MM-DD */
export const dayOf = (t: number) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
/** the day n days after a YYYY-MM-DD day (noon, so a clock change never skips a day) */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayOf(new Date(y, m - 1, d + n, 12).getTime());
}

/** what you did, counted per day */
export type Act = 'game' | 'puzzle' | 'solved' | 'step' | 'card' | 'review' | 'retry' | 'session';

/**
 * XP per action and the most each source can give in a day, so grinding one thing cannot dominate: learning (lesson
 * steps, reviews of your own games, cards) is weighted over volume (more games a day is not better).
 */
export const XP: Record<Act, { each: number; cap: number }> = {
  step: { each: 10, cap: 300 },
  review: { each: 20, cap: 100 },
  card: { each: 2, cap: 100 },
  /** puzzles tried count toward the streak; XP is for the ones solved */
  puzzle: { each: 0, cap: 0 },
  solved: { each: 3, cap: 150 },
  retry: { each: 5, cap: 50 },
  game: { each: 5, cap: 50 },
  session: { each: 0, cap: 0 },
};
/** XP for one day's counts */
export function xpOf(acts: Partial<Record<Act, number>>): number {
  let n = 0;
  for (const k of Object.keys(XP) as Act[]) n += Math.min(XP[k].cap, (acts[k] ?? 0) * XP[k].each);
  return n;
}
/** XP the next one of these would still give today */
export const xpLeft = (acts: Partial<Record<Act, number>>, k: Act) => Math.max(0, XP[k].cap - (acts[k] ?? 0) * XP[k].each);

/** a day counts toward the streak with one of these: a finished game, 5 puzzles, 1 lesson step, 10 cards or one review */
export const NEED: Partial<Record<Act, number>> = { game: 1, puzzle: 5, step: 1, card: 10, review: 1, session: 1 };
export function qualifies(acts: Partial<Record<Act, number>> | undefined): boolean {
  if (!acts) return false;
  return (Object.keys(NEED) as Act[]).some((k) => (acts[k] ?? 0) >= NEED[k]!);
}

/** what would still make today count, in words: "3 more puzzles, a lesson step, a game, 10 cards or a review" */
export function stillNeeded(acts: Partial<Record<Act, number>> | undefined): string {
  const a = acts ?? {};
  const pz = Math.max(1, (NEED.puzzle ?? 5) - (a.puzzle ?? 0));
  const cards = Math.max(1, (NEED.card ?? 10) - (a.card ?? 0));
  return [pz + (a.puzzle ? ' more' : '') + (pz === 1 ? ' puzzle' : ' puzzles'), 'a lesson step', 'a game', cards + (a.card ? ' more' : '') + (cards === 1 ? ' card' : ' cards')].join(', ') + ' or a game review';
}

/** a freeze is earned every 7 days of streak; at most 3 are held; one is used by itself on a missed day */
export const FREEZE_EVERY = 7;
export const FREEZE_MAX = 3;

export interface Streak {
  /** days in a row, up to today (a streak that ended yesterday still counts until tonight) */
  days: number;
  /** today already counts */
  today: boolean;
  /** freezes held now */
  freezes: number;
  /** the days a freeze covered */
  frozen: string[];
  best: number;
  /** streak days until the next freeze (0 when 3 are held) */
  nextFreeze: number;
}

/**
 * The streak from the set of days that counted, walked from the first one to today. A missed day before today uses a
 * held freeze (the streak carries on, the day itself adds nothing); with none held the streak ends. Today never uses
 * one: it can still be done.
 */
export function streakOf(days: Iterable<string>, now = Date.now()): Streak {
  const set = new Set(days);
  const today = dayOf(now);
  const sorted = [...set].filter((d) => d <= today).sort();
  let n = 0, best = 0, held = 0;
  const frozen: string[] = [];
  if (sorted.length) {
    for (let d = sorted[0]; d <= today; d = addDays(d, 1)) {
      if (set.has(d)) {
        n++;
        if (n % FREEZE_EVERY === 0) held = Math.min(FREEZE_MAX, held + 1);
        best = Math.max(best, n);
      } else if (d === today) {
        break;
      } else if (n > 0 && held > 0) {
        held--;
        frozen.push(d);
      } else {
        n = 0;
      }
    }
  }
  return { days: n, today: set.has(today), freezes: held, frozen, best, nextFreeze: held >= FREEZE_MAX ? 0 : FREEZE_EVERY - (n % FREEZE_EVERY) };
}
