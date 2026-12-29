/**
 * Sandbox rules engine: chess with switches. Every variant is a set of switches (Rules), so they can also be mixed.
 * Own code, separate from @rooq/rules on purpose: rated chess, review and puzzles never touch it.
 *
 * Squares are 0..63 (a1 = 0). A piece is one number: role 1..6 in the low three bits, 8 = black, 16 = made by promotion,
 * 32 / 64 / 128 = it also moves like a knight / bishop / rook (absorbed, from a crate, or an amazon).
 * A move is one number: from | to << 6 | promotion << 12 | kind << 15. Everything random comes from the seed in the
 * state, so a game is its seed and its moves.
 */
export type Side = 0 | 1;
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
/** any other piece: which one is in bits 8 and up, an index into Rules.pieces */
export const X = 7;
export const BLACK = 8, PROMOTED = 16, XN = 32, XB = 64, XR = 128;
export const NORMAL = 0, DOUBLE = 1, EP = 2, CASTLE_K = 3, CASTLE_Q = 4, DROP = 5, DUCK = 6;

export type Start = 'normal' | '960' | 'armies' | 'pawns' | 'queens' | 'racing' | 'horde' | 'light' | 'monster' | 'fen' | 'different' | 'lottery';

/**
 * One way a piece goes: the step (x right, y forward for its own side), how many times it can repeat (1: a jump, 7: as
 * far as it likes), and what for (1 move, 2 take, 3 both). hop 'over': it slides to the first piece, jumps it and lands
 * right behind. hop 'cannon': it slides, and takes by jumping exactly one piece.
 */
export interface Step { x: number; y: number; n: number; on: 1 | 2 | 3; hop?: 'over' | 'cannon' }
/** look: the drawing it borrows (a letter and a turn: n180 is an upside-down knight), and +n for a small badge */
export interface Fairy { id: string; name: string; l: string; look: string; steps: Step[]; line?: string; pawn?: boolean }

export interface Rules {
  start: Start;
  /** check: mate and stalemate as in chess; capture: no check, take the king; none: kings are ordinary pieces */
  royal: 'check' | 'capture' | 'none';
  castle?: boolean;
  /** pieces in hand at the start, per side: pawn, knight, bishop, rook, queen */
  pocket?: number[];
  drops?: boolean;
  torpedo?: boolean;
  berolina?: boolean;
  cylinder?: boolean;
  ice?: boolean;
  portals?: boolean;
  amazon?: boolean;
  explode?: boolean;
  kamikaze?: boolean;
  rifle?: boolean;
  turncoat?: boolean;
  absorb?: boolean;
  convert?: boolean;
  duck?: boolean;
  fog?: boolean;
  dice?: boolean;
  disguise?: boolean;
  crates?: boolean;
  meteors?: boolean;
  shrink?: boolean;
  /** moves per turn for White and Black; first: White's very first turn */
  moves?: [number, number];
  first?: number;
  give?: boolean;
  hill?: boolean;
  checks?: number;
  race?: boolean;
  extinct?: boolean;
  promoWins?: boolean;
  // ---- other pieces ----
  pieces?: Fairy[];
  /** the start, with the letters of pieces (start: fen) */
  fen?: string;
  /** back ranks to deal from (start: different) */
  armies?: { name: string; row: string }[];
  /** per side, by role 1 to 5: the piece that takes its place, or -1 */
  swap?: [number[], number[]];
  /** White's and Black's king move like this piece, or -1 */
  kingAs?: [number, number];
  /** pawns never move two squares */
  single?: boolean;
  /** the rank White's pawns promote on, if not the last, and what they become (letters) */
  promoRank?: number;
  promoTo?: string;
  /** a side left with only its king loses; so does a side with no moves */
  bareLoses?: boolean;
  staleLoses?: boolean;
  /** a king on the far rank wins */
  camp?: boolean;
}

export type Why =
  | 'checkmate' | 'stalemate' | 'king' | 'hill' | 'checks' | 'race' | 'extinct' | 'promotion' | 'wiped' | 'gave' | 'stuck'
  | 'fifty' | 'repetition' | 'bare' | 'both' | 'resign' | 'bared' | 'camp' | 'nomoves' | 'agreed' | 'left';
export interface Over { winner: Side | -1; why: Why }
/** what just happened, for the board's effects */
export type Ev =
  | { t: 'boom'; sq: number[] }
  | { t: 'meteor'; sq: number[] }
  | { t: 'shrink' }
  | { t: 'convert'; sq: number[] }
  | { t: 'crate'; sq: number; got: number; pawn: boolean }
  | { t: 'portal'; sq: number }
  | { t: 'capture' }
  | { t: 'pass' };

export const roleOf = (p: number) => p & 7;
export const sideOf = (p: number): Side => ((p >> 3) & 1) as Side;
export const mFrom = (m: number) => m & 63;
export const mTo = (m: number) => (m >> 6) & 63;
export const mPromo = (m: number) => (m >> 12) & 7;
export const mKind = (m: number) => (m >> 15) & 7;
/** promotion to one of Rules.pieces: which */
export const mFx = (m: number) => m >> 18;
const mk = (f: number, t: number, p = 0, k = 0) => f | (t << 6) | ((p & 7) << 12) | (k << 15) | ((p >> 8) << 18);
/** the kind of piece: its role, or 7 and up for Rules.pieces */
export const typeOf = (p: number) => ((p & 7) === X ? X + (p >> 8) : p & 7);
export const codeOfType = (t: number) => (t < X ? t : X | ((t - X) << 8));
/** room in the hand per side, one place per kind */
export const HAND = 32;
export const sqName = (s: number) => 'abcdefgh'[s & 7] + ((s >> 3) + 1);
export const sqOf = (n: string) => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 8;

/** which of knight, bishop and rook a piece moves like */
const NAT = [0, 0, XN, XB, XR, XB | XR, 0, 0];
export const powers = (p: number) => NAT[p & 7] | (p & (XN | XB | XR));

