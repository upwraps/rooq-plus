/**
 * A Sandbox game: one variant, against the bot or two players on one screen. Nothing here touches ratings, XP, your
 * game list or review: the only things kept are the game itself and wins and losses per variant, on this device.
 */
import { logEv } from '../log';
import { playSound } from '../sound';
import {
  State as Position, inCheck, keyOf, legal, notate, roleOf, setup, FALLS, DUCK, K, mFrom, mKind, mPromo, mTo, sqName, captured, CASTLE_K, CASTLE_Q,
  type Ev, type Rules, type Side, type State, type Why,
} from './engine';
import type { Level } from './ai';
import { MIX, VARIANTS, variantOf, type Variant } from './variants';
import { mine } from './mix.svelte';
import { backIndex, follow, fresh, replay, touched } from './record';
import { Net } from './net.svelte';
import type { SandboxView } from '@rooq/online/sandbox';

export type Opp = 'cpu' | 'two' | 'net';
export type Pick = 'white' | 'random' | 'black';
export const LEVELS: [Level, string][] = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']];
export interface Tally { w: number; l: number; d: number }
interface Saved { seed: number; moves: number[]; you: Side; opp: Opp; level: Level; rules: Rules; resigned?: boolean; at: number }
interface Doc { v: 1; games: Record<string, Saved>; tally: Record<string, Tally>; opp: Opp; level: Level; side: Pick }

const KEY = 'rooq.sandbox.v1';
const load = (): Doc => {
  const d: Doc = { v: 1, games: {}, tally: {}, opp: 'cpu', level: 'normal', side: 'white' };
  try { const x = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (x && x.v === 1) return { ...d, ...x }; } catch { /* blocked or broken: start clean */ }
  return d;
};
const newSeed = () => 1 + Math.floor(Math.random() * 2 ** 31);
const KIND = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const kindName = (t: number, r: Rules) => (t < 7 ? KIND[t] : r.pieces![t - 7].name.toLowerCase());
const colour = (c: Side) => (c ? 'Black' : 'White');

class Game {
  doc = $state.raw<Doc>(load());
  variant = $state.raw<Variant>(VARIANTS[0]);
  rules = $state.raw<Rules>(VARIANTS[0].rules);
  phase = $state<'setup' | 'playing' | 'over'>('setup');
  seed = $state(1);
  you = $state<Side>(0);
  opp = $state<Opp>('cpu');
  level = $state<Level>('normal');
  side = $state<Pick>('white');
  /** every position so far; the last one is live */
  states = $state.raw<State[]>([]);
  moves = $state.raw<number[]>([]);
  sans = $state.raw<string[]>([]);
  /** the moves open to the side to move, live position */
  open = $state.raw<number[]>([]);
  view = $state<number | null>(null);
  thinking = $state(false);
  error = $state('');
  flipped = $state(false);
  /** goes up with every move made, with what it set off, for the board's effects */
  fx = $state.raw<{ n: number; ev: Ev[] }>({ n: 0, ev: [] });
  /** the online game this is, if it is one */
  net = $state.raw<Net | null>(null);
  /** online fog: the server sends only what you see, so the list and the marks come from it too */
  private veiled = $state.raw<{ last: string[] } | null>(null);
  private netN = 0;
  /** your move is on its way to the server */
  private pending = false;
  private token = 0;
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private seq = 0;
  private waiting = new Map<number, { ok: (m: number) => void; bad: (e: Error) => void }>();

