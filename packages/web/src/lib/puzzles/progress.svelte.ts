/**
 * Puzzle progress, kept on this device. One versioned document (rooq.puzzles.v1) so the account sync in M4 can lift it
 * as it is: every attempt and run has its own id and time, totals can be rebuilt from the log, and the device id says
 * where a record came from. The ids of puzzles seen live in their own key (rooq.puzzles.seen.v1).
 */
import { rate, START, type Gl } from './rating';
import type { Puzzle } from './data';
import { loop } from '../loop/loop.svelte';
import { missedPuzzle } from '../loop/cards';

/** runs against the clock, Woodpecker cycles (they repeat by themselves), your games and the deck: a miss there does not become a card */
const NO_CARD = new Set(['storm3', 'storm5', 'survival', 'streak', 'blind', 'mine', 'deck', 'woodpecker']);

export type { Gl } from './rating';
export type Difficulty = 'easier' | 'normal' | 'harder';
export const DIFF_OFFSET: Record<Difficulty, number> = { easier: -300, normal: 0, harder: 300 };
export type RunMode = 'storm3' | 'storm5' | 'survival' | 'streak';

export interface Attempt { id: string; pid: string; at: number; ok: boolean; mode: string; ms: number; rated: boolean; r0?: number; r1?: number; pr: number; themes: string[]; /** the theme being practised (theme puzzles, custom sets) */ th?: string; /** the puzzle itself, so history can show it again */ f?: string; m?: string; s?: 0 | 1 }
export interface Run { id: string; mode: RunMode | 'blind'; at: number; score: number; tries: number; ok: number; ms: number; best?: number; level?: number }
export interface ThemeStat { n: number; ok: number; g: Gl }
export interface CustomSet { id: string; name: string; theme: string; lo: number; hi: number; puzzles: Puzzle[]; done: Record<string, boolean>; at: number }
export interface Cycle { start: number; end?: number; ms: number; ok: number; idx: number; results: Record<string, boolean> }
export interface WoodSet { id: string; level: number; size: number; puzzles: Puzzle[]; cycles: Cycle[]; at: number }
export interface MinePuzzle extends Puzzle { game: string; at: number; result?: boolean; /** what you played instead, in SAN */ played?: string }
export interface DailyResult { ok: boolean; at: number; tries: number; hard?: boolean }

interface Doc {
  v: 1;
  device: string;
  updated: number;
  rating: Gl;
  themes: Record<string, ThemeStat>;
  log: Attempt[];
  runs: Run[];
  best: Partial<Record<RunMode, number>> & { blind?: Record<number, number> };
  daily: Record<string, DailyResult>;
  sets: CustomSet[];
  wood: WoodSet[];
  mine: MinePuzzle[];
  prefs: { difficulty: Difficulty; blind: number; stormLen: 3 | 5; dailyHard: boolean };
}

const KEY = 'rooq.puzzles.v1';
/** tries a theme needs before it can be called weak */
export const WEAK_MIN = 3;
/** lichess tags that say how long, which phase, how big or where from, not what the idea is */
export const NOT_THEMES = new Set(['short', 'long', 'veryLong', 'oneMove', 'middlegame', 'endgame', 'opening', 'crushing', 'advantage', 'equality', 'mate', 'master', 'masterVsMaster', 'superGM']);
const SEEN = 'rooq.puzzles.seen.v1';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function fresh(): Doc {
  return { v: 1, device: uid(), updated: Date.now(), rating: { ...START }, themes: {}, log: [], runs: [], best: {}, daily: {}, sets: [], wood: [], mine: [], prefs: { difficulty: 'normal', blind: 1, stormLen: 3, dailyHard: false } };
}