// ---- geometry: flat board and cylinder (the a and h files touch) ----
interface Geo { kn: number[][]; kg: number[][]; rays: number[][][]; hit: number[][][] }
const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
function geo(cyl: boolean): Geo {
  const at = (f: number, r: number) => {
    if (r < 0 || r > 7) return -1;
    if (cyl) f = (f + 16) & 7;
    return f < 0 || f > 7 ? -1 : r * 8 + f;
  };
  const steps = (s: number, d: number[][]) => [...new Set(d.map(([x, y]) => at((s & 7) + x, (s >> 3) + y)).filter((x) => x >= 0 && x !== s))];
  const g: Geo = { kn: [], kg: [], rays: [], hit: [[], []] };
  for (let s = 0; s < 64; s++) {
    g.kn.push(steps(s, KN));
    g.kg.push(steps(s, [...ORTHO, ...DIAG]));
    g.rays.push([...ORTHO, ...DIAG].map(([x, y]) => {
      const out: number[] = [];
      for (let i = 1; i < 8; i++) { const t = at((s & 7) + x * i, (s >> 3) + y * i); if (t < 0 || t === s) break; out.push(t); }
      return out;
    }));
    g.hit[0].push(steps(s, [[-1, 1], [1, 1]]));
    g.hit[1].push(steps(s, [[-1, -1], [1, -1]]));
  }
  return g;
}
const FLAT = geo(false), CYL = geo(true);
function shift(q: number, x: number, y: number, cyl?: boolean): number {
  let f = (q & 7) + x;
  const r = (q >> 3) + y;
  if (cyl) f &= 7;
  return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f;
}
/** every square a piece of Rules.pieces reaches from f: quiet for empty ones, take for enemies. target: a square to treat as an enemy */
function walk(s: State, r: Rules, f: number, steps: Step[], c: number, target: number, quiet: ((t: number) => void) | null, take: (t: number) => void) {
  const b = s.b, enemy = (c ^ 8) | 1;
  for (const st of steps) {
    const y = c ? -st.y : st.y;
    let q = f, hop = false, end = -1;
    for (let i = 0; i < st.n; i++) {
      q = shift(q, st.x, y, r.cylinder);
      if (q < 0 || q === f || q === s.duck || (s.ring && ringOf(q) < s.ring)) break;
      const v = q === target ? enemy : b[q];
      if (st.hop && !hop) { if (v) hop = true; else if (st.hop === 'cannon' && st.on & 1) quiet?.(q); continue; }
      if (st.hop === 'cannon') { if (v) { if ((v & 8) !== c && st.on & 2) take(q); break; } continue; }
      if (v) { if ((v & 8) !== c && st.on & 2) { end = -1; take(q); } break; }
      if (st.on & 1) { if (r.ice && st.n > 1) end = q; else quiet?.(q); }
      if (st.hop) break;
    }
    if (end >= 0 && st.on & 1) quiet?.(end);
  }
}
/** the steps of a piece that has its own (Rules.pieces, or a king that moves like one) */
const stepsOf = (p: number, r: Rules): Step[] | null => ((p & 7) === X ? r.pieces![p >> 8].steps : (p & 7) === K && r.kingAs && r.kingAs[(p >> 3) & 1] >= 0 ? r.pieces![r.kingAs[(p >> 3) & 1]].steps : null);

/** what a piece is worth, from how much of an open board it reaches: a knight comes out near 310, a rook near 500 */
const WORTH = new WeakMap<Fairy, number>();
export function strength(d: Fairy): number {
  let v = WORTH.get(d);
  if (v === undefined) {
    let sum = 0;
    for (const st of d.steps) {
      let one = 0;
      for (let i = 1; i <= st.n && i < 8; i++) one += Math.max(0, (8 - Math.abs(st.x * i)) / 8) * Math.max(0, (8 - Math.abs(st.y * i)) / 8) * 0.72 ** (i - 1);
      sum += one * (st.on === 3 ? 1 : st.on === 1 ? 0.45 : 0.6) * (st.hop === 'over' ? 0.35 : st.hop === 'cannon' ? 0.62 : 1);
    }
    v = Math.max(40, Math.round(sum * 59));
    WORTH.set(d, v);
  }
  return v;
}
const geoOf = (r: Rules) => (r.cylinder ? CYL : FLAT);

/** rings from the edge: 0 = the outside, 3 = the middle four */
export const ringOf = (s: number) => Math.min(s & 7, 7 - (s & 7), s >> 3, 7 - (s >> 3));
/** the turn (half-move) on which each ring falls away */
export const FALLS = [24, 44, 60];
const PLUS = (s: number) => [s, ...ORTHO.map(([x, y]) => { const f = (s & 7) + x, r = (s >> 3) + y; return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f; }).filter((x) => x >= 0)];
export const meteorArea = PLUS;

export class State {
  b = new Uint16Array(64);
  turn: Side = 0;
  /** what each side's pawns can become */
  promo: number[][] = [[Q, N, R, B], [Q, N, R, B]];
  /** rook squares that can still castle: White short, White long, Black short, Black long (-1: gone) */
  castle = [-1, -1, -1, -1];
  home = [-1, -1];
  ep = -1;
  epv = -1;
  /** pieces in hand: [side * HAND + kind] */
  hand = new Uint8Array(HAND * 2);
  half = 0;
  /** turns played */
  ply = 0;
  /** moves left in this turn */
  left = 1;
  duck = -1;
  duckTurn = false;
  checks = [0, 0];
  portal = [-1, -1];
  crates: number[] = [];
  meteor = -1;
  meteorAt = -1;
  ring = 0;
  /** the piece types the dice allow (bit per role), 0 = any */
  dice = 0;
  seed = 1;
  /** this side loses when it has no king */
  royal = [true, true];
  /** extinction: the piece types each side began with */
  types = [0, 0];
  over: Over | null = null;
  ev: Ev[] = [];

