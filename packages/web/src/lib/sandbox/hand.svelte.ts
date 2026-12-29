/** Pieces in hand: the one you picked up to place, and the board's way to start dragging one. */
import type { Side } from './engine';
class Hand {
  armed = $state(0);
  drag: ((role: number, c: Side, e: MouseEvent) => void) | null = null;
}
export const hand = new Hand();
