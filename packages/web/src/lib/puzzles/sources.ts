/** Where the next puzzle comes from, for each way of solving one at a time. */
import { daily, dayKey, pick, type Puzzle } from './data';
import { progress, DIFF_OFFSET, type CustomSet, type MinePuzzle, type WoodSet } from './progress.svelte';
import { themeName } from './themes';

export interface Source {
  key: string;
  title: string;
  /** counts for the puzzle rating */
  rated: boolean;
  /** the next puzzle, or null when the set is done */
  next(): Promise<Puzzle | null>;
  /** first result on a puzzle (with hearts: the result when it ends, and the wrong moves made) */
  result(p: Puzzle, ok: boolean, ms: number, tries?: number): void;
  /** one more puzzle after this one? (a single daily puzzle has none) */
  single?: boolean;
  /** how far through a set: how many have a result, of how many (the screen shows "3 of 20" for the one on the board) */
  progress?(): { done: number; of: number } | null;
  /** the other side's name on the player bar (a card from your game names your opponent) */
  opponent?(p: Puzzle): string;
  /** a line of facts about this puzzle under the note (a deck card's history) */
  facts?(p: Puzzle): string;
  /** time spent on the set so far, ms (Woodpecker's cycle clock) */
  spent?(): number;
  /** a line about where this puzzle came from (puzzles from your games) */
  note?(p: Puzzle): string;
  /** wrong moves allowed before the puzzle counts as missed and the solution plays (the daily puzzle) */
  hearts?: number;
  /** hard mode: no hints */
  noHints?: boolean;
  /** a clock on screen while you solve */
  timed?: boolean;
  /** the result comes when the puzzle ends (with hearts), not on the first wrong move */
  late?: boolean;
  /** the theme being practised, so the puzzle is listed under it */
  theme?: string;
  /** a second fact for the progress row (a custom set's rating range) */
  sub?: string;
  /** a move on the last move that is not the answer: is it as good? (the Mistake Deck asks the engine) */
  judge?(p: Puzzle, fen: string, uci: string): Promise<boolean | undefined>;
  /** the done screen: its heading and line, the label of the way back, and what comes next */
  doneText?: { t: string; d: string };
  backLabel?: string;
  then?(): { label: string; go: () => void } | null;
  /** "Next card" in the deck */
  nextLabel?: string;
  /** where Analyse comes back to, when it is not a puzzle page */
  back?: { label: string; key: string; mode?: 'learn' | 'today' };
}

/** rated puzzles, optionally of one theme; the next one is fetched while you solve */
export function ratedSource(theme?: string): Source {
  let ahead: Promise<Puzzle> | null = null;
  const fetchOne = () => pick({ rating: progress.rating + DIFF_OFFSET[progress.doc.prefs.difficulty], theme, seen: progress.isSeen });
  return {
    key: theme ? 'theme/' + theme : 'rated',
    title: theme ? themeName(theme) : 'Rated puzzles',
    rated: true,
    timed: true,
    theme,
    async next() {
      let p = await (ahead ?? fetchOne()).catch(() => fetchOne());
      // the one fetched ahead was for the rating and difficulty of then; fetch again if they moved far
      const target = progress.rating + DIFF_OFFSET[progress.doc.prefs.difficulty];
      if (Math.abs(p.rating - target) > 200 || progress.isSeen(p.id)) p = await fetchOne();
      progress.markSeen(p.id);
      ahead = fetchOne();
      ahead.catch(() => (ahead = null));
      return p;
    },
    result(p, ok, ms) { progress.record(p, ok, theme ? 'theme' : 'rated', ms, true, theme); },
  };
}

