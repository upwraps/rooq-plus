import { B } from '../base';
/**
 * The puzzle packs: lichess puzzles (CC0), built by scripts/puzzles/build.py into static shards under /puzzles/v1/.
 * mix/<band>-<k>.txt: puzzles of one 100-point band, 500 a file; t/<theme>/<band>.txt: up to 400 of one theme in one band;
 * daily.txt, wp-<level>.txt: fixed lists. One puzzle a line: id, FEN, moves (UCI), rating, deviation, theme numbers, plays.
 */
export const PACK = B + 'puzzles/v1';

export interface Puzzle {
  id: string;
  /** the position before the first move in moves */
  fen: string;
  moves: string[];
  /** 1: moves[0] is the other side's move that sets the puzzle up (lichess); 0: you move first (puzzles from your games) */
  start: 0 | 1;
  rating: number;
  rd: number;
  themes: string[];
  plays: number;
  /** puzzles from your games: where it came from */
  from?: string;
}

export interface PackIndex {
  v: number;
  themes: string[];
  chunk: number;
  bands: Record<string, { chunks: number; n: number; all: number }>;
  theme: Record<string, Record<string, number>>;
  daily: number;
  woodpecker: Record<string, number>;
}

let indexP: Promise<PackIndex> | null = null;
export function loadIndex(): Promise<PackIndex> {
  indexP ??= fetch(PACK + '/index.json').then((r) => { if (!r.ok) throw new Error('index ' + r.status); return r.json() as Promise<PackIndex>; });
  indexP.catch(() => (indexP = null));
  return indexP;
}

const files = new Map<string, Promise<Puzzle[]>>();
export function parseLines(text: string, themes: string[]): Puzzle[] {
  const out: Puzzle[] = [];
  for (const l of text.split('\n')) {
    if (!l) continue;
    const [id, fen, moves, rating, rd, ts, plays] = l.split('\t');
    out.push({ id, fen, moves: moves.split(' '), start: 1, rating: +rating, rd: +rd, themes: ts ? ts.split(',').map((n) => themes[+n] ?? n) : [], plays: +plays });
  }
  return out;
}
/** Puzzles Rooq has of each theme (the shards on Pages, not the whole lichess database). */
export async function themeCounts(): Promise<Record<string, number>> {
  const ix = await loadIndex();
  const out: Record<string, number> = {};
  for (const [t, bands] of Object.entries(ix.theme)) out[t] = Object.values(bands).reduce((a, n) => a + n, 0);
  return out;
}

/** One shard file, fetched once a session (the browser cache keeps it across visits). */
export async function loadFile(path: string): Promise<Puzzle[]> {
  let p = files.get(path);
  if (!p) {
    p = loadIndex().then(async (ix) => {
      const r = await fetch(PACK + '/' + path);
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return parseLines(await r.text(), ix.themes);
    });
    files.set(path, p);
    p.catch(() => files.delete(path));
  }
  return p;
}

export const LO = 400, HI = 3000;
export const bandOf = (r: number) => Math.max(LO, Math.min(HI, Math.floor(r / 100) * 100));

/** A random whole number below n. */
const rnd = (n: number) => Math.floor(Math.random() * n);

export interface Pick { rating: number; theme?: string; seen?: (id: string) => boolean; minMoves?: number; exclude?: Set<string> }

/** Bands to try for a target: its own, then outwards. */
function bandsNear(ix: PackIndex, target: number, theme?: string): number[] {
  const all = theme ? Object.keys(ix.theme[theme] ?? {}).map(Number) : Object.keys(ix.bands).map(Number);
  return all.sort((a, b) => Math.abs(a + 50 - target) - Math.abs(b + 50 - target));
}

/** One puzzle near a rating, not seen before when that is possible. */
export async function pick(o: Pick): Promise<Puzzle> {
  const ix = await loadIndex();
  const target = o.rating;
  const bands = bandsNear(ix, target, o.theme);
  if (!bands.length) throw new Error('no puzzles');
  const ok = (p: Puzzle) => (!o.minMoves || p.moves.length >= o.minMoves) && !o.exclude?.has(p.id);
  let fallback: Puzzle | undefined;
  for (const b of bands.slice(0, 4)) {
    const path = o.theme ? 't/' + o.theme + '/' + b + '.txt' : 'mix/' + b + '-' + rnd(ix.bands[b].chunks) + '.txt';
    const ps = (await loadFile(path)).filter(ok);
    if (!ps.length) continue;
    // nearest unseen first, with a little randomness so two sessions differ
    const fresh = ps.filter((p) => !o.seen?.(p.id));
    const pool = (fresh.length ? fresh : ps).slice().sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target));
    const top = pool.slice(0, Math.max(1, Math.min(12, Math.ceil(pool.length / 8))));
    const p = top[rnd(top.length)];
    if (fresh.length) return p;
    fallback ??= p;
  }
  if (fallback) return fallback;
  throw new Error('no puzzles');
}

/** A run of puzzles with rising ratings, for Storm, Survival and Streak. */
export async function ladder(from: number, step: number, count: number, exclude = new Set<string>()): Promise<Puzzle[]> {
  const out: Puzzle[] = [];
  const jobs: Promise<Puzzle>[] = [];
  for (let i = 0; i < count; i++) jobs.push(pick({ rating: from + i * step, exclude }));
  for (const p of await Promise.all(jobs)) if (!out.some((q) => q.id === p.id)) { out.push(p); exclude.add(p.id); }
  return out;
}

/** A custom set: puzzles of one theme (or any) between two ratings, shuffled. */
export async function buildSet(theme: string, lo: number, hi: number, count: number): Promise<Puzzle[]> {
  const ix = await loadIndex();
  const bands: number[] = [];
  for (let b = bandOf(lo); b <= bandOf(hi - 1); b += 100) bands.push(b);
  const lists = await Promise.all(bands.map((b) => {
    if (theme) return ix.theme[theme]?.[b] ? loadFile('t/' + theme + '/' + b + '.txt') : Promise.resolve([]);
    const n = ix.bands[b]?.chunks ?? 0;
    return n ? loadFile('mix/' + b + '-' + rnd(n) + '.txt') : Promise.resolve([]);
  }));
  const all = lists.flat().filter((p) => p.rating >= lo && p.rating < hi);
  for (let i = all.length - 1; i > 0; i--) { const j = rnd(i + 1); [all[i], all[j]] = [all[j], all[i]]; }
  return all.slice(0, count);
}

/** Days since 1 Jan 2026 in UK time, the daily puzzle's number. */
export function dayNumber(d = new Date()): number {
  const s = d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  return Math.round((Date.parse(s + 'T00:00:00Z') - Date.UTC(2026, 0, 1)) / 86400000);
}
export const dayKey = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

export async function daily(day = dayNumber()): Promise<Puzzle> {
  const ps = await loadFile('daily.txt');
  return ps[((day % ps.length) + ps.length) % ps.length];
}

export const WOOD_LEVELS = [1000, 1400, 1800, 2200] as const;
export const woodpeckerSet = (level: number) => loadFile('wp-' + level + '.txt');
