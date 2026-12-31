import { B } from '../base';
/**
 * Learn progress, kept on this device in one versioned document (rooq.learn.v1) that the account sync in M4 can lift
 * as it is: every record has its time, the device id says where it came from, and step ids stay stable across
 * content revisions. Nothing is sent anywhere.
 */
import type { Lesson, Pack, Step, Unit } from './types';
import { deck } from '../loop/deck.svelte';
import { loop } from '../loop/loop.svelte';
import { missedStep } from '../loop/cards';

export interface LessonRec { first: number; last: number; times: number; right: number; of: number; best: number }
export interface Card { lesson: string; level: number; due: number; at: number }
export interface DrillRec { best: number; runs: { at: number; score: number; of?: number }[] }
export interface EndRec { passed: boolean; at: number; moves?: number; tries: number }

interface Doc {
  v: 1;
  device: string;
  updated: number;
  lessons: Record<string, LessonRec>;
  /** spaced review of every exercise you have met: level 0 to 5 */
  cards: Record<string, Card>;
  drills: Record<string, DrillRec>;
  endgames: Record<string, EndRec>;
  /** the days (YYYY-MM-DD, local) with a lesson, practice or drill done: the streak */
  days?: string[];
}

const KEY = 'rooq.learn.v1';
/** first-try share that counts as mastered, and that passes a checkpoint */
export const PASS = 0.8;
const DAY = 86_400_000;
/** days until a card comes back, by level */
const GAPS = [1, 3, 7, 21, 60, 150];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fresh = (): Doc => ({ v: 1, device: uid(), updated: Date.now(), lessons: {}, cards: {}, drills: {}, endgames: {}, days: [] });
const dayOf = (t: number) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
/** steps that come back in practice: not idea screens or play-outs, and not the one-click facts of the first lesson (click e4, is d5 light) */
export function practiceable(s: Step): boolean {
  if (s.t === 'idea' || s.t === 'play') return false;
  if (s.t === 'squares' && !s.of) return false;
  if (s.t === 'find' && s.goal?.startsWith('san:')) return false;
  if (s.t === 'choose' && s.options.some((o) => /^(light|dark|same|differ):/.test(o.rule ?? ''))) return false;
  return true;
}
/** a puzzle, an opening move, a choice between moves or a full board: worth more in practice than a rule drill */
export function realPosition(s: Step): boolean {
  if (s.t === 'find') return !!s.src || !!s.line || s.fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length >= 10;
  if (s.t === 'choose') return s.options.some((o) => !!o.uci);
  return false;
}
export function practiceIds(p: Pack): Set<string> {
  return new Set([...p.units.flatMap((u) => u.lessons), ...p.endgames].flatMap((l) => l.steps.filter(practiceable).map((s) => s.id)));
}
/** stars for a lesson: 1 done, 2 at 60 % right first time, 3 mastered */
export const starsOf = (best: number) => (best >= PASS ? 3 : best >= 0.6 ? 2 : 1);

