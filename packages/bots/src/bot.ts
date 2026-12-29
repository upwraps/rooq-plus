/** One bot move: opening book, else the model's policy shaped by the persona; plus a think time. */
import { Position, sanOf } from '@rooq/rules';
import type { Book } from './book';
import { choose, type Rng } from './choose';
import { moveFacts } from './hang';
import { thinkMs } from './timing';
import type { Persona } from './ladder';
import type { Policy, PolicyInput, Style } from './types';

export interface BotTurn {
  fen: string;
  /** earlier positions, oldest first */
  history: string[];
  /** SAN of the game so far, when the game started from the standard position (for the book) */
  sans?: string[];
  ply: number;
  oppoElo: number;
  clockMs?: number;
  incMs: number;
  baseMs: number;
}

export interface BotMove {
  uci: string;
  kind: 'book' | 'model' | 'slip';
  thinkMs: number;
  /** the bot's expected score from the model's value head, when it ran */
  win?: number;
}

const entropy = (p: Policy) => p.moves.reduce((h, [, x]) => (x > 0 ? h - x * Math.log2(x) : h), 0);

export async function botMove(
  persona: Persona, style: Style, turn: BotTurn, rng: Rng,
  predict: (inputs: PolicyInput[]) => Promise<Policy[]>, book?: Book,
): Promise<BotMove> {
  const pos = Position.fromFen(turn.fen);
  const legal = pos.legalCodes();
  const base = { band: persona.band, clockMs: turn.clockMs, incMs: turn.incMs, baseMs: turn.baseMs, ply: turn.ply, legal: legal.length };
  if (book && turn.sans) {
    const san = book.pick(turn.sans, rng);
    if (san) {
      const code = legal.find((c) => sanOf(pos, c) === san);
      if (code !== undefined) return { uci: pos.uci(code), kind: 'book', thinkMs: thinkMs({ ...base, book: true, topP: 0.5, entropy: 1.5 }, rng) };
    }
  }
  const [policy] = await predict([{ fen: turn.fen, history: turn.history.slice(-8), selfElo: persona.band, oppoElo: turn.oppoElo }]);
  const needFacts = style.slip > 0 || style.temperament !== 'steady';
  const facts = needFacts ? new Map(moveFacts(turn.fen).map((f) => [f.uci, f])) : undefined;
  const c = choose(policy, style, rng, facts);
  return {
    uci: c.uci,
    kind: c.kind,
    win: policy.win,
    thinkMs: thinkMs({ ...base, book: false, topP: policy.moves[0]?.[1] ?? 0, entropy: entropy(policy) }, rng),
  };
}

