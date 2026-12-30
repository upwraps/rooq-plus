/** PGN files to save: one game from the board, or every game in your history in one file. */
import type { PlayedGame } from './history.svelte';

/** All games in one PGN file, oldest first (the order a database expects), a blank line between games. */
export function gamesToPgn(games: readonly Pick<PlayedGame, 'pgn' | 'at'>[]): string {
  return [...games]
    .sort((a, b) => a.at - b.at)
    .map((g) => g.pgn.trim())
    .filter(Boolean)
    .join('\n\n') + '\n';
}

const tag = (pgn: string, name: string) => pgn.match(new RegExp(`\\[${name} "([^"]*)"\\]`))?.[1];
const safe = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** A file name from the game's tags: White-vs-Black-2026-12-30.pgn, or rooq-game.pgn when the tags say nothing. */
export function pgnFileName(pgn: string): string {
  const w = tag(pgn, 'White');
  const b = tag(pgn, 'Black');
  const d = tag(pgn, 'Date')?.replace(/\./g, '-');
  const parts = [w && w !== '?' ? safe(w) : '', b && b !== '?' ? safe(b) : ''].filter(Boolean);
  const name = [parts.join('-vs-'), d && !d.includes('?') ? d : ''].filter(Boolean).join('-');
  return (name || 'rooq-game') + '.pgn';
}

/** Save text as a file in the browser's downloads. */
export function downloadText(name: string, text: string, type = 'application/x-chess-pgn') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
