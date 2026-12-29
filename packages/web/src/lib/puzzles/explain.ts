/**
 * Why a puzzle's answer works, in one or two plain lines, from the coach's idea detectors (packages/review). The
 * detectors only claim what the board and the solution line prove; when none is sure, the line says what the
 * solution wins or that it mates, and nothing more.
 */
import { ideasOf, lineMaterial, lineSan, playLine, type Idea } from '@rooq/review';
import type { Puzzle } from './data';
import { puzzleView } from './util';
import { mainTheme, themeName } from './themes';

const ART: Record<string, string> = { pawn: 'a pawn', knight: 'a knight', bishop: 'a bishop', rook: 'a rook', queen: 'the queen' };
const NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
/** "Qxf7#" without its mate sign, for "stops Qxf7, which would be mate" */
const bare = (s: string) => s.replace(/[#+]$/, '');
const the = (s: string) => (s === 'king' ? 'the king' : 'the ' + s);

function said(i: Idea, san: string): string | undefined {
  const s = i.slots;
  switch (i.key) {
    case 'checkmate': return san + ' is mate.';
    case 'sacrificeMate': return san + ' gives up ' + (ART[s.role] ?? 'a piece') + ', and the king has no way out of the mate that follows.';
    case 'sacrifice': return san + ' gives up ' + (ART[s.role] ?? 'a piece') + ' to win more back.';
    case 'fork': return san + ' hits ' + the(s.t1) + ' and ' + the(s.t2) + ' at once. Only one can be saved.';
    case 'pinKing': return san + ' pins ' + the(s.pinned) + ' to the king, so it cannot move.';
    case 'pin': return san + ' pins ' + the(s.pinned) + '. If it moves, ' + the(s.behind) + ' falls.';
    case 'skewer': return san + ' attacks ' + the(s.front) + '. Once it moves, ' + the(s.back) + ' behind it falls.';
    case 'discCheck': return san + ' moves out of the way, and the ' + s.piece + ' behind it gives check.';
    case 'disc': return san + ' moves out of the way, and the ' + s.piece + ' behind it now attacks ' + the(s.target) + '.';
    case 'doubleCheck': return san + ' checks with two pieces. Only a king move answers that.';
    case 'trapped': return san + ' leaves ' + the(s.target) + ' with no safe square.';
    case 'freePiece': return san + ' wins ' + the(s.target) + '. Nothing defends it.';
    case 'winsExchange': return san + ' wins ' + the(s.target) + ' for a smaller piece.';
    case 'wins': return san + ' wins ' + the(s.target) + '.';
    case 'promotes': return san + ' makes a new ' + s.role + '.';
    case 'checkWins': return san + ' starts a run of checks that wins ' + s.won + '.';
    case 'lineWins': return san + ' starts a forcing line that wins ' + s.won + '.';
    case 'mateThreat': return san + ' threatens ' + bare(s.threat) + ', which would be mate, and stopping it costs material.';
    case 'stopsMate': return san + ' stops ' + bare(s.threat) + ', which would be mate.';
    case 'kick': case 'threat': return san + ' attacks ' + the(s.target) + '.';
    case 'removesAttacker': return san + ' takes the piece that was attacking ' + the(s.piece) + '.';
    default: return undefined;
  }
}

function wonText(won: string[], lost: string[]): string {
  const name = (r: string) => NAME[r] ?? r;
  const count = (rs: string[]) => {
    const m = new Map<string, number>();
    for (const r of rs) m.set(r, (m.get(r) ?? 0) + 1);
    return [...m].map(([r, n]) => (n === 1 ? (r === 'q' ? 'the queen' : 'a ' + name(r)) : n + ' ' + name(r) + 's')).join(' and ');
  };
  if (won.length === 1 && won[0] === 'r' && lost.length === 1 && (lost[0] === 'n' || lost[0] === 'b')) return 'the exchange';
  return count(won) + (lost.length ? ' for ' + count(lost) : '');
}

export interface Why { lines: string[]; line: string }

const IDEA_THEME: Record<string, string> = { fork: 'fork', pin: 'pin', pinKing: 'pin', skewer: 'skewer', disc: 'discoveredAttack', discCheck: 'discoveredCheck', doubleCheck: 'doubleCheck', trapped: 'trappedPiece', sacrifice: 'sacrifice', sacrificeMate: 'sacrifice', promotes: 'promotion', freePiece: 'hangingPiece' };
/**
 * The one theme a puzzle is listed under: the theme you chose, else its main motif, else what the detectors see
 * in the answer, else the mate length or "Material" (never a goal label like lichess's "crushing").
 */
export function motifOf(p: Puzzle, chosen?: string): string {
  const m = mainTheme(p.themes, chosen);
  if (m) return themeName(m);
  try {
    const v = puzzleView(p);
    const sol = p.moves.slice(p.start);
    const steps = playLine(v.fen, sol, false, 24);
    if (steps.at(-1)?.san.endsWith('#')) { const n = steps.filter((s) => s.color === v.color).length; return themeName('mateIn' + Math.min(5, n)); }
    for (const i of ideasOf(v.fen, sol[0], sol.slice(1))) {
      const k = IDEA_THEME[i.key];
      if (k && !(k === 'hangingPiece' && i.slots.role === 'pawn')) return themeName(k);
    }
  } catch { /* a puzzle the detectors cannot read */ }
  return 'Material';
}
/** motifOf for a row of the puzzle log (the position is kept from M3 on) */
export function attemptMotif(a: { pid: string; themes: string[]; th?: string; f?: string; m?: string; s?: 0 | 1; pr: number }): string {
  const m = mainTheme(a.themes, a.th);
  if (m) return themeName(m);
  if (!a.f || !a.m) return 'Material';
  return motifOf({ id: a.pid, fen: a.f, moves: a.m.split(' '), start: a.s ?? 1, rating: a.pr, rd: 0, themes: a.themes, plays: 0 }, a.th);
}

const VAL: Record<string, number> = { k: 100, q: 9, r: 5, b: 3, n: 3, p: 1 };
const LONG: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
/** The enemy pieces (worth more than a pawn) that the piece on sq attacks, biggest first: "king", "rook". */
function forkTargets(fen: string, sq: string): string[] {
  const rows = fen.split(' ')[0].split('/');
  const at = (f: number, r: number): string => {
    if (f < 0 || f > 7 || r < 0 || r > 7) return '#';
    let x = 0;
    for (const ch of rows[7 - r]) { if (/\d/.test(ch)) { x += +ch; if (x > f) return ''; } else { if (x === f) return ch; x++; } }
    return '';
  };
  const f0 = sq.charCodeAt(0) - 97, r0 = +sq[1] - 1;
  const me = at(f0, r0);
  if (!me) return [];
  const white = me === me.toUpperCase();
  const kind = me.toLowerCase();
  const out: string[] = [];
  const take = (p: string) => { if (p && p !== '#' && (p === p.toUpperCase()) !== white && p.toLowerCase() !== 'p') out.push(p.toLowerCase()); };
  const ray = (df: number, dr: number, far: boolean) => { let f = f0 + df, r = r0 + dr; while (true) { const p = at(f, r); if (p === '#') return; if (p) { take(p); return; } if (!far) return; f += df; r += dr; } };
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], LINE = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (kind === 'n') for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) take(at(f0 + df, r0 + dr));
  if (kind === 'b' || kind === 'q') for (const [df, dr] of DIAG) ray(df, dr, true);
  if (kind === 'r' || kind === 'q') for (const [df, dr] of LINE) ray(df, dr, true);
  if (kind === 'k') for (const [df, dr] of [...DIAG, ...LINE]) ray(df, dr, false);
  if (kind === 'p') { const d = white ? 1 : -1; take(at(f0 + 1, r0 + d)); take(at(f0 - 1, r0 + d)); }
  return out.sort((a, b) => VAL[b] - VAL[a]).map((k) => LONG[k]);
}

