export type Color = 'white' | 'black';
export type Role = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
/** Square name, a1..h8. */
export type Key = string;

export interface Piece {
  color: Color;
  role: Role;
  promoted?: boolean;
  /** extra classes for pieces drawn another way (the Sandbox's fairy pieces); part of what makes two pieces the same */
  look?: string;
}

export interface Brush {
  color: string;
  opacity: number;
  width: number;
}

export interface Shape {
  orig: Key;
  dest?: Key;
  brush?: string;
  /** line width override (brush units, 64 = one square) */
  width?: number;
  /** halo colour drawn blurred behind the shape */
  halo?: string;
  /** translucent piece on orig (host shapes only) */
  piece?: { role: Role; color: Color; scale?: number };
  label?: { text: string; fill?: string };
  /** custom SVG markup in a 100x100 box, one square big */
  svg?: { html: string; at?: 'orig' | 'dest' | 'label' };
  below?: boolean;
  /** a knight's jump is drawn as an L instead of a straight line */
  bend?: boolean;
  /** arrows: the shaft starts this far from the centre of orig (brush units, 64 = one square), off the piece there */
  start?: number;
}

export interface MoveMeta {
  premove: boolean;
  ctrlKey?: boolean;
  holdTime?: number;
  captured?: Piece;
}

export interface DropMeta {
  premove: false;
  predrop: boolean;
}

export interface PremoveContext {
  orig: Key;
  dest: Key;
  origXY: [number, number];
  destXY: [number, number];
  role: Role;
  pieces: ReadonlyMap<Key, Piece>;
  own: Key[];
  enemy: Key[];
  color: Color;
  homeRookFiles: number[];
  lastMove?: Key[];
}

export interface BoardEvents {
  press(key: Key): void;
  moved(orig: Key, dest: Key, captured?: Piece): void;
  placed(piece: Piece, key: Key): void;
  changed(): void;
  userMove(orig: Key, dest: Key, meta: MoveMeta): void;
  userDrop(role: Role, key: Key, meta: DropMeta): void;
  premoveSet(orig: Key, dest: Key, meta: { ctrlKey: boolean }): void;
  /** a piece of yours tried on a square it cannot go to (not on one of your own pieces, which selects that piece) */
  illegal(orig: Key, dest: Key): void;
  premoveUnset(): void;
  predropSet(role: Role, key: Key): void;
  predropUnset(): void;
  /** synchronous */
  shapes(shapes: Shape[]): void;
  /** synchronous */
  built(layers: BoardLayers): void;
}

export interface BoardLayers {
  wrap: HTMLElement;
  board: HTMLElement;
  pieces: HTMLElement;
  ink: SVGSVGElement;
  inkBelow: SVGSVGElement;
}

export interface BoardOptions {
  fen?: string;
  /** the position as pieces, for ones a FEN has no letter for; wins over fen */
  pieces?: ReadonlyMap<Key, Piece>;
  orientation?: Color;
  turn?: Color;
  check?: boolean | Color;
  lastMove?: Key[] | null;
  selected?: Key | null;
  coords?: 'edge' | 'squares' | 'none';
  rankLabels?: 'left' | 'right';
  readOnly?: boolean;
  blockMenu?: boolean;
  autoCastle?: boolean;
  stacked3d?: boolean;
  marks?: { lastMove?: boolean; check?: boolean; custom?: Map<Key, string> };
  motion?: { on?: boolean; ms?: number; ease?: 'in-out' | 'out'; captureFade?: boolean };
  moves?: {
    free?: boolean;
    player?: Color | 'both' | 'none';
    legal?: Map<Key, Key[]>;
    hints?: boolean;
    kingOntoRook?: boolean;
  };
  premove?: {
    on?: boolean;
    hints?: boolean;
    castle?: boolean;
    custom?: Map<Key, Key[]>;
    filter?: (ctx: PremoveContext) => boolean;
  };
  predrop?: { on?: boolean };
  drag?: {
    on?: boolean;
    threshold?: number;
    adaptive?: boolean;
    ghost?: boolean;
    trashOffBoard?: boolean;
    /** Rooq: lift the dragged piece this many squares above the finger on touch */
    touchLift?: number;
    /** Rooq: on touch, a drop within this many squares of a legal square's centre lands there */
    magnet?: number;
    jsHover?: boolean;
  };
  tapMove?: boolean;
  touch?: { blockScroll?: boolean; ignoreRadius?: number };
  trustSynthetic?: boolean;
  ink?: {
    on?: boolean;
    visible?: boolean;
    snap?: boolean;
    eraseOnPieceTap?: boolean;
    brushes?: Record<string, Brush>;
    user?: Shape[];
    auto?: Shape[];
  };
  keyboard?: boolean;
  /** element that receives --rq-board-w / --rq-board-h */
  sizeVarsOn?: HTMLElement;
  on?: Partial<BoardEvents>;
}
