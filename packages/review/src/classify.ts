import { FLAGS } from './flags';
import { REFINE, lineFor, sacrificeOf } from './refine';
import type { Label, MoveReview, PlyMove, PosEval } from './types';
import { expected, flip, moveAccuracy, type Score } from './winmodel';

/** EP-loss thresholds (docs/spec.md 2.10 step 3, research §1). */
export const THRESHOLDS = { excellent: 0.02, good: 0.05, inaccuracy: 0.1, mistake: 0.2 };
export const MISS_MIN = 0.15;
export const GREAT_GAP = 0.15;
export const DECIDED = { low: 0.1, high: 0.9 };

/** What a human-move model says about a move, for Brilliant (M2). */
export interface HumanView {
  /** probability the model gives the played move at the player's rating */
  prob: number;
  /** expected points (mover's view) of the model's most likely move */
  topEp: number;
}

export interface ClassifyOptions {
  human?: (ply: number) => HumanView | undefined;
}

/** a sound sacrifice is Brilliant when the human-move model gives it less than this */
export const SAC_SURPRISE = 0.15;

/** A sacrifice that holds (see classifyMove). */
function soundSacrifice(m: PlyMove, label: Label, loss: number, epBest: number, epPlayed: number): boolean {
  if (label !== 'best' && label !== 'great' && label !== 'excellent') return false;
  if (m.recapture || m.legal === 1 || loss > THRESHOLDS.excellent) return false;
  if (epBest >= DECIDED.high || epPlayed < REFINE.holds) return false;
  return sacrificeOf(m) >= REFINE.sacrifice;
}

/**
 * The position before a move as the review judges it. When the search of the position after the move finds a mate
 * (for either side) that the played move's own line in the search before did not, the deeper search is right: a mate
 * score is found on the board, not guessed. That line takes the mate score and the lines are put in order again, so
 * a move that walks into mate is never the top line (15...Nxd7 in the Opera game: the 150k search before it gave it
 * -3.4, the search after it Qb8+ Nxb8 Rd8#).
 */
export function settle(before: PosEval, after: PosEval | undefined, uci: string): PosEval {
  if (!after || after.terminal || before.terminal) return before;
  const a = after.lines[0]?.score;
  if (a?.mate === undefined || a.mate === 0) return before;
  const proven = flip(a);
  const wrong = (l: { pv: string[]; score: Score }) => l.pv[0] === uci && (l.score.mate === undefined || Math.sign(l.score.mate) !== Math.sign(proven.mate!));
  if (!before.lines.some(wrong) && !before.extra?.some(wrong)) return before;
  const fix = <T extends { pv: string[]; score: Score }>(l: T): T => (wrong(l) ? { ...l, score: proven } : l);
  const lines = before.lines.map(fix).map((l, k) => ({ l, k })).sort((x, y) => expected(y.l.score) - expected(x.l.score) || x.k - y.k).map((x) => x.l);
  return { ...before, lines, extra: before.extra?.map(fix) };
}

