import { Position } from '@rooq/rules';
import type { Puzzle } from './data';

/** A UCI move's code in a position, or undefined when it is not legal there. */
export function codeOf(pos: Position, uci: string): number | undefined {
  const promo = uci[4] ? ({ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' } as const)[uci[4] as 'q'] : undefined;
  return pos.findCode({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: promo });
}

/** The position the solver sees: after the other side's first move, with the solver to move. */
export function puzzleView(p: Puzzle): { fen: string; color: 'white' | 'black'; last?: string } {
  if (!p.start) return { fen: p.fen, color: Position.fromFen(p.fen).toMove };
  const pos = Position.fromFen(p.fen);
  const c = codeOf(pos, p.moves[0]);
  if (c !== undefined) { pos.make(c); pos.commit(); }
  return { fen: pos.fen(), color: pos.toMove, last: p.moves[0] };
}

/** 0:07, 1:24, 12:05 */
export const clockText = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};
/** time to the next UK midnight, "5 h 12 min" */
export function untilTomorrow(d = new Date()): string {
  const uk = new Date(d.toLocaleString('en-US', { timeZone: 'Europe/London' }));
  const mins = 24 * 60 - (uk.getHours() * 60 + uk.getMinutes());
  const h = Math.floor(mins / 60), m = mins % 60;
  return (h ? h + ' h ' : '') + m + ' min';
}

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const fmtMs = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min' : s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s';
};

/** one way to write a day everywhere in lists: Today, Yesterday, or 19 Nov */
export function dayText(t: number): string {
  const d = (x: number) => new Date(x).toDateString();
  if (d(t) === d(Date.now())) return 'Today';
  if (d(t) === d(Date.now() - 864e5)) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
