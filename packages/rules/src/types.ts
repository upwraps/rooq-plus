export type Color = 'white' | 'black';
export type Role = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

export interface Piece {
  color: Color;
  role: Role;
  promoted?: boolean;
}

/** A move in friendly form. Castling is stored king-onto-rook (to = rook square). */
export interface Move {
  from: string;
  to: string;
  promotion?: Role;
  castle?: 'king' | 'queen';
}

export class FenError extends Error {}
export class MoveError extends Error {}
