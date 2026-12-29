/**
 * Build the Learn pack from content/learn/path.ts (docs/spec.md 5.3 steps 2 to 4): every position and answer checked
 * by native Stockfish (MultiPV, NODES nodes), the rules, or the lichess tablebase; puzzles picked from
 * content/learn/mined.json only when they pass. Writes packages/web/public/learn/v1/pack.json and a verification log
 * per lesson in content/learn/verify/. Searches and tablebase answers are cached on disk, so a run that hits its time
 * budget (BUDGET seconds, default 480) exits with code 3 and the next run carries on where it stopped.
 * Threadripper: npx vite-node scripts/learn/build.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Position, parseSanCode, sanOf } from '@rooq/rules';
import { expected } from '@rooq/review';
import { UNITS, ENDGAMES, START, type Src, type LessonSrc } from '../../content/learn/path';
import { Pool, judge, play, sanIn, tablebase, type Search, type PvLine, TOL, GAP, labelOk, learnWhy, needMoves, lineNeeds } from './lib';
import { lineMaterial, playLine } from '@rooq/review';
import { explain } from '../../packages/web/src/lib/puzzles/explain';
import { hangingSquares } from '../../packages/web/src/lib/learn/attacks';
import type { Pack, Lesson, Step, Unit, FindStep, Option, SprintItem, HangItem } from '../../packages/web/src/lib/learn/types';

export const NODES = +(process.env.NODES ?? 20_000_000);
const SHORT = Math.round(NODES / 10);
const BUDGET = +(process.env.BUDGET ?? 480) * 1000;
const T0 = Date.now();
/** a rule task's accepted moves must all be within this of the best move (they must not throw the game away) */
export const SANE = 0.1;
/** an opening line step: every move this close to the best counts as "also good" (wider than TOL, so engine noise between runs never turns a good move away) */
export const LINE_TOL = 0.06;

// ---------- cached engine ----------
const CACHE = 'content/learn/sf-cache.json';
const cache: Record<string, Search> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
let fresh = 0;
class Budget extends Error {}
let pool: Pool | null = null;
let engineName = '';
export async function search(fen: string, nodes: number, mpv: number): Promise<Search> {
  const key = nodes + '|' + mpv + '|' + fen;
  if (cache[key]) { engineName ||= cache[key].sf; return cache[key]; }
  if (Date.now() - T0 > BUDGET) throw new Budget('budget');
  pool ??= new Pool(+(process.env.ENGINES ?? 3), +(process.env.THREADS ?? 4), 256);
  const s = await pool.search(fen, nodes, mpv);
  engineName = s.sf;
  cache[key] = s;
  if (++fresh % 10 === 0) { saveCache(); console.log('searches', fresh, Math.round((Date.now() - T0) / 1000) + 's'); }
  return s;
}
function saveCache() { writeFileSync(CACHE, JSON.stringify(cache)); }

// ---------- helpers ----------
const h36 = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
function fenAfter(sans: string, from = START): { fen: string; before: string; last?: string } {
  const pos = Position.fromFen(from);
  let before = from, last: string | undefined;
  for (const s of sans.split(' ').filter(Boolean)) {
    const code = parseSanCode(pos, s);
    if (code === undefined || code < 0) throw new Error('bad SAN ' + s + ' in ' + sans);
    before = pos.fen();
    last = pos.uci(code);
    pos.make(code); pos.commit();
  }
  return { fen: pos.fen(), before, last };
}
function uciOf(fen: string, san: string): string {
  const pos = Position.fromFen(fen);
  const code = parseSanCode(pos, san);
  if (code === undefined || code < 0) throw new Error('bad SAN ' + san + ' in ' + fen);
  return pos.uci(code);
}
function legal(fen: string): { uci: string; code: number; pos: Position }[] {
  const pos = Position.fromFen(fen);
  return pos.legalCodes().map((code) => ({ uci: pos.uci(code), code, pos }));
}
const after = (fen: string, uci: string) => play(fen, uci);
function mates(fen: string): string[] {
  return legal(fen).filter(({ uci }) => { const p = Position.fromFen(after(fen, uci)); return p.isCheckmate(); }).map((m) => m.uci);
}
/** expected points for the side that just moved, from a search of the position after its move */
const epAfter = (s: Search) => 1 - s.lines[0].ep;
const lineLog = (fen: string, ls: PvLine[]) => ls.map((l) => ({ move: sanIn(fen, l.move), score: l.score, ep: +l.ep.toFixed(3), depth: l.depth }));
const sqColor = (s: string) => ((s.charCodeAt(0) - 96 + +s[1]) % 2 === 0 ? 'dark' : 'light');