/** ideas that only count material: never the reason for a line that mates */
const MATERIAL = new Set(['wins', 'freePiece', 'winsExchange', 'kick', 'threat', 'checkWins', 'lineWins', 'removesAttacker', 'trapped']);
const SIDE: Record<string, string> = { w: 'White', b: 'Black' };

/**
 * The answer's idea and what the solution comes to. With alt (a move on the last move that is as good as the
 * answer, the Mistake Deck asks the engine), the lines are about that move, then name the engine's first choice.
 */
export function explain(p: Puzzle, alt?: string): Why | undefined {
  if (alt && alt !== p.moves.at(-1)) {
    const best = explain(p);
    const mine = explain({ ...p, moves: [...p.moves.slice(0, -1), alt] });
    const bestSan = best?.line.split(' ').filter((t) => !/^\d+\.+$/.test(t)).at(-1) ?? '';
    const altSan = mine?.line.split(' ').filter((t) => !/^\d+\.+$/.test(t)).at(-1) ?? '';
    if (!mine) return best;
    const lines = mine.lines.length ? [...mine.lines] : [altSan + ' is as good as the engine\'s first choice.'];
    if (bestSan && bestSan !== altSan) lines.push('The engine\'s first choice was ' + bestSan + '.');
    return { lines, line: mine.line };
  }
  try {
    const v = puzzleView(p);
    const sol = p.moves.slice(p.start);
    if (!sol.length) return undefined;
    const steps = playLine(v.fen, sol, false, 24);
    if (!steps.length) return undefined;
    const f = v.fen.split(' ');
    const startPly = (Math.max(1, +f[5] || 1) - 1) * 2 + (f[1] === 'w' ? 1 : 2);
    const line = lineSan(steps, startPly);
    const san = steps[0].san;
    const last0 = steps.at(-1)!;
    const mates0 = last0.san.endsWith('#');
    // a line that mates is about the mate: "wins the pawn on h2" is never why a mate in 2 works
    const ideas = ideasOf(v.fen, sol[0], sol.slice(1)).filter((i) => i.tier <= 2 && !(mates0 && MATERIAL.has(i.key))).sort((a, b) => a.tier - b.tier);
    const out: string[] = [];
    // the idea the puzzle is tagged with comes first when the detectors found it
    const tagged: Record<string, string[]> = { fork: ['fork'], pin: ['pin', 'pinKing'], skewer: ['skewer'], discoveredAttack: ['disc', 'discCheck'], doubleCheck: ['doubleCheck'], sacrifice: ['sacrifice', 'sacrificeMate'], trappedPiece: ['trapped'] };
    const want = p.themes.flatMap((t) => tagged[t] ?? []);
    ideas.sort((a, b) => (want.includes(b.key) ? 1 : 0) - (want.includes(a.key) ? 1 : 0));
    let first = ideas.map((i) => said(i, san)).find(Boolean);
    const firstKey = first ? ideas.find((i) => said(i, san))?.key : undefined;
    // a fork puzzle the detectors did not name: find the move of yours that forks (often not the first)
    let forkLine = '';
    if (p.themes.includes('fork') && !ideas.some((i) => i.key === 'fork')) {
      for (let k = 0; k < steps.length; k += 2) {
        const hit = forkTargets(steps[k].fen, sol[k].slice(2, 4));
        if (hit.length >= 2 && (hit[0] === 'king' || hit[0] === 'queen')) { forkLine = steps[k].san + ' forks ' + the(hit[0]) + ' and ' + the(hit[1]) + '.'; break; }
      }
      if (forkLine && sol.length === 1) { first = forkLine + ' Only one can be saved.'; forkLine = ''; }
    }
    const last = steps.at(-1)!;
    const mates = last.san.endsWith('#');
    const yours = steps.filter((s) => s.color === v.color).length;
    if (first && !(mates && yours === 1 && ideas[0]?.key === 'checkmate')) out.push(first);
    if (forkLine) out.push(forkLine);
    // taking a pawn with check: say what the check does when the king has to move and loses castling
    if (!mates && (firstKey === 'wins' || firstKey === 'freePiece') && / pawn/.test(first ?? '') && san.endsWith('+') && steps[1]) {
      const cast = (fen: string) => fen.split(' ')[2] ?? '-';
      const them = steps[1].color === 'white' ? 'KQ' : 'kq';
      const had = [...cast(steps[0].fen)].some((c) => them.includes(c));
      const kept = [...cast(steps[1].fen)].some((c) => them.includes(c));
      if (had && !kept && /^K/.test(steps[1].san)) out.push('The king has to move, so ' + SIDE[steps[1].color[0]] + ' can no longer castle.');
    }
    if (mates) out.push(yours === 1 ? san + ' is mate.' : 'Mate in ' + yours + ': ' + line.replace(/^\d+\.+\s*/, '').replace(/\s\d+\.+\s*/g, ' ') + '.');
    else {
      const m = lineMaterial(steps, v.color, steps.length);
      if (m.net >= 2 && m.won.length && firstKey !== 'checkWins' && firstKey !== 'lineWins') out.push('The line wins ' + wonText(m.won, m.lost) + '.');
      else if (!first) return { lines: [], line };
    }
    return { lines: [...new Set(out)], line };
  } catch {
    return undefined;
  }
}
