/**
 * Game summary: what kind of game it was (from the expected-points curve) and one line about how it
 * went for you. Lines are Rooq's own.
 */
import type { Color, MoveReview } from './types';

export type GameType = 'balanced' | 'smooth' | 'tense' | 'sharp' | 'wild' | 'giveaway' | 'sudden';

export const GAME_TYPES: Record<GameType, { title: string; about: string }> = {
  balanced: { title: 'Balanced', about: 'Neither side ever got a real edge.' },
  smooth: { title: 'Smooth', about: 'One side took over and kept control.' },
  tense: { title: 'Tense', about: 'Both sides had the upper hand at times, but nobody broke through.' },
  sharp: { title: 'Sharp', about: 'The lead changed hands.' },
  wild: { title: 'Wild', about: 'The lead swung back and forth again and again.' },
  giveaway: { title: 'Giveaway', about: 'A winning position was let go.' },
  sudden: { title: 'Sudden', about: 'Level for a long time, then one move decided it.' },
};

type Out = 'win' | 'draw' | 'loss';
interface Personal { win: string[]; draw: string[]; drawAhead?: string[]; loss: string[] }
interface Neutral { decisive: string[]; draw: string[] }

const P: Record<GameType, Personal> = {
  balanced: {
    win: ['A close, even game, and you came out on top.', 'Level almost all the way, and you found the win.'],
    draw: ['An even game from start to finish.', 'Neither side gave anything away.'],
    loss: ['Close all the way; it just did not fall your way.', 'An even game that went the other way at the end.'],
  },
  smooth: {
    win: ['You took the lead and never let go.', 'A clean win: once you were ahead, you stayed ahead.'],
    drawAhead: ['You were better for a long stretch but it ended in a draw.', 'You had the upper hand, but the win did not come.'],
    draw: ['You were under pressure for a long time but held the draw.', 'A tough defence, and a draw at the end.'],
    loss: ['Your opponent took over and kept control.', 'This one got away early and never came back.'],
  },
  tense: {
    win: ['Both sides had their moments, and you got there in the end.', 'Chances on both sides, and the win went to you.'],
    draw: ['Both sides had chances; a fair draw.', 'Back and forth without a breakthrough, so a draw.'],
    loss: ['You had your chances too, but this one went their way.', 'Both sides had their moments; this time it went the other way.'],
  },
  sharp: {
    win: ['A real fight, and you came out on top.', 'The lead changed hands, but you finished on top.'],
    draw: ['A sharp fight that ended level.', 'Chances for both sides, and a draw at the end.'],
    loss: ['A sharp game that could have gone either way.', 'You led at one point, but it slipped away.'],
  },
  wild: {
    win: ['A wild game, and you came out on top.', 'Chances flew both ways, but the last word was yours.'],
    draw: ['A wild game that settled into a draw.', 'Chances everywhere, and in the end a draw.'],
    loss: ['A wild game that did not go your way.', 'Chances for both sides all game; this time it went their way.'],
  },
  giveaway: {
    win: ['A real comeback: you were lost and turned it around.', 'You were in trouble but turned it around.'],
    drawAhead: ['That should have been a win; it slipped to a draw.', 'You were winning, and it ended in a draw.'],
    draw: ['You were lost but saved the draw.', 'A good escape: you were losing and held the draw.'],
    loss: ['You were winning, but it slipped away.', 'This one got away from a winning position.'],
  },
  sudden: {
    win: ['Even for a long time, then you saw your chance and took it.', 'Level for ages, then one chance, and you took it.'],
    draw: ['Level, then a big chance, and still a draw.'],
    loss: ['Even for a long time, until one move decided it.', 'One mistake made the difference.'],
  },
};

const N: Record<GameType, Neutral> = {
  balanced: { decisive: ['A close, even game that {winner} won.'], draw: ['An even game from start to finish.'] },
  smooth: { decisive: ['{winner} took the lead and kept it.'], draw: ['One side was better for a long time, but it ended in a draw.'] },
  tense: { decisive: ['Both sides had their moments; {winner} got there in the end.'], draw: ['Both sides had chances; a fair draw.'] },
  sharp: { decisive: ['A sharp fight that {winner} won.'], draw: ['A sharp fight that ended level.'] },
  wild: { decisive: ['A wild game; {winner} came out on top.'], draw: ['A wild game that ended in a draw.'] },
  giveaway: { decisive: ['{loser} was winning at one point, but {winner} took the game.'], draw: ['One side was winning but let it slip to a draw.'] },
  sudden: { decisive: ['Even for a long time, until one move decided it for {winner}.'], draw: ['Level for a long time, then a big chance, and still a draw.'] },
};