interface Log { id: string; t: string; fen: string; verdict: 'ok' | 'fail'; notes: string[]; claim?: string[]; accepted?: string[][]; lines?: unknown[] }
class Fail extends Error {}

// ---------- rule goals ----------
function goalMoves(fen: string, goal: string): string[] {
  const [kind, arg] = goal.split(':');
  return legal(fen).filter(({ uci, code, pos }) => {
    const to = uci.slice(2, 4), from = uci.slice(0, 2);
    const piece = pos.pieceAt(from);
    const target = pos.pieceAt(to);
    const flag = (code >> 15) & 3;
    const next = Position.fromFen(after(fen, uci));
    switch (kind) {
      case 'capture': return (!!target && target.color !== piece?.color && to === arg) || (flag === 2 && to === arg);
      case 'to': return to === arg || (flag === 3 && ((arg === 'g1' || arg === 'g8') ? uci[2] > from[0] : uci[2] < from[0]));
      case 'check': return next.inCheck();
      case 'mate': return next.isCheckmate();
      case 'king': return piece?.role === 'king';
      case 'castle': return flag === 3;
      case 'promote': return uci.length === 5 && (!arg || uci[4] === arg);
      case 'ep': return flag === 2;
      case 'centre': return piece?.role === 'pawn' && ['d4', 'e4', 'd5', 'e5'].includes(to);
      case 'san': return sanOf(pos, code) === arg;
      default: throw new Error('unknown goal ' + goal);
    }
  }).map((m) => m.uci);
}

// ---------- steps ----------
async function ruleStep(id: string, fen: string, goal: string, prompt: string, why: string[] | undefined, flip: boolean | undefined, log: Log[], claims?: string[]): Promise<Step> {
  const st = await ruleStep0(id, fen, goal, prompt, why, flip, log);
  return claims ? { ...st, claims } : st;
}
async function ruleStep0(id: string, fen: string, goal: string, prompt: string, why: string[] | undefined, flip: boolean | undefined, log: Log[]): Promise<Step> {
  const acc = goalMoves(fen, goal);
  const L: Log = { id, t: 'rule', fen, verdict: 'ok', notes: ['goal ' + goal + ': ' + acc.map((u) => sanIn(fen, u)).join(' ')] };
  log.push(L);
  if (!acc.length) { L.verdict = 'fail'; throw new Fail(id + ': no move meets ' + goal); }
  if (fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length <= 7) {
    // few pieces: the tablebase says exactly whether each move keeps the result
    const r0 = (await tablebase(fen)).category;
    for (const u of acc) {
      const c = (await tablebase(after(fen, u))).category;
      L.notes.push(sanIn(fen, u) + ': tablebase ' + r0 + ' before, ' + c + ' for the other side after');
      if (r0 === 'win' ? c !== 'loss' : r0 === 'draw' ? c === 'win' : false) { L.verdict = 'fail'; throw new Fail(id + ': ' + sanIn(fen, u) + ' meets the goal but throws the result away'); }
    }
    L.claim = [acc[0]]; L.accepted = [acc];
    return { t: 'find', id, fen, start: 0, moves: [acc[0]], ...(acc.length > 1 ? { alts: acc.slice(1) } : {}), prompt, goal, ...(why ? { why } : {}), ...(flip ? { flip } : {}) };
  }
  const root = await search(fen, NODES, 1);
  const best = root.lines[0];
  L.lines = lineLog(fen, root.lines);
  const evs = await Promise.all(acc.map((u) => search(after(fen, u), SHORT, 1)));
  // the best move judged the same way (a search of the position after it), so shallow and deep scores are not mixed
  const bestS = await search(after(fen, best.move), SHORT, 1);
  const bestEp = Math.max(bestS.lines.length ? epAfter(bestS) : 1, ...evs.map((s, i) => (s.lines.length ? epAfter(s) : Position.fromFen(after(fen, acc[i])).isCheckmate() ? 1 : 0.5)));
  for (const [ui, u] of acc.entries()) {
    const s = evs[ui];
    const ep = s.lines.length ? epAfter(s) : (Position.fromFen(after(fen, u)).isCheckmate() ? 1 : 0.5);
    L.notes.push(sanIn(fen, u) + ' ' + ep.toFixed(3) + ' (best ' + sanIn(fen, best.move) + ' ' + best.ep.toFixed(3) + ')');
    if (bestEp - ep > SANE) { L.verdict = 'fail'; throw new Fail(id + ': ' + sanIn(fen, u) + ' meets the goal but is ' + (bestEp - ep).toFixed(3) + ' EP below ' + sanIn(fen, best.move)); }
  }
  L.claim = [acc[0]]; L.accepted = [acc];
  return { t: 'find', id, fen, start: 0, moves: [acc[0]], ...(acc.length > 1 ? { alts: acc.slice(1) } : {}), prompt, goal, ...(why ? { why } : {}), ...(flip ? { flip } : {}) };
}