  clone(): State {
    const n = Object.create(State.prototype) as State;
    n.b = this.b.slice(); n.turn = this.turn; n.castle = this.castle; n.home = this.home; n.ep = this.ep; n.epv = this.epv;
    n.hand = this.hand; n.half = this.half; n.ply = this.ply; n.left = this.left; n.duck = this.duck; n.duckTurn = this.duckTurn;
    n.checks = this.checks; n.portal = this.portal; n.crates = this.crates; n.meteor = this.meteor; n.meteorAt = this.meteorAt;
    n.ring = this.ring; n.dice = this.dice; n.seed = this.seed; n.royal = this.royal; n.types = this.types; n.over = this.over; n.promo = this.promo; n.ev = [];
    return n;
  }
  /** back from a structured clone (the worker) */
  static from(o: State): State { return Object.assign(new State(), o); }
}

/** the next random number, 0 <= x < 1; moves the seed on */
function rnd(s: { seed: number }): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pickOf = <T>(s: { seed: number }, a: T[]): T => a[Math.floor(rnd(s) * a.length)];

// ---- starting positions ----
const L = ' pnbrqk';
const codeOf = (ch: string, r: Rules): number => { const i = L.indexOf(ch); if (i > 0) return i; const x = r.pieces?.findIndex((d) => d.l === ch) ?? -1; if (x < 0) throw new Error('no piece ' + ch); return X | (x << 8); };
function place(s: State, fen: string, r: Rules) {
  fen.split('/').forEach((row, k) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      const lo = ch.toLowerCase();
      s.b[(7 - k) * 8 + f++] = codeOf(lo, r) | (ch === lo ? BLACK : 0);
    }
  });
}
const mirror = (back: string) => back + '/pppppppp/8/8/8/8/PPPPPPPP/' + back.toUpperCase();
function back960(s: State): string {
  const r: string[] = Array(8).fill('');
  r[Math.floor(rnd(s) * 4) * 2] = 'b';
  r[Math.floor(rnd(s) * 4) * 2 + 1] = 'b';
  const put = (c: string) => { const free = r.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0); r[pickOf(s, free)] = c; };
  put('q'); put('n'); put('n');
  for (const c of 'rkr') r[r.indexOf('')] = c;
  return r.join('');
}
/** seven random pieces and a king, worth about as much as a normal army, the same for both sides */
function backArmy(s: State): string {
  const val: Record<string, number> = { n: 3, b: 3, r: 5, q: 9 };
  for (;;) {
    const a = Array.from({ length: 7 }, () => pickOf(s, ['n', 'n', 'n', 'b', 'b', 'b', 'r', 'r', 'q']));
    const v = a.reduce((x, c) => x + val[c], 0);
    if (v < 27 || v > 35) continue;
    a.splice(2 + Math.floor(rnd(s) * 4), 0, 'k');
    return a.join('');
  }
}
/** seven pieces out of Rules.pieces and a king, about as strong as a normal army, no kind more than twice */
function backLottery(s: State, r: Rules): string {
  for (;;) {
    const a = Array.from({ length: 7 }, () => pickOf(s, r.pieces!));
    const v = a.reduce((x, d) => x + strength(d), 0);
    if (v < 2500 || v > 3600 || a.some((d) => a.filter((e) => e === d).length > 2)) continue;
    const row = a.map((d) => d.l);
    row.splice(3 + Math.floor(rnd(s) * 2), 0, 'k');
    return row.join('');
  }
}
const NORMAL_BACK = 'rnbqkbnr';

export function setup(r: Rules, seed: number): State {
  const s = new State();
  s.seed = seed | 0;
  let fen = mirror(NORMAL_BACK);
  if (r.start === '960') fen = mirror(back960(s));
  else if (r.start === 'armies') fen = mirror(backArmy(s));
  else if (r.start === 'queens') fen = mirror('qqqqkqqq');
  else if (r.start === 'pawns') fen = '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3';
  else if (r.start === 'racing') fen = '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ';
  else if (r.start === 'horde') fen = 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP';
  else if (r.start === 'light') fen = 'nnnnknnn/pppppppp/8/8/8/8/PPPPPPPP/1Q1QK1Q1';
  else if (r.start === 'monster') fen = 'rnbqkbnr/pppppppp/8/8/8/8/2PPPP2/4K3';
  else if (r.start === 'fen') fen = r.fen!;
  else if (r.start === 'lottery') fen = mirror(backLottery(s, r));
  else if (r.start === 'different') {
    const a = pickOf(s, r.armies!), b = pickOf(s, r.armies!.filter((x) => x !== a));
    fen = b.row + '/pppppppp/8/8/8/8/PPPPPPPP/' + a.row.toUpperCase();
  }
  place(s, fen, r);
  if (r.swap) for (let i = 0; i < 64; i++) { const p = s.b[i], x = p && (p & 7) <= Q ? r.swap[sideOf(p)][p & 7] ?? -1 : -1; if (x >= 0) s.b[i] = X | (x << 8) | (p & 8); }
  if (r.promoTo) s.promo = [0, 1].map(() => [...r.promoTo!].map((c) => codeOf(c, r)));
  else if (r.pieces) s.promo = [0, 1].map((c) => {
    // a pawn becomes a piece of its own army, the strongest first
    const own = new Set<number>();
    for (const p of s.b) if (p && sideOf(p) === c && (p & 7) !== K && (p & 7) !== P && !((p & 7) === X && r.pieces![p >> 8].pawn)) own.add(p & ~BLACK);
    const val = (p: number) => ((p & 7) === X ? strength(r.pieces![p >> 8]) : [0, 100, 310, 325, 500, 940][p & 7]);
    return own.size ? [...own].sort((a, b) => val(b) - val(a)).slice(0, 8) : [Q, N, R, B];
  });
  if (r.give) s.promo = s.promo.map((l) => [...l, K]);
  if (r.amazon) for (let i = 0; i < 64; i++) if (roleOf(s.b[i]) === Q) s.b[i] |= XN;
  for (let i = 0; i < 64; i++) if (s.b[i]) s.types[sideOf(s.b[i])] |= 1 << typeOf(s.b[i]);
  s.royal = r.royal === 'none' ? [false, false] : [!!(s.types[0] & (1 << K)), !!(s.types[1] & (1 << K))];
  if (r.castle) for (const c of [0, 1]) {
    const row = c * 56, k = [...Array(8).keys()].find((f) => roleOf(s.b[row + f]) === K) ?? -1;
    if (k < 0) continue;
    s.home = s.home.map((h, i) => (i === c ? row + k : h));
    for (let f = k + 1; f < 8; f++) if (roleOf(s.b[row + f]) === R) s.castle[c * 2] = row + f;
    for (let f = k - 1; f >= 0; f--) if (roleOf(s.b[row + f]) === R) s.castle[c * 2 + 1] = row + f;
  }
  if (r.pocket) for (const c of [0, 1]) r.pocket.forEach((n, i) => (s.hand[c * HAND + i + 1] = n));
  // one pair of portals, the same for both sides when the board is turned round
  if (r.portals) { const f = Math.floor(rnd(s) * 8), rk = 2 + Math.floor(rnd(s) * 2); s.portal = [rk * 8 + f, (7 - rk) * 8 + 7 - f]; }
  s.left = r.first ?? r.moves?.[0] ?? 1;
  settle(s, r);
  return s;
}