  get live(): State { return this.states[this.states.length - 1]; }
  get shown(): State { return this.states[this.view ?? this.states.length - 1]; }
  get shownAt(): number { return this.view ?? this.states.length - 1; }
  get yourTurn(): boolean { return this.phase === 'playing' && (this.opp === 'two' || this.live.turn === this.you); }
  /** the side at the bottom of the board */
  get bottom(): Side { return ((this.phase === 'setup' ? (this.side === 'black' ? 1 : 0) : this.opp === 'two' ? 0 : this.you) ^ (this.flipped ? 1 : 0)) as Side; }

  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.doc)); } catch { /* full or blocked */ } }
  private keep(resigned = false) {
    if (this.net) return;
    const g: Saved = { seed: this.seed, moves: this.moves, you: this.you, opp: this.opp, level: this.level, rules: this.rules, at: Date.now(), ...(resigned ? { resigned } : {}) };
    this.doc = { ...this.doc, games: { ...this.doc.games, [this.variant.id]: g } };
    this.save();
  }
  private drop() {
    if (this.net) return;
    const { [this.variant.id]: _, ...games } = this.doc.games;
    this.doc = { ...this.doc, games };
    this.save();
  }
  /** the games you can go back to, newest first */
  get going(): { id: string; at: number }[] { return Object.entries(this.doc.games).filter(([, g]) => g.moves.length).map(([id, g]) => ({ id, at: g.at })).sort((a, b) => b.at - a.at); }

  /** open a variant: the game left on it, or its setup */
  show(v: Variant) {
    this.unplug();
    this.token++;
    this.thinking = false;
    this.variant = v;
    this.rules = v.id === 'mix' ? mine.rules : v.rules;
    this.error = '';
    this.view = null;
    this.flipped = false;
    this.opp = v.solo && this.doc.opp === 'two' ? 'cpu' : this.doc.opp;
    this.level = this.doc.level;
    this.side = this.doc.side;
    const g = this.doc.games[v.id];
    if (g && this.restore(g)) { void this.bot(); return; }
    this.toSetup();
  }
  private restore(g: Saved): boolean {
    try {
      this.rules = g.rules;
      const { states, sans } = replay(g.rules, g.seed, g.moves);
      this.seed = g.seed; this.you = g.you; this.opp = g.opp; this.level = g.level;
      this.states = states; this.moves = g.moves; this.sans = sans;
      this.open = legal(this.live, g.rules);
      this.phase = this.live.over ? 'over' : 'playing';
      return this.phase === 'playing';
    } catch { this.rules = this.variant.id === 'mix' ? mine.rules : this.variant.rules; this.drop(); return false; }
  }
  toSetup() {
    if (this.variant.id === 'mix') this.rules = mine.rules;
    this.token++;
    this.thinking = false;
    this.phase = 'setup';
    this.view = null;
    this.reroll();
  }
  /** a new start (the shuffled ones show what you will get) */
  reroll() {
    this.seed = newSeed();
    this.states = [setup(this.rules, this.seed)];
    this.moves = []; this.sans = []; this.open = [];
  }
  setRules(r: Rules) { if (this.phase === 'setup') { this.rules = r; this.reroll(); } }
  /** why this start cannot be played, if it cannot (your own pieces can hit the king from move one) */
  get problem(): string {
    const s = this.states[0], r = this.rules;
    if (!s || this.phase !== 'setup') return '';
    if (s.over) return 'Nobody can move from this start.';
    if (!r.pieces) return '';
    for (const c of [1, 0] as Side[]) if (s.royal[c] && inCheck(s, r, c)) return colour(c) + '’s king is already under attack at the start. Change a piece.';
    return '';
  }
  remember() { this.doc = { ...this.doc, opp: this.opp, level: this.level, side: this.side }; this.save(); }

  start() {
    if (this.problem) return;
    if (this.rules.fog && this.opp === 'two') this.opp = 'cpu';
    this.remember();
    this.you = this.side === 'random' ? (Math.random() < 0.5 ? 0 : 1) : this.side === 'black' ? 1 : 0;
    if (this.phase === 'over') { this.seed = newSeed(); this.states = [setup(this.rules, this.seed)]; }
    this.states = [this.states[0]];
    this.moves = []; this.sans = [];
    this.open = legal(this.live, this.rules);
    this.view = null; this.error = ''; this.flipped = false;
    this.phase = this.live.over ? 'over' : 'playing';
    this.token++;
    logEv('sandbox', { v: this.variant.id, opp: this.opp, level: this.level, seed: this.seed });
    playSound('start');
    this.warm();
    void this.bot();
  }

  play(m: number): boolean {
    if (this.phase !== 'playing' || !this.open.includes(m)) return false;
    if (this.net) {
      if (this.pending || !this.yourTurn || !this.net.send({ t: 'move', m, at: this.moves.length })) return false;
      this.pending = true;
      // in fog only the server knows what your move uncovers
      if (this.veiled) { this.open = []; return true; }
    }
    this.put(m);
    return true;
  }
  private put(m: number, quiet = false) {
    const s = this.live, n = follow(this.states, this.rules, m);
    this.sans = [...this.sans, notate(s, this.rules, m, n, this.open)];
    this.moves = [...this.moves, m];
    this.states = [...this.states, n];
    this.open = legal(n, this.rules);
    this.view = null;
    this.fx = { n: this.fx.n + 1, ev: n.ev };
    if (quiet) return;
    if (n.over) this.finish(); else { this.sound(s, n, m); this.keep(); void this.bot(); }
  }
  private sound(s: State, n: State, m: number) {
    const k = mKind(m);
    if (this.rules.royal !== 'none' && !this.rules.fog && inCheck(n, this.rules)) playSound('check');
    else if (captured(s, m) >= 0 || n.ev.some((e) => e.t === 'meteor' || e.t === 'shrink' || e.t === 'convert')) playSound('capture');
    else if (mPromo(m) || n.ev.some((e) => e.t === 'crate')) playSound('promote');
    else playSound(k === CASTLE_K || k === CASTLE_Q ? 'castle' : 'move');
  }
  private finish() {
    // online, the server says when it is over
    if (this.net) return;
    this.phase = 'over';
    this.thinking = false;
    const w = this.live.over!.winner;
    playSound(w === -1 ? 'draw' : this.opp === 'two' || w === this.you ? 'win' : 'lose');
    if (this.opp === 'cpu') {
      const t = this.doc.tally[this.variant.id] ?? { w: 0, l: 0, d: 0 };
      this.doc = { ...this.doc, tally: { ...this.doc.tally, [this.variant.id]: { w: t.w + (w === this.you ? 1 : 0), l: t.l + (w !== -1 && w !== this.you ? 1 : 0), d: t.d + (w === -1 ? 1 : 0) } } };
    }
    this.drop();
  }
  resign() {
    if (this.phase !== 'playing') return;
    if (this.net) { this.net.send({ t: 'resign' }); return; }
    this.token++;
    const loser = this.opp === 'two' ? this.live.turn : this.you;
    const n = this.live.clone();
    n.over = { winner: (loser ^ 1) as Side, why: 'resign' };
    this.states = [...this.states.slice(0, -1), n];
    this.open = [];
    this.view = null;
    this.finish();
  }

  // ---- online ----
  /** the other player's name */
  get them(): string { return this.net?.v?.players[this.you ^ 1]?.name ?? 'Your friend'; }
  /** sit down at an online game */
  join(code: string) {
    this.unplug();
    this.token++;
    this.thinking = false; this.error = ''; this.view = null; this.flipped = false;
    this.opp = 'net';
    this.phase = 'setup';
    this.netN = 0; this.pending = false; this.veiled = null;
    this.states = []; this.moves = []; this.sans = []; this.open = [];
    this.net = new Net(code, (v) => this.hear(v), () => { this.pending = false; this.netN = 0; });
    this.net.start();
  }
  private unplug() { this.net?.stop(); this.net = null; this.veiled = null; this.pending = false; }
  private hear(v: SandboxView) {
    const fresh_ = v.n !== this.netN, was = this.phase;
    if (fresh_) {
      if (v.rules) { this.rules = v.rules; this.variant = variantOf(v.variant) ?? MIX; }
      this.netN = v.n;
      this.view = null;
      this.flipped = false;
    }
    this.you = v.you;
    if (v.fog) {
      const f = v.fog, old = fresh_ ? [] : this.states.slice(0, f.from);
      const come = f.states.map((s) => Position.from({ ...s, b: Uint16Array.from(s.b), hand: Uint8Array.from(s.hand) } as unknown as State));
      this.states = [...old, ...come];
      this.sans = f.sans;
      this.moves = Array(this.states.length - 1).fill(0);
      this.veiled = { last: f.last };
      this.open = f.open;
      this.pending = false;
      this.view = null;
      if (come.length) this.fx = { n: this.fx.n + 1, ev: [] };
      if (!fresh_ && come.length) playSound(f.sans.at(-1)?.includes('takes') || f.sans.at(-1)?.includes('x') ? 'capture' : 'move');
    } else {
      const ms = v.moves!, unveiled = !!this.veiled;
      this.veiled = null;
      const held = this.moves.length;
      const behind = this.pending && ms.length === held - 1 && ms.every((m, i) => m === this.moves[i]);
      if (!behind) {
        const on = !fresh_ && !unveiled && this.states.length > 0 && ms.length >= held && this.moves.every((m, i) => m === ms[i]);
        if (on) ms.slice(held).forEach((m, i, a) => { const s = this.live; this.put(m, true); if (i === a.length - 1 && v.status === 'playing') this.sound(s, this.live, m); });
        else {
          const x = replay(this.rules, v.seed!, ms);
          this.seed = v.seed!;
          this.states = x.states; this.sans = x.sans; this.moves = ms;
          this.open = legal(this.live, this.rules);
          this.view = null;
          this.fx = { n: this.fx.n + 1, ev: [] };
        }
        this.pending = false;
      }
    }
    if (v.over && !this.live.over) { const n = this.live.clone(); n.over = v.over; this.states = [...this.states.slice(0, -1), n]; this.open = []; }
    this.phase = v.status === 'waiting' ? 'setup' : v.status;
    if (was !== this.phase) {
      if (this.phase === 'playing') playSound('start');
      else if (this.phase === 'over' && was === 'playing') { const w = this.live.over?.winner; playSound(w === -1 ? 'draw' : w === this.you ? 'win' : 'lose'); }
    }
  }

  // ---- takeback ----
  private backTo(): number { return this.opp === 'two' ? this.states.length - 2 : backIndex(this.states, this.you); }
  get canTakeback(): boolean { return this.phase === 'playing' && this.backTo() >= 0; }
  takeback() {
    const i = this.backTo();
    if (this.phase !== 'playing' || i < 0) return;
    if (this.net) { this.net.offer('takeback'); return; }
    this.token++;
    this.thinking = false;
    this.states = this.states.slice(0, i + 1);
    this.moves = this.moves.slice(0, i);
    this.sans = this.sans.slice(0, i);
    this.open = legal(this.live, this.rules);
    this.view = null;
    this.keep();
  }

  // ---- the bot ----
  private warm(): Promise<void> {
    if (this.ready) return this.ready;
    const w = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
    this.worker = w;
    this.ready = new Promise((ok, bad) => {
      w.onmessage = (e) => {
        const d = e.data;
        if (d.hello) { ok(); return; }
        const p = this.waiting.get(d.id);
        this.waiting.delete(d.id);
        if (d.error) p?.bad(new Error(d.error)); else p?.ok(d.m);
      };
      w.onerror = () => { const e = new Error('bot worker failed'); bad(e); for (const p of this.waiting.values()) p.bad(e); this.waiting.clear(); this.ready = null; this.worker = null; };
    });
    return this.ready;
  }
  private async ask(s: State): Promise<number> {
    await this.warm();
    const past = new Map<string, number>();
    for (const x of this.states) { const k = keyOf(x); past.set(k, (past.get(k) ?? 0) + 1); }
    return new Promise((ok, bad) => {
      const id = ++this.seq;
      this.waiting.set(id, { ok, bad });
      this.worker!.postMessage({ id, state: s, rules: this.rules, level: this.level, past: [...past] });
    });
  }
  async bot() {
    if (this.phase !== 'playing' || this.opp !== 'cpu' || this.live.turn === this.you) return;
    const token = this.token;
    this.thinking = true;
    this.error = '';
    const t0 = performance.now();
    try {
      const m = await this.ask(this.live);
      const wait = (this.live.duckTurn ? 350 : 550) - (performance.now() - t0);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (token !== this.token) return;
      this.thinking = false;
      if (!this.play(m)) throw new Error('not a legal move');
    } catch (e) {
      if (token !== this.token) return;
      this.thinking = false;
      this.error = 'The bot could not find a move.';
      logEv('sandbox-bot', { v: this.variant.id, seed: this.seed, n: this.moves.length, msg: String((e as Error)?.message ?? e) });
    }
  }
  /** leaving the page: a move still being worked out is dropped, and asked for again when you come back */
  leave(owner: number) { if (owner !== this.owner) return; this.token++; this.thinking = false; this.unplug(); }
  /** the page on screen now: when one table replaces another, the old one goes after the new one has started */
  owner = 0;

  // ---- words ----
  get resultText(): string {
    const o = this.live.over;
    if (!o) return '';
    if (o.winner === -1) return 'Draw';
    return this.opp === 'two' ? colour(o.winner) + ' won' : o.winner === this.you ? 'You won' : 'You lost';
  }
  get reasonText(): string {
    const o = this.live.over;
    if (!o) return '';
    const w = o.winner === -1 ? '' : colour(o.winner), l = o.winner === -1 ? '' : colour((o.winner ^ 1) as Side);
    const say: Record<Why, string> = {
      checkmate: 'Checkmate', stalemate: (this.live.turn ? 'Black' : 'White') + ' has no moves', king: l + ' lost the king', hill: w + '’s king reached the middle',
      checks: w + ' gave the third check', race: o.winner === -1 ? 'Both kings got there' : w + '’s king got there first', extinct: l + ' ran out of a kind of piece',
      promotion: w + ' promoted first', wiped: l + ' has no pieces left', gave: w + ' lost every piece first', stuck: w + ' has no moves left, and that wins',
      fifty: '50 moves without a capture or a pawn move', repetition: 'The same position three times', bare: 'Only the kings are left', both: 'Both kings went at once', resign: l + ' resigned', agreed: 'You agreed a draw', left: l + ' left the game',
      bared: l + ' has only the king left', camp: w + '’s king reached the far side', nomoves: l + ' has no moves, and that loses',
    };
    return say[o.why];
  }
  /** what matters right now: the duck, the dice, the next meteor */
  get notes(): string[] {
    const s = this.shown, r = this.rules, out: string[] = [];
    if (!s || s.over || this.phase === 'setup') return out;
    const yours = this.opp === 'two' || s.turn === this.you;
    if (this.net && yours && !s.duckTurn && this.view === null) out.push('Your move');
    if (s.duckTurn) out.push(yours ? 'Put the duck on an empty square' : (this.net ? this.them : 'The CPU') + ' is placing the duck');
    const full = s.ply === 0 ? r.first ?? r.moves?.[0] ?? 1 : r.moves?.[s.turn] ?? 1;
    if (full > 1) out.push('Move ' + (full - s.left + 1) + ' of ' + full);
    if (s.dice) { const ks = Array.from({ length: 31 }, (_, x) => x).filter((x) => s.dice & (1 << x)).map((x) => kindName(x, r)); out.push('Rolled: ' + ks.join(' or ')); }
    if (r.give && this.view === null && yours && this.open.some((m) => captured(s, m) >= 0)) out.push('You have to take');
    if (s.meteor >= 0) out.push('Meteor on ' + sqName(s.meteor) + (s.meteorAt - s.ply > 1 ? ' after both sides move' : ' after this move'));
    if (r.shrink && s.ring < FALLS.length) { const n = Math.ceil((FALLS[s.ring] - s.ply) / 2); out.push(n <= 1 ? 'The edge falls now' : 'The edge falls in ' + n + ' moves'); }
    return out;
  }
  /** a move as the list shows it: in fog the other side's moves stay hidden, in disguise no piece is named */
  private said(i: number): string {
    const s = this.states[i], m = this.moves[i], san = this.sans[i];
    if (this.phase === 'over' || this.veiled) return san;
    if (this.rules.fog && s.turn !== this.you) return captured(s, m) >= 0 ? '? takes ' + sqName(captured(s, m)) : '?';
    if (this.rules.disguise && mKind(m) < CASTLE_K) return sqName(mFrom(m)) + (captured(s, m) >= 0 ? 'x' : '-') + sqName(mTo(m));
    return san;
  }
  /** the move list: one entry per turn, with everything done in it (two moves, or a move and the duck) */
  get turns(): { side: Side; text: string; from: number; to: number }[] {
    const out: { side: Side; text: string; from: number; to: number }[] = [];
    this.sans.forEach((_, i) => {
      const san = this.said(i), s = this.states[i], last = out[out.length - 1];
      if (last && !fresh(this.states, i)) { last.text += ' ' + san; last.to = i + 1; } else out.push({ side: s.turn, text: san, from: i + 1, to: i + 1 });
    });
    return out;
  }
  /** the squares of the last move shown */
  get lastMove(): string[] | null {
    const i = this.shownAt;
    if (i <= 0) return null;
    if (this.veiled) return i === this.states.length - 1 && this.veiled.last.length ? this.veiled.last : null;
    let m = this.moves[i - 1];
    if (mKind(m) === DUCK && i > 1) m = this.moves[i - 2];
    return touched(m);
  }
  tally(id: string): string {
    const t = this.doc.tally[id];
    if (!t) return '';
    return [t.w ? t.w + ' won' : '', t.l ? t.l + ' lost' : '', t.d ? t.d + ' drawn' : ''].filter(Boolean).join(', ');
  }
  kingIn(s: State): Side | -1 { return this.rules.royal !== 'none' && !this.rules.fog && !this.rules.convert && s.b.some((p) => roleOf(p) === K) && inCheck(s, this.rules) ? s.turn : -1; }
}

export const game = new Game();
/** for the browser tests: the live game and its open moves */
(globalThis as { __rqSandbox?: unknown }).__rqSandbox = game;
