/**
 * Is a move as good as the best one? Within 0.03 expected points (the same tolerance the review and the lessons use),
 * by two short searches of the same size: the position before (the best move's value) and the position after yours.
 */
import { EnginePool, STOCKFISH_URL } from '@rooq/engine-host';
import { expected } from '@rooq/review';
import { Position } from '@rooq/rules';
import { codeOf } from '../puzzles/util';

import { TOLERANCE } from './gamecards';
export { TOLERANCE };
const NODES = 300_000;
let pool: EnginePool | null = null;

/** the side to move's expected points in a position (a finished game scores 0, 0.5 or 1) */
async function epOf(fen: string, signal?: AbortSignal): Promise<number | undefined> {
  const pos = Position.fromFen(fen);
  if (pos.isCheckmate()) return 0;
  if (!pos.legalCodes().length) return 0.5;
  pool ??= new EnginePool(STOCKFISH_URL, 1, 16);
  try {
    const r = await pool.run({ startFen: fen, moves: [], nodes: NODES, multipv: 1, fresh: true, signal }, 0);
    const s = r.lines[0]?.score;
    return s ? expected(s) : undefined;
  } catch { return undefined; }
}

/** true when uci keeps within TOLERANCE of the best move; undefined when the engine could not say */
export async function asGood(fen: string, uci: string, signal?: AbortSignal): Promise<boolean | undefined> {
  const pos = Position.fromFen(fen);
  const code = codeOf(pos, uci);
  if (code === undefined) return false;
  const after = pos.clone();
  after.make(code);
  if (after.isCheckmate()) return true;
  after.commit();
  const [best, theirs] = await Promise.all([epOf(fen, signal), epOf(after.fen(), signal)]);
  if (best === undefined || theirs === undefined) return undefined;
  return best - (1 - theirs) <= TOLERANCE;
}
