import type { Goal } from './types';

/**
 * The line under a play-out's prompt. Holding a draw you defend and the other side attacks; going for a win or a
 * queen the other side defends. scripts/learn/claims.ts checks it against each play step's goal.
 */
export function playLine(goal: Goal, me: 'white' | 'black'): string {
  return 'You play ' + (me === 'white' ? 'White' : 'Black') + '. ' + (goal === 'draw' ? 'The other side attacks as well as it can.' : 'The other side defends as well as it can.');
}
