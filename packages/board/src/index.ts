import { RooqBoard } from './board';
import type { BoardOptions } from './types';

export { RooqBoard };
export * from './types';
export { readPlacement, writePlacement, START } from './placement';
export { ghostDests } from './ghostmoves';
export { planMotion, easeInOut, easeOut } from './motion';
export { DEFAULT_BRUSHES, layoutInk, slotOf, snapTarget } from './ink';

/** Mount a board into an element. The element's CSS size decides the board size. */
export function createBoard(el: HTMLElement, opts: BoardOptions = {}): RooqBoard {
  return new RooqBoard(el, opts);
}