/** a line of moves (yours, theirs, yours...) from fen; start 1: moves[0] is theirs */
async function lineCheck(id: string, fen0: string, moves: string[], start: 0 | 1, log: Log, nodes = NODES): Promise<{ alts: string[]; lines: unknown[] }> {
  let fen = start ? after(fen0, moves[0]) : fen0;
  let alts: string[] = [];
  const out: unknown[] = [];
  for (let i = start; i < moves.length; i += 2) {
    const final = i >= moves.length - 2;
    const s = await search(fen, nodes, 5);
    out.push({ fen, lines: lineLog(fen, s.lines) });
    const nextFen = after(fen, moves[i]);
    if (final && Position.fromFen(nextFen).isCheckmate()) {
      alts = mates(fen).filter((m) => m !== moves[i]);
      log.claim!.push(moves[i]); log.accepted!.push([moves[i], ...alts]);
      break;
    }
    const j = judge(s, moves[i], final);
    if (!j.ok) throw new Fail(id + ' ply ' + i + ': ' + j.reason);
    log.claim!.push(moves[i]); log.accepted!.push(j.accepted);
    if (final) alts = j.accepted.filter((m) => m !== moves[i]);
    fen = nextFen;
    if (i + 1 < moves.length) fen = after(fen, moves[i + 1]);
  }
  return { alts, lines: out };
}

async function findStep(id: string, fen: string, start: 0 | 1, moves: string[], prompt: string, why: string[] | undefined, flip: boolean | undefined, log: Log[], src?: string): Promise<FindStep> {
  const L: Log = { id, t: 'find', fen, verdict: 'ok', notes: [], claim: [], accepted: [] };
  log.push(L);
  try {
    const r = await lineCheck(id, fen, moves, start, L);
    L.lines = r.lines;
    return { t: 'find', id, fen, start, moves, ...(r.alts.length ? { alts: r.alts } : {}), prompt, ...(why ? { why } : {}), ...(flip ? { flip } : {}), ...(src ? { src } : {}) };
  } catch (e) { L.verdict = 'fail'; L.notes.push(String((e as Error).message)); throw e; }
}

async function lineStep(id: string, afterSans: string, move: string, prompt: string, why: string[] | undefined, flip: boolean | undefined, log: Log[], need?: string): Promise<FindStep> {
  const a = fenAfter(afterSans);
  const fen = a.fen;
  const mu = uciOf(fen, move);
  const L: Log = { id, t: 'line', fen, verdict: 'ok', notes: [], claim: [mu] };
  log.push(L);
  let s = await search(fen, NODES, 8);
  if (s.lines.every((l) => s.lines[0].ep - l.ep <= LINE_TOL) && s.lines.length === 8) s = await search(fen, NODES, 16);
  const best = s.lines[0];
  let acc = s.lines.filter((l) => best.ep - l.ep <= LINE_TOL).map((l) => l.move);
  // what the prompt asks for limits the moves that count ("Develop a piece" takes no pawn move, a named opening only its move)
  const needs = lineNeeds(prompt, need);
  if (needs.length) { const ok = new Set(needMoves(fen, needs)); acc = acc.filter((u) => ok.has(u) && (!needs.includes('only') || u === mu)); L.notes.push('needs ' + needs.join(',') + ': ' + acc.map((u) => sanIn(fen, u)).join(' ')); }
  L.lines = lineLog(fen, s.lines);
  L.accepted = [acc];
  if (!acc.includes(mu)) {
    const ml = s.lines.find((l) => l.move === mu);
    L.verdict = 'fail';
    throw new Fail(id + ': line move ' + move + ' is ' + (ml ? (best.ep - ml.ep).toFixed(3) + ' EP' : 'not in the top ' + s.lines.length) + ' below ' + sanIn(fen, best.move));
  }
  if (acc.length === s.lines.length) L.notes.push('every line searched is within tolerance; accepted list may be short');
  const alts = acc.filter((m) => m !== mu);
  const base = a.last ? { fen: a.before, start: 1 as const, moves: [a.last, mu] } : { fen, start: 0 as const, moves: [mu] };
  const needOut = needs.filter((n) => n !== 'only').join(',');
  return { t: 'find', id, ...base, ...(alts.length ? { alts } : {}), prompt, line: true, ...(needOut ? { need: needOut } : {}), ...(why ? { why } : {}), ...(flip ? { flip } : {}) };
}

