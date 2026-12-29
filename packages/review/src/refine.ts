import { boardOf, lower, other, seeMove, seeSquare, sqIdx } from './board';
import { DECIDED, classifyMove, type ClassifyOptions } from './classify';
import { expected, flip } from './winmodel';
import type { MoveReview, PlyMove, PosEval } from './types';

/**
 * Refine pass. The full pass searches every position at one node count; at that strength a sacrifice, a quiet
 * defence or a reply a few moves deep can be misjudged, and the labels then contradict a deeper search.
 * Moves the full pass cannot settle (unsure) get their position searched again at REFINE_NODES, in one search over
 * the full pass's lines and the played move, so the played move and the best move are always compared inside a
 * search of the same strength; a shallow line never beats the played move on its own. Labels, accuracy and coach
 * text of such a move use only the refined result (pairFor).
 */

/** Node targets of the refine pass, by the review's depth setting (fast = 150k full pass, deep = 600k). */
export const REFINE_NODES = { fast: 1_000_000, deep: 2_500_000 } as const;

/** Tuning, from scripts/review-regress (docs/handoffs/2026-11-20-review-accuracy.md). */
export const REFINE = {
  /** a bad label (this loss or more, below badMax) is checked again unless the game was already decided (0.05: from
   * Inaccuracy up, 20 Nov critique: 8.Nc3 in the Opera game was an Inaccuracy at 150k and Good at depth 24) */
  bad: 0.05,
  /** losses this big stay bad at any depth (a sacrifice is checked on its own) */
  badMax: 0.3,
  /**
   * the score after the move disagrees with the line the position before found for it by this much; 0 = off (off: in
   * the regression set it changed as many labels for the worse as for the better)
   */
  unstable: 0,
  /** a capture, check or sacrifice that is not the top line and loses from closeMin up to this: the order may change with depth */
  close: 0.1,
  closeMin: 0.02,
  /** the same for any move (not only tactical ones); 0 = off */
  closeQuiet: 0,
  /** the played move is not among the lines (its value comes from another search); checked when it loses this much or more; 1 = off */
  outside: 1,
  /** check moves labelled Great (only move) */
  great: true,
  /** a sacrifice gives up at least this much material (pawns) by static exchange */
  sacrifice: 2,
  /** a sacrifice holds when the mover keeps at least this many expected points after it */
  holds: 0.35,
  /**
   * one deep search per position, over the full pass's lines plus the played move (UCI searchmoves, MultiPV up to 4),
   * instead of a deep MultiPV 3 search and, when the played move is not among its lines, a second search of it alone
   */
  restrict: true,
  /** also search the position after an unsure move again (for the graph and the reply's label) */
  both: false,
  /** the reply to a move unsure for one of these reasons is judged on a deep search too: after a sacrifice the
   * reply is where the tactic shows (24.Rxd4 cxd4? in the 3e1 game) */
  reply: ['sacrifice'] as RefineWhy[],
  /** sacrifices are searched this many times deeper than REFINE_NODES: their point lies deep */
  sacrificeScale: 1.5,
  /**
   * a bad move is searched against the full pass's top move alone (MultiPV 2), so both get the whole deep search:
   * how much the move loses is the question, not which move is best
   */
  pair: false,
  /** a bad move between Mistake and Blunder (from edgeMin up to badMax) is searched edgeScale times deeper; 0 = off */
  edgeMin: 0.15,
  edgeScale: 2.5,
};

/** Material (in pawns) the move leaves to be taken by static exchange: what a sacrifice gives. 0 = none. */
export function sacrificeOf(m: Pick<PlyMove, 'uci' | 'fenBefore' | 'fenAfter' | 'color'>): number {
  const b0 = boardOf(m.fenBefore), b1 = boardOf(m.fenAfter);
  const from = sqIdx(m.uci.slice(0, 2)), to = sqIdx(m.uci.slice(2, 4));
  const p = b0[from];
  if (!p || !'nbrq'.includes(lower(p))) return 0;
  // castling in Chess960 notation (king takes own rook) is not a move of a piece to a square
  if (b0[to] && (b0[to] === b0[to].toUpperCase()) === (p === p.toUpperCase())) return 0;
  const give = b0[to] ? -seeMove(b0, from, to) : seeSquare(b1, to, other(m.color));
  return Math.max(0, give);
}

/** The line for a move in a search result: one of its lines, or a line searched for that move alone. */
export function lineFor(ev: PosEval | undefined, uci: string) {
  return ev?.lines.find((l) => l.pv[0] === uci) ?? ev?.extra?.find((l) => l.pv[0] === uci);
}

export type RefineWhy = 'outside' | 'close' | 'bad' | 'edge' | 'great' | 'sacrifice' | 'unstable';

/**
 * Why the full pass cannot settle this move, or undefined when it can. before/after are the full results of the
 * positions before and after the move.
 */
