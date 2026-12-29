import { Position } from '@rooq/rules';
import type { Lesson, Step } from './types';

/**
 * What a lesson's tile shows instead of a tiny board: the piece the lesson is about (the piece on the first arrow or
 * ring of its first idea, or the piece you move first), or a short mark for the lessons about the board and notation.
 */
const TEXT: Record<string, string> = { 'u0-board': 'e4', 'u0-notation': 'Nf3', 'u0-values': '9', 'u0-check': '+', 'u0-mate': '#', 'u0-special': 'O-O' };
const code = (p: { role: string; color: string } | undefined) => (p ? (p.color === 'white' ? 'w' : 'b') + (p.role === 'knight' ? 'N' : p.role[0].toUpperCase()) : undefined);

function firstMover(s: Step): string | undefined {
  try {
    if (s.t === 'find') {
      const pos = Position.fromFen(s.fen);
      if (s.start) { const c = pos.legalCodes().find((x) => pos.uci(x) === s.moves[0]); if (c === undefined) return undefined; pos.make(c); pos.commit(); }
      return code(pos.pieceAt(s.moves[s.start].slice(0, 2)));
    }
    if (s.t === 'squares' && s.of) return code(Position.fromFen(s.fen).pieceAt(s.of));
    if (s.t === 'choose') { const u = s.options.find((o) => o.uci)?.uci; return u ? code(Position.fromFen(s.fen).pieceAt(u.slice(0, 2))) : undefined; }
    if (s.t === 'play') {
      // a play-out: the strongest piece of the side you play
      const pos = Position.fromFen(s.fen), me = pos.toMove;
      for (const role of ['queen', 'rook', 'bishop', 'knight', 'pawn']) for (const f of 'abcdefgh') for (let r = 1; r <= 8; r++) { const p = pos.pieceAt(f + r); if (p && p.color === me && p.role === role) return code(p); }
    }
  } catch { /* a bad step shows no piece */ }
  return undefined;
}

export function thumbOf(l: Lesson): { piece?: string; text?: string } {
  if (TEXT[l.id]) return { text: TEXT[l.id] };
  for (const s of l.steps) {
    if (s.t !== 'idea') continue;
    for (const sh of s.shapes ?? []) {
      try { const p = code(Position.fromFen(s.fen).pieceAt(sh.split('@')[0].slice(0, 2))); if (p) return { piece: p }; } catch { /* next */ }
    }
  }
  for (const s of l.steps) { const p = firstMover(s); if (p) return { piece: p }; }
  return { text: String(l.title[0]) };
}
