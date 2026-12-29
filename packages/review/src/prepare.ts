import { Position, mainline, parseSanCode, type Game } from '@rooq/rules';
import type { PlyMove, PosEval } from './types';

export type OpeningRow = [eco: string, name: string, san: string];

/** Opening book: position key (placement, side, castling, ep) -> name. Built from the CC0 lichess chess-openings list. */
export class OpeningBook {
  private map = new Map<string, { eco: string; name: string }>();
  /** keys: the position key of each row (scripts/opt/opening-keys.ts), so nothing needs playing; checked by length */
  constructor(rows: OpeningRow[], keys?: readonly string[]) {
    if (keys && keys.length === rows.length) {
      rows.forEach(([eco, name], i) => { if (keys[i]) this.map.set(keys[i], { eco, name }); });
      return;
    }
    // most lines share their first moves with others: each line starts from the longest line already played that it
    // begins with (one position per line, so no move is played twice; a whole-table replay was a 0.5-0.8 s main-thread task)
    const done = new Map<string, Position | null>();
    for (const [eco, name, san] of rows) {
      const words = san.split(/\s+/).filter(Boolean);
      let at = words.length;
      let from: Position | null | undefined;
      for (; at > 0; at--) if ((from = done.get(words.slice(0, at).join(' '))) !== undefined) break;
      if (from === null) continue; // a line that cannot be played
      const pos = from ? from.clone() : Position.standard();
      let ok = true;
      for (let i = at; i < words.length; i++) {
        try { const c = parseSanCode(pos, words[i]); pos.make(c); pos.commit(); } catch { ok = false; break; }
      }
      done.set(words.join(' '), ok ? pos : null);
      if (ok) this.map.set(key(pos.fen()), { eco, name });
    }
  }
  get(fen: string) { return this.map.get(key(fen)); }
  get size() { return this.map.size; }
}

const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export interface Prepared {
  moves: PlyMove[];
  /** FEN of every main-line position, index = plies played */
  fens: string[];
  startFen: string;
  standardStart: boolean;
  chess960: boolean;
  /** deepest named opening reached by book moves */
  opening?: { eco: string; name: string; ply: number };
  /** positions the game ended in, by index */
  terminal: (PosEval['terminal'] | undefined)[];
}

/** Main line of a game laid out for the review. */
export function prepare(game: Game, book?: OpeningBook): Prepared {
  const nodes = mainline(game);
  const root = game.root;
  const startFen = root.fen;
  const standard = !game.chess960 && startFen === Position.standard().fen();
  const moves: PlyMove[] = [];
  const fens = [startFen];
  const terminal: Prepared['terminal'] = [];
  let inBook = standard;
  let opening: Prepared['opening'];
  let prevCapture: string | undefined;
  let pos = Position.fromFen(startFen, game.chess960);
  terminal.push(endOf(pos));
  nodes.forEach((n, i) => {
    const legal = pos.legalCodes().length;
    const uci = n.uci!;
    const to = uci.slice(2, 4);
    const target = pos.pieceAt(to);
    const mover = pos.pieceAt(uci.slice(0, 2));
    const capture = (!!target && target.color !== mover?.color) || (mover?.role === 'pawn' && uci[0] !== uci[2]);
    const ply = root.ply + i + 1;
    const hit = inBook && book ? book.get(n.fen) : undefined;
    if (!hit) inBook = false;
    else opening = { ...hit, ply };
    moves.push({
      ply,
      color: pos.toMove,
      uci,
      san: n.san!,
      fenBefore: pos.fen(),
      fenAfter: n.fen,
      legal,
      book: !!hit,
      recapture: capture && prevCapture === to,
    });
    prevCapture = capture ? to : undefined;
    pos = Position.fromFen(n.fen, game.chess960);
    fens.push(n.fen);
    terminal.push(endOf(pos));
  });
  return { moves, fens, startFen, standardStart: standard, chess960: game.chess960, opening, terminal };
}

/**
 * Positions whose engine result can depend on the moves that led to them: a position in the reversible stretch
 * up to them (since the last capture or pawn move) already occurs twice, so the engine would score a third time as a draw.
 * Every other position gives the same search from its FEN alone, so its result can be cached by FEN.
 */
export function needsHistory(fens: string[]): boolean[] {
  const keys = fens.map((f) => f.split(' ').slice(0, 4).join(' '));
  return fens.map((f, i) => {
    const hm = parseInt(f.split(' ')[4] ?? '0', 10) || 0;
    const seen = new Set<string>();
    for (let j = Math.max(0, i - hm); j <= i; j++) {
      if (seen.has(keys[j])) return true;
      seen.add(keys[j]);
    }
    return false;
  });
}

/** A FEN without the move number: the part an engine result depends on. */
export const fenKey = (fen: string) => fen.split(' ').slice(0, 5).join(' ');

function endOf(pos: Position): PosEval['terminal'] | undefined {
  if (pos.isCheckmate()) return 'checkmate';
  if (pos.isStalemate()) return 'stalemate';
  if (pos.isInsufficientMaterial()) return 'draw';
  return undefined;
}

/** Engine result for a position the game ended in. */
export function terminalEval(t: NonNullable<PosEval['terminal']>): PosEval {
  return { terminal: t, lines: [{ pv: [], score: t === 'checkmate' ? { mate: 0 } : { cp: 0 } }] };
}
