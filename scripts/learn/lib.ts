/**
 * Shared parts of the Learn content pipeline (docs/spec.md 5.3): native Stockfish over UCI, expected points, the lichess
 * tablebase (one pass, cached on disk), and rules helpers. Runs  with vite-node.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { Position, sanOf } from '@rooq/rules';
import { expected, tacticOf, type Score } from '@rooq/review';
import { attackers, grid, sqIndex } from '../../packages/web/src/lib/learn/attacks';

export const SF = process.env.SF ?? homedir() + '/tools/sf/sf';
/** EP band inside which another move counts as just as good (spec 5.2) */
export const TOL = 0.03;
/** a claimed answer must be this far ahead of the first move outside the accepted set (spec 5.3 step 4) */
export const GAP = 0.1;

export interface PvLine { move: string; score: Score; ep: number; pv: string[]; depth: number }
export interface Search { fen: string; nodes: number; multipv: number; lines: PvLine[]; sf: string }

class Engine {
  private p: ChildProcessWithoutNullStreams;
  private buf = '';
  private waiters: ((l: string) => boolean)[] = [];
  name = '';
  constructor(threads: number, hash: number) {
    this.p = spawn(SF, [], { stdio: 'pipe' });
    this.p.stdout.setEncoding('utf8');
    this.p.stdout.on('data', (d: string) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (line.startsWith('id name ')) this.name = line.slice(8);
        this.waiters = this.waiters.filter((w) => !w(line));
      }
    });
    this.send('uci');
    this.send('setoption name Threads value ' + threads);
    this.send('setoption name Hash value ' + hash);
  }
  send(s: string) { this.p.stdin.write(s + '\n'); }
  until(test: (l: string) => boolean, each?: (l: string) => void): Promise<void> {
    return new Promise((res) => this.waiters.push((l) => { each?.(l); if (test(l)) { res(); return true; } return false; }));
  }
  async ready() { this.send('isready'); await this.until((l) => l === 'readyok'); }
  async search(fen: string, nodes: number, multipv: number): Promise<Search> {
    const pos = Position.fromFen(fen);
    const legal = pos.legalCodes().length;
    const mpv = Math.min(multipv, Math.max(1, legal));
    this.send('ucinewgame');
    this.send('setoption name MultiPV value ' + mpv);
    await this.ready();
    const best = new Map<number, PvLine>();
    this.send('position fen ' + fen);
    this.send('go nodes ' + nodes);
    await this.until((l) => l.startsWith('bestmove'), (l) => {
      if (!l.startsWith('info ') || !l.includes(' pv ') || l.includes(' bound ') || l.includes('lowerbound') || l.includes('upperbound')) return;
      const t = l.split(/\s+/);
      const g = (k: string) => t[t.indexOf(k) + 1];
      const k = +(g('multipv') ?? 1);
      const depth = +g('depth');
      const si = t.indexOf('score');
      const score: Score = t[si + 1] === 'mate' ? { mate: +t[si + 2] } : { cp: +t[si + 2] };
      const pv = t.slice(t.indexOf('pv') + 1);
      best.set(k, { move: pv[0], score, ep: expected(score), pv, depth });
    });
    const lines = [...best.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    return { fen, nodes, multipv: mpv, lines, sf: this.name };
  }
  quit() { this.send('quit'); }
}

/** A few engines side by side; jobs go to whichever is free. */
export class Pool {
  private free: Engine[] = [];
  private queue: ((e: Engine) => void)[] = [];
  constructor(n = 3, threads = 6, hash = 512) { for (let i = 0; i < n; i++) this.free.push(new Engine(threads, hash)); }
  async search(fen: string, nodes: number, multipv: number): Promise<Search> {
    const e = this.free.pop() ?? (await new Promise<Engine>((r) => this.queue.push(r)));
    try { return await e.search(fen, nodes, multipv); } finally { const w = this.queue.shift(); if (w) w(e); else this.free.push(e); }
  }
  quit() { for (const e of this.free) e.quit(); }
}