// ---- attacks ----
const king = (s: State, c: Side) => { const want = K | (c << 3); for (let i = 0; i < 64; i++) if ((s.b[i] & 15) === want) return i; return -1; };
export const kingSq = king;

/** does side by attack sq (as if a piece stood there) */
export function attacked(s: State, r: Rules, sq: number, by: Side): boolean {
  const b = s.b, g = geoOf(r);
  if (r.explode) {
    // taking next to your own king would blow it up too, so kings side by side are safe
    const k = king(s, by);
    if (k >= 0 && g.kg[sq].includes(k)) return false;
  }
  if (reach(s, r, g, sq, by)) return true;
  if (r.portals && (sq === s.portal[0] || sq === s.portal[1]) && b[sq]) {
    // stepping into the other portal comes out here
    const o = sq === s.portal[0] ? s.portal[1] : s.portal[0];
    if (o >= 0 && !b[o] && o !== s.duck) {
      if (reach(s, r, g, o, by, true)) return true;
      const d = by ? -8 : 8, pawn = P | (by << 3);
      if (r.berolina) { for (const f of g.hit[by ^ 1][o]) if ((b[f] & 15) === pawn) return true; } else {
        const a = o - d;
        if (a >= 0 && a < 64) {
          if ((b[a] & 15) === pawn) return true;
          const a2 = a - d;
          if (!b[a] && a2 >= 0 && a2 < 64 && (b[a2] & 15) === pawn && (r.torpedo || a2 >> 3 === (by ? 6 : 1))) return true;
        }
      }
    }
  }
  return false;
}
function reach(s: State, r: Rules, g: Geo, sq: number, by: Side, quiet = false): boolean {
  const b = s.b, c = by << 3;
  for (const f of g.kn[sq]) { const p = b[f]; if (p && (p & 8) === c && powers(p) & XN) return true; }
  if (r.pieces) {
    // these are looked at from where they stand, as the square asked about were an enemy
    let hit = false;
    const here = (t: number) => { if (t === sq) hit = true; };
    for (let f = 0; f < 64 && !hit; f++) {
      const p = b[f];
      if (!p || (p & 8) !== c || f === sq || ((p & 7) === K && (r.explode || r.kamikaze))) continue;
      const st = stepsOf(p, r);
      if (st) walk(s, r, f, st, c, sq, null, here);
    }
    if (hit) return true;
  }
  if (!r.explode && !r.kamikaze && !(r.kingAs && r.kingAs[by] >= 0)) for (const f of g.kg[sq]) if ((b[f] & 15) === (K | c)) return true;
  const rays = g.rays[sq];
  for (let d = 0; d < 8; d++) {
    const need = d < 4 ? XR : XB;
    for (const f of rays[d]) {
      const p = b[f];
      if (p) { if ((p & 8) === c && powers(p) & need) return true; break; }
      if (f === s.duck || (s.ring && ringOf(f) < s.ring)) break;
    }
  }
  if (quiet) return false;
  if (r.berolina) { const f = sq - (by ? -8 : 8); return f >= 0 && f < 64 && (b[f] & 15) === (P | c); }
  for (const f of g.hit[by ^ 1][sq]) if ((b[f] & 15) === (P | c)) return true;
  return false;
}
export function inCheck(s: State, r: Rules, c: Side = s.turn): boolean {
  if (!s.royal[c]) return false;
  const k = king(s, c);
  return k >= 0 && attacked(s, r, k, (c ^ 1) as Side);
}

// ---- move generation ----

