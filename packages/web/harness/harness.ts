// the board's styles go in as text: the app build makes one stylesheet for everything (vite.config.ts cssCodeSplit),
// and the harness must test the board alone, without the app's page styles
import boardCss from '@rooq/board/board.css?inline';
import piecesCss from '../src/pieces.css?inline';
import { createBoard, type BoardOptions, type RooqBoard } from '@rooq/board';

declare global {
  interface Window {
    board: RooqBoard;
    log: unknown[][];
    mount: (opts: BoardOptions & { legalObj?: Record<string, string[]> }) => void;
  }
}

document.head.append(Object.assign(document.createElement('style'), { textContent: boardCss + piecesCss }));

const host = document.getElementById('b')!;
host.className = 'board-host';
host.setAttribute('style', ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'].map((c) => `--pc-${c}: url('/pieces/cburnett/${c}.svg')`).join('; '));
window.log = [];
const names = ['press', 'moved', 'placed', 'changed', 'userMove', 'userDrop', 'premoveSet', 'premoveUnset', 'predropSet', 'predropUnset', 'shapes'] as const;

window.mount = (opts) => {
  window.board?.destroy();
  window.log = [];
  const on: Record<string, (...a: unknown[]) => void> = {};
  for (const n of names) on[n] = (...a: unknown[]) => window.log.push([n, ...a.map((x) => (x instanceof Map ? Object.fromEntries(x) : x))]);
  const { legalObj, ...rest } = opts;
  if (legalObj) rest.moves = { ...(rest.moves ?? {}), legal: new Map(Object.entries(legalObj)) };
  window.board = createBoard(host, { ...rest, on: on as BoardOptions['on'] });
};
window.mount({});
document.body.dataset.ready = '1';