// ---------- tablebase (lichess API, Syzygy up to 7 pieces) ----------
const TB_CACHE = process.env.TB_CACHE ?? 'content/learn/tb-cache.json';
let tbCache: Record<string, TbResult> | null = null;
export interface TbMove { uci: string; san: string; category: string; dtz: number | null; dtm: number | null; checkmate: boolean; stalemate: boolean }
export interface TbResult { category: string; dtz: number | null; dtm: number | null; checkmate: boolean; stalemate: boolean; moves: TbMove[] }
let lastTb = 0;
export async function tablebase(fen: string): Promise<TbResult> {
  tbCache ??= existsSync(TB_CACHE) ? JSON.parse(readFileSync(TB_CACHE, 'utf8')) : {};
  const key = fen.split(' ').slice(0, 4).join(' ');
  if (tbCache![key]) return tbCache![key];
  for (let tries = 0; ; tries++) {
    const wait = lastTb + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastTb = Date.now();
    const r = await fetch('https://tablebase.lichess.ovh/standard?fen=' + encodeURIComponent(fen));
    if (r.status === 429 && tries < 5) { await new Promise((res) => setTimeout(res, 60_000)); continue; }
    if (!r.ok) throw new Error('tablebase ' + r.status + ' for ' + fen);
    const j = await r.json();
    const out: TbResult = { category: j.category, dtz: j.dtz, dtm: j.dtm, checkmate: j.checkmate, stalemate: j.stalemate, moves: j.moves.map((m: TbMove) => ({ uci: m.uci, san: m.san, category: m.category, dtz: m.dtz, dtm: m.dtm, checkmate: m.checkmate, stalemate: m.stalemate })) };
    tbCache![key] = out;
    writeFileSync(TB_CACHE, JSON.stringify(tbCache));
    return out;
  }
}
export const pieceCount = (fen: string) => fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;

// ---------- rules ----------
export function play(fen: string, uci: string): string {
  const pos = Position.fromFen(fen);
  const code = pos.legalCodes().find((c) => pos.uci(c) === uci || pos.uci(c) === uci.slice(0, 4) + (uci[4] ?? ''));
  if (code === undefined) throw new Error('illegal ' + uci + ' in ' + fen);
  pos.make(code);
  pos.commit();
  return pos.fen();
}
export function sanIn(fen: string, uci: string): string {
  const pos = Position.fromFen(fen);
  const code = pos.legalCodes().find((c) => pos.uci(c) === uci);
  if (code === undefined) throw new Error('illegal ' + uci + ' in ' + fen);
  return sanOf(pos, code);
}
export function legalUcis(fen: string): string[] {
  const pos = Position.fromFen(fen);
  return pos.legalCodes().map((c) => pos.uci(c));
}
export const turnOf = (fen: string) => (fen.split(' ')[1] === 'w' ? 'white' : 'black');

/**
 * Judge one position against a claimed answer. accepted: moves that count (the claim and anything within TOL of it);
 * ok: false with a reason when the claim is not the engine's best, or a move sits between TOL and GAP (ambiguous).
 * Mates: a line that mates in k accepts every move that mates in k or fewer; other moves are not "as good".
 */