/** every move before the king's safety is looked at */
export function pseudo(s: State, r: Rules, capsOnly = false): number[] {
  const out: number[] = [];
  const b = s.b, us = s.turn, c = us << 3, g = geoOf(r);
  const free = (t: number) => !b[t] && t !== s.duck && (!s.ring || ringOf(t) >= s.ring);
  if (s.duckTurn) {
    for (let t = 0; t < 64; t++) if (free(t) && t !== s.portal[0] && t !== s.portal[1]) out.push(mk(0, t, 0, DUCK));
    return out;
  }
  const dir = us ? -8 : 8, far = r.promoRank ?? 7 - s.ring;
  const atLast = (t: number) => (us ? t >> 3 <= 7 - far : t >> 3 >= far);
  const promos = s.promo[us];
  for (let f = 0; f < 64; f++) {
    const p = b[f];
    if (!p || (p & 8) !== c) continue;
    const role = p & 7;
    if (s.dice && !(s.dice & (1 << typeOf(p)))) continue;
    const pawn = role === P || (role === X && !!r.pieces![p >> 8].pawn);
    const canCap = !r.convert && !(role === K && (r.explode || r.kamikaze));
    const push = (t: number, k = NORMAL) => {
      if (pawn && atLast(t) && !(r.rifle && b[t])) { for (const x of promos) out.push(mk(f, t, x, k)); } else out.push(mk(f, t, 0, k));
    };
    /** to an empty square: through a portal when it is one */
    const quiet = (t: number, k = NORMAL) => {
      if (t === s.portal[0] || t === s.portal[1]) {
        const o = t === s.portal[0] ? s.portal[1] : s.portal[0];
        if (o === f || o === s.duck) return;
        const v = b[o];
        if (v) { if ((v & 8) === c || !canCap) return; push(t, k); return; }
      }
      if (!capsOnly) push(t, k);
      else if (pawn && atLast(t)) push(t, k);
    };
    const take = (t: number) => { const v = b[t]; if (v && (v & 8) !== c && canCap) push(t); };
    if (role === P) {
      const rank = f >> 3;
      const two = !r.single && (r.torpedo || rank === (us ? 6 : 1) || (r.start === 'horde' && !us && rank === 0));
      if (r.berolina) {
        const t = f + dir;
        if (t >= 0 && t < 64) take(t);
        for (const x of [-1, 1]) {
          let file = (f & 7) + x;
          if (r.cylinder) file &= 7;
          if (file < 0 || file > 7) continue;
          const a = (rank + dir / 8) * 8 + file;
          if (a < 0 || a > 63 || !free(a)) continue;
          quiet(a);
          let f2 = file + x;
          if (r.cylinder) f2 &= 7;
          const a2 = a - file + dir + f2;
          if (two && f2 >= 0 && f2 < 8 && a2 >= 0 && a2 < 64 && free(a2)) quiet(a2);
        }
      } else {
        const t = f + dir;
        if (t >= 0 && t < 64 && free(t)) {
          quiet(t);
          const t2 = t + dir;
          if (two && t2 >= 0 && t2 < 64 && free(t2)) quiet(t2, rank === 0 || rank === 7 ? NORMAL : DOUBLE);
        }
        for (const h of g.hit[us][f]) { if (b[h]) take(h); else if (h === s.ep && canCap && h !== s.duck) push(h, EP); }
      }
    }
    const pw = powers(p);
    if (pw & XN) for (const t of g.kn[f]) { if (b[t]) take(t); else if (free(t)) quiet(t); }
    for (let d = 0; d < 8; d++) {
      if (!(pw & (d < 4 ? XR : XB))) continue;
      let end = -1, hit = false;
      for (const t of g.rays[f][d]) {
        if (b[t]) { take(t); hit = (b[t] & 8) !== c && canCap; break; }
        if (!free(t)) break;
        if (r.ice) end = t; else quiet(t);
      }
      // on ice a slide only ends at something: the piece it takes, or the last free square
      if (r.ice && end >= 0 && !hit) quiet(end);
    }
    const st = r.pieces ? stepsOf(p, r) : null;
    if (st) walk(s, r, f, st, c, -1, (t) => quiet(t), take);
    if (role === K) {
      if (!st) for (const t of g.kg[f]) { if (b[t]) take(t); else if (free(t)) quiet(t); }
      if (!capsOnly && s.home[us] === f) castles(s, r, f, out);
    }
  }
  if (r.drops || r.pocket) {
    if (!capsOnly) for (let x = P; x < HAND; x++) {
      if (!s.hand[us * HAND + x] || (s.dice && !(s.dice & (1 << x)))) continue;
      for (let t = 0; t < 64; t++) {
        if (!free(t) || t === s.portal[0] || t === s.portal[1]) continue;
        if ((x === P || (x >= X && r.pieces![x - X].pawn)) && (t >> 3 <= s.ring || t >> 3 >= 7 - s.ring)) continue;
        out.push(mk(x, t, 0, DROP));
      }
    }
  }
  return out;
}
function castles(s: State, r: Rules, f: number, out: number[]) {
  const us = s.turn, them = (us ^ 1) as Side, row = us * 56;
  for (const side of [0, 1]) {
    const rk = s.castle[us * 2 + side];
    if (rk < 0) continue;
    const kt = row + (side ? 2 : 6), rt = row + (side ? 3 : 5);
    let ok = true;
    for (let t = Math.min(f, kt, rk, rt); t <= Math.max(f, kt, rk, rt); t++) if (t !== f && t !== rk && (s.b[t] || t === s.duck)) ok = false;
    if (ok && r.royal === 'check') for (let t = Math.min(f, kt); t <= Math.max(f, kt); t++) if (attacked(s, r, t, them)) ok = false;
    // in Chess960 the king is dropped on its rook; from the normal squares it goes two squares, as usual
    if (ok) out.push(mk(f, r.start === '960' ? rk : kt, 0, side ? CASTLE_Q : CASTLE_K));
  }
}

/** the square whose piece a move takes, or -1 */
export function captured(s: State, m: number): number {
  const k = mKind(m), t = mTo(m);
  if (k === EP) return s.epv;
  if (k !== NORMAL && k !== DOUBLE) return -1;
  if (s.b[t]) return t;
  if (t === s.portal[0] || t === s.portal[1]) { const o = t === s.portal[0] ? s.portal[1] : s.portal[0]; return s.b[o] && o !== mFrom(m) ? o : -1; }
  return -1;
}