const FLAG = {
  savedP: ['The clock saved you: your opponent ran out of time.', 'You were worse at the end, but their clock ran out first.'],
  lostP: ['You had the better position, but the clock ran out.', 'The position was good for you; the clock was not.'],
  N: ['The game was decided on the clock.'],
};

export interface GameSummary { type: GameType; title: string; about: string; line: string }

/** White's expected points before the first move and after each one. */
export function whiteSeries(reviews: (MoveReview | undefined)[]): number[] {
  const all = reviews.filter((r): r is MoveReview => !!r);
  if (!all.length) return [];
  const first = all[0];
  const s = [first.color === 'white' ? first.epBest : 1 - first.epBest];
  for (const r of all) s.push(r.color === 'white' ? r.epAfter : 1 - r.epAfter);
  return s;
}

export function gameType(series: number[], result?: string): GameType {
  const adv = (e: number) => (e >= 0.65 ? 'w' : e <= 0.35 ? 'b' : '');
  const seq: string[] = [];
  for (const e of series) {
    const a = adv(e);
    if (a && seq[seq.length - 1] !== a) seq.push(a);
  }
  if (!seq.length) return 'balanced';
  const won = result === '1-0' ? 'w' : result === '0-1' ? 'b' : result === '1/2-1/2' ? 'd' : undefined;
  const everW = series.some((e) => e >= 0.8), everB = series.some((e) => e <= 0.2);
  const last = series[series.length - 1];
  const end = won ?? (last >= 0.8 ? 'w' : last <= 0.2 ? 'b' : 'd');
  if ((everW && end !== 'w') || (everB && end !== 'b')) {
    // a side that was winning did not win; only a giveaway when that side is not also the winner at the end
    if (!(everW && everB && seq.length >= 4)) return 'giveaway';
  }
  const changes = seq.length - 1;
  if (changes >= 3) return 'wild';
  if (changes >= 1) return everW || everB ? 'sharp' : 'tense';
  const i = series.findIndex((e) => adv(e) !== '');
  if (i >= 20 && series[i - 1] > 0.4 && series[i - 1] < 0.6 && (series[i] >= 0.8 || series[i] <= 0.2)) return 'sudden';
  return 'smooth';
}

export function gameSummary(reviews: (MoveReview | undefined)[], o: { you?: Color; result?: string; termination?: string; seed?: number; names?: { white: string; black: string }; mated?: boolean } = {}): GameSummary | undefined {
  const s = whiteSeries(reviews);
  if (s.length < 2) return undefined;
  const type = gameType(s, o.result);
  const { title, about } = GAME_TYPES[type];
  const pick = (list: string[]) => list[(o.seed ?? s.length) % list.length];
  const won = o.result === '1-0' ? 'white' : o.result === '0-1' ? 'black' : o.result === '1/2-1/2' ? 'draw' : undefined;
  if (!won) return { type, title, about, line: about };
  const last = s[s.length - 1];
  const flag = /time/i.test(o.termination ?? '');
  // players by name when the game has them, so the line reads like the rest of the review
  const name = (c: string) => (c === 'white' ? o.names?.white || 'White' : o.names?.black || 'Black');
  // a short decisive game that did not end in mate (nor on time) was resigned before it got going: say that, not a story
  const plies = reviews.length;
  const loserEp = won === 'white' ? 1 - last : last;
  if (won !== 'draw' && plies < 20 && !flag && !o.mated && loserEp > 0.25) {
    const moves = Math.ceil(plies / 2) + (Math.ceil(plies / 2) === 1 ? ' move' : ' moves');
    const loser = won === 'white' ? 'black' : 'white';
    const who = o.you ? (loser === o.you ? 'You' : name(loser)) : name(loser);
    return { type, title, about, line: who + ' resigned after ' + moves + '.' };
  }
  if (!o.you) {
    let line = won === 'draw' ? pick(N[type].draw) : pick(N[type].decisive).replace('{winner}', name(won)).replace('{loser}', name(won === 'white' ? 'black' : 'white'));
    if (flag && won !== 'draw') line = pick(FLAG.N);
    return { type, title, about, line: line[0].toUpperCase() + line.slice(1) };
  }
  const mine = (e: number) => (o.you === 'white' ? e : 1 - e);
  const out: Out = won === 'draw' ? 'draw' : won === o.you ? 'win' : 'loss';
  if (flag && out === 'win' && mine(last) < 0.4) return { type, title, about, line: pick(FLAG.savedP) };
  if (flag && out === 'loss' && mine(last) > 0.6) return { type, title, about, line: pick(FLAG.lostP) };
  const t = P[type];
  let list = t[out];
  if (out === 'draw' && t.drawAhead) {
    const ahead = s.some((e) => mine(e) >= (type === 'giveaway' ? 0.8 : 0.65));
    if (ahead) list = t.drawAhead;
  }
  return { type, title, about, line: pick(list) };
}