/** Walking into a forced mate this short (moves) that the best move avoids is a Blunder, however lost the game was. */
export const MATE_SHORT = 3;
const SEVERITY: Label[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

/** Score of the position after a move, from the mover's view. */
function afterScore(after: PosEval): Score {
  return flip(after.lines[0]?.score ?? { cp: 0 });
}

const BAD: Label[] = ['inaccuracy', 'mistake', 'blunder'];

function byLoss(loss: number): Label {
  if (loss <= THRESHOLDS.excellent) return 'excellent';
  if (loss <= THRESHOLDS.good) return 'good';
  if (loss <= THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (loss <= THRESHOLDS.mistake) return 'mistake';
  return 'blunder';
}

/** Classify one move. evals[k] is the engine result for the position after k plies of the main line. */
export function classifyMove(m: PlyMove, given: PosEval, after: PosEval, prev: MoveReview | undefined, opts: ClassifyOptions = {}): MoveReview {
  const before = settle(given, after, m.uci);
  const top = before.lines[0];
  const epBest = expected(top?.score ?? { cp: 0 });
  const sAfter = afterScore(after);
  const epAfter = after.terminal === 'checkmate' ? 1 : after.terminal ? 0.5 : expected(sAfter);
  const rank = before.lines.findIndex((l) => l.pv[0] === m.uci);
  // the played move's value: its own line from the same search (one of the lines, or searched alone at the same
  // strength) when present, else the search after it
  const own = lineFor(before, m.uci);
  const epPlayed = own ? expected(own.score) : epAfter;
  const isTop = rank === 0 || (top?.pv[0] === undefined);
  const loss = isTop ? 0 : Math.max(0, epBest - epPlayed);
  const second = before.lines[1];
  const epSecond = second ? expected(second.score) : undefined;
  const accuracy = moveAccuracy(epBest * 100, (isTop ? epBest : Math.min(epBest, epPlayed)) * 100);

  let label: Label;
  const mateRelated = top?.score.mate !== undefined;
  if (m.legal === 1) label = 'forced';
  else if (m.book) label = 'book';
  else if (isTop || (loss < 0.001 && !mateRelated)) label = 'best';
  else label = byLoss(loss);

  // the move walks into a short forced mate and the best move does not: whatever the expected points say (a lost
  // position has little left to lose), that is a Blunder. Longer mates in lost positions follow the expected points
  const sPlayed = own ? own.score : sAfter;
  if (!isTop && after.terminal !== 'checkmate' && sPlayed.mate !== undefined && sPlayed.mate < 0 && -sPlayed.mate <= MATE_SHORT && !(top?.score.mate !== undefined && top.score.mate <= 0) && SEVERITY.includes(label)) label = 'blunder';

  // Miss: the opponent just gave away at least MISS_MIN and this move gives back half of it or more
  if (BAD.includes(label) && prev && prev.color !== m.color && prev.loss >= MISS_MIN && loss >= prev.loss / 2) {
    // giving back clearly more than they gave keeps the severity label
    if (loss <= prev.loss + 0.05) label = 'miss';
  }

  // Great: the only move. Best keeps EP, the second best loses GREAT_GAP or more, position not decided yet
  if (label === 'best' && epSecond !== undefined && epBest - epSecond >= GREAT_GAP && epBest > DECIDED.low && epBest < DECIDED.high && !m.recapture) {
    label = 'great';
  }

  // Great: a sacrifice that holds. The move leaves material to be taken, is the best move or as good, and the
  // mover still stands well after it; not when the game is already decided either way
  const sac = soundSacrifice(m, label, loss, epBest, epPlayed);
  if (sac) label = 'great';

  // Brilliant (needs a human-move model; behind FLAGS.brilliant): a sound sacrifice people rarely play. Only a real
  // sacrifice: a quiet move the model finds unlikely (21.h3 kicking a knight) is not Brilliant, however rare
  if (FLAGS.brilliant && opts.human && sac && label === 'great') {
    const h = opts.human(m.ply);
    if (h && h.prob < SAC_SURPRISE) label = 'brilliant';
  }

  return { ply: m.ply, color: m.color, label, loss, epBest, epAfter, accuracy, best: top?.pv[0], rank, epSecond, sac: sac && (label === 'great' || label === 'brilliant') ? sacrificeOf(m) : undefined };
}

/**
 * Whether the human-move model could make this move Brilliant: a sound sacrifice (Great for it without the model).
 * Only these moves need the model.
 */
export function brilliantCandidate(m: PlyMove, before: PosEval, after: PosEval): boolean {
  if (!FLAGS.brilliant) return false;
  const r = classifyMove(m, before, after, undefined);
  return r.label === 'great' && r.sac !== undefined;
}

/** Classify every move whose before and after positions have results. evals[i] = position after i moves of the list. */
export function classifyGame(moves: PlyMove[], evals: (PosEval | undefined)[], opts: ClassifyOptions = {}): (MoveReview | undefined)[] {
  const out: (MoveReview | undefined)[] = [];
  let prev: MoveReview | undefined;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const b = evals[i], a = evals[i + 1];
    const r = b && a ? classifyMove(m, b, a, prev, opts) : undefined;
    out.push(r);
    prev = r;
  }
  return out;
}