async function chooseStep(id: string, fen: string, prompt: string, opts: { text: string; ok: boolean; why: string; rule?: string; san?: string }[], shapes: string[] | undefined, flip: boolean | undefined, log: Log[], extra: { coords?: boolean; claims?: string[] } = {}): Promise<Step> {
  const L: Log = { id, t: 'choose', fen, verdict: 'ok', notes: [] };
  log.push(L);
  const pos = Position.fromFen(fen);
  const out: Option[] = [];
  const evals: { o: (typeof opts)[0]; ep: number; cp: number }[] = [];
  for (const o of opts) {
    let truth: boolean | undefined;
    if (o.rule) {
      const [k, a] = o.rule.split(':');
      if (k === 'light' || k === 'dark') truth = sqColor(a) === k;
      else if (k === 'same' || k === 'differ') truth = (sqColor(a.slice(0, 2)) === sqColor(a.slice(2, 4))) === (k === 'same');
      else if (k === 'mate') truth = pos.isCheckmate();
      else if (k === 'stalemate') truth = pos.isStalemate();
      else if (k === 'none') truth = !pos.isCheckmate() && !pos.isStalemate();
      else if (k === 'legal' || k === 'illegal') truth = legal(fen).some((m) => m.uci === a) === (k === 'legal');
      else if (k === 'tb') { const t = await tablebase(fen); truth = t.category === a; L.notes.push('tablebase: ' + t.category + ' (dtz ' + t.dtz + ', dtm ' + t.dtm + ')'); }
      else throw new Error('unknown rule ' + o.rule);
      L.notes.push(o.text + ': rule ' + o.rule + ' is ' + truth);
      if (truth !== o.ok) { L.verdict = 'fail'; throw new Fail(id + ': option "' + o.text + '" says ' + o.ok + ' but ' + o.rule + ' is ' + truth); }
      out.push({ text: o.text, ok: o.ok, why: o.why, rule: o.rule });
    } else if (o.san) {
      const u = uciOf(fen, o.san);
      const s = await search(after(fen, u), NODES, 1);
      const sc = s.lines[0]?.score;
      const ep = s.lines.length ? epAfter(s) : 1;
      const cp = sc ? (sc.mate !== undefined ? (sc.mate > 0 ? -10000 : 10000) : -(sc.cp ?? 0)) : 10000;
      evals.push({ o, ep, cp });
      L.notes.push(o.san + ': ' + ep.toFixed(3) + ' EP, ' + cp + ' cp');
      out.push({ text: o.text, ok: o.ok, why: o.why, uci: u });
    }
  }
  if (evals.length) {
    const okBest = Math.max(...evals.filter((e) => e.o.ok).map((e) => e.ep));
    const top = Math.max(...evals.map((e) => e.ep));
    for (const e of evals) {
      if (e.o.ok && top - e.ep > TOL) { L.verdict = 'fail'; throw new Fail(id + ': "' + e.o.text + '" is marked right but is ' + (top - e.ep).toFixed(3) + ' EP below the best option'); }
      if (!e.o.ok && okBest - e.ep < GAP) { L.verdict = 'fail'; throw new Fail(id + ': "' + e.o.text + '" is marked wrong but is only ' + (okBest - e.ep).toFixed(3) + ' EP below'); }
    }
  }
  return { t: 'choose', id, fen, prompt, options: out, ...(shapes ? { shapes } : {}), ...(flip ? { flip } : {}), ...(extra.coords === false ? { coords: false } : {}), ...(extra.claims ? { claims: extra.claims } : {}) };
}

/** walk the tablebase's best line until the goal; returns your moves to the goal */
async function tbWalk(fen: string, goal: string, me: 'w' | 'b'): Promise<number> {
  let f = fen, mine = 0;
  for (let ply = 0; ply < 200; ply++) {
    const t = await tablebase(f);
    if (!t.moves.length) return mine;
    const m = t.moves[0];
    const meToMove = f.split(' ')[1] === me;
    const pieces = (x: string) => x.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
    const nf = after(f, m.uci);
    if (meToMove) {
      mine++;
      if (goal === 'mate' && m.checkmate) return mine;
      if (goal === 'promote' && m.uci.length === 5) return mine;
      if (goal === 'win' && pieces(nf) < pieces(f)) return mine;
    }
    f = nf;
  }
  throw new Error('tablebase walk did not reach ' + goal);
}

