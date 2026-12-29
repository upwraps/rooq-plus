/** The Sandbox bot: a plain alpha-beta search over the sandbox rules, with a value for what each rule rewards. */
import {
  B, CASTLE_K, DROP, FALLS, K, N, P, Q, R, XB, XN, XR,
  captured, codeOfType, inCheck, keyOf, kingSq, legal, mFrom, mKind, mPromo, mTo, make, powers, pseudo, ringOf, sees, sideOf, strength, typeOf, meteorArea, HAND, X,
  type Rules, type Side, type State,
} from './engine';

export type Level = 'easy' | 'normal' | 'hard';
const LEVELS: Record<Level, { depth: number; ms: number; noise: number }> = {
  easy: { depth: 1, ms: 200, noise: 140 },
  normal: { depth: 3, ms: 500, noise: 25 },
  hard: { depth: 20, ms: 1600, noise: 0 },
};

const WIN = 1_000_000;
const BASE = [0, 100, 310, 325, 500, 940, 0];
export function worth(p: number, r: Rules): number {
  const role = p & 7;
  let v = role === X ? strength(r.pieces![p >> 8]) : BASE[role];
  if (p & XN && role !== N) v += 260;
  if (p & XB && role !== B && role !== Q) v += 290;
  if (p & XR && role !== R && role !== Q) v += 440;
  return v;
}
const CENTRE = Array.from({ length: 64 }, (_, i) => 6 - (Math.abs((i & 7) - 3.5) + Math.abs((i >> 3) - 3.5)));
const PASS = [0, 0, 4, 10, 22, 45, 90, 0];

/** how good the position is for the side to move */
function evaluate(s: State, r: Rules): number {
  let score = 0;
  const b = s.b, n = [0, 0], mat = [0, 0], at = [-1, -1];
  const counts = r.extinct ? [new Uint8Array(32), new Uint8Array(32)] : null;
  const toFall = r.shrink && s.ring < FALLS.length ? FALLS[s.ring] - s.ply : 99;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p) continue;
    const c = (p >> 3) & 1, role = p & 7, sign = c ? -1 : 1;
    n[c]++;
    if (counts) counts[c][typeOf(p)]++;
    if (r.give) { score -= sign * (role === P ? 100 : 160 + (powers(p) || role === X ? 40 : 0)); continue; }
    const v = worth(p, r);
    mat[c] += v;
    let x = v;
    if (role === P) {
      const up = c ? 7 - (i >> 3) : i >> 3;
      x += PASS[up] * (r.promoWins ? 4 : 1) + CENTRE[i];
    } else if (role === K) at[c] = i;
    else x += CENTRE[i] * (v > 700 ? 2 : role === R ? 1 : 6);
    // Orda: a king walking up the board is a threat of its own
    if (r.camp && role === K) { const up = c ? 7 - (i >> 3) : i >> 3; x += up > 3 ? (up - 3) * 60 : 0; }
    // the edge is about to fall, or a meteor is coming: what stands there is nearly lost
    if (toFall <= 8 && ringOf(i) === s.ring) x -= (role === K ? 900 : v * 0.5) * (1 - toFall / 12);
    score += sign * x;
  }
  if (s.meteor >= 0) for (const i of meteorArea(s.meteor)) { const p = b[i]; if (p) score -= ((p & 8) ? -1 : 1) * ((p & 7) === K ? 400 : worth(p, r) * 0.4); }
  if (r.give) return (s.turn ? -score : score) + 0;
  for (const c of [0, 1]) {
    const sign = c ? -1 : 1, k = at[c];
    if (r.drops || r.pocket) for (let x = P; x < HAND; x++) { const n = s.hand[c * HAND + x]; if (n) score += sign * n * (worth(codeOfType(x), r) * 1.15 + 20); }
    if (r.checks) score += sign * [0, 160, 480, 0][Math.min(3, s.checks[c])];
    if (counts) for (let x = P; x < 32; x++) if (s.types[c] & (1 << x)) score -= sign * (counts[c][x] === 1 ? (x === K ? 60 : 90) : counts[c][x] === 2 ? 20 : 0);
    if (k < 0) continue;
    if (r.race) score += sign * [0, 60, 140, 260, 420, 640, 1000, 5000][k >> 3];
    else if (r.hill) score += sign * CENTRE[k] * 22;
    else if (r.shrink) score += sign * CENTRE[k] * 10;
    else if (s.royal[c]) {
      // a king at home while the other side still has an army, and in the middle once it does not
      if (r.camp) continue;
      const back = c ? 7 - (k >> 3) : k >> 3;
      score += mat[c ^ 1] > 1500 ? sign * (back === 0 ? 30 : -25 * back) : sign * CENTRE[k] * 6;
    }
  }
  return (s.turn ? -score : score) + 8;
}