/** the squares a piece on f bears on that hold an enemy (for mind control) */
function bearsOn(s: State, r: Rules, f: number): number[] {
  const p = s.b[f], c = p & 8, g = geoOf(r), out = new Set<number>(), pw = powers(p);
  const hit = (t: number) => { if (s.b[t] && (s.b[t] & 8) !== c) out.add(t); };
  if ((p & 7) === P) { if (r.berolina) { const t = f + (c ? -8 : 8); if (t >= 0 && t < 64) hit(t); } else g.hit[c >> 3][f].forEach(hit); }
  const st = r.pieces ? stepsOf(p, r) : null;
  if (st) walk(s, r, f, st, c, -1, null, hit);
  else if ((p & 7) === K) g.kg[f].forEach(hit);
  if (pw & XN) g.kn[f].forEach(hit);
  for (let d = 0; d < 8; d++) if (pw & (d < 4 ? XR : XB)) for (const t of g.rays[f][d]) { if (s.b[t]) { hit(t); break; } if (t === s.duck || ringOf(t) < s.ring) break; }
  return [...out];
}

/**
 * Play a move. sim: the bot is looking ahead, so nothing random happens that a player could not see coming (no new
 * crates or meteors, no dice, and the duck stays where it is).
 */
export function make(s: State, r: Rules, m: number, sim = false): State {
  const n = s.clone(), b = n.b, us = s.turn, c = us << 3, kind = mKind(m), t = mTo(m);
  if (kind === DUCK) { n.duck = t; n.duckTurn = false; n.ep = s.ep; endMove(n, r, sim); return n; }
  n.ep = -1; n.epv = -1;
  n.half = s.half + 1;
  let dest = t, promoted = false;
  if (kind === DROP) {
    n.hand = s.hand.slice();
    n.hand[us * HAND + mFrom(m)]--;
    b[t] = codeOfType(mFrom(m)) | c;
    n.half = 0;
  } else if (kind === CASTLE_K || kind === CASTLE_Q) {
    const f = mFrom(m), rk = s.castle[us * 2 + (kind === CASTLE_Q ? 1 : 0)], kp = b[f], rp = b[rk];
    b[f] = 0; b[rk] = 0;
    dest = us * 56 + (kind === CASTLE_Q ? 2 : 6);
    b[dest] = kp;
    b[us * 56 + (kind === CASTLE_Q ? 3 : 5)] = rp;
  } else {
    const f = mFrom(m);
    let p = b[f];
    const role = p & 7, cap = captured(s, m);
    if (t === s.portal[0] || t === s.portal[1]) { if (!b[t]) { dest = t === s.portal[0] ? s.portal[1] : s.portal[0]; n.ev.push({ t: 'portal', sq: dest }); } }
    b[f] = 0;
    if (role === P || cap >= 0) n.half = 0;
    if (mPromo(m)) { p = (p & 0xf8) | mPromo(m) | (mFx(m) << 8) | PROMOTED; promoted = true; }
    let stays = -1;
    if (cap >= 0) {
      const v = b[cap];
      b[cap] = 0;
      n.ev.push({ t: 'capture' });
      if (r.drops && (v & 7) !== K) { n.hand = s.hand.slice(); n.hand[us * HAND + (v & PROMOTED ? P : typeOf(v))]++; }
      if (r.absorb) p |= powers(v) & ~powers(p);
      if (r.turncoat && role !== K) p ^= BLACK;
      if (r.explode) {
        const gone = [dest];
        for (const x of geoOf(r).kg[dest]) if (b[x] && (b[x] & 7) !== P) { b[x] = 0; gone.push(x); }
        n.ev.push({ t: 'boom', sq: [dest, ...geoOf(r).kg[dest]] });
        p = 0;
      } else if (r.kamikaze) { n.ev.push({ t: 'boom', sq: [dest] }); p = 0; } else if (r.rifle) stays = f;
    }
    if (stays >= 0) { b[stays] = p; dest = stays; } else b[dest] = p;
    if (kind === DOUBLE) { n.ep = (f + t) >> 1; n.epv = dest; if (dest !== t) n.ep = -1; }
    if (r.convert && p) {
      const hit = bearsOn(n, r, dest);
      for (const x of hit) b[x] ^= BLACK;
      if (hit.length) { n.ev.push({ t: 'convert', sq: hit }); n.half = 0; }
    }
  }
  if (r.convert && (kind === CASTLE_K || kind === CASTLE_Q)) for (const x of bearsOn(n, r, dest)) b[x] ^= BLACK;
  if (s.crates.length) {
    const i = s.crates.indexOf(dest);
    if (i >= 0 && b[dest]) {
      n.crates = s.crates.filter((x) => x !== dest);
      const p = b[dest];
      let got = 0;
      const pawn = (p & 7) === P;
      if (pawn) { got = sim ? N : pickOf(n, [N, B, R]); b[dest] = (p & ~7) | got; } else {
        const can = ((p & 7) === K ? [XN] : [XN, XB, XR]).filter((x) => !(powers(p) & x));
        if (can.length) { const x = sim ? can[0] : pickOf(n, can); b[dest] |= x; got = x === XN ? N : x === XB ? B : R; }
      }
      n.ev.push({ t: 'crate', sq: dest, got, pawn });
    }
  }
  // castling goes when the king or that rook is no longer at home
  if (s.home[0] >= 0 || s.home[1] >= 0) {
    for (let x = 0; x < 2; x++) if (n.home[x] >= 0 && (b[n.home[x]] & 15) !== (K | (x << 3))) { n.home = n.home.map((h, i) => (i === x ? -1 : h)); }
    for (let i = 0; i < 4; i++) if (n.castle[i] >= 0 && (n.home[i >> 1] < 0 || (b[n.castle[i]] & 15) !== (R | ((i >> 1) << 3)))) n.castle = n.castle.map((h, j) => (j === i ? -1 : h));
  }
  if (promoted && r.promoWins) { n.over = { winner: us, why: 'promotion' }; return n; }
  judge(n, r, us);
  if (n.over) return n;
  if (r.duck && !sim) { n.duckTurn = true; return n; }
  endMove(n, r, sim);
  return n;
}

