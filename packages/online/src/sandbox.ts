/**
 * Sandbox games online: any variant, or a mix with made-up pieces, between two people with the link. Plain functions
 * (sandbox-room.ts wires them to a Durable Object). The rules are the web app's own engine, so server and page agree;
 * the server picks the seed, checks every move, and in fog tells each side only what it can see. No clocks, no ratings.
 */
import { inCheck, legal, notate, setup, sideOf, type Fairy, type Over, type Rules, type Side, type State, type Step } from '../../web/src/lib/sandbox/engine';
import { backIndex, fogged, foggedText, follow, playable, replay, touched } from '../../web/src/lib/sandbox/record';
import { MIX_STARTS, SWITCHES, mixRules, VARIANTS } from '../../web/src/lib/sandbox/variants';
import { cleanName } from './protocol';

export type Offer = 'draw' | 'takeback' | 'rematch';
export interface Person { key: string; name: string; away: number | null }
export interface SandboxGame {
  code: string;
  variant: string;
  rules: Rules;
  seed: number;
  moves: number[];
  n: number;
  status: 'waiting' | 'playing' | 'over';
  seats: [Person | null, Person | null];
  offers: Record<Offer, Side | null>;
  /** an end the board does not show: resigned, agreed, left */
  over: Over | null;
  /** points by seat; the seats swap on a rematch */
  score: [number, number];
  at: number;
}
/** how long someone has to be gone before the other may take the win */
export const CLAIM_MS = 60_000;
const KEEP_MS = 3 * 86_400_000, WAIT_MS = 86_400_000;
/** no Sandbox game needs more (a 50-move rule ends quiet ones) */
export const MAX_MOVES = 1200;

// ---- rules sent by a page ----
const int = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null);
function cleanPiece(x: unknown, l: string, i: number): Fairy | null {
  const p = x as Partial<Fairy> | null;
  if (!p || typeof p !== 'object' || !Array.isArray(p.steps) || !p.steps.length || p.steps.length > 80) return null;
  const steps: Step[] = [];
  for (const s of p.steps as unknown as Record<string, unknown>[]) {
    const a = int(s?.x, -7, 7), b = int(s?.y, -7, 7), n = int(s?.n, 1, 7), on = int(s?.on, 1, 3);
    if (a === null || b === null || n === null || on === null || (!a && !b)) return null;
    steps.push({ x: a, y: b, n, on: on as Step['on'], ...(s.hop === 'over' || s.hop === 'cannon' ? { hop: s.hop } : {}) });
  }
  const look = typeof p.look === 'string' && /^[pnbrqk](0|90|180|270)(\+[pnbrqk])?$/.test(p.look) ? p.look : 'n180';
  return { id: 'p' + i, name: cleanName(p.name, 'Piece'), l, look, steps, ...(p.pawn ? { pawn: true } : {}), ...(typeof p.line === 'string' ? { line: p.line.slice(0, 90) } : {}) };
}
/** the rules of a new game: a variant's own, or a mix rebuilt from its parts, never taken as sent */
export function rulesFrom(variant: string, raw: unknown): Rules | null {
  if (variant !== 'mix') return VARIANTS.find((v) => v.id === variant)?.rules ?? null;
  const x = (raw ?? {}) as Record<string, unknown>;
  if (!MIX_STARTS.some(([s]) => s === x.start)) return null;
  let keys = SWITCHES.filter((s) => Object.keys(s.set).every((k) => x[k])).map((s) => s.key);
  // one of a kind only, as in the page
  const seen = new Set<string>();
  keys = keys.filter((k) => { const one = SWITCHES.find((s) => s.key === k)!.one; if (!one) return true; if (seen.has(one)) return false; seen.add(one); return true; });
  const list = Array.isArray(x.pieces) ? x.pieces : [];
  if (list.length > 6) return null;
  const r = mixRules(x.start as Rules['start'], keys, list.length > 0);
  if (!list.length) return r;
  const taken = new Set<string>(), letters = 'acdefghijlmostuvwxyz';
  const ps = list.map((p, i) => {
    const want = (p as { l?: unknown })?.l;
    const l = typeof want === 'string' && want.length === 1 && letters.includes(want) && !taken.has(want) ? want : [...letters].find((c) => !taken.has(c))!;
    taken.add(l);
    return cleanPiece(p, l, i);
  });
  if (ps.some((p) => !p)) return null;
  r.pieces = ps as Fairy[];
  const row = (v: unknown): number[] | null => { if (!Array.isArray(v) || v.length !== 6) return null; const o = v.map((y) => int(y, -1, list.length - 1)); return o.some((y) => y === null) ? null : (o as number[]); };
  const sw = x.swap as unknown[] | undefined, a = row(sw?.[0]), b = row(sw?.[1]);
  if (!a || !b) return null;
  r.swap = [a, b];
  if (Array.isArray(x.kingAs)) { const k = x.kingAs.map((y) => int(y, -1, list.length - 1)); if (k.length !== 2 || k.some((y) => y === null)) return null; r.kingAs = k as [number, number]; }
  return r;
}
const ok = (s: State, r: Rules) => playable(s, r, (c) => inCheck(s, r, c));