export function judge(s: Search, claim: string, final: boolean): { ok: boolean; reason?: string; accepted: string[]; best: PvLine; claimLine?: PvLine; next?: PvLine } {
  const lines = s.lines;
  const best = lines[0];
  const cl = lines.find((l) => l.move === claim);
  if (!cl) return { ok: false, reason: 'claim ' + claim + ' not in the top ' + lines.length + ' (best ' + best.move + ')', accepted: [], best };
  const mateK = cl.score.mate !== undefined && cl.score.mate > 0 ? cl.score.mate : 0;
  const bestMate = best.score.mate !== undefined && best.score.mate > 0 ? best.score.mate : 0;
  if (bestMate && (!mateK || mateK > bestMate)) return { ok: false, reason: 'a faster mate exists: ' + best.move, accepted: [], best, claimLine: cl };
  if (!mateK && best.ep - cl.ep > TOL) return { ok: false, reason: 'claim is ' + (best.ep - cl.ep).toFixed(3) + ' EP below best ' + best.move, accepted: [], best, claimLine: cl };
  const accepted: string[] = [];
  let next: PvLine | undefined;
  for (const l of lines) {
    const lm = l.score.mate !== undefined && l.score.mate > 0 ? l.score.mate : 0;
    const same = mateK ? lm > 0 && lm <= mateK : !lm && Math.abs(cl.ep - l.ep) <= TOL || (lm > 0 && !mateK);
    if (same) accepted.push(l.move);
    else { next = l; break; }
  }
  if (!next && lines.length === s.multipv && s.multipv > 1 && accepted.length === lines.length) return { ok: false, reason: 'every line shown is within tolerance; widen the search', accepted, best, claimLine: cl };
  if (!mateK && next && cl.ep - next.ep < GAP) return { ok: false, reason: 'next move ' + next.move + ' only ' + (cl.ep - next.ep).toFixed(3) + ' EP behind (ambiguous)', accepted, best, claimLine: cl, next };
  if (!final && accepted.length > 1) return { ok: false, reason: 'other moves as good before the end of the line: ' + accepted.filter((m) => m !== claim).join(' '), accepted, best, claimLine: cl, next };
  return { ok: true, accepted, best, claimLine: cl, next };
}

// ---------- what a step claims ----------
const KIND: Record<string, string[]> = { fork: ['fork'], pin: ['pin'], skewer: ['skewer'], disc: ['discovered'] };
/** the tactic named by label shows up on one of your moves of the line (the idea detectors of packages/review) */
export function tacticAt(fen0: string, moves: string[], start: 0 | 1, label: string): number {
  let fen = fen0;
  for (let i = 0; i < moves.length; i++) {
    if (i >= start && (i - start) % 2 === 0) {
      const t = tacticOf(fen, moves.slice(i));
      if (t && (KIND[label] ?? [label]).includes(t.kind)) return i;
    }
    try { fen = play(fen, moves[i]); } catch { return -1; }
  }
  return -1;
}
export const labelOk = (fen: string, moves: string[], start: 0 | 1, label: string) => tacticAt(fen, moves, start, label) >= 0;

/**
 * What an opening line step's prompt asks for, as conditions every accepted move must meet (build and QA use the
 * same list, so "Develop a piece" never accepts a pawn move and "the first move of the Italian" accepts only e4):
 *   only        the line move and nothing else (a named opening, "Prepare d4")
 *   develop     a knight or bishop leaves its starting square        centre   a pawn to d4, e4, d5 or e5
 *   attack:sq   the moved piece attacks sq afterwards                 hit:role the moved piece attacks an enemy piece of that role
 *   guard:sq    more of your pieces defend sq than before             castle   castling
 *   pawn / piece / role:b   what moves                                 capture  a capture
 *   stopmate    afterwards the other side has no mate in 1
 */
