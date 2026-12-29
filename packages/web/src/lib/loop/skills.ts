/**
 * The skills the loop tracks: puzzle themes (the lichess keys, so a weak skill can be practised with its own
 * puzzles), the three phases, time trouble and the visualisation drills. Pure: tested in packages/web/test/loop.test.ts.
 */
import type { Tactic } from '@rooq/review';
import type { Lesson } from '../learn/types';

export type Group = 'Tactics' | 'Mates' | 'Endgames' | 'Phases' | 'Visualisation';
export interface Skill { key: string; name: string; group: Group; /** puzzles of this theme practise it */ theme?: string; /** the drill it is measured by */ drill?: string }

const S = (key: string, name: string, group: Group, theme: string | undefined = key): Skill => ({ key, name, group, theme });
export const SKILLS: Skill[] = [
  S('fork', 'Fork', 'Tactics'),
  S('pin', 'Pin', 'Tactics'),
  S('skewer', 'Skewer', 'Tactics'),
  S('discoveredAttack', 'Discovered attack', 'Tactics'),
  S('hangingPiece', 'Hanging piece', 'Tactics'),
  S('trappedPiece', 'Trapped piece', 'Tactics'),
  S('capturingDefender', 'Remove the defender', 'Tactics'),
  S('deflection', 'Deflection', 'Tactics'),
  S('attraction', 'Attraction', 'Tactics'),
  S('doubleCheck', 'Double check', 'Tactics'),
  S('mateIn1', 'Mate in 1', 'Mates'),
  S('mateIn2', 'Mate in 2', 'Mates'),
  S('backRankMate', 'Back rank mate', 'Mates'),
  S('smotheredMate', 'Smothered mate', 'Mates'),
  S('pawnEndgame', 'Pawn endgame', 'Endgames'),
  S('rookEndgame', 'Rook endgame', 'Endgames'),
  S('promotion', 'Promotion', 'Endgames'),
  S('opening', 'Opening', 'Phases'),
  S('middlegame', 'Middlegame', 'Phases'),
  S('endgame', 'Endgame', 'Phases'),
  S('time', 'Time trouble', 'Phases', undefined),
  { key: 'v:coords', name: 'Coordinates', group: 'Visualisation', drill: 'coords' },
  { key: 'v:coords-black', name: 'Coordinates from Black', group: 'Visualisation', drill: 'coords-black' },
  { key: 'v:colours', name: 'Square colours', group: 'Visualisation', drill: 'colours' },
  { key: 'v:knight', name: 'Knight routes', group: 'Visualisation', drill: 'knight' },
  { key: 'v:hang', name: 'Pieces in danger', group: 'Visualisation', drill: 'hang' },
  { key: 'v:mate', name: 'Mate in 1 sprint', group: 'Visualisation', drill: 'mate' },
];
export const SKILL = new Map(SKILLS.map((s) => [s.key, s]));
export const GROUPS: Group[] = ['Tactics', 'Mates', 'Endgames', 'Phases', 'Visualisation'];
export const LEVELS = ['Not started', 'Seen', 'Learning', 'Solid', 'Strong', 'Mastered'] as const;

/** the skill a tactic shows (the review's idea detectors), with the mate length when the line mates */
export function skillsOfTactic(t: Tactic | undefined, mateIn?: number): string[] {
  if (!t) return mateIn === 1 ? ['mateIn1'] : mateIn === 2 ? ['mateIn2'] : [];
  switch (t.kind) {
    case 'mate': return [...(t.backRank ? ['backRankMate'] : []), ...(mateIn === 2 ? ['mateIn2'] : ['mateIn1'])];
    case 'doubleCheck': return ['doubleCheck'];
    case 'fork': return ['fork'];
    case 'discovered': return ['discoveredAttack'];
    case 'pin': return ['pin'];
    case 'skewer': return ['skewer'];
    case 'trapped': return ['trappedPiece'];
    // winning a pawn is not a hanging piece
    case 'wins': return t.target.role === 'pawn' ? [] : ['hangingPiece'];
    case 'promotes': return ['promotion'];
  }
  return [];
}

/** non-pawn material on the board (both sides): queen 9, rook 5, bishop and knight 3 */
function pieceMaterial(fen: string): number {
  let n = 0;
  for (const ch of fen.split(' ')[0]) { const c = ch.toLowerCase(); n += c === 'q' ? 9 : c === 'r' ? 5 : c === 'b' || c === 'n' ? 3 : 0; }
  return n;
}
/** the phase of a position: endgame with 13 points of pieces or less on the board, the opening up to move 12 */
export function phaseOf(fen: string, ply: number): 'opening' | 'middlegame' | 'endgame' {
  if (pieceMaterial(fen) <= 13) return 'endgame';
  return ply <= 24 ? 'opening' : 'middlegame';
}
/** the endgame type a position belongs to, if it is one the map tracks */
export function endgameType(fen: string): string | undefined {
  const b = fen.split(' ')[0].toLowerCase().replace(/[^pnbrqk]/g, '');
  const has = (c: string) => b.includes(c);
  if (!has('q') && !has('r') && !has('b') && !has('n') && has('p')) return 'pawnEndgame';
  if (has('r') && !has('q') && !has('b') && !has('n')) return 'rookEndgame';
  return undefined;
}

/** time trouble: under 30 s, or under a tenth of the starting time */
export function inTimeTrouble(left: number | undefined, base: number | undefined): boolean {
  if (left === undefined) return false;
  return left < 30 || (!!base && left < base / 10);
}
/** seconds left from a PGN comment: [%clk 0:04:32] or [%clk 0:00:09.4] */
export function clockOf(comments: string[]): number | undefined {
  for (const c of comments) {
    const m = c.match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/);
    if (m) return +m[1] * 3600 + +m[2] * 60 + +m[3];
  }
  return undefined;
}

const LESSON_RULES: [RegExp, string][] = [
  [/fork/i, 'fork'], [/\bpin/i, 'pin'], [/skewer/i, 'skewer'], [/discover/i, 'discoveredAttack'],
  [/mate in one|mate in 1\b/i, 'mateIn1'], [/mate in two|mate in 2\b/i, 'mateIn2'], [/back rank/i, 'backRankMate'], [/smother/i, 'smotheredMate'],
  [/hang|free piece|take the attacker|in danger|safe/i, 'hangingPiece'], [/trapped/i, 'trappedPiece'], [/defender/i, 'capturingDefender'],
  [/deflect/i, 'deflection'], [/lure|attract/i, 'attraction'], [/double check/i, 'doubleCheck'], [/promot|queen a pawn/i, 'promotion'],
  [/rule of the square|opposition|king and pawn|pawn ending|pawn endgame/i, 'pawnEndgame'], [/lucena|philidor|rook ending|rook endgame|rook and pawn/i, 'rookEndgame'],
  [/opening|italian|london|develop|castle|centre/i, 'opening'],
];
/** the skills a lesson teaches, from its title, its line and the ideas its puzzles were picked for */
export function lessonSkills(l: Lesson, endgame = false): string[] {
  const text = l.title + ' ' + l.about;
  const out = new Set<string>();
  for (const [re, k] of LESSON_RULES) if (re.test(text) && !(endgame && k === 'opening')) out.add(k);
  for (const s of l.steps) {
    if (s.t !== 'find' || !s.idea) continue;
    out.add(s.idea === 'disc' ? 'discoveredAttack' : s.idea);
  }
  if (endgame) out.add('endgame');
  return [...out].filter((k) => SKILL.has(k));
}