class Stop extends Error {}

class Search {
  nodes = 0;
  end = 0;
  killers: number[][] = [];
  hist = new Int32Array(2 * 64 * 64);
  constructor(private r: Rules) {}

  private order(s: State, ms: number[], ply: number, first = -1): number[] {
    const k = this.killers[ply] ?? [];
    const sc = ms.map((m) => {
      if (m === first) return 1e9;
      const cap = captured(s, m);
      let v = 0;
      if (cap >= 0) v = 1e6 + ((s.b[cap] & 7) === K ? 1e8 : worth(s.b[cap], this.r) * 10 - (mKind(m) === DROP ? 0 : worth(s.b[mFrom(m)], this.r)));
      else if (k.includes(m)) v = 9e5;
      else v = this.hist[s.turn * 4096 + (mFrom(m) << 6) + mTo(m)];
      if (mPromo(m)) v += mPromo(m) === Q || mPromo(m) === X ? 8e5 : 0;
      return v;
    });
    return ms.map((_, i) => i).sort((a, b) => sc[b] - sc[a]).map((i) => ms[i]);
  }

  private moves(s: State, caps = false): number[] {
    const r = this.r;
    // captures are forced, or a move may not give check: the rules decide, not the search
    if (r.give || r.race) { const ms = legal(s, r); return caps ? ms.filter((m) => captured(s, m) >= 0) : ms; }
    return pseudo(s, r, caps);
  }

  private quiet(s: State, a: number, b: number, ply: number, d: number): number {
    if (s.over) return this.ended(s, ply);
    if ((++this.nodes & 511) === 0 && Date.now() > this.end) throw new Stop();
    const stand = evaluate(s, this.r);
    if (this.r.convert || d <= 0) return stand;
    if (!this.r.give) { if (stand >= b) return stand; if (stand > a) a = stand; }
    let best = stand;
    const ms = this.moves(s, true);
    if (this.r.give && !ms.length) return stand;
    if (this.r.give) best = -WIN * 2;
    for (const m of this.order(s, ms, 63)) {
      const n = make(s, this.r, m, true);
      const v = n.turn === s.turn && !n.over ? this.quiet(n, a, b, ply + 1, d - 1) : n.over ? this.rel(n, s.turn, ply + 1) : -this.quiet(n, -b, -a, ply + 1, d - 1);
      if (v > best) best = v;
      if (v > a) a = v;
      if (a >= b) break;
    }
    return best;
  }
  private rel(n: State, us: Side, ply: number): number { return n.over!.winner === -1 ? 0 : n.over!.winner === us ? WIN - ply : -WIN + ply; }
  private ended(s: State, ply: number): number { return this.rel(s, s.turn, ply); }

  go(s: State, d: number, a: number, b: number, ply: number): number {
    if (s.over) return this.ended(s, ply);
    if (d <= 0) return this.quiet(s, a, b, ply, 5);
    if ((++this.nodes & 511) === 0 && Date.now() > this.end) throw new Stop();
    const ms = this.moves(s);
    if (!ms.length) return this.r.give ? WIN - ply : this.r.race || this.r.royal !== 'check' ? 0 : inCheck(s, this.r) ? -WIN + ply : 0;
    let best = -WIN * 2;
    for (const m of this.order(s, ms, ply)) {
      const n = make(s, this.r, m, true);
      const v = n.over ? this.rel(n, s.turn, ply + 1) : n.turn === s.turn ? this.go(n, d - 1, a, b, ply + 1) : -this.go(n, d - 1, -b, -a, ply + 1);
      if (v > best) best = v;
      if (v > a) a = v;
      if (a >= b) {
        if (captured(s, m) < 0) { (this.killers[ply] ??= []).unshift(m); this.killers[ply].length = Math.min(2, this.killers[ply].length); this.hist[s.turn * 4096 + (mFrom(m) << 6) + mTo(m)] += d * d; }
        break;
      }
    }
    // every move loses the king at once: mate if it is attacked now, stalemate if not
    if (this.r.royal === 'check' && s.royal[s.turn] && best <= -WIN + ply + 2 && !inCheck(s, this.r)) {
      if (ms.every((m) => { const n = make(s, this.r, m, true); return n.over ? n.over.winner !== s.turn : inCheck(n, this.r, s.turn); })) return 0;
    }
    return best;
  }