async function playStep(id: string, src: Extract<Src, { t: 'play' }>, log: Log[]): Promise<Step> {
  const L: Log = { id, t: 'play', fen: src.fen, verdict: 'ok', notes: [] };
  log.push(L);
  const t = await tablebase(src.fen);
  const want = src.goal === 'draw' ? 'draw' : 'win';
  L.notes.push('tablebase: ' + t.category + ', dtz ' + t.dtz + ', dtm ' + t.dtm);
  if (t.category !== want) { L.verdict = 'fail'; throw new Fail(id + ': tablebase says ' + t.category + ', the task needs ' + want); }
  const me = src.fen.split(' ')[1] as 'w' | 'b';
  let best: number | undefined, limit = src.limit ?? 0;
  if (src.goal !== 'draw') {
    best = await tbWalk(src.fen, src.goal, me);
    limit = src.limit ?? best + (src.slack ?? 10);
    L.notes.push('best play reaches the goal in ' + best + ' moves; limit ' + limit);
  } else {
    const losing = t.moves.filter((m) => m.category === 'win').map((m) => m.san);
    L.notes.push('moves that lose: ' + (losing.join(' ') || 'none') + '; holding moves: ' + t.moves.filter((m) => m.category === 'draw').map((m) => m.san).join(' '));
    if (!losing.length) L.notes.push('no first move loses: the test starts later');
  }
  return { t: 'play', id, fen: src.fen, prompt: src.prompt, goal: src.goal, limit, ...(best ? { best } : {}), ...(src.why ? { why: src.why } : {}), ...(src.flip ? { flip: true } : {}) };
}

// ---------- puzzles ----------
interface Mined { id: string; fen: string; moves: string[]; rating: number; plays: number; pop: number; themes: string[]; game: string }
const mined: Record<string, Mined[]> = JSON.parse(readFileSync('content/learn/mined.json', 'utf8')).buckets;
const used = new Set<string>();
const rejected: Record<string, string> = {};

function whyOf(p: Mined): string[] | undefined {
  const w = explain({ id: p.id, fen: p.fen, moves: p.moves, start: 1, rating: p.rating, rd: 0, themes: p.themes, plays: p.plays });
  if (!w?.lines.length) return undefined;
  // the mating move at the end of the line, named in "and Ba6 is mate after the reply"
  let f = p.fen;
  for (const m of p.moves.slice(0, -1)) f = after(f, m);
  const last = sanIn(f, p.moves.at(-1)!);
  const out = learnWhy(w.lines, 'You', last.endsWith('#') ? last.slice(0, -1) : undefined);
  return out.length ? out : undefined;
}
/** the tactic a bucket teaches: picks from it must show it (the idea detectors, on one of your moves) */
const LABEL: Record<string, string> = { fork: 'fork', pin: 'pin', skewer: 'skewer', disc: 'disc' };

async function pickSteps(src: Extract<Src, { t: 'pick' }>, log: Log[]): Promise<Step[]> {
  const out: Step[] = [];
  const list = mined[src.bucket];
  if (!list) throw new Error('no bucket ' + src.bucket);
  const label = src.label ?? LABEL[src.bucket];
  const fits = (p: Mined) => {
    if (used.has(p.id) || rejected[p.id]) return false;
    if (label && !labelOk(p.fen, p.moves, 1, label)) return false;
    if (!src.mover) return true;
    const role = Position.fromFen(after(p.fen, p.moves[0])).pieceAt(p.moves[1].slice(0, 2))?.role;
    return !!role && src.mover.includes(role);
  };
  const check = async (p: Mined) => {
    const isMate = p.themes.includes('mateIn1') || p.themes.includes('mateIn2');
    const L: Log = { id: p.id, t: 'pick', fen: p.fen, verdict: 'ok', notes: ['lichess ' + p.id + ', rated ' + p.rating + ', ' + p.themes.join(' ')], claim: [], accepted: [] };
    try {
      const r = await lineCheck(p.id, p.fen, p.moves, 1, L, isMate ? SHORT : NODES);
      L.lines = r.lines;
      return { p, L, r };
    } catch (e) {
      if (e instanceof Budget) throw e;
      rejected[p.id] = (e as Error).message;
      return null;
    }
  };
  // candidates in batches, checked side by side; the first ones that pass (in bucket order) are used
  let at = 0;
  while (out.length < src.n && at < list.length) {
    const batch: Mined[] = [];
    while (batch.length < src.n - out.length + 3 && at < list.length) { const p = list[at++]; if (fits(p)) batch.push(p); }
    const rs = await Promise.all(batch.map(check));
    for (const x of rs) {
      if (!x || out.length >= src.n) continue;
      used.add(x.p.id);
      log.push(x.L);
      const why = whyOf(x.p);
      out.push({ t: 'find', id: x.p.id, fen: x.p.fen, start: 1, moves: x.p.moves, ...(x.r.alts.length ? { alts: x.r.alts } : {}), prompt: src.prompt ?? 'Find the best move.', ...(why ? { why } : {}), ...(label ? { idea: label } : {}), src: x.p.id });
    }
  }
  if (out.length < src.n) throw new Fail('bucket ' + src.bucket + ' ran out: ' + out.length + ' of ' + src.n);
  return out;
}

