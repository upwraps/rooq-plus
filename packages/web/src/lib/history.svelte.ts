/** Your finished games against bots and the CPU, newest first. Local only. No ratings. */
import type { Color } from '@rooq/rules';
import { OLD_LEVELS } from './engines';

export interface PlayedGame {
  id: string;
  at: number;
  opp: string;
  oppName: string;
  /** the bot's level or the CPU's strength; 3300 = Max */
  oppRating: number;
  engine: boolean;
  you: Color;
  /** PGN result */
  result: string;
  outcome: 'win' | 'loss' | 'draw';
  reason: string;
  /** time control label, '' when there was no clock */
  tc: string;
  moves: number;
  pgn: string;
  fen?: string;
}

const KEY = 'rooq.games.v1';
const MAX = 100;

/**
 * Older saves: before Abort existed, resigning was the only way out of a bot game, so a resignation in the first
 * 15 moves of a game from that time (those games carry ratingBefore) was a cancelled game, not a loss.
 * Engine levels became the CPU.
 */
function tidy(list: PlayedGame[]): PlayedGame[] {
  return list
    .filter((g) => !('ratingBefore' in g && g.reason === 'You resigned' && g.moves <= 15))
    .map((g) => {
      const old = OLD_LEVELS[g.opp];
      const tc = g.tc === 'No clock' ? '' : g.tc;
      return old !== undefined ? { ...g, opp: 'cpu', oppName: 'CPU', oppRating: old || 3300, tc } : { ...g, tc };
    });
}

function read(): PlayedGame[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? tidy(v) : [];
  } catch {
    return [];
  }
}

class History {
  games = $state.raw<PlayedGame[]>(read());

  add(g: PlayedGame) {
    this.games = [g, ...this.games.filter((x) => x.id !== g.id)].slice(0, MAX);
    this.save();
  }

  /** Drop one game (a game that should not count). */
  remove(id: string) {
    this.games = this.games.filter((x) => x.id !== id);
    this.save();
  }

  clear() {
    this.games = [];
    this.save();
  }

  private save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.games)); } catch { /* full */ }
  }

  get stats() {
    const g = this.games;
    const wins = g.filter((x) => x.outcome === 'win').length;
    const draws = g.filter((x) => x.outcome === 'draw').length;
    return { played: g.length, wins, draws, losses: g.length - wins - draws };
  }
}

export const history = new History();