const seedOf = (rand: () => number) => 1 + Math.floor(rand() * 2 ** 31);
const none = (): SandboxGame['offers'] => ({ draw: null, takeback: null, rematch: null });
export function createSandbox(o: { code: string; variant: string; rules: unknown; color: unknown; key: string; name: unknown; now: number; rand?: () => number }): SandboxGame | null {
  const rand = o.rand ?? Math.random, rules = rulesFrom(o.variant, o.rules);
  if (!rules) return null;
  const seed = seedOf(rand);
  try { if (!ok(setup(rules, seed), rules)) return null; } catch { return null; }
  const c: Side = o.color === 'white' ? 0 : o.color === 'black' ? 1 : rand() < 0.5 ? 0 : 1;
  const me: Person = { key: o.key, name: cleanName(o.name), away: null };
  return { code: o.code, variant: o.variant, rules, seed, moves: [], n: 1, status: 'waiting', seats: c ? [null, me] : [me, null], offers: none(), over: null, score: [0, 0], at: o.now };
}

/** the positions of a game, kept in memory while the room is awake */
export class Table {
  states: State[] = [];
  sans: string[] = [];
  constructor(public g: SandboxGame) { this.load(); }
  load() { const x = replay(this.g.rules, this.g.seed, this.g.moves); this.states = x.states; this.sans = x.sans; }
  get live(): State { return this.states[this.states.length - 1]; }

  seat(key: string | null): Side | null { const s = this.g.seats; return key && s[0]?.key === key ? 0 : key && s[1]?.key === key ? 1 : null; }
  /** sit down, or come back; null when both seats are someone else's */
  join(key: string, name: unknown, now: number): Side | null {
    const had = this.seat(key), g = this.g;
    if (had !== null) { g.seats[had]!.away = null; return had; }
    const free = g.seats[0] ? (g.seats[1] ? null : 1) : 0;
    if (free === null) return null;
    g.seats[free] = { key, name: cleanName(name), away: null };
    if (g.seats[0] && g.seats[1] && g.status === 'waiting') { g.status = 'playing'; g.at = now; }
    return free;
  }
  away(c: Side, gone: boolean, now: number) { const p = this.g.seats[c]; if (p) p.away = gone ? p.away ?? now : null; }