class LearnProgress {
  doc = $state<Doc>(fresh());
  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const d = JSON.parse(raw) as Doc; if (d && d.v === 1) this.doc = { ...fresh(), ...d }; }
    } catch { /* private mode: progress lasts the session */ }
  }
  private save() {
    this.doc.updated = Date.now();
    const today = dayOf(Date.now());
    const days = this.doc.days ?? [];
    if (days.at(-1) !== today) this.doc.days = [...days.slice(-399), today];
    try { localStorage.setItem(KEY, JSON.stringify(this.doc)); } catch { /* full or blocked */ }
  }

  /** a lesson finished: right first time out of of exercises; each exercise goes into review */
  finish(l: Lesson, results: Record<string, boolean>) {
    const ids = Object.keys(results);
    const right = ids.filter((k) => results[k]).length;
    const now = Date.now();
    const old = this.doc.lessons[l.id];
    const score = ids.length ? right / ids.length : 1;
    this.doc.lessons[l.id] = { first: old?.first ?? now, last: now, times: (old?.times ?? 0) + 1, right, of: ids.length, best: Math.max(old?.best ?? 0, score) };
    for (const id of ids) {
      const s = l.steps.find((x) => x.id === id);
      if (!s || practiceable(s)) this.card(id, l.id, results[id]);
      // a real position missed: it goes into the Mistake Deck (and comes back there, not in Practice)
      if (s && !results[id] && realPosition(s)) missedStep(l, s, l.id.startsWith('e-'));
    }
    this.save();
  }
  /** a review answer (or a lesson answer) moves the card up a level, or back to the start */
  card(id: string, lesson: string, ok: boolean) {
    const c = this.doc.cards[id];
    const level = ok ? Math.min(GAPS.length - 1, (c ? c.level : 0) + 1) : 0;
    this.doc.cards[id] = { lesson, level, due: Date.now() + GAPS[level] * DAY, at: Date.now() };
  }
  reviewed(results: Record<string, boolean>) {
    for (const [id, ok] of Object.entries(results)) { const c = this.doc.cards[id]; if (c) this.card(id, c.lesson, ok); }
    this.save();
  }
  due(now = Date.now()): string[] {
    return Object.entries(this.doc.cards).filter(([, c]) => c.due <= now).sort((a, b) => a[1].due - b[1].due).map(([id]) => id);
  }
  drill(id: string, score: number, of?: number) {
    const d = this.doc.drills[id] ?? { best: 0, runs: [] };
    d.runs = [...d.runs.slice(-49), { at: Date.now(), score, ...(of ? { of } : {}) }];
    d.best = Math.max(d.best, score);
    this.doc.drills[id] = d;
    this.save();
  }
  endgame(id: string, passed: boolean, moves?: number) {
    const e = this.doc.endgames[id];
    this.doc.endgames[id] = { passed: passed || !!e?.passed, at: Date.now(), tries: (e?.tries ?? 0) + 1, ...(passed && moves !== undefined ? { moves: Math.min(moves, e?.moves ?? Infinity) } : e?.moves !== undefined ? { moves: e.moves } : {}) };
    this.save();
  }
  reset() { this.doc = fresh(); this.save(); }
  /** days in a row with something done, up to today (a streak that ended yesterday still counts until tonight) */
  streak(now = Date.now()): number {
    const set = new Set(this.doc.days ?? []);
    let n = 0;
    let t = now;
    if (!set.has(dayOf(t))) t -= 86_400_000;
    while (set.has(dayOf(t))) { n++; t -= 86_400_000; }
    return n;
  }
  /** due practice cards, only those the pack still serves as practice */
  /** due cards, the latest lessons first and real positions (puzzles, openings, full boards) before rule drills */
  dueIn(p: Pack, now = Date.now()): string[] {
    const rank = new Map<string, number>();
    [...p.units.flatMap((u) => u.lessons), ...p.endgames].forEach((l, li) => l.steps.forEach((s) => { if (practiceable(s)) rank.set(s.id, li * 2 + (realPosition(s) ? 1 : 0)); }));
    const inDeck = deck.lessonRefs();
    const due = this.due(now).filter((id) => rank.has(id) && !inDeck.has(id));
    return due.map((id, i) => ({ id, i, r: rank.get(id)! })).sort((a, b) => b.r - a.r || a.i - b.i).map((x) => x.id);
  }

  // ---------- the path ----------
  done(id: string) { return !!this.doc.lessons[id]; }
  mastered(id: string) { const r = this.doc.lessons[id]; return !!r && r.best >= PASS; }
  /** a unit is complete when its checkpoint is passed (unit 0: every lesson done), or a later unit is complete */
  complete(units: Unit[], i: number): boolean {
    for (let k = i; k < units.length; k++) if (this.ownComplete(units[k])) return true;
    return false;
  }
  private ownComplete(u: Unit): boolean {
    const check = u.lessons.find((l) => l.check);
    return check ? this.mastered(check.id) : u.lessons.every((l) => this.done(l.id));
  }
  open(units: Unit[], i: number): boolean { return i === 0 || this.complete(units, i - 1) || this.complete(units, i); }
  /** lessons open one after another; a checkpoint opens once the rest of its unit is done (or by testing out) */
  lessonOpen(units: Unit[], i: number, j: number): boolean {
    if (!this.open(units, i)) return false;
    if (this.complete(units, i)) return true;
    const ls = units[i].lessons;
    if (ls[j].check) return ls.filter((l) => !l.check).every((l) => this.done(l.id));
    return j === 0 || this.done(ls[j - 1].id);
  }
  /** the next lesson to do: the first open one not yet done */
  next(units: Unit[]): { unit: Unit; lesson: Lesson; i: number; j: number } | null {
    for (let i = 0; i < units.length; i++) {
      for (let j = 0; j < units[i].lessons.length; j++) {
        const l = units[i].lessons[j];
        if (!this.done(l.id) && this.lessonOpen(units, i, j) && !(l.check && this.complete(units, i))) return { unit: units[i], lesson: l, i, j };
      }
    }
    return null;
  }
  counts(p: Pack) {
    const all = p.units.flatMap((u) => u.lessons);
    const ok = practiceIds(p);
    return { lessons: all.length, done: all.filter((l) => this.done(l.id)).length, mastered: all.filter((l) => this.mastered(l.id)).length, due: this.dueIn(p).length, cards: Object.keys(this.doc.cards).filter((id) => ok.has(id)).length, endgames: p.endgames.length, passed: p.endgames.filter((e) => this.done(e.id)).length, streak: this.streak() };
  }
}

export const learn = new LearnProgress();
// the days Learn counted before the loop's record existed still count toward the one streak
loop.extraDays = () => learn.doc.days ?? [];

let packP: Promise<Pack> | null = null;
export function loadPack(): Promise<Pack> {
  packP ??= fetch(B + 'learn/v1/pack.json').then((r) => { if (!r.ok) throw new Error('pack ' + r.status); return r.json() as Promise<Pack>; });
  packP.catch(() => (packP = null));
  return packP;
}