/** "which move is safe?" from a puzzle: the move that set it up is the unsafe one */
async function blunderSteps(src: Extract<Src, { t: 'blunder' }>, log: Log[]): Promise<Step[]> {
  const out: Step[] = [];
  for (const p of mined[src.bucket]) {
    if (out.length >= src.n) break;
    if (used.has(p.id) || rejected[p.id]) continue;
    const fen = p.fen;
    const L: Log = { id: 'b-' + p.id, t: 'blunder', fen, verdict: 'ok', notes: ['lichess ' + p.id + ' (the position before the puzzle)'] };
    try {
      const root = await search(fen, NODES, 3);
      const best = root.lines[0];
      if (best.move === p.moves[0]) throw new Fail('the blunder is the best move');
      const bad = p.moves[0];
      const badS = await search(after(fen, bad), NODES, 1);
      const badEp = epAfter(badS);
      if (best.ep - badEp < GAP + 0.1) throw new Fail('the puzzle move is not clearly worse');
      // a second unsafe move: same piece first, then captures, then anything; must be clearly worse too
      const pos = Position.fromFen(fen);
      const role = pos.pieceAt(bad.slice(0, 2))?.role;
      const cands = legal(fen).map((m) => m.uci).filter((u) => u !== bad && u !== best.move)
        .sort((a, b) => +(pos.pieceAt(b.slice(0, 2))?.role === role) - +(pos.pieceAt(a.slice(0, 2))?.role === role) || +!!pos.pieceAt(b.slice(2, 4)) - +!!pos.pieceAt(a.slice(2, 4)) || (a < b ? -1 : 1));
      let third: { u: string; ep: number; reply: string; cp: number } | undefined;
      const evs = await Promise.all(cands.slice(0, 8).map(async (u) => ({ u, s: await search(after(fen, u), SHORT, 1) })));
      for (const { u, s } of evs) {
        if (!s.lines.length) continue;
        const ep = epAfter(s);
        if (best.ep - ep >= GAP + 0.1 && s.lines[0].pv[0]) { third = { u, ep, reply: s.lines[0].pv[0], cp: s.lines[0].score.cp ?? 0 }; break; }
      }
      if (!third) throw new Fail('no second unsafe move');
      const w = whyOf(p);
      const bSan = sanIn(fen, bad), bestSan = sanIn(fen, best.move), tSan = sanIn(fen, third.u);
      const replySan = sanIn(after(fen, bad), p.moves[1]);
      const tReply = sanIn(after(fen, third.u), third.reply);
      const mover = fen.split(' ')[1] === 'w' ? 'white' : 'black';
      const them = mover === 'white' ? 'Black' : 'White';
      const tf = after(fen, third.u);
      const tLine = playLine(tf, (evs.find((e) => e.u === third.u)?.s.lines[0]?.pv ?? [third.reply]).slice(0, 8), false, 8);
      const tMat = tLine.length ? lineMaterial(tLine, mover === 'white' ? 'black' : 'white', tLine.length) : null;
      const NAMES: Record<string, string> = { p: 'a pawn', n: 'a knight', b: 'a bishop', r: 'a rook', q: 'the queen' };
      const tMates = tLine.some((x) => x.san.endsWith('#'));
      const tWins = tMates ? (tReply.endsWith('#') ? 'is mate.' : 'mates soon after.') : tMat && tMat.net >= 2 && tMat.won.length === 1 ? 'wins ' + (NAMES[tMat.won[0]] ?? 'material') + '.' : tMat && tMat.net >= 2 ? 'wins material.' : 'leaves ' + them + ' better off.';
      // the puzzle after the bad move is solved by the other side: its line is theirs
      const bWhy = learnWhy(w ?? [], them)[0];
      const opts: Option[] = [
        { text: bestSan, ok: true, why: bestSan + ' keeps everything safe.', uci: best.move },
        { text: bSan, ok: false, why: 'After ' + bSan + ', ' + (bWhy ?? replySan + ' wins material.'), uci: bad, reply: p.moves[1] },
        { text: tSan, ok: false, why: 'After ' + tSan + ', ' + tReply.replace(/#$/, '') + ' ' + tWins, uci: third.u, reply: third.reply },
      ];
      // a fixed shuffle so the safe move is not always first
      const k = parseInt(h36(p.id), 36) % 3;
      const order = [opts[(0 + k) % 3], opts[(1 + k) % 3], opts[(2 + k) % 3]];
      L.notes.push('best ' + bestSan + ' ' + best.ep.toFixed(3) + '; ' + bSan + ' ' + badEp.toFixed(3) + '; ' + tSan + ' ' + third.ep.toFixed(3));
      L.lines = lineLog(fen, root.lines);
      used.add(p.id);
      log.push(L);
      const side = fen.split(' ')[1] === 'w' ? 'White' : 'Black';
      out.push({ t: 'choose', id: 'b-' + p.id, fen, prompt: side + ' to move. Which move is safe?', options: order, ...(side === 'Black' ? { flip: true } : {}) });
    } catch (e) {
      if (e instanceof Budget) throw e;
      rejected[p.id] = (e as Error).message;
    }
  }
  if (out.length < src.n) throw new Fail('bucket ' + src.bucket + ' ran out of blunder questions: ' + out.length + ' of ' + src.n);
  return out;
}

// ---------- lessons ----------
async function lesson(ls: LessonSrc, warm = false): Promise<{ lesson: Lesson; log: Log[] }> {
  const log: Log[] = [];
  const steps: Step[] = [];
  for (const s of ls.steps) {
    const fenOf = () => (s as { after?: string }).after !== undefined ? fenAfter((s as { after: string }).after).fen : (s as { fen?: string }).fen!;
    const id = (k: string) => ls.id.split('-')[0] + '-' + h36(ls.id + '|' + k).slice(0, 6);
    switch (s.t) {
      case 'idea': { const fen = fenOf(); Position.fromFen(fen); steps.push({ t: 'idea', id: id('idea' + fen + s.text[0]), fen, text: s.text, ...(s.shapes ? { shapes: s.shapes } : {}), ...(s.flip ? { flip: true } : {}), ...(s.claims ? { claims: s.claims } : {}), ...(s.seq ? { seq: true } : {}), ...(s.zone ? { zone: s.zone } : {}), ...(s.coords === false ? { coords: false } : {}) }); break; }
      case 'tap': { const fen = s.fen ?? '4k3/8/8/8/8/8/8/4K3 w - - 0 1'; steps.push({ t: 'squares', id: id('tap' + fen + s.prompt), fen, prompt: s.prompt, squares: s.squares, ...(s.flip ? { flip: true } : {}), ...(s.coords === false ? { coords: false } : {}) }); log.push({ id: id('tap' + fen + s.prompt), t: 'tap', fen, verdict: 'ok', notes: ['named squares: ' + s.squares.join(' ')] }); break; }
      case 'dests': {
        const pos = Position.fromFen(s.fen);
        const sq = [...new Set(pos.dests().get(s.of) ?? [])].sort();
        if (!sq.length) throw new Fail(ls.id + ': no moves from ' + s.of);
        const sid = id('dests' + s.fen + s.of);
        log.push({ id: sid, t: 'dests', fen: s.fen, verdict: 'ok', notes: ['rules: ' + s.of + ' reaches ' + sq.join(' ')] });
        steps.push({ t: 'squares', id: sid, fen: s.fen, prompt: s.prompt, squares: sq, shapes: [s.of], of: s.of, ...(s.why ? { why: s.why } : {}) });
        break;
      }
      case 'rule': { const fen = fenOf(); steps.push(await ruleStep(id('rule' + fen + s.goal), fen, s.goal, s.prompt, s.why, s.flip, log, s.claims)); break; }
      case 'find': {
        let fen: string, start: 0 | 1 = 0, moves: string[];
        if (s.after !== undefined) {
          const a = fenAfter(s.after);
          const mine = s.moves.split(' ').filter(Boolean);
          const ucis: string[] = [];
          let f = a.fen;
          for (const m of mine) { const u = uciOf(f, m); ucis.push(u); f = after(f, u); }
          fen = a.before; start = 1; moves = [a.last!, ...ucis];
        } else {
          fen = s.fen!;
          moves = [];
          let f = fen;
          for (const m of s.moves.split(' ').filter(Boolean)) { const u = uciOf(f, m); moves.push(u); f = after(f, u); }
        }
        steps.push(await findStep(id('find' + fen + s.moves), fen, start, moves, s.prompt, s.why, s.flip, log));
        break;
      }
      case 'line': steps.push(await lineStep(id('line' + s.after + '|' + s.move), s.after, s.move, s.prompt, s.why, s.flip, log, s.need)); break;
      case 'choose': { const fen = fenOf(); steps.push(await chooseStep(id('choose' + fen + s.prompt), fen, s.prompt, s.options, s.shapes, s.flip, log, { coords: s.coords, claims: s.claims })); break; }
      case 'pick': if (!warm) steps.push(...(await pickSteps(s, log))); break;
      case 'blunder': if (!warm) steps.push(...(await blunderSteps(s, log))); break;
      case 'play': steps.push(await playStep(id('play' + s.fen + s.goal), s, log)); break;
    }
  }
  return { lesson: { id: ls.id, title: ls.title, about: ls.about, ...(ls.check ? { check: true } : {}), steps }, log };
}

async function drills(): Promise<{ mate1: SprintItem[]; hang: HangItem[]; log: Log[] }> {
  const log: Log[] = [];
  const mate1: SprintItem[] = [];
  for (const p of mined.mate1) {
    if (mate1.length >= 150) break;
    if (used.has(p.id)) continue;
    const fen = after(p.fen, p.moves[0]);
    const ms = mates(fen);
    if (!ms.includes(p.moves[1])) continue;
    const s = await search(fen, 300_000, 1);
    const ok = s.lines[0]?.score.mate === 1;
    log.push({ id: 'm-' + p.id, t: 'sprint', fen, verdict: ok ? 'ok' : 'fail', notes: ['mates: ' + ms.map((u) => sanIn(fen, u)).join(' '), 'stockfish: ' + JSON.stringify(s.lines[0]?.score)] });
    if (ok) mate1.push({ fen, mates: ms, src: p.id });
  }
  const hang: HangItem[] = [];
  for (const p of [...mined.hang1, ...mined.hang2]) {
    if (hang.length >= 80) break;
    const fen = after(p.fen, p.moves[0]);
    const hs = hangingSquares(fen);
    if (!hs.length || hs.length > 3) continue;
    log.push({ id: 'h-' + p.id, t: 'hang', fen, verdict: 'ok', notes: ['hanging (rules): ' + hs.join(' ')] });
    hang.push({ fen, hanging: hs, src: p.id });
  }
  return { mate1, hang, log };
}

async function main() {
  mkdirSync('content/learn/verify', { recursive: true });
  mkdirSync('packages/web/public/learn/v1', { recursive: true });
  const units: Unit[] = [];
  const endgames: Lesson[] = [];
  const failures: string[] = [];
  const counts = { lessons: 0, steps: 0, positions: 0 };
  const run = async (ls: LessonSrc) => {
    try {
      const r = await lesson(ls);
      writeFileSync('content/learn/verify/' + ls.id + '.json', JSON.stringify({ lesson: ls.id, title: ls.title, engine: engineName, nodes: NODES, tolerance: TOL, gap: GAP, sane: SANE, steps: r.log }, null, 1));
      counts.lessons++; counts.steps += r.lesson.steps.length;
      counts.positions += r.lesson.steps.filter((s) => s.t !== 'idea').length;
      return r.lesson;
    } catch (e) {
      if (e instanceof Budget) throw e;
      failures.push(ls.id + ': ' + (e as Error).message);
      return null;
    }
  };
  try {
    // warm the cache: every step that does not pick puzzles, all lessons side by side
    const warm = await Promise.allSettled([...UNITS.flatMap((u) => u.lessons), ...ENDGAMES].map((ls) => lesson(ls, true)));
    if (warm.some((w) => w.status === 'rejected' && w.reason instanceof Budget)) throw new Budget('budget');
    for (const u of UNITS) {
      const lessons: Lesson[] = [];
      for (const ls of u.lessons) { const l = await run(ls); if (l) lessons.push(l); }
      units.push({ id: u.id, n: u.n, title: u.title, about: u.about, lessons });
    }
    for (const ls of ENDGAMES) { const l = await run(ls); if (l) endgames.push(l); }
    const d = await drills();
    writeFileSync('content/learn/verify/drills.json', JSON.stringify({ engine: engineName, steps: d.log }, null, 1));
    const pack: Pack = { v: 1, built: new Date().toISOString(), engine: engineName, units, endgames, drills: { mate1: d.mate1, hang: d.hang } };
    writeFileSync('packages/web/public/learn/v1/pack.json', JSON.stringify(pack));
    writeFileSync('content/learn/rejected.json', JSON.stringify(rejected, null, 1));
    saveCache();
    pool?.quit();
    console.log('lessons', counts.lessons, 'steps', counts.steps, 'positions', counts.positions, 'sprint', d.mate1.length, 'hang', d.hang.length, 'rejected puzzles', Object.keys(rejected).length);
    if (failures.length) { console.log('FAILURES\n' + failures.join('\n')); process.exit(1); }
    process.exit(0);
  } catch (e) {
    saveCache();
    pool?.quit();
    if (e instanceof Budget) { console.log('budget reached after', fresh, 'searches; run again to carry on'); process.exit(3); }
    throw e;
  }
}
void main();