  root(s: State, ms: number[], depth: number, ms_: number, seen?: Map<string, number>): { m: number; v: number }[] {
    const t0 = Date.now();
    this.end = t0 + ms_;
    let done = ms.map((m) => ({ m, v: 0 }));
    const kids = new Map(ms.map((m) => [m, make(s, this.r, m, true)]));
    for (let d = 1; d <= depth; d++) {
      const cur: { m: number; v: number }[] = [];
      try {
        let a = -WIN * 2;
        for (const { m } of done) {
          const n = kids.get(m)!;
          // the full window for the first move and, at low depth, for all (the weaker levels choose among good moves)
          const lo = depth <= 3 ? -WIN * 2 : a;
          let v = n.over ? this.rel(n, s.turn, 1) : n.turn === s.turn ? this.go(n, d - 1, lo, WIN * 2, 1) : -this.go(n, d - 1, -WIN * 2, -lo, 1);
          if (seen && (seen.get(keyOf(n)) ?? 0) >= 2 && v > 0) v = 0;
          cur.push({ m, v });
          if (v > a) a = v;
        }
      } catch (e) {
        if (!(e instanceof Stop)) throw e;
        // an unfinished depth still counts when its first moves beat the old best
        if (cur.length > 1) { const left = done.filter((x) => !cur.some((y) => y.m === x.m)).map((x) => ({ m: x.m, v: -WIN * 2 })); done = [...cur.sort((x, y) => y.v - x.v), ...left]; }
        break;
      }
      done = cur.sort((x, y) => y.v - x.v);
      if (Math.abs(done[0].v) > WIN - 100 || done.length === 1) break;
    }
    return done;
  }
}

/** what the bot knows: in fog it only has what its own pieces see */
function known(s: State, r: Rules): State {
  if (!r.fog) return s;
  const v = sees(s, r, s.turn), n = s.clone();
  for (let i = 0; i < 64; i++) if (n.b[i] && sideOf(n.b[i]) !== s.turn && !v.has(i)) n.b[i] = 0;
  const them = s.turn ^ 1;
  n.royal = n.royal.map((x, c) => (c === them ? x && kingSq(n, them as Side) >= 0 : x));
  return n;
}

/** the bot's move; past: how often each position has been on the board */
export function choose(s: State, r: Rules, level: Level, past?: Map<string, number>, rnd: () => number = Math.random): number {
  const ms = legal(s, r);
  if (!ms.length) throw new Error('no moves');
  if (ms.length === 1) return ms[0];
  const L = LEVELS[level], k = known(s, r);
  if (s.duckTurn) return duckAt(k, r, ms, level, rnd);
  const se = new Search(r);
  const out = se.root(k, ms, L.depth, L.ms, past);
  if (!L.noise) return out[0].m;
  // a weaker level takes a good move, not always the best, but never walks past a win
  if (out[0].v > WIN - 100) return out[0].m;
  const scored = out.map((x) => ({ m: x.m, v: x.v + (rnd() - 0.5) * 2 * L.noise })).sort((a, b) => b.v - a.v);
  return scored[0].m;
}

/** where the duck goes: the square that hurts the other side's best reply most */
function duckAt(s: State, r: Rules, ms: number[], level: Level, rnd: () => number): number {
  if (level === 'easy' && rnd() < 0.5) return ms[Math.floor(rnd() * ms.length)];
  const t = s.clone();
  const open = make(t, r, ms[0], true);
  open.duck = -1;
  if (open.over || open.turn === s.turn) return ms[Math.floor(rnd() * ms.length)];
  // their best replies without a duck, and the squares those moves pass over or land on
  const d = level === 'hard' ? 2 : 1;
  const reps = new Search(r).root(open, legal(open, r), d, level === 'hard' ? 500 : 250).slice(0, level === 'hard' ? 6 : 3);
  const cand = new Set<number>();
  for (const { m } of reps) {
    if (mKind(m) >= CASTLE_K) { cand.add(mTo(m)); continue; }
    const f = mFrom(m), to = mTo(m), df = Math.sign((to & 7) - (f & 7)), dr = Math.sign((to >> 3) - (f >> 3));
    if (!s.b[to]) cand.add(to);
    for (let x = (f & 7) + df, y = (f >> 3) + dr, i = 0; i < 7 && x >= 0 && x < 8 && y >= 0 && y < 8 && y * 8 + x !== to; x += df, y += dr, i++) cand.add(y * 8 + x);
  }
  const tries = ms.filter((m) => cand.has(mTo(m)));
  for (let i = 0; i < 6; i++) tries.push(ms[Math.floor(rnd() * ms.length)]);
  let best = ms[Math.floor(rnd() * ms.length)], low = Infinity;
  const end = Date.now() + (level === 'hard' ? 1100 : 400);
  for (const m of new Set(tries)) {
    if (Date.now() > end) break;
    const n = make(s, r, m, true), all = legal(n, r);
    if (!all.length) continue;
    const v = new Search(r).root(n, all, d, 200)[0].v;
    if (v < low) { low = v; best = m; }
  }
  return best;
}
