import { Glicko2 } from 'glicko2';

export interface Gl { r: number; rd: number; vol: number }
/** a new rating starts less wide than Glicko-2's 350, so one early miss moves it about 90, not 177 */
export const START: Gl = { r: 1500, rd: 250, vol: 0.06 };

/** Glicko-2 for one result against a puzzle (lichess style: the puzzle is the opponent, tau 0.75). */
export function rate(me: Gl, p: { rating: number; rd: number }, win: boolean): Gl {
  const g = new Glicko2({ tau: 0.75, rating: 1500, rd: 350, vol: 0.06 });
  const a = g.makePlayer(me.r, me.rd, me.vol);
  const b = g.makePlayer(p.rating, Math.max(40, p.rd), 0.06);
  g.updateRatings([[a, b, win ? 1 : 0]]);
  // a floor on the deviation keeps the rating moving; a cap keeps a long break from making it wild
  return { r: Math.round(a.getRating()), rd: Math.min(350, Math.max(60, a.getRd())), vol: Math.min(0.1, a.getVol()) };
}
