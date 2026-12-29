/**
 * After a review finishes: your Mistakes, Blunders and Misses become Mistake Deck cards (every move within 0.03
 * expected points of the best is accepted), the skills you played well are counted as real use, and the review
 * counts for XP and the streak once per game.
 */
import { hash } from '../store';
import { deck } from './deck.svelte';
import { loop } from './loop.svelte';
import { cardsOf, type ReviewedGame } from './gamecards';

export type { ReviewedGame } from './gamecards';

/** the whole step: cards into the deck, real use, and the review counted (once per game) */
export function ingest(g: ReviewedGame): number {
  const { cards, used } = cardsOf(g, hash);
  const added = deck.add(cards);
  loop.useSkills(g.id, used);
  if (loop.firstReview(g.id)) loop.act('review');
  return added;
}
