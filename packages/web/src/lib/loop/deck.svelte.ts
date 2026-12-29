/**
 * The Mistake Deck: every Mistake, Blunder and Miss from your reviewed games, every puzzle you missed and every lesson
 * exercise you got wrong becomes a card: the position and "find the better move". Scheduled with FSRS (ts-fsrs, MIT) at
 * 0.9 retention, in days. One versioned document on this device (rooq.deck.v1) that the account sync in M4 can lift as
 * it is: cards keep their own ids and times, and the device id says where they came from.
 */
import { answer, newSched, Rating, type Sched } from './sched';

export type CardSource = 'game' | 'puzzle' | 'lesson';
export type Phase = 'opening' | 'middlegame' | 'endgame';


export interface DeckCard {
  id: string;
  src: CardSource;
  /** the position to solve; with start 1 the first move of moves is the other side's (lichess puzzles) */
  fen: string;
  moves: string[];
  start: 0 | 1;
  /** other moves that count on the last move: within 0.03 expected points of the best (found in the review, or checked when played) */
  ok: string[];
  /** moves already checked and found worse (the move played in the game) */
  bad: string[];
  /** expected points of the best move for the side to move, when the review knew it */
  ep?: number;
  /** skills the card is about (puzzle theme keys, the phase, time) */
  themes: string[];
  phase?: Phase;
  /** the move was made with little time left on the clock */
  time?: boolean;
  /** where it came from: "You vs Bot, move 14", "Rated puzzle", "Lesson: The fork" */
  from: string;
  /** what you played instead (SAN) */
  played?: string;
  /** Mistake, Blunder or Miss */
  label?: string;
  /** the lesson step or puzzle it came from */
  ref?: string;
  rating?: number;
  at: number;
  f: Sched;
  /** answers, newest last: time and grade (1 again, 2 hard, 3 good, 4 easy) */
  log: { at: number; g: number }[];
}

export type { Sched } from './sched';

interface Doc { v: 1; device: string; updated: number; cards: Record<string, DeckCard> }

const KEY = 'rooq.deck.v1';
/** at most this many cards in one go (the Daily Session takes up to 15) */
export const ROUND = 15;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fresh = (): Doc => ({ v: 1, device: uid(), updated: Date.now(), cards: {} });



class Deck {
  doc = $state<Doc>(fresh());
  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const d = JSON.parse(raw) as Doc; if (d && d.v === 1) this.doc = { ...fresh(), ...d }; }
    } catch { /* private mode: the deck lasts the session */ }
  }
  private save() {
    this.doc.updated = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(this.doc)); } catch { /* full or blocked */ }
  }
  get cards(): DeckCard[] { return Object.values(this.doc.cards); }
  has(id: string) { return !!this.doc.cards[id]; }
  /** new cards; one already in the deck keeps its schedule (a position missed again is graded, not reset) */
  add(list: Omit<DeckCard, 'f' | 'log' | 'at'>[], now = Date.now()): number {
    let n = 0;
    for (const c of list) {
      const old = this.doc.cards[c.id];
      if (old) {
        // missed again in a real game or a puzzle: it comes back soon
        if (c.src !== 'lesson' && old.f.due > now) { old.f = answer(old.f, Rating.Again, now); old.log = [...old.log.slice(-19), { at: now, g: 1 }]; }
        continue;
      }
      this.doc.cards[c.id] = { ...c, at: now, f: newSched(now), log: [] };
      n++;
    }
    if (list.length) this.save();
    return n;
  }
  /** cards due now, the longest overdue first */
  due(now = Date.now()): DeckCard[] {
    return this.cards.filter((c) => c.f.due <= now).sort((a, b) => a.f.due - b.f.due);
  }
  dueCount(now = Date.now()) { return this.cards.filter((c) => c.f.due <= now).length; }
  /** an answer: right first time (no wrong move, no hint) is Good, anything else Again */
  grade(id: string, ok: boolean, now = Date.now()) {
    const c = this.doc.cards[id];
    if (!c) return;
    const g = ok ? Rating.Good : Rating.Again;
    c.f = answer(c.f, g, now);
    c.log = [...c.log.slice(-19), { at: now, g }];
    this.save();
  }
  /** a move checked while you solved: as good as the best (it counts from now on), or not */
  learnMove(id: string, uci: string, good: boolean) {
    const c = this.doc.cards[id];
    if (!c) return;
    const list = good ? c.ok : c.bad;
    if (!list.includes(uci)) list.push(uci);
    this.save();
  }
  remove(id: string) { delete this.doc.cards[id]; this.save(); }
  reset() { this.doc = fresh(); this.save(); }
  /** the lesson steps that have a card: they come back here, not in Practice */
  lessonRefs(): Set<string> { return new Set(this.cards.filter((c) => c.src === 'lesson' && c.ref).map((c) => c.ref!)); }
  counts(now = Date.now()) {
    const cs = this.cards;
    return { all: cs.length, due: cs.filter((c) => c.f.due <= now).length, game: cs.filter((c) => c.src === 'game').length, puzzle: cs.filter((c) => c.src === 'puzzle').length, lesson: cs.filter((c) => c.src === 'lesson').length, next: cs.filter((c) => c.f.due > now).sort((a, b) => a.f.due - b.f.due)[0]?.f.due };
  }
}

export const deck = new Deck();