export function unsure(m: PlyMove, before: PosEval, after: PosEval): RefineWhy | undefined {
  if (m.legal === 1 || m.book || before.terminal) return undefined;
  const r = classifyMove(m, before, after, undefined);
  const own = lineFor(before, m.uci);
  const epPlayed = own ? expected(own.score) : r.epAfter;
  // decided before and after the move, the same way: labels there do not change the story
  const decided = (r.epBest >= DECIDED.high && epPlayed >= DECIDED.high) || (r.epBest <= DECIDED.low && epPlayed <= DECIDED.low);
  if (decided) return undefined;
  const tactical = m.san.includes('x') || /[+#]/.test(m.san) || sacrificeOf(m) >= REFINE.sacrifice;
  // a sacrifice: is it sound? (one that already loses badMax or more is a piece left hanging, not a sacrifice)
  if (sacrificeOf(m) >= REFINE.sacrifice && r.loss < REFINE.badMax) return 'sacrifice';
  if (REFINE.edgeMin > 0 && r.loss >= REFINE.edgeMin && r.loss < REFINE.badMax) return 'edge';
  if (r.loss >= REFINE.bad && r.loss < REFINE.badMax) return 'bad';
  if (REFINE.great && r.label === 'great') return 'great';
  if (r.rank !== 0 && r.loss >= REFINE.closeMin && r.loss < REFINE.close && tactical) return 'close';
  if (r.rank !== 0 && r.loss < REFINE.closeQuiet) return 'close';
  if (r.rank < 0 && r.loss >= REFINE.outside) return 'outside';
  // the line the position before found for the move against the search of the position after it
  if (!after.terminal) {
    const seen = expected(flip(after.lines[0]?.score ?? { cp: 0 }));
    if (REFINE.unstable > 0 && own && Math.abs(expected(own.score) - seen) >= REFINE.unstable) return 'unstable';
  }
  return undefined;
}

/**
 * Which positions the refine pass searches, with the node scale for each: the position before every unsure move, and
 * the one after it for a sacrifice (REFINE.reply). why[i] is for move i (the move
 * from position i to position i + 1); terminal positions are never searched.
 */
export function refinePositions(why: (RefineWhy | undefined)[], terminal: (unknown | undefined)[]): Map<number, number> {
  const out = new Map<number, number>();
  const add = (k: number, scale: number) => { if (!terminal[k]) out.set(k, Math.max(out.get(k) ?? 0, scale)); };
  why.forEach((w, i) => {
    if (!w) return;
    add(i, w === 'sacrifice' ? REFINE.sacrificeScale : w === 'edge' ? REFINE.edgeScale : 1);
    if (REFINE.both || REFINE.reply.includes(w)) add(i + 1, 1);
  });
  return out;
}

/**
 * The pair of results a move is judged on: the deep ones when its position was refined (the played move then has
 * its own deep line), else the full ones. The graph may show a deeper result for the position after; the label,
 * the accuracy and the coach all use this pair, so they never disagree with each other.
 */
export function pairFor(i: number, full: (PosEval | undefined)[], deep: (PosEval | undefined)[]): [PosEval | undefined, PosEval | undefined] {
  const d = deep[i];
  if (d) return [d, deep[i + 1] ?? full[i + 1]];
  return [full[i], full[i + 1]];
}

/** Classify every move from the full and the refined results. */
export function classifyRefined(moves: PlyMove[], full: (PosEval | undefined)[], deep: (PosEval | undefined)[], opts: ClassifyOptions = {}): (MoveReview | undefined)[] {
  const out: (MoveReview | undefined)[] = [];
  let prev: MoveReview | undefined;
  for (let i = 0; i < moves.length; i++) {
    const [b, a] = pairFor(i, full, deep);
    const r = b && a ? classifyMove(moves[i], b, a, prev, opts) : undefined;
    out.push(r);
    prev = r;
  }
  return out;
}

/** The deep search of a refined position: MultiPV, and the moves it is limited to (REFINE.restrict). */
export function refineJob(i: number, moves: PlyMove[], full: PosEval | undefined, why?: RefineWhy): { multipv: number; searchmoves?: string[] } {
  if (!REFINE.restrict || !full) return { multipv: 3 };
  const set = full.lines.slice(0, (why === 'bad' || why === 'edge') && REFINE.pair ? 1 : 3).map((l) => l.pv[0]).filter(Boolean);
  const m = moves[i];
  if (m && !set.includes(m.uci)) set.push(m.uci);
  return { multipv: set.length, searchmoves: set };
}

/** The played move's own deep search, when the deep lines do not hold it (undefined = none needed). */
export function needsOwnLine(i: number, moves: PlyMove[], deep: PosEval | undefined): string | undefined {
  const m = moves[i];
  if (!m || !deep || deep.terminal || lineFor(deep, m.uci)) return undefined;
  return m.uci;
}

