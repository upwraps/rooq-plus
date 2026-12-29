/** The cards and the real use one reviewed game gives (pure: packages/web/test/loop.test.ts). */
import { expected, tacticOf, type MoveReview, type PlyMove, type PosEval } from '@rooq/review';
import type { Color } from '@rooq/rules';
import type { DeckCard } from './deck.svelte';
import { endgameType, inTimeTrouble, phaseOf, skillsOfTactic } from './skills';

/** within this many expected points of the best move, a move counts (as in the review and the lessons) */
export const TOLERANCE = 0.03;
/** a card's id: the position and the best move */
export type Hash = (s: string) => string;

export interface ReviewedGame {
  /** the game's id (its moves), so it counts once */
  id: string;
  /** "You vs Bot" */
  title: string;
  you: Color;
  moves: PlyMove[];
  reviews: (MoveReview | undefined)[];
  /** engine result per position, index = moves played */
  final: (PosEval | undefined)[];
  /** seconds left after each move (index = move index - 1), when the PGN has clocks */
  clocks: (number | undefined)[];
  /** starting time in seconds, when known */
  base?: number;
}

const BAD = new Set(['mistake', 'blunder', 'miss']);
const GOOD = new Set(['best', 'great', 'brilliant', 'excellent']);
const NAME: Record<string, string> = { mistake: 'Mistake', blunder: 'Blunder', miss: 'Miss' };

export function cardsOf(g: ReviewedGame, hash: Hash): { cards: Omit<DeckCard, 'f' | 'log' | 'at'>[]; used: string[] } {
  const cards: Omit<DeckCard, 'f' | 'log' | 'at'>[] = [];
  const used = new Set<string>();
  let calm = 0;
  g.reviews.forEach((r, i) => {
    const m = g.moves[i];
    if (!r || !m || r.color !== g.you) return;
    const before = g.final[i];
    const after = g.final[i + 1];
    const time = inTimeTrouble(g.clocks[i], g.base);
    if (BAD.has(r.label) && r.best && r.best !== m.uci && before?.lines.length) {
      const lines = before.lines.filter((l) => l.pv.length);
      const top = expected(lines[0].score);
      const ok = lines.filter((l) => l.pv[0] !== r.best && l.pv[0] !== m.uci && expected(l.score) >= top - TOLERANCE).map((l) => l.pv[0]);
      const line = lines.find((l) => l.pv[0] === r.best)?.pv ?? [r.best];
      const mate = lines[0].score.mate !== undefined && lines[0].score.mate > 0 ? lines[0].score.mate : undefined;
      const themes = new Set(skillsOfTactic(tacticOf(m.fenBefore, line), mate));
      // what the move allowed: the other side's best answer and the tactic in it
      const reply = after?.lines[0]?.pv;
      if (reply?.length) for (const k of skillsOfTactic(tacticOf(m.fenAfter, reply), after!.lines[0].score.mate && after!.lines[0].score.mate > 0 ? after!.lines[0].score.mate : undefined)) themes.add(k);
      const phase = phaseOf(m.fenBefore, m.ply);
      themes.add(phase);
      const eg = phase === 'endgame' ? endgameType(m.fenBefore) : undefined;
      if (eg) themes.add(eg);
      if (time) themes.add('time');
      cards.push({
        id: 'g' + hash(m.fenBefore + '|' + r.best), src: 'game', fen: m.fenBefore, moves: [r.best], start: 0, ok, bad: [m.uci], ep: top,
        themes: [...themes], phase, ...(time ? { time } : {}), from: g.title + ', move ' + Math.ceil(m.ply / 2), played: m.san, label: NAME[r.label], ref: g.id,
      });
    } else if (GOOD.has(r.label) && before) {
      const cont = before.lines.find((l) => l.pv[0] === m.uci)?.pv.slice(1) ?? [];
      const mate = after?.terminal === 'checkmate' ? 1 : undefined;
      for (const k of skillsOfTactic(tacticOf(m.fenBefore, [m.uci, ...cont]), mate)) used.add(k);
      if (time) calm++;
    } else if (time && !BAD.has(r.label)) calm++;
  });
  // three good moves or more with little time left: time trouble handled
  if (calm >= 3) used.add('time');
  return { cards, used: [...used] };
}