class PuzzleProgress {
  doc = $state<Doc>(fresh());
  private seen = new Set<string>();
  private timer = 0;
  private dirty = false;

  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && d.v === 1) this.doc = { ...fresh(), ...d, prefs: { ...fresh().prefs, ...(d.prefs ?? {}) } };
      }
      const s = localStorage.getItem(SEEN);
      if (s) this.seen = new Set(s.split(','));
    } catch { /* fresh */ }
    // nothing is lost when the page goes away inside the save delay
    addEventListener('pagehide', () => this.flush());
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(); });
  }

  get rating() { return this.doc.rating.r; }
  /** the rating is provisional until the deviation comes down (as on lichess) */
  get provisional() { return this.doc.rating.rd > 110; }
  get solvedCount() { return this.doc.log.filter((a) => a.ok).length; }

  save() {
    this.doc.updated = Date.now();
    this.dirty = true;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), 120);
  }
  flush() {
    clearTimeout(this.timer);
    if (!this.dirty) return;
    this.dirty = false;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.doc));
      localStorage.setItem(SEEN, [...this.seen].slice(-20000).join(','));
    } catch { /* full */ }
  }

  isSeen = (id: string) => this.seen.has(id);
  markSeen(id: string) { if (!this.seen.has(id)) { this.seen.add(id); this.dirty = true; } }

  /** Record a puzzle's first result. rated: counts for the puzzle rating and theme ratings. */
  record(p: Puzzle, ok: boolean, mode: string, ms: number, rated: boolean, th?: string): Attempt {
    this.markSeen(p.id);
    const a: Attempt = { id: uid(), pid: p.id, at: Date.now(), ok, mode, ms: Math.round(ms), rated, pr: p.rating, themes: p.themes, f: p.fen, m: p.moves.join(' '), s: p.start, ...(th ? { th } : {}) };
    if (rated) {
      const before = this.doc.rating;
      const after = rate(before, p, ok);
      a.r0 = before.r;
      a.r1 = after.r;
      this.doc.rating = after;
      for (const t of p.themes) {
        const s = this.doc.themes[t] ?? { n: 0, ok: 0, g: { ...START } };
        this.doc.themes[t] = { n: s.n + 1, ok: s.ok + (ok ? 1 : 0), g: rate(s.g, p, ok) };
      }
    } else {
      for (const t of p.themes) {
        const s = this.doc.themes[t] ?? { n: 0, ok: 0, g: { ...START } };
        this.doc.themes[t] = { ...s, n: s.n + 1, ok: s.ok + (ok ? 1 : 0) };
      }
    }
    this.doc.log = [a, ...this.doc.log].slice(0, 4000);
    this.save();
    // a rated result is on disk before anything else can happen (a reload straight after a miss keeps it)
    if (rated) this.flush();
    loop.act('puzzle');
    if (ok) loop.act('solved');
    else if (!NO_CARD.has(mode)) missedPuzzle(p, mode, th);
    return a;
  }

  /** Storm, Survival, Streak and Blind runs; returns true for a new best. */
  finishRun(r: Omit<Run, 'id' | 'at'>): boolean {
    const run: Run = { ...r, id: uid(), at: Date.now() };
    let best = false;
    if (r.mode === 'blind') {
      const b = { ...(this.doc.best.blind ?? {}) };
      const lvl = r.level ?? 1;
      if (r.score > (b[lvl] ?? 0)) { b[lvl] = r.score; best = true; }
      this.doc.best = { ...this.doc.best, blind: b };
    } else if (r.score > (this.doc.best[r.mode] ?? 0)) {
      this.doc.best = { ...this.doc.best, [r.mode]: r.score };
      best = true;
    }
    this.doc.runs = [run, ...this.doc.runs].slice(0, 200);
    this.save();
    return best;
  }

  setPref<K extends keyof Doc['prefs']>(k: K, v: Doc['prefs'][K]) { this.doc.prefs = { ...this.doc.prefs, [k]: v }; this.save(); }

  /** the rating before the last n rated puzzles, then after each one, oldest first (n + 1 points) */
  history(n = 40): number[] {
    const last = this.doc.log.filter((a) => a.rated && a.r1 !== undefined).slice(0, n).reverse();
    if (!last.length) return [];
    return [last[0].r0 ?? START.r, ...last.map((a) => a.r1!)];
  }
  /** themes tried at least WEAK_MIN times, lowest share right first (ties: more tries first); tags like "endgame" or "short" are not themes */
  weakest(n = 3): string[] {
    return Object.entries(this.doc.themes)
      .filter(([k, s]) => s.n >= WEAK_MIN && !NOT_THEMES.has(k) && s.ok < s.n)
      .sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n || b[1].n - a[1].n)
      .slice(0, n).map(([t]) => t);
  }
  /** a puzzle from the log, to solve again */
  fromLog(a: Attempt): Puzzle | undefined {
    if (!a.f || !a.m) return undefined;
    return { id: a.pid, fen: a.f, moves: a.m.split(' '), start: a.s ?? 1, rating: a.pr, rd: 0, themes: a.themes, plays: 0 };
  }
  /** in a row, newest first */
  get dailyStreak(): number {
    const key = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    const d = new Date();
    // today counts once it is solved; until then the streak runs to yesterday
    if (!this.doc.daily[key(d)]?.ok) d.setUTCDate(d.getUTCDate() - 1);
    let n = 0;
    while (this.doc.daily[key(d)]?.ok) { n++; d.setUTCDate(d.getUTCDate() - 1); }
    return n;
  }
  setDaily(key: string, r: DailyResult) { if (this.doc.daily[key]) return; this.doc.daily = { ...this.doc.daily, [key]: r }; this.save(); }

  addSet(s: Omit<CustomSet, 'id' | 'at' | 'done'>): CustomSet {
    const set: CustomSet = { ...s, id: uid(), at: Date.now(), done: {} };
    this.doc.sets = [set, ...this.doc.sets].slice(0, 40);
    this.save();
    return set;
  }
  setResult(id: string, pid: string, ok: boolean) {
    this.doc.sets = this.doc.sets.map((s) => (s.id === id && s.done[pid] === undefined ? { ...s, done: { ...s.done, [pid]: ok } } : s));
    this.save();
  }
  resetSet(id: string) { this.doc.sets = this.doc.sets.map((s) => (s.id === id ? { ...s, done: {} } : s)); this.save(); }
  removeSet(id: string) { this.doc.sets = this.doc.sets.filter((s) => s.id !== id); this.save(); }

  addWood(level: number, puzzles: Puzzle[]): WoodSet {
    const w: WoodSet = { id: uid(), level, size: puzzles.length, puzzles, cycles: [], at: Date.now() };
    this.doc.wood = [w, ...this.doc.wood].slice(0, 10);
    this.save();
    return w;
  }
  updateWood(id: string, f: (w: WoodSet) => WoodSet) { this.doc.wood = this.doc.wood.map((w) => (w.id === id ? f(w) : w)); this.save(); }
  removeWood(id: string) { this.doc.wood = this.doc.wood.filter((w) => w.id !== id); this.save(); }

  /** Puzzles found in a reviewed game; one per position. */
  addMine(ps: MinePuzzle[]) {
    if (!ps.length) return;
    const have = new Set(this.doc.mine.map((m) => m.id));
    const add = ps.filter((p) => !have.has(p.id));
    if (!add.length) return;
    this.doc.mine = [...add, ...this.doc.mine].slice(0, 300);
    this.save();
  }
  mineResult(id: string, ok: boolean) { this.doc.mine = this.doc.mine.map((m) => (m.id === id ? { ...m, result: ok } : m)); this.save(); }
}

export const progress = new PuzzleProgress();