export function dailySource(): Source {
  let given = false;
  const key = dayKey();
  const hard = progress.doc.prefs.dailyHard;
  return {
    key: 'daily',
    title: 'Daily puzzle',
    rated: false,
    single: true,
    timed: true,
    hearts: hard ? 1 : 3,
    noHints: hard,
    late: true,
    async next() { if (given) return null; given = true; return daily(); },
    result(p, ok, ms, tries = 1) {
      progress.record(p, ok, 'daily', ms, false);
      progress.setDaily(key, { ok, at: Date.now(), tries, hard });
    },
  };
}

/** one puzzle again, from your history or a run's results; counts for nothing */
export function againSource(p: Puzzle, title = 'Puzzle'): Source {
  let given = false;
  return {
    key: 'again',
    title,
    rated: false,
    single: true,
    async next() { if (given) return null; given = true; return p; },
    result() {},
  };
}

export function setSource(set: CustomSet): Source {
  return {
    key: 'set/' + set.id,
    title: set.name.split(' · ')[0],
    sub: set.lo + ' to ' + set.hi,
    rated: false,
    timed: true,
    theme: set.theme || undefined,
    async next() {
      const s = progress.doc.sets.find((x) => x.id === set.id) ?? set;
      return s.puzzles.find((p) => s.done[p.id] === undefined) ?? null;
    },
    result(p, ok, ms) { progress.record(p, ok, 'set', ms, false, set.theme || undefined); progress.setResult(set.id, p.id, ok); },
    progress() {
      const s = progress.doc.sets.find((x) => x.id === set.id) ?? set;
      return { done: Math.min(s.puzzles.length, Object.keys(s.done).length), of: s.puzzles.length };
    },
  };
}

/** Woodpecker: the same set again and again; a cycle starts on its first puzzle and ends on its last. */
export function woodSource(id: string): Source {
  const cur = () => progress.doc.wood.find((w) => w.id === id) as WoodSet;
  return {
    key: 'wood/' + id,
    get title() { const w = cur(); return w ? 'Cycle ' + Math.max(1, w.cycles.length) : 'Woodpecker'; },
    rated: false,
    timed: true,
    async next() {
      let w = cur();
      if (!w) return null;
      let c = w.cycles.at(-1);
      if (!c || c.end) {
        progress.updateWood(id, (x) => ({ ...x, cycles: [...x.cycles, { start: Date.now(), ms: 0, ok: 0, idx: 0, results: {} }] }));
        w = cur();
        c = w.cycles.at(-1)!;
      }
      return w.puzzles[c.idx] ?? null;
    },
    result(p, ok, ms) {
      progress.record(p, ok, 'woodpecker', ms, false);
      progress.updateWood(id, (w) => {
        const cs = w.cycles.slice();
        const c = { ...cs[cs.length - 1] };
        c.results = { ...c.results, [p.id]: ok };
        c.ok += ok ? 1 : 0;
        c.ms += ms;
        c.idx += 1;
        if (c.idx >= w.puzzles.length) c.end = Date.now();
        cs[cs.length - 1] = c;
        return { ...w, cycles: cs };
      });
    },
    progress() {
      const w = cur();
      const c = w?.cycles.at(-1);
      if (!w || !c) return null;
      return { done: Math.min(w.puzzles.length, c.idx), of: w.puzzles.length };
    },
    spent() { return cur()?.cycles.at(-1)?.ms ?? 0; },
  };
}

export function mineSource(): Source {
  const skip = new Set<string>();
  return {
    key: 'mine',
    title: 'From your games',
    rated: false,
    timed: true,
    async next() {
      const m = progress.doc.mine.find((x) => x.result === undefined && !skip.has(x.id)) ?? progress.doc.mine.find((x) => x.result === false && !skip.has(x.id));
      if (m) skip.add(m.id);
      return m ?? null;
    },
    result(p, ok, ms) { progress.record(p, ok, 'mine', ms, false); progress.mineResult(p.id, ok); },
    note(p) {
      const m = p as MinePuzzle;
      return (m.from ?? m.game ?? '') + (m.played ? '. You played ' + m.played + '.' : '');
    },
  };
}