/** has a side just lost its king, its last piece or a whole kind of piece */
function judge(n: State, r: Rules, us: Side) {
  const b = n.b, types = [0, 0];
  for (let i = 0; i < 64; i++) { const p = b[i]; if (p) types[(p >> 3) & 1] |= 1 << typeOf(p); }
  const them = (us ^ 1) as Side;
  if (r.extinct) {
    const out = [0, 1].map((c) => (n.types[c] & ~types[c]) !== 0);
    if (out[0] || out[1]) { n.over = { winner: out[0] && out[1] ? us : out[0] ? 1 : 0, why: 'extinct' }; return; }
  }
  const dead = [0, 1].map((c) => n.royal[c] && !(types[c] & (1 << K)));
  if (dead[0] && dead[1]) { n.over = r.royal === 'check' ? { winner: them, why: 'king' } : { winner: -1, why: 'both' }; return; }
  if (dead[0] || dead[1]) { n.over = { winner: dead[0] ? 1 : 0, why: 'king' }; return; }
  for (const c of [them, us]) if (!types[c] && !(r.drops && n.hand.subarray(c * HAND, (c + 1) * HAND).some((x) => x > 0))) {
    n.over = r.give ? { winner: c, why: 'gave' } : { winner: (c ^ 1) as Side, why: 'wiped' };
    return;
  }
  if (r.camp && types[us] & (1 << K) && king(n, us) >> 3 === (us ? 0 : 7)) { n.over = { winner: us, why: 'camp' }; return; }
  if (r.bareLoses && types[them] === 1 << K && types[us] !== 1 << K) { n.over = { winner: us, why: 'bared' }; return; }
  if (r.hill && types[us] & (1 << K)) { const k = king(n, us); if (k === 27 || k === 28 || k === 35 || k === 36) n.over = { winner: us, why: 'hill' }; }
}

function endMove(n: State, r: Rules, sim: boolean) {
  const us = n.turn, them = (us ^ 1) as Side;
  if (r.checks && n.royal[them] && inCheck(n, r, them)) {
    n.checks = n.checks.map((x, i) => (i === us ? x + 1 : x));
    if (n.checks[us] >= r.checks) { n.over = { winner: us, why: 'checks' }; return; }
  }
  n.dice = 0;
  if (n.left > 1) { n.left--; n.ep = -1; return; }
  next(n, r, sim);
}
function next(n: State, r: Rules, sim: boolean) {
  const us = n.turn;
  n.turn = (us ^ 1) as Side;
  n.left = r.moves?.[n.turn] ?? 1;
  n.ply++;
  if (r.race && n.turn === 0) {
    const w = king(n, 0) >> 3 === 7, b = king(n, 1) >> 3 === 7;
    if (w || b) { n.over = { winner: w && b ? -1 : w ? 0 : 1, why: 'race' }; return; }
  }
  let hurt = false;
  if (r.shrink && n.ring < FALLS.length && n.ply >= FALLS[n.ring]) {
    n.ring++;
    for (let i = 0; i < 64; i++) if (ringOf(i) < n.ring) n.b[i] = 0;
    // a pawn left on the new last rank becomes a queen: it has nowhere else to go
    for (let f = 0; f < 8; f++) {
      const w = (7 - n.ring) * 8 + f, b = n.ring * 8 + f;
      if ((n.b[w] & 15) === P) n.b[w] = (n.b[w] & ~7) | Q | PROMOTED;
      if ((n.b[b] & 15) === (P | BLACK)) n.b[b] = (n.b[b] & ~7) | Q | PROMOTED;
    }
    n.crates = n.crates.filter((x) => ringOf(x) >= n.ring);
    if (n.duck >= 0 && ringOf(n.duck) < n.ring) n.duck = -1;
    if (n.portal.some((x) => x >= 0 && ringOf(x) < n.ring)) n.portal = [-1, -1];
    if (n.ep >= 0 && (ringOf(n.ep) < n.ring || ringOf(n.epv) < n.ring)) n.ep = n.epv = -1;
    n.castle = [-1, -1, -1, -1]; n.home = [-1, -1];
    n.ev.push({ t: 'shrink' });
    hurt = true;
  }
  if (r.meteors) {
    if (n.meteor >= 0 && n.ply >= n.meteorAt) {
      const area = PLUS(n.meteor);
      for (const x of area) n.b[x] = 0;
      if (n.epv >= 0 && !n.b[n.epv]) n.ep = n.epv = -1;
      n.crates = n.crates.filter((x) => !area.includes(x));
      n.ev.push({ t: 'meteor', sq: area });
      n.meteor = -1;
      hurt = true;
    }
    if (!sim && n.meteor < 0 && n.ply >= 6 && n.ply % 4 === 2) {
      const ok = [...Array(64).keys()].filter((x) => ringOf(x) >= n.ring);
      n.meteor = pickOf(n, ok);
      n.meteorAt = n.ply + 2;
    }
  }
  if (hurt) { judge(n, r, us); if (n.over) return; }
  if (r.crates && !sim && n.ply >= 3 && n.ply % 3 === 0 && n.crates.length < 3) {
    const ok = [...Array(64).keys()].filter((x) => !n.b[x] && x !== n.duck && !n.portal.includes(x) && !n.crates.includes(x) && x >> 3 >= 2 && x >> 3 <= 5 && ringOf(x) >= n.ring);
    if (ok.length) n.crates = [...n.crates, pickOf(n, ok)];
  }
}

/** the moves a player may make */
export function legal(s: State, r: Rules): number[] {
  if (s.over) return [];
  let ms = [...new Set(pseudo(s, r))];
  if (r.royal === 'check' && !s.duckTurn) {
    const us = s.turn, them = (us ^ 1) as Side;
    ms = ms.filter((m) => {
      const n = make(s, r, m, true);
      if (n.over?.why === 'king') return n.over.winner === us;
      if (inCheck(n, r, us)) return false;
      return !(r.race && inCheck(n, r, them));
    });
  }
  if (r.give) { const caps = ms.filter((m) => captured(s, m) >= 0); if (caps.length) ms = caps; }
  return ms;
}

