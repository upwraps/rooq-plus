import type { Score } from './winmodel';

export type Label =
  | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book'
  | 'inaccuracy' | 'mistake' | 'miss' | 'blunder' | 'forced';

export type Color = 'white' | 'black';

/** One engine line: UCI moves and a score for the side to move. */
export interface EvalLine {
  pv: string[];
  score: Score;
}

/** Engine result for one position. */
export interface PosEval {
  lines: EvalLine[];
  /** set for positions the game ended in; then lines holds one empty line with the final score */
  terminal?: 'checkmate' | 'stalemate' | 'draw';
  depth?: number;
  /** lines searched for one move alone (UCI searchmoves) at the same strength, for a played move the lines do not hold */
  extra?: EvalLine[];
}

/** A move of the game's main line, everything classification needs that does not come from the engine. */
export interface PlyMove {
  /** 1 = White's first move */
  ply: number;
  color: Color;
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  /** legal moves in the position before */
  legal: number;
  /** position after is in the opening book, and every earlier move was too */
  book: boolean;
  /** captures on the square where the opponent just captured */
  recapture: boolean;
}

export interface MoveReview {
  ply: number;
  color: Color;
  label: Label;
  /** expected points lost, mover's view, 0..1 */
  loss: number;
  /** expected points of the best move (mover's view) */
  epBest: number;
  /** expected points after the played move (mover's view) */
  epAfter: number;
  accuracy: number;
  /** engine's top move before this one (UCI) */
  best?: string;
  /** where the played move sits among the engine's lines; -1 = not among them */
  rank: number;
  /** expected points the second-best line keeps, when known */
  epSecond?: number;
  /** a sound sacrifice (Great or Brilliant for it): the material it gives up by static exchange, in pawns */
  sac?: number;
}
