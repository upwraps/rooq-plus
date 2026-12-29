import type { BoardOptions, RooqBoard } from '@rooq/board';
declare global {
  interface Window {
    board: RooqBoard;
    log: unknown[][];
    mount: (opts: BoardOptions & { legalObj?: Record<string, string[]> }) => void;
  }
}
export {};