/** after a real move (or at the start): roll the dice, pass a turn that has no second move, and see if the game is over */
function settle(n: State, r: Rules) {
  if (n.over || n.duckTurn) {
    if (n.duckTurn && !pseudo(n, r).length) { n.duckTurn = false; endMove(n, r, false); settle(n, r); }
    return;
  }
  let ms = legal(n, r);
  if (!ms.length && n.left < (n.ply === 0 ? r.first ?? r.moves?.[0] ?? 1 : r.moves?.[n.turn] ?? 1)) {
    n.ev.push({ t: 'pass' });
    next(n, r, false);
    if (n.over) return;
    ms = legal(n, r);
  }
  if (!ms.length) {
    const them = (n.turn ^ 1) as Side;
    if (r.give) n.over = { winner: n.turn, why: 'stuck' };
    else if (r.royal === 'check' && inCheck(n, r)) n.over = { winner: them, why: 'checkmate' };
    else if (r.staleLoses) n.over = { winner: them, why: 'nomoves' };
    else n.over = { winner: -1, why: 'stalemate' };
    return;
  }
  if (n.half >= 100) { n.over = { winner: -1, why: 'fifty' }; return; }
  if (!r.hill && !r.race && !r.crates && !r.drops && !r.give && !r.extinct && !r.shrink && !r.meteors && n.royal[0] && n.royal[1] && n.b.reduce((x, p) => x + (p ? 1 : 0), 0) === 2 && !n.b.some((p) => p & (XN | XB | XR)) && !n.hand.some((x) => x > 0)) { n.over = { winner: -1, why: 'bare' }; return; }
  if (r.dice) {
    const kinds = [...new Set(ms.map((m) => moverType(n, m)))];
    const a = pickOf(n, kinds), rest = kinds.filter((x) => x !== a);
    n.dice = (1 << a) | (rest.length ? 1 << pickOf(n, rest) : 0);
  }
}
/** the kind of piece a move moves */
export const moverType = (s: State, m: number) => (mKind(m) === DROP ? mFrom(m) : typeOf(s.b[mFrom(m)]));
export const letterOf = (type: number, r: Rules) => (type < X ? L[type] : r.pieces![type - X].l);

/** play a real move and everything that follows from it */
export function advance(s: State, r: Rules, m: number): State {
  const n = make(s, r, m);
  settle(n, r);
  return n;
}

/** the position, for the threefold rule */
export function keyOf(s: State): string {
  return s.b.join() + '|' + s.turn + s.left + (s.duckTurn ? 'd' : '') + '|' + s.castle + '|' + s.ep + '|' + s.hand.join('') + '|' + s.duck + '|' + s.checks + '|' + s.crates;
}

/** fog of war: the squares a side can see (its own pieces, and everywhere they can go) */
export function sees(s: State, r: Rules, c: Side): Set<number> {
  const v = new Set<number>();
  const t = s.clone();
  t.turn = c; t.dice = 0; t.duckTurn = false;
  if (s.turn !== c) t.ep = t.epv = -1;
  for (let i = 0; i < 64; i++) if (s.b[i] && sideOf(s.b[i]) === c) {
    v.add(i);
    if (roleOf(s.b[i]) === P) { const f = i + (c ? -8 : 8); if (f >= 0 && f < 64) v.add(f); }
  }
  for (const m of pseudo(t, r)) { if (mKind(m) === DROP) continue; v.add(mTo(m)); const x = captured(t, m); if (x >= 0) v.add(x); }
  return v;
}

/** the move in words: Nf3, exd5, N@f3, O-O, e8=Q */
export function notate(s: State, r: Rules, m: number, after: State, all: number[]): string {
  const kind = mKind(m), t = mTo(m), up = (x: number) => letterOf(x, r).toUpperCase();
  if (kind === DUCK) return 'D' + sqName(t);
  const end = after.over?.why === 'checkmate' || (after.over?.why === 'king' && after.over.winner === s.turn) ? '#' : !after.over && r.royal === 'check' && inCheck(after, r, (s.turn ^ 1) as Side) ? '+' : '';
  if (kind === CASTLE_K) return 'O-O' + end;
  if (kind === CASTLE_Q) return 'O-O-O' + end;
  if (kind === DROP) return (mFrom(m) === P ? '' : up(mFrom(m))) + '@' + sqName(t) + end;
  const f = mFrom(m), role = roleOf(s.b[f]), type = typeOf(s.b[f]), x = captured(s, m) >= 0 ? 'x' : '';
  const pr = mPromo(m) ? '=' + up(mPromo(m) === X ? X + mFx(m) : mPromo(m)) : '';
  if (role === P) return (x ? sqName(f)[0] : (f & 7) !== (t & 7) ? sqName(f) : '') + x + sqName(t) + pr + end;
  const twins = all.filter((o) => mKind(o) < CASTLE_K && mTo(o) === t && mFrom(o) !== f && typeOf(s.b[mFrom(o)]) === type).map(mFrom);
  let d = '';
  if (twins.length) d = !twins.some((o) => (o & 7) === (f & 7)) ? sqName(f)[0] : !twins.some((o) => o >> 3 === f >> 3) ? sqName(f)[1] : sqName(f);
  return up(type) + d + x + sqName(t) + pr + end;
}

/** the pieces as a FEN placement; only: the squares shown (fog) */
export function placement(s: State, r: Rules, only?: Set<number>): string {
  const rows: string[] = [];
  for (let k = 7; k >= 0; k--) {
    let row = '', e = 0;
    for (let f = 0; f < 8; f++) {
      const i = k * 8 + f, p = s.b[i];
      if (!p || (only && !only.has(i))) { e++; continue; }
      if (e) { row += e; e = 0; }
      const ch = letterOf(typeOf(p), r);
      row += p & 8 ? ch : ch.toUpperCase();
    }
    rows.push(row + (e || ''));
  }
  return rows.join('/');
}
