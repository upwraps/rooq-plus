export * from './uci';
export * from './engine';
export * from './pool';

/** The engine program, served unmodified from /engine/ with its licence and source. */

/** the site's folder when built by Vite under a sub-path ('/' otherwise, and in Node) */
const B: string = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
export const STOCKFISH_URL = B + 'engine/stockfish-19-lite-single.js';
export const STOCKFISH_ID = 'sf19-lite';
