/**
 * The Learn pack: units of short lessons, the endgame school and the drill positions, written once in
 * content/learn/path.ts, checked by scripts/learn/build.ts (Stockfish, the rules, the lichess tablebase) and served as
 * /learn/v1/pack.json. Nothing here is made up at run time.
 */

/** an arrow (uci, "e2e4") or a ringed square ("e4") drawn on an idea screen */
export type Shape = string;

export interface StepBase {
  /** stable id: progress and review keep it across content revisions */
  id: string;
  fen: string;
  /** the board from Black's side (idea, squares and choose steps; find and play steps always face the side you play) */
  flip?: boolean;
  /** facts the text states about the position, re-checked by scripts/learn/qa.ts (see content/learn/path.ts) */
  claims?: string[];
  /** false: no letters and numbers on the board edge */
  coords?: boolean;
}

/** a board and at most two short lines */
export interface IdeaStep extends StepBase { t: 'idea'; text: string[]; shapes?: Shape[]; /** squares shaded as one area */ zone?: string[]; /** the arrows are a line of moves, played in turn */ seq?: boolean }

/**
 * Find the move. moves[0] is the other side's move when start is 1 (lichess puzzles); after that the moves alternate,
 * yours first. alts: other moves that are just as good on the last move (Stockfish, within 0.03 expected points), or
 * every move that meets a rule task (any capture of the rook).
 */
export interface FindStep extends StepBase {
  t: 'find';
  start: 0 | 1;
  moves: string[];
  alts?: string[];
  prompt: string;
  /** after it is solved: what the move did */
  why?: string[];
  /** the puzzle it came from (lichess id) */
  src?: string;
  /** the opening line: any other move within tolerance counts, and the line move is named */
  line?: boolean;
  /** a rule task (capture:b5, check, mate...): every move that meets it counts; kept for the QA script */
  goal?: string;
  /** the tactic the puzzle was picked for (fork, pin, skewer, disc): the idea detectors found it in the line */
  idea?: string;
  /** an opening move must also meet this (guard:e4) */
  need?: string;
}

/** click every square in the set (a piece's moves, a named square) */
export interface SquaresStep extends StepBase { t: 'squares'; prompt: string; squares: string[]; why?: string[]; shapes?: Shape[]; /** the piece whose moves these are (QA re-derives them) */ of?: string }

export interface Option { text: string; ok: boolean; why: string; /** the move this option plays, for the arrow */ uci?: string; /** the other side's answer to it (a wrong move), drawn in red once it is picked */ reply?: string; /** the rule that makes it right or wrong (QA re-checks it) */ rule?: string }
/** pick one of two to four answers */
export interface ChooseStep extends StepBase { t: 'choose'; prompt: string; options: Option[]; shapes?: Shape[] }

export type Goal = 'mate' | 'promote' | 'win' | 'draw';
/**
 * Play it out against the tablebase. win/mate/promote: keep the win and reach the goal within limit moves; draw: keep
 * the draw for limit moves. best: moves to mate (or to a zeroing move) with best play, from the tablebase.
 */
export interface PlayStep extends StepBase { t: 'play'; prompt: string; goal: Goal; limit: number; best?: number; why?: string[] }

export type Step = IdeaStep | FindStep | SquaresStep | ChooseStep | PlayStep;

export interface Lesson {
  id: string;
  title: string;
  /** one line: what the lesson teaches */
  about: string;
  /** a checkpoint: pass it to finish the unit (or to skip to the next one) */
  check?: boolean;
  steps: Step[];
}

export interface Unit { id: string; n: number; title: string; about: string; lessons: Lesson[] }

/** a position with one piece of yours or more en prise: hanging lists the squares */
export interface HangItem { fen: string; hanging: string[]; src?: string }
/** mate in 1: any mating move counts */
export interface SprintItem { fen: string; mates: string[]; src?: string }

export interface Pack {
  v: 1;
  built: string;
  engine: string;
  units: Unit[];
  /** the endgame school */
  endgames: Lesson[];
  drills: { mate1: SprintItem[]; hang: HangItem[] };
}