export function promptNeeds(prompt: string): string[] {
  const p = prompt;
  const out: string[] = [];
  if (/\bItalian\b|^Prepare\b/i.test(p)) out.push('only');
  if (/\bdevelop\b|\bbring out a piece\b/i.test(p)) out.push('develop');
  if (/\bcentre\b/i.test(p)) out.push('centre');
  if (/\bcastle\b|make your king safe/i.test(p)) out.push('castle');
  if (/with a pawn\b/i.test(p)) out.push('pawn');
  if (/with a piece\b/i.test(p)) out.push('piece');
  if (/\bDevelop the bishop\b/i.test(p)) out.push('role:b');
  if (/\bstop the mate\b|\bstops? Q?x?[a-h]?[1-8]? ?mate\b/i.test(p)) out.push('stopmate');
  if (/(?:^|[.:] )Take the (pawn|piece|knight|bishop|rook|queen)\b/i.test(p)) out.push('capture');
  for (const m of p.matchAll(/(?<!(?:Black|White) )\b(?:attacks?|hits?) (?:the \w+ on )?([a-h][1-8])\b/gi)) out.push('attack:' + m[1]);
  for (const m of p.matchAll(/\b(?:attacks?|hits?) the (queen|rook|bishop|knight|pawn)\b(?! on)/gi)) out.push('hit:' + m[1].toLowerCase());
  for (const m of p.matchAll(/\b(?:guard|keep the pawn on) ([a-h][1-8])\b/gi)) out.push('guard:' + m[1]);
  return [...new Set(out)];
}
const HOME: Record<string, string[]> = { w: ['b1', 'g1', 'c1', 'f1'], b: ['b8', 'g8', 'c8', 'f8'] };
const ROLE_OF: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
/** the piece on to attacks square sq by itself (not through one behind it) */
function hitsSq(g: string[], from: number, sq: number): boolean {
  const w = g[from] !== '' && g[from] === g[from].toUpperCase();
  const n = attackers(g, sq, w).length;
  if (!n) return false;
  const one = g.slice(); one[from] = '';
  return attackers(one, sq, w).length < n;
}
/** does the move meet one condition (see promptNeeds) */
export function meets(fen: string, u: string, need: string): boolean {
  const [kind, arg] = need.split(':');
  const side = fen.split(' ')[1];
  const white = side === 'w';
  const g0 = grid(fen), from = u.slice(0, 2), to = u.slice(2, 4);
  const pc = g0[sqIndex(from)].toLowerCase();
  const f1 = play(fen, u), g1 = grid(f1);
  const castle = pc === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2;
  switch (kind) {
    case 'only': return true;
    case 'guard': { const i = sqIndex(arg); return g1[i] === g0[i] && attackers(g1, i, white).length > attackers(g0, i, white).length; }
    case 'develop': return (pc === 'n' || pc === 'b') && HOME[side].includes(from);
    case 'centre': return pc === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(to);
    case 'castle': return castle;
    case 'pawn': return pc === 'p';
    case 'piece': return pc !== 'p';
    case 'role': return pc === arg;
    case 'capture': return !!g0[sqIndex(to)] || (pc === 'p' && from[0] !== to[0]);
    case 'attack': return hitsSq(g1, sqIndex(to), sqIndex(arg));
    case 'hit': return g1.some((t, q) => t !== '' && (t === t.toUpperCase()) !== white && ROLE_OF[t.toLowerCase()] === arg && hitsSq(g1, sqIndex(to), q));
    case 'stopmate': return !legalUcis(f1).some((x) => Position.fromFen(play(f1, x)).isCheckmate());
    default: throw new Error('unknown need ' + need);
  }
}
/** every condition of a line step: its own need (comma separated) and what its prompt asks for */
export const lineNeeds = (prompt: string, need?: string): string[] => [...new Set([...(need ? need.split(',') : []), ...promptNeeds(prompt)])];
/** the legal moves that meet every condition ("only" is left to the caller: it keeps the line move alone) */
export function needMoves(fen: string, need: string | string[]): string[] {
  const list = (Array.isArray(need) ? need : need.split(',')).filter((n) => n && n !== 'only');
  return legalUcis(fen).filter((u) => list.every((n) => meets(fen, u, n)));
}

/**
 * The puzzle explanations, said the way a lesson says them: no repeat of the fork idea ("Only one can be saved"),
 * the side that wins named ("You win a rook" when it is you), the mate after a sacrifice named, no trailing "Mate in 2." after a line that already says mate,
 * and no "Qxd1# is mate" (mate said twice).
 */
export function learnWhy(lines: string[], side: string, mate?: string): string[] {
  let out = lines.map((l) => l.replace(/ Only one can be saved\./g, '').replace(/^The line wins /, side === 'You' ? 'You win ' : side + ' wins ').replace(/, and the king has no way out of the mate that follows\./, mate ? ', and ' + mate + ' is mate after the reply.' : ', and the king has no way out of the mate that follows.').replace(/ starts a forcing line that wins /g, ' forces its way to win ').replace(/([a-h][1-8](?:=[QRBN])?)# is mate/g, '$1 is mate').trim()).filter(Boolean);
  if (out.length > 1 && /^Mate in \d+\.$/.test(out.at(-1)!) && out.slice(0, -1).some((l) => /mate/i.test(l))) out = out.slice(0, -1);
  return out;
}