  private end(over: Over | null, now: number) {
    const g = this.g, o = over ?? this.live.over;
    if (!o || g.status === 'over') return;
    g.over = over;
    g.status = 'over';
    g.offers = none();
    g.at = now;
    if (o.winner === -1) { g.score[0] += 0.5; g.score[1] += 0.5; } else g.score[o.winner]++;
  }
  move(c: Side, m: unknown, at: unknown, now: number): string | null {
    const g = this.g;
    if (g.status !== 'playing') return 'The game is not on.';
    if (at !== g.moves.length || this.live.turn !== c) return 'Not your move.';
    const all = legal(this.live, g.rules);
    if (typeof m !== 'number' || !all.includes(m)) return 'That move is not legal.';
    const n = follow(this.states, g.rules, m), san = notate(this.live, g.rules, m, n, all);
    this.states.push(n); this.sans.push(san); g.moves.push(m);
    g.at = now;
    g.offers.draw = g.offers.draw === c ? c : null;
    g.offers.takeback = null;
    if (n.over) this.end(null, now); else if (g.moves.length >= MAX_MOVES) this.end({ winner: -1, why: 'fifty' }, now);
    return null;
  }
  resign(c: Side, now: number): string | null { if (this.g.status !== 'playing') return 'The game is not on.'; this.end({ winner: (c ^ 1) as Side, why: 'resign' }, now); return null; }
  claim(c: Side, now: number): string | null {
    const p = this.g.seats[c ^ 1];
    if (this.g.status !== 'playing' || !p || p.away === null || now - p.away < CLAIM_MS) return 'They may still come back.';
    this.end({ winner: c, why: 'left' }, now);
    return null;
  }
  offer(c: Side, k: Offer, a: unknown, now: number, rand: () => number = Math.random): string | null {
    const g = this.g, them = (c ^ 1) as Side;
    if (g.status !== (k === 'rematch' ? 'over' : 'playing')) return 'Not now.';
    if (a === 'decline') { g.offers[k] = null; return null; }
    if (g.offers[k] !== them) { if (a === 'accept') return 'Nothing to accept.'; if (k === 'takeback' && backIndex(this.states, c) < 0) return 'Nothing to take back.'; g.offers[k] = c; return null; }
    if (k === 'draw') { this.end({ winner: -1, why: 'agreed' }, now); return null; }
    if (k === 'takeback') {
      // the side that asked gets its last turn back, with everything after it
      const i = backIndex(this.states, them);
      g.offers.takeback = null;
      if (i < 0) return 'Nothing to take back.';
      g.moves.length = i; this.states.length = i + 1; this.sans.length = i;
      g.at = now;
      return null;
    }
    g.seats = [g.seats[1], g.seats[0]];
    g.score = [g.score[1], g.score[0]];
    g.n++;
    g.moves = []; g.over = null; g.offers = none(); g.status = 'playing'; g.at = now;
    for (let i = 0; i < 20; i++) { g.seed = seedOf(rand); if (ok(setup(g.rules, g.seed), g.rules)) break; }
    this.load();
    return null;
  }

  /** the game as one seat sees it. have: what that page already holds (the game number, and in fog how many positions) */
  view(c: Side, have: { n: number; k: number }, now: number): SandboxView {
    const g = this.g, again = have.n !== g.n, them = g.seats[c ^ 1];
    const v: SandboxView = {
      t: 'sandbox', code: g.code, variant: g.variant, n: g.n, status: g.status, you: c,
      players: [0, 1].map((i) => { const p = g.seats[i]; return p ? { name: p.name, online: p.away === null } : null; }) as SandboxView['players'],
      offers: g.offers, over: g.over, score: g.score,
      claimIn: g.status === 'playing' && them && them.away !== null ? Math.max(0, CLAIM_MS - (now - them.away)) : null,
      ...(again ? { rules: g.rules } : {}),
    };
    if (!g.rules.fog || g.status === 'over') return { ...v, seed: g.seed, moves: g.moves };
    const from = again ? 0 : Math.min(have.k, this.states.length);
    v.fog = {
      from,
      states: this.states.slice(from).map((s) => pack(fogged(s, g.rules, c))),
      sans: this.sans.map((x, i) => foggedText(this.states[i], g.moves[i], x, c)),
      // my own moves, and where theirs showed up on squares I could see
      last: this.lasts(c),
      open: this.live.turn === c && g.status === 'playing' ? legal(this.live, g.rules) : [],
    };
    return v;
  }
  private lasts(c: Side): string[] {
    const i = this.g.moves.length;
    if (!i) return [];
    const sq = touched(this.g.moves[i - 1]);
    if (this.states[i - 1].turn === c) return sq;
    const b = fogged(this.live, this.g.rules, c).b;
    return sq.filter((k) => { const p = b[k.charCodeAt(0) - 97 + (k.charCodeAt(1) - 49) * 8]; return p > 0 && sideOf(p) !== c; });
  }
  /** when the room should next look at itself */
  due(): number { return this.g.at + (this.g.status === 'waiting' ? WAIT_MS : KEEP_MS); }
}
/** a position as JSON: typed arrays as plain ones */
export const pack = (s: State): PackedState => ({ ...s, b: [...s.b], hand: [...s.hand] }) as unknown as PackedState;
export type PackedState = Omit<State, 'b' | 'hand' | 'clone'> & { b: number[]; hand: number[] };

export interface SandboxView {
  t: 'sandbox';
  code: string;
  variant: string;
  n: number;
  status: SandboxGame['status'];
  you: Side;
  players: [{ name: string; online: boolean } | null, { name: string; online: boolean } | null];
  offers: Record<Offer, Side | null>;
  over: Over | null;
  score: [number, number];
  claimIn: number | null;
  rules?: Rules;
  seed?: number;
  moves?: number[];
  fog?: { from: number; states: PackedState[]; sans: string[]; last: string[]; open: number[] };
}
