/** A Sandbox game as its start and its moves: shared by the page and the online server, so both always agree. */
import { advance, captured, keyOf, legal, mFrom, mKind, mTo, notate, pseudo, sees, setup, sideOf, sqName, CASTLE_K, DROP, DUCK, type Rules, type Side, type State } from './engine';

/** play m from the last of these positions; the third time a position comes up is a draw */
export function follow(states: State[], r: Rules, m: number): State {
  const n = advance(states[states.length - 1], r, m);
  if (!n.over) { const k = keyOf(n); if (states.filter((s) => keyOf(s) === k).length >= 2) n.over = { winner: -1, why: 'repetition' }; }
  return n;
}
/** every position of a game; throws on a move that is not legal */
export function replay(r: Rules, seed: number, moves: number[]): { states: State[]; sans: string[] } {
  const states = [setup(r, seed)], sans: string[] = [];
  for (const m of moves) {
    const s = states[states.length - 1], all = legal(s, r);
    if (!all.includes(m)) throw new Error('not legal');
    const n = follow(states, r, m);
    sans.push(notate(s, r, m, n, all));
    states.push(n);
  }
  return { states, sans };
}
/** is position i the start of a turn (not the duck, not a second move) */
export const fresh = (states: State[], i: number): boolean => i === 0 || (!states[i].duckTurn && states[i].turn !== states[i - 1].turn);
/** where a takeback for this side goes: the start of its last turn; -1 when there is none */
export function backIndex(states: State[], side: Side): number {
  for (let i = states.length - 2; i >= 0; i--) if (fresh(states, i) && states[i].turn === side) return i;
  return -1;
}
/** the squares a move touched */
export const touched = (m: number): string[] => (mKind(m) >= DROP ? [sqName(mTo(m))] : [sqName(mFrom(m)), sqName(mTo(m))]);

// ---- fog, for a player the server should not tell everything ----
/** a position with the other side's unseen pieces taken off, and nothing in it that gives them away */
export function fogged(s: State, r: Rules, side: Side): State {
  const v = sees(s, r, side), n = s.clone();
  for (let i = 0; i < 64; i++) if (n.b[i] && sideOf(n.b[i]) !== side && !v.has(i)) n.b[i] = 0;
  n.crates = n.crates.filter((x) => v.has(x));
  if (n.ep >= 0 && !v.has(n.ep)) n.ep = n.epv = -1;
  n.castle = n.castle.map((x, i) => (i >> 1 === side ? x : -1));
  n.seed = 0;
  n.ev = [];
  return n;
}
/** the other side's move as the list shows it in fog */
export function foggedText(s: State, m: number, san: string, side: Side): string {
  if (s.turn === side) return san;
  if (mKind(m) === DUCK) return san;
  const c = mKind(m) < CASTLE_K ? captured(s, m) : -1;
  return c >= 0 ? '? takes ' + sqName(c) : '?';
}
/** can this start be played: both sides have a move in them and nobody's king hangs from move one */
export function playable(s: State, r: Rules, check: (c: Side) => boolean): boolean {
  return !s.over && pseudo(s, r).length > 0 && !(s.royal[0] && check(0)) && !(s.royal[1] && check(1));
}
