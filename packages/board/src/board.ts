import { ghostDests } from './ghostmoves';
import { DEFAULT_BRUSHES, drawItem, fingerprint, layoutInk, snapTarget, svgEl } from './ink';
import { easeInOut, easeOut, planMotion, type MotionPlan } from './motion';
import { ALL_KEYS, fileIdx, keyOf, other, pieceType, rankIdx, readPlacement, samePiece, writePlacement } from './placement';
import type { BoardEvents, BoardLayers, BoardOptions, Brush, Color, Key, Piece, Role, Shape } from './types';

type Pt = [number, number];

interface Settings {
  orientation: Color;
  turn: Color;
  coords: 'edge' | 'squares' | 'none';
  rankLabels: 'left' | 'right';
  readOnly: boolean;
  blockMenu: boolean;
  autoCastle: boolean;
  stacked3d: boolean;
  marks: { lastMove: boolean; check: boolean; custom?: Map<Key, string> };
  motion: { on: boolean; ms: number; ease: 'in-out' | 'out'; captureFade: boolean };
  moves: { free: boolean; player: Color | 'both' | 'none'; legal?: Map<Key, Key[]>; hints: boolean; kingOntoRook: boolean };
  premove: { on: boolean; hints: boolean; castle: boolean; custom?: Map<Key, Key[]>; filter?: NonNullable<BoardOptions['premove']>['filter'] };
  predrop: { on: boolean };
  drag: { on: boolean; threshold: number; adaptive: boolean; ghost: boolean; trashOffBoard: boolean; touchLift: number; magnet: number; jsHover: boolean };
  tapMove: boolean;
  touch: { blockScroll: boolean; ignoreRadius: number };
  trustSynthetic: boolean;
  ink: { on: boolean; visible: boolean; snap: boolean; eraseOnPieceTap: boolean; brushes: Record<string, Brush>; user: Shape[]; auto: Shape[] };
  keyboard: boolean;
  sizeVarsOn?: HTMLElement;
  on: Partial<BoardEvents>;
}

const defaults = (): Settings => ({
  orientation: 'white',
  turn: 'white',
  coords: 'edge',
  rankLabels: 'right',
  readOnly: false,
  blockMenu: false,
  autoCastle: true,
  stacked3d: false,
  marks: { lastMove: true, check: true },
  motion: { on: true, ms: 200, ease: 'in-out', captureFade: false },
  moves: { free: true, player: 'both', hints: true, kingOntoRook: true },
  premove: { on: true, hints: true, castle: true },
  predrop: { on: false },
  drag: { on: true, threshold: 3, adaptive: true, ghost: true, trashOffBoard: false, touchLift: 0, magnet: 0, jsHover: false },
  tapMove: true,
  touch: { blockScroll: false, ignoreRadius: 1 },
  trustSynthetic: false,
  ink: { on: true, visible: true, snap: true, eraseOnPieceTap: true, brushes: { ...DEFAULT_BRUSHES }, user: [], auto: [] },
  keyboard: true,
  on: {},
});

const isPlain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

function merge(target: Record<string, unknown>, src: Record<string, unknown>) {
  for (const k of Object.keys(src)) {
    const v = src[k];
    if (v === undefined && !(k in target)) continue;
    if (isPlain(v) && isPlain(target[k]) && k !== 'brushes') merge(target[k] as Record<string, unknown>, v);
    else if (k === 'brushes' && isPlain(v)) target[k] = { ...(target[k] as object), ...v };
    else target[k] = v;
  }
}

interface DragRec {
  orig?: Key; // undefined = piece brought in from outside
  piece: Piece;
  start: Pt;
  pos: Pt;
  started: boolean;
  wasSelected: boolean;
  leftOrigin: boolean;
  touch: boolean;
  target: EventTarget | null;
  force?: boolean;
  hover?: Key;
  el?: HTMLElement;
}

interface DrawRec {
  orig: Key;
  dest?: Key;
  pos: Pt;
  brush: string;
  snap: boolean;
}

interface AnimRec {
  plan: MotionPlan;
  start: number;
  ms: number;
  p: number;
  fadeEls: HTMLElement[];
}

let boardSeq = 0;
const isTouchDevice = () => typeof window !== 'undefined' && ('ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0);
const ROLE_NAMES: Record<Role, string> = { pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king' };

export class RooqBoard {
  readonly id = ++boardSeq;
  private cfg: Settings = defaults();
  pieces = new Map<Key, Piece>();
  private check?: Key;
  private lastMove?: Key[];
  private selected?: Key;
  private premoveQ?: [Key, Key];
  private predropQ?: { role: Role; key: Key };
  private premoveHints: Key[] = [];
  private holdStart?: number;
  private lastWasDrag = !isTouchDevice();
  private lastCtrl = false;
  private drag?: DragRec;
  private draw?: DrawRec;
  private anim?: AnimRec;
  private boom?: { stage: 1 | 2; keys: Key[] };
  private boomTimers: number[] = [];
  private dropPiece?: Piece | null;
  private cursor: Key = 'e2';
  private cursorOn = false;
  private destroyed = false;

  // DOM
  private wrap!: HTMLElement;
  private board!: HTMLElement;
  private markLayer!: HTMLElement;
  private inkBelow!: SVGSVGElement;
  private fadeLayer!: HTMLElement;
  private pieceLayer!: HTMLElement;
  private ink!: SVGSVGElement;
  private autoLayer!: HTMLElement;
  private inkOver!: SVGSVGElement;
  private coordLayer!: HTMLElement;
  private overlay!: HTMLElement;
  private liveRegion!: HTMLElement;
  private ghostEl?: HTMLElement;
  private pieceEls = new Map<Key, HTMLElement>();
  private markEls: HTMLElement[] = [];
  private inkEls = new Map<string, Element[]>();
  private inkKey = '';
  private markers = new Set<string>();

  private W = 0;
  private H = 0;
  private rect?: DOMRect;
  private raf = 0;
  private renderQueued = false;
  private ro?: ResizeObserver;
  private promo?: { resolve: (i: number | undefined) => void };

  constructor(private host: HTMLElement, opts: BoardOptions = {}) {
    this.pieces = readPlacement('start');
    this.apply(opts, false);
    this.build();
    this.listen();
  }

  // ======================= configuration =======================

  set(opts: BoardOptions) {
    const flip = opts.orientation !== undefined && opts.orientation !== this.cfg.orientation;
    const readOnlyChange = opts.readOnly !== undefined && opts.readOnly !== this.cfg.readOnly;
    const coordsChange = (opts.coords !== undefined && opts.coords !== this.cfg.coords) || (opts.rankLabels !== undefined && opts.rankLabels !== this.cfg.rankLabels);
    if (flip) this.cancelMotion();
    this.apply(opts, true);
    if (flip || readOnlyChange) {
      if (flip) { this.cancelDrag(); this.deselect(); }
      this.rebuild();
    } else if (coordsChange) this.renderCoords();
    this.requestRender();
  }

  private apply(opts: BoardOptions, animate: boolean) {
    const { fen, pieces, check, lastMove, selected, ...rest } = opts;
    merge(this.cfg as unknown as Record<string, unknown>, rest as Record<string, unknown>);
    if (opts.moves && 'legal' in opts.moves) this.cfg.moves.legal = opts.moves.legal;
    if (opts.ink && 'auto' in opts.ink) this.cfg.ink.auto = opts.ink.auto ?? [];
    if (!this.cfg.moves.kingOntoRook && this.cfg.moves.legal) this.trimRookCastles();
    if (fen !== undefined || pieces) {
      const next = pieces ? new Map(pieces) : readPlacement(fen!);
      if (animate) this.animate(() => { this.pieces = next; });
      else this.pieces = next;
      this.cfg.ink.user = opts.ink?.user ?? [];
    }
    if ('check' in opts) this.setCheck(check);
    if ('lastMove' in opts) this.lastMove = lastMove && lastMove.length ? lastMove.slice() : undefined;
    if ('selected' in opts) {
      if (selected) this.selectKey(selected);
      else this.deselect();
    }
    if (this.selected) this.computePremoveHints();
  }

  private trimRookCastles() {
    const legal = new Map(this.cfg.moves.legal!);
    this.cfg.moves.legal = legal;
    const color = this.cfg.moves.player;
    for (const [orig, dests] of legal) {
      const p = this.pieces.get(orig);
      if (!p || p.role !== 'king' || (color !== 'both' && p.color !== color)) continue;
      if (orig !== 'e1' && orig !== 'e8') continue;
      const r = orig[1];
      let out = dests;
      if (out.includes('c' + r)) out = out.filter((d) => d !== 'a' + r);
      if (out.includes('g' + r)) out = out.filter((d) => d !== 'h' + r);
      legal.set(orig, out);
    }
  }

  private setCheck(v: boolean | Color | undefined) {
    this.check = undefined;
    if (!v) return;
    const color = v === true ? this.cfg.turn : v;
    for (const [k, p] of this.pieces) if (p.role === 'king' && p.color === color) this.check = k;
  }

  // ======================= public commands =======================

  getFen(): string {
    return writePlacement(this.pieces);
  }

  get orientation(): Color {
    return this.cfg.orientation;
  }

  get turn(): Color {
    return this.cfg.turn;
  }

  get selectedKey(): Key | undefined {
    return this.selected;
  }

  get queuedPremove(): [Key, Key] | undefined {
    return this.premoveQ;
  }

  get userShapes(): Shape[] {
    return this.cfg.ink.user.slice();
  }

  flip() {
    this.cancelMotion();
    this.cancelDrag();
    this.deselect();
    this.cfg.orientation = other(this.cfg.orientation);
    this.rebuild();
  }

  /** Host move: animated, no legality check, does not flip the side or clear dests. */
  move(orig: Key, dest: Key) {
    if (orig === dest || !this.pieces.has(orig)) return;
    this.animate(() => this.applyMove(orig, dest));
    this.emit('changed');
    this.requestRender();
  }

  diff(changes: Map<Key, Piece | undefined> | Record<Key, Piece | undefined>) {
    const entries = changes instanceof Map ? [...changes] : Object.entries(changes);
    this.animate(() => {
      for (const [k, p] of entries) {
        if (p) this.pieces.set(k, p);
        else this.pieces.delete(k);
      }
    });
    this.requestRender();
  }

  /** Behaves like a user press (animated move when it completes a click-click move). null deselects. */
  select(key: Key | null, force = false) {
    if (key === null) { this.deselect(); this.requestRender(); return; }
    this.pressSquare(key, force);
    this.requestRender();
  }

  place(piece: Piece, key: Key): boolean {
    if (this.pieces.has(key)) return false;
    this.pieces.set(key, piece);
    this.afterDrop(piece, key);
    this.requestRender();
    return true;
  }

  playPremove(): boolean {
    const q = this.premoveQ;
    if (!q) return false;
    const [orig, dest] = q;
    let ok = false;
    if (this.canMove(orig, dest)) {
      let captured: Piece | undefined;
      this.animate(() => { captured = this.applyMove(orig, dest); });
      this.afterUserMove();
      this.emit('changed');
      this.emit('userMove', orig, dest, { premove: true, captured });
      ok = true;
    }
    this.unsetPremove();
    this.requestRender();
    return ok;
  }

  cancelPremove() {
    this.unsetPremove();
    this.requestRender();
  }

  playPredrop(check: (drop: { role: Role; key: Key }) => boolean): boolean {
    const q = this.predropQ;
    if (!q) return false;
    let ok = false;
    const color = this.cfg.moves.player;
    if (check(q) && !this.pieces.has(q.key) && color !== 'both' && color !== 'none') {
      const piece = { role: q.role, color };
      this.pieces.set(q.key, piece);
      this.afterDrop(piece, q.key, true);
      ok = true;
    }
    this.unsetPredrop();
    this.requestRender();
    return ok;
  }

  cancelPredrop() {
    this.unsetPredrop();
    this.requestRender();
  }

  /** Clear the selection, the premove, the predrop and any drag. */
  cancel() {
    this.cancelDrag();
    this.deselect();
    this.unsetPremove();
    this.unsetPredrop();
    this.requestRender();
  }

  stop() {
    this.cfg.moves.player = 'none';
    this.cfg.moves.legal = undefined;
    this.cancelMotion();
    this.cancel();
  }

  explode(keys: Key[]) {
    this.boomTimers.forEach((t) => clearTimeout(t));
    this.boom = { stage: 1, keys };
    this.requestRender();
    this.boomTimers = [
      window.setTimeout(() => { this.boom = { stage: 2, keys }; this.requestRender(); }, 120),
      window.setTimeout(() => { this.boom = undefined; this.requestRender(); }, 240),
    ];
  }

  setShapes(shapes: Shape[]) {
    this.cfg.ink.user = shapes.slice();
    this.requestRender();
  }

  setAutoShapes(shapes: Shape[]) {
    this.cfg.ink.auto = shapes.slice();
    this.requestRender();
  }

  /** Square under a viewport point, or undefined when off the board. */
  squareAt(x: number, y: number): Key | undefined {
    const r = this.boardRect();
    if (!r.width || !r.height) return undefined;
    let col = Math.floor((8 * (x - r.left)) / r.width);
    let row = Math.floor((8 * (y - r.top)) / r.height);
    if (col < 0 || col > 7 || row < 0 || row > 7) return undefined;
    if (this.cfg.orientation === 'white') row = 7 - row;
    else col = 7 - col;
    return keyOf(col, row);
  }

  /** Full rebuild of every layer, no animation. */
  rebuild() {
    this.cancelMotion();
    this.build();
  }

  /** Start dragging a piece brought in from outside the board, from the host's own press event. */
  dragNewPiece(piece: Piece, e: MouseEvent | TouchEvent, force = false) {
    this.cancelDrag();
    const pos = this.pointOf(e) ?? [0, 0];
    const el = this.makePieceEl(piece);
    el.classList.add('dragging');
    this.pieceLayer.appendChild(el);
    this.drag = { piece, start: pos, pos, started: true, wasSelected: false, leftOrigin: false, touch: e.type.startsWith('touch'), target: e.target, force, el };
    this.kick();
  }

  /** Click-to-drop mode: every press places this piece. null/undefined turns it off. */
  setDropMode(piece: Piece | null | undefined) {
    this.dropPiece = piece === undefined ? undefined : piece;
    this.cancelDrag();
  }

  /** Rooq: built-in promotion chooser over the promotion file. Resolves undefined when dismissed. */
  async askPromotion(key: Key, color: Color, roles: Role[] = ['queen', 'knight', 'rook', 'bishop']): Promise<Role | undefined> {
    const i = await this.askPiece(key, roles.map((role) => ({ role, color })));
    return i === undefined ? undefined : roles[i];
  }

  /** The same chooser over any pieces: resolves the index picked, undefined when dismissed. */
  askPiece(key: Key, choices: (Piece & { name?: string })[]): Promise<number | undefined> {
    this.closePromotion(undefined);
    return new Promise((resolve) => {
      this.promo = { resolve };
      const ov = this.overlay;
      ov.innerHTML = '';
      ov.classList.add('open');
      const f = fileIdx(key), r = rankIdx(key);
      const dir = r === 7 ? -1 : 1;
      choices.forEach((choice, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rq-promo-choice';
        btn.setAttribute('aria-label', 'Promote to ' + (choice.name ?? choice.role));
        const [x, y] = this.keyPos(keyOf(f, r + dir * i));
        btn.style.transform = `translate(${x}px, ${y}px)`;
        const pc = this.makePieceEl(choice);
        pc.style.transform = '';
        btn.appendChild(pc);
        btn.addEventListener('click', (ev) => { ev.stopPropagation(); this.closePromotion(i); });
        btn.addEventListener('keydown', (ev) => {
          if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
            ev.preventDefault();
            const list = [...ov.querySelectorAll<HTMLButtonElement>('.rq-promo-choice')];
            const j = list.indexOf(btn);
            const step = ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : -1;
            list[(j + step + list.length) % list.length].focus();
          } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.closePromotion(undefined); }
        });
        ov.appendChild(btn);
      });
      (ov.querySelector('button') as HTMLButtonElement | null)?.focus({ preventScroll: true });
    });
  }

  private closePromotion(pick: number | undefined) {
    const p = this.promo;
    this.promo = undefined;
    if (this.overlay) { this.overlay.classList.remove('open'); this.overlay.innerHTML = ''; }
    p?.resolve(pick);
  }

  get promoting(): boolean {
    return !!this.promo;
  }

  destroy() {
    this.stop();
    this.destroyed = true;
    this.unlisten();
    this.ro?.disconnect();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.boomTimers.forEach((t) => clearTimeout(t));
    this.host.innerHTML = '';
  }

  // ======================= rules of the widget =======================

  private movable(key: Key): boolean {
    const p = this.pieces.get(key);
    const pl = this.cfg.moves.player;
    return !!p && (pl === 'both' || (pl === p.color && this.cfg.turn === p.color));
  }

  private premovable(key: Key): boolean {
    const p = this.pieces.get(key);
    return !!p && this.cfg.premove.on && this.cfg.moves.player === p.color && this.cfg.turn !== p.color;
  }

  private selectable(key: Key): boolean {
    return (this.cfg.tapMove || this.cfg.drag.on) && (this.movable(key) || this.premovable(key));
  }

  private draggable(key: Key): boolean {
    const p = this.pieces.get(key);
    const pl = this.cfg.moves.player;
    return !!p && this.cfg.drag.on && (pl === 'both' || (pl === p.color && (this.cfg.turn === p.color || this.cfg.premove.on)));
  }

  private legalFor(key: Key): Key[] {
    return this.cfg.moves.legal?.get(key) ?? [];
  }

  private canMove(orig: Key, dest: Key): boolean {
    return orig !== dest && this.movable(orig) && (this.cfg.moves.free || this.legalFor(orig).includes(dest));
  }

  private premoveDests(key: Key): Key[] {
    if (!this.premovable(key)) return [];
    return this.cfg.premove.custom?.get(key) ?? ghostDests(key, this.pieces, this.cfg.moves.player as Color, this.cfg.premove.castle, this.cfg.premove.filter, this.lastMove);
  }

  private canPremove(orig: Key, dest: Key): boolean {
    return orig !== dest && this.premovable(orig) && this.premoveDests(orig).includes(dest);
  }

  private computePremoveHints() {
    this.premoveHints = this.selected && this.cfg.premove.hints ? this.premoveDests(this.selected) : [];
  }

  private selectKey(key: Key) {
    this.selected = key;
    this.holdStart = performance.now();
    this.computePremoveHints();
  }

  private deselect() {
    this.selected = undefined;
    this.premoveHints = [];
    this.holdStart = undefined;
  }

  private unsetPremove() {
    if (this.premoveQ) {
      this.premoveQ = undefined;
      this.emit('premoveUnset');
    }
  }

  private unsetPredrop() {
    if (this.predropQ) {
      this.predropQ = undefined;
      this.emit('predropUnset');
    }
  }

  /** Apply a move to the pieces with castling and en passant handling. Returns the captured piece. */
  private applyMove(orig: Key, dest: Key): Piece | undefined {
    const piece = this.pieces.get(orig);
    if (!piece || orig === dest) return undefined;
    let captured: Piece | undefined;
    const target = this.pieces.get(dest);
    if (target && target.color !== piece.color) captured = target;
    if (dest === this.selected) this.deselect();
    if (!(this.cfg.autoCastle && this.tryCastle(orig, dest, piece))) {
      if (piece.role === 'pawn' && orig[0] !== dest[0] && !target) {
        const victimKey = dest[0] + orig[1];
        const victim = this.pieces.get(victimKey);
        if (victim && victim.role === 'pawn' && victim.color !== piece.color) {
          this.pieces.delete(victimKey);
          captured = victim;
        }
      }
      this.pieces.set(dest, piece);
      this.pieces.delete(orig);
    }
    this.lastMove = [orig, dest];
    this.check = undefined;
    this.emit('moved', orig, dest, captured);
    return captured;
  }

  private tryCastle(orig: Key, dest: Key, king: Piece): boolean {
    if (king.role !== 'king' || orig[1] !== dest[1] || (orig[1] !== '1' && orig[1] !== '8')) return false;
    const r = rankIdx(orig);
    let rookKey = dest;
    if (orig[0] === 'e' && !this.pieces.has(dest)) {
      if (dest[0] === 'g') rookKey = 'h' + orig[1];
      else if (dest[0] === 'c') rookKey = 'a' + orig[1];
    }
    const rook = this.pieces.get(rookKey);
    if (!rook || rook.role !== 'rook' || rook.color !== king.color) return false;
    const right = fileIdx(rookKey) > fileIdx(orig);
    this.pieces.delete(orig);
    this.pieces.delete(rookKey);
    this.pieces.set(keyOf(right ? 6 : 2, r), king);
    this.pieces.set(keyOf(right ? 5 : 3, r), rook);
    return true;
  }

  private afterUserMove() {
    this.cfg.moves.legal = undefined;
    this.cfg.turn = other(this.cfg.turn);
    this.deselect();
  }

  /** Try a user move; animated for click moves, instant for drops. */
  private userMove(orig: Key, dest: Key, animated: boolean): boolean {
    if (this.canMove(orig, dest)) {
      const hold = this.holdStart !== undefined ? Math.round(performance.now() - this.holdStart) : 0;
      let captured: Piece | undefined;
      if (animated) this.animate(() => { captured = this.applyMove(orig, dest); });
      else { this.cancelMotion(); captured = this.applyMove(orig, dest); }
      this.afterUserMove();
      this.emit('changed');
      this.emit('userMove', orig, dest, { premove: false, ctrlKey: this.lastCtrl, holdTime: hold, captured });
      this.announceMove(orig, dest);
      return true;
    }
    if (this.canPremove(orig, dest)) {
      this.predropQ = undefined;
      this.premoveQ = [orig, dest];
      this.emit('premoveSet', orig, dest, { ctrlKey: this.lastCtrl });
      this.deselect();
      return true;
    }
    const mine = this.pieces.get(orig), there = this.pieces.get(dest);
    if (orig !== dest && mine && !this.cfg.moves.free && there?.color !== mine.color && (this.movable(orig) || this.premovable(orig))) this.emit('illegal', orig, dest);
    this.deselect();
    return false;
  }

  private pressSquare(key: Key, force = false) {
    this.emit('press', key);
    if (this.selected) {
      if (this.selected === key && !this.cfg.drag.on) {
        this.deselect();
        return;
      }
      if (this.selected !== key && (this.cfg.tapMove || force)) {
        if (this.userMove(this.selected, key, true)) {
          this.lastWasDrag = false;
          return;
        }
      }
    }
    if (this.selectable(key)) {
      if (this.selected !== key) this.selectKey(key);
    } else this.deselect();
  }

  private dropNew(piece: Piece, key: Key, force: boolean) {
    const pl = this.cfg.moves.player;
    const colorOk = pl === 'both' || (pl === piece.color && this.cfg.turn === piece.color);
    if ((!this.pieces.has(key) || force) && colorOk) {
      this.pieces.set(key, piece);
      this.afterDrop(piece, key);
      return;
    }
    if (this.canPredrop(piece, key)) {
      this.premoveQ = undefined;
      this.predropQ = { role: piece.role, key };
      this.emit('predropSet', piece.role, key);
      return;
    }
    this.unsetPremove();
    this.unsetPredrop();
  }

  private canPredrop(piece: Piece, key: Key): boolean {
    const target = this.pieces.get(key);
    return (
      this.cfg.predrop.on &&
      this.cfg.moves.player === piece.color &&
      this.cfg.turn !== piece.color &&
      (!target || target.color !== piece.color) &&
      !(piece.role === 'pawn' && (key[1] === '1' || key[1] === '8'))
    );
  }

  private afterDrop(piece: Piece, key: Key, predrop = false) {
    this.lastMove = [key];
    this.check = undefined;
    this.cfg.moves.legal = undefined;
    this.cfg.turn = other(this.cfg.turn);
    this.emit('placed', piece, key);
    this.emit('changed');
    this.emit('userDrop', piece.role, key, { premove: false, predrop });
  }

  // ======================= animation =======================

  private animate(mutate: () => void) {
    const m = this.cfg.motion;
    if (!m.on || m.ms < 70 || !this.board) {
      this.cancelMotion();
      mutate();
      this.requestRender();
      return;
    }
    const before = new Map(this.pieces);
    // pieces still flying from an older plan jump to their final squares
    this.clearFades();
    mutate();
    const plan = planMotion(before, this.pieces);
    // a jump of several moves (start to end of a game) snaps: sliding and fading thirty pieces at once only leaves
    // faded copies on the board while it runs
    if (!plan || plan.jump) {
      this.anim = undefined;
      this.requestRender();
      return;
    }
    const fadeEls = plan.fades.map(({ key, piece }) => {
      const el = this.makePieceEl(piece);
      el.classList.add('fading');
      const [x, y] = this.keyPos(key);
      el.style.transform = `translate(${x}px, ${y}px)`;
      this.fadeLayer.appendChild(el);
      return el;
    });
    this.anim = { plan, start: performance.now(), ms: m.ms, p: 0, fadeEls };
    this.renderPieces();
    this.renderMarks();
    this.kick();
  }

  private clearFades() {
    if (this.anim) for (const el of this.anim.fadeEls) el.remove();
  }

  private cancelMotion() {
    if (!this.anim) return;
    this.clearFades();
    this.anim = undefined;
    this.requestRender();
  }

  private stepAnim(now: number): boolean {
    const a = this.anim!;
    const t = Math.min(1, Math.max(0, (now - a.start) / a.ms));
    if (t >= 1) {
      this.clearFades();
      this.anim = undefined;
      this.render();
      return false;
    }
    a.p = this.cfg.motion.ease === 'out' ? easeOut(t) : easeInOut(t);
    if (this.cfg.motion.captureFade) for (const el of a.fadeEls) el.style.opacity = String(0.5 * (1 - a.p));
    this.renderPieces();
    return true;
  }

  // ======================= DOM build =======================

  private build() {
    const host = this.host;
    host.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'rq-wrap';
    const board = document.createElement('div');
    board.className = 'rq-board';
    const mk = (cls: string) => {
      const d = document.createElement('div');
      d.className = cls;
      board.appendChild(d);
      return d;
    };
    const mkSvg = (cls: string) => {
      const s = svgEl('svg');
      s.setAttribute('class', cls);
      s.setAttribute('viewBox', '-4 -4 8 8');
      s.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      const defs = svgEl('defs');
      const filter = svgEl('filter');
      filter.setAttribute('id', `rq${this.id}-halo-${cls.replace(/\s+/g, '-')}`);
      const blur = svgEl('feGaussianBlur');
      blur.setAttribute('stdDeviation', '0.013');
      filter.appendChild(blur);
      defs.appendChild(filter);
      s.appendChild(defs);
      board.appendChild(s);
      return s;
    };
    this.markLayer = mk('rq-marks');
    this.coordLayer = mk('rq-coords');
    this.inkBelow = mkSvg('rq-ink below');
    this.fadeLayer = mk('rq-fades');
    this.pieceLayer = mk('rq-pieces');
    this.ink = mkSvg('rq-ink above');
    this.autoLayer = mk('rq-auto');
    this.inkOver = mkSvg('rq-ink over');
    this.overlay = mk('rq-overlay');
    this.overlay.addEventListener('mousedown', (e) => e.stopPropagation());
    this.overlay.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    this.overlay.addEventListener('click', (e) => { if (e.target === this.overlay) this.closePromotion(undefined); });
    this.liveRegion = document.createElement('div');
    this.liveRegion.className = 'rq-sr';
    this.liveRegion.setAttribute('aria-live', 'polite');
    wrap.append(board, this.liveRegion);
    host.appendChild(wrap);
    this.wrap = wrap;
    this.board = board;
    this.pieceEls.clear();
    this.markEls = [];
    this.inkEls.clear();
    this.inkKey = '';
    this.markers.clear();
    this.ghostEl = undefined;
    wrap.classList.toggle('orientation-black', this.cfg.orientation === 'black');
    wrap.classList.toggle('orientation-white', this.cfg.orientation === 'white');
    wrap.classList.toggle('interactive', !this.cfg.readOnly);
    wrap.classList.toggle('stacked3d', this.cfg.stacked3d);
    if (this.cfg.keyboard && !this.cfg.readOnly) {
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'application');
      wrap.setAttribute('aria-label', 'Chess board');
    }
    if (!this.cfg.ink.visible) for (const s of [this.inkBelow, this.ink, this.inkOver]) s.style.display = 'none';
    this.measure();
    this.renderCoords();
    this.render();
    this.attachBoardListeners();
    this.cfg.on.built?.({ wrap, board, pieces: this.pieceLayer, ink: this.ink, inkBelow: this.inkBelow } as BoardLayers);
  }

  private measure() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    this.W = (Math.floor((w * dpr) / 8) * 8) / dpr;
    this.H = w && h ? (this.W * h) / w : this.W;
    this.board.style.width = this.W + 'px';
    this.board.style.height = this.H + 'px';
    this.board.style.setProperty('--rq-sq', this.W / 8 + 'px');
    const t = this.cfg.sizeVarsOn;
    if (t) {
      t.style.setProperty('--rq-board-w', this.W + 'px');
      t.style.setProperty('--rq-board-h', this.H + 'px');
    }
    this.rect = undefined;
  }

  private onResize = () => {
    const oldW = this.W, oldH = this.H;
    this.measure();
    if (oldW !== this.W || oldH !== this.H) {
      this.inkKey = '';
      this.render();
    }
  };

  private boardRect(): DOMRect {
    if (!this.rect) this.rect = this.board.getBoundingClientRect();
    return this.rect;
  }

  /** Pixel top-left of a square inside the board. */
  private keyPos(k: Key): Pt {
    const sx = this.W / 8, sy = this.H / 8;
    const f = fileIdx(k), r = rankIdx(k);
    return this.cfg.orientation === 'white' ? [f * sx, (7 - r) * sy] : [(7 - f) * sx, r * sy];
  }

  private fileRankPos(f: number, r: number): Pt {
    const sx = this.W / 8, sy = this.H / 8;
    return this.cfg.orientation === 'white' ? [f * sx, (7 - r) * sy] : [(7 - f) * sx, r * sy];
  }

  // ======================= rendering =======================

  private requestRender() {
    if (this.renderQueued || this.destroyed) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      if (!this.destroyed) this.render();
    });
  }

  /** Render immediately (used by tests and the frame loop). */
  render() {
    if (!this.board) return;
    this.renderPieces();
    this.renderMarks();
    if (!this.anim) this.renderInk();
  }

  private makePieceEl(p: Piece): HTMLElement {
    const el = document.createElement('div');
    el.className = `rq-piece ${p.color} ${p.role}${p.promoted ? ' promoted' : ''}${p.look ? ' ' + p.look : ''}`;
    (el as HTMLElement & { rqType?: string }).rqType = pieceType(p);
    return el;
  }

  private renderPieces() {
    const d = this.drag;
    const a = this.anim;
    const els = this.pieceEls;
    const spare: HTMLElement[] = [];
    const typeOf = (el: HTMLElement) => (el as HTMLElement & { rqType?: string }).rqType;
    for (const [k, el] of els) {
      const want = this.pieces.get(k);
      if (!want || pieceType(want) !== typeOf(el) || !!want.promoted !== el.classList.contains('promoted')) {
        spare.push(el);
        els.delete(k);
      }
    }
    for (const [k, p] of this.pieces) {
      if (els.has(k)) continue;
      const t = pieceType(p);
      const i = spare.findIndex((e) => typeOf(e) === t && !!p.promoted === e.classList.contains('promoted'));
      let el: HTMLElement;
      if (i >= 0) el = spare.splice(i, 1)[0];
      else {
        el = this.makePieceEl(p);
        this.pieceLayer.appendChild(el);
      }
      els.set(k, el);
    }
    for (const el of spare) el.remove();
    const sq = this.W / 8;
    for (const [k, el] of els) {
      let [x, y] = this.keyPos(k);
      let cls = '';
      let extra = '';
      if (d && d.orig === k && d.started) {
        const r = this.boardRect();
        x = d.pos[0] - r.left - sq / 2;
        y = d.pos[1] - r.top - sq / 2 - (d.touch ? this.cfg.drag.touchLift * sq : 0);
        cls = 'dragging';
        if (d.touch) extra = ' scale(1.2)';
      } else if (d && d.orig === k) {
        cls = 'lifted';
      } else if (a) {
        const from = a.plan.slides.get(k);
        if (from) {
          const [fx, fy] = this.fileRankPos(from[0], from[1]);
          x = fx + (x - fx) * a.p;
          y = fy + (y - fy) * a.p;
          cls = 'moving';
        }
      }
      el.classList.toggle('dragging', cls === 'dragging');
      el.classList.toggle('lifted', cls === 'lifted');
      el.classList.toggle('moving', cls === 'moving');
      if (this.cfg.stacked3d && cls !== 'dragging') el.style.zIndex = String(this.cfg.orientation === 'white' ? 3 + 7 - (rankIdx(k)) : 3 + rankIdx(k));
      el.style.transform = `translate(${x}px, ${y}px)${extra}`;
    }
    // piece brought in from outside
    if (d && !d.orig && d.el) {
      const r = this.boardRect();
      d.el.style.transform = `translate(${d.pos[0] - r.left - sq / 2}px, ${d.pos[1] - r.top - sq / 2 - (d.touch ? this.cfg.drag.touchLift * sq : 0)}px)`;
    }
    // ghost
    if (d && d.orig && this.cfg.drag.ghost) {
      if (!this.ghostEl || (this.ghostEl as HTMLElement & { rqType?: string }).rqType !== pieceType(d.piece)) {
        this.ghostEl?.remove();
        this.ghostEl = this.makePieceEl(d.piece);
        this.ghostEl.classList.add('ghost');
        this.pieceLayer.appendChild(this.ghostEl);
      }
      const [gx, gy] = this.keyPos(d.orig);
      this.ghostEl.style.transform = `translate(${gx}px, ${gy}px)`;
      this.ghostEl.style.visibility = 'visible';
    } else if (this.ghostEl) this.ghostEl.style.visibility = 'hidden';
  }

  private markMap(): Map<Key, Set<string>> {
    const m = new Map<Key, Set<string>>();
    const add = (k: Key, c: string) => {
      let s = m.get(k);
      if (!s) m.set(k, (s = new Set()));
      s.add(c);
    };
    const lm = this.lastMove;
    if (this.cfg.marks.lastMove && lm) {
      let keys = lm;
      if (lm.length === 2) {
        const [a, b] = lm;
        const sameRank = a[1] === b[1];
        if (!this.pieces.has(b) && a[0] === 'e' && (b[0] === 'a' || b[0] === 'h') && sameRank) {
          const between = b[0] === 'h' ? ['f', 'g'] : ['b', 'c', 'd'];
          if (between.some((f) => this.pieces.has(f + a[1]))) keys = [a, (b[0] === 'h' ? 'g' : 'c') + a[1]];
        }
      }
      for (const k of keys) add(k, 'last');
    }
    if (this.cfg.marks.check && this.check) add(this.check, 'check');
    if (this.selected) {
      add(this.selected, 'selected');
      if (this.cfg.moves.hints && !this.cfg.moves.free) {
        for (const d of this.legalFor(this.selected)) {
          add(d, 'dest');
          if (this.pieces.has(d)) add(d, 'occ');
        }
      }
      if (this.cfg.premove.hints) {
        for (const d of this.premoveHints) {
          add(d, 'pdest');
          if (this.pieces.has(d)) add(d, 'occ');
        }
      }
    }
    if (this.premoveQ) for (const k of this.premoveQ) add(k, 'pre');
    else if (this.predropQ) add(this.predropQ.key, 'pre');
    if (this.boom) for (const k of this.boom.keys) add(k, 'boom' + this.boom.stage);
    if (this.cfg.marks.custom) for (const [k, c] of this.cfg.marks.custom) for (const part of c.split(/\s+/)) if (part) add(k, part);
    if (this.drag?.hover) add(this.drag.hover, 'hover');
    if (this.cursorOn) add(this.cursor, 'cursor');
    return m;
  }

  private renderMarks() {
    const m = this.markMap();
    let i = 0;
    for (const [k, set] of m) {
      let el = this.markEls[i];
      if (!el) {
        el = document.createElement('div');
        this.markLayer.appendChild(el);
        this.markEls.push(el);
      }
      const cls = 'rq-mark ' + [...set].join(' ');
      if (el.className !== cls) el.className = cls;
      const [x, y] = this.keyPos(k);
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.style.display = '';
      i++;
    }
    for (; i < this.markEls.length; i++) {
      const el = this.markEls[i];
      if (el.style.display !== 'none') {
        el.style.display = 'none';
        el.className = 'rq-mark';
      }
    }
  }

  private markerFor(layer: SVGSVGElement, brush: string, color: string): string {
    const id = `rq${this.id}-ah-${brush}-${layer.classList.contains('below') ? 'b' : 'a'}`;
    if (!this.markers.has(id)) {
      this.markers.add(id);
      const mk = svgEl('marker');
      mk.setAttribute('id', id);
      mk.setAttribute('orient', 'auto');
      mk.setAttribute('markerWidth', '4');
      mk.setAttribute('markerHeight', '4');
      mk.setAttribute('refX', '2.6');
      mk.setAttribute('refY', '2');
      const path = svgEl('path');
      path.setAttribute('d', 'M0,0 V4 L4,2 Z');
      path.setAttribute('fill', color);
      mk.appendChild(path);
      layer.querySelector('defs')!.appendChild(mk);
    }
    return id;
  }

  private renderInk() {
    if (!this.cfg.ink.visible) return;
    const user = this.cfg.ink.user, auto = this.cfg.ink.auto;
    const shapes = [...user, ...auto];
    const dr = this.draw;
    let live: Shape | undefined;
    let erasing = -1;
    if (dr && dr.dest) {
      live = { orig: dr.orig, dest: dr.dest, brush: dr.brush };
      const i = user.findIndex((s) => s.orig === dr.orig && (s.dest ?? s.orig) === dr.dest && s.brush === dr.brush);
      if (i >= 0) { erasing = i; live = undefined; }
    }
    const items = layoutInk(shapes, live);
    if (erasing >= 0) items[erasing].erasing = true;
    const side = this.cfg.orientation;
    const fps = items.map((it) => fingerprint(it, this.W, side));
    const key = fps.join('\n');
    if (key === this.inkKey) return;
    this.inkKey = key;
    const want = new Set(fps);
    for (const [fp, els] of this.inkEls) {
      if (!want.has(fp)) {
        els.forEach((e) => e.remove());
        this.inkEls.delete(fp);
      }
    }
    items.forEach((it, i) => {
      const fp = fps[i];
      if (this.inkEls.has(fp)) return;
      const els: Element[] = [];
      const below = !!it.shape.below;
      const layer = below ? this.inkBelow : this.ink;
      const overLayer = below ? this.inkBelow : this.inkOver;
      const { main, over } = drawItem(it, side, this.cfg.ink.brushes, (b, c) => this.markerFor(layer, b, c));
      const haloId = `rq${this.id}-halo-${(layer.getAttribute('class') ?? '').replace(/\s+/g, '-')}`;
      if (main) {
        main.querySelectorAll('[filter]').forEach((n) => n.setAttribute('filter', `url(#${haloId})`));
        layer.appendChild(main);
        els.push(main);
      }
      if (over) {
        overLayer.appendChild(over);
        els.push(over);
      }
      if (it.shape.piece) {
        const pc = this.makePieceEl({ role: it.shape.piece.role, color: it.shape.piece.color });
        pc.classList.add('auto');
        const [x, y] = this.keyPos(it.shape.orig);
        pc.style.transform = `translate(${x}px, ${y}px)${it.shape.piece.scale ? ` scale(${it.shape.piece.scale})` : ''}`;
        this.autoLayer.appendChild(pc);
        els.push(pc);
      }
      this.inkEls.set(fp, els);
    });
  }

  private renderCoords() {
    const layer = this.coordLayer;
    if (!layer) return;
    layer.innerHTML = '';
    const mode = this.cfg.coords;
    if (mode === 'none') return;
    const white = this.cfg.orientation === 'white';
    const right = this.cfg.rankLabels === 'right';
    const shade = (f: number, r: number) => ((f + r) % 2 === 1 ? 'light' : 'dark');
    const place = (span: HTMLElement, col: number, row: number) => {
      span.style.left = col * 12.5 + '%';
      span.style.top = row * 12.5 + '%';
    };
    if (mode === 'edge') {
      for (let i = 0; i < 8; i++) {
        // rank labels
        const rank = i;
        const row = white ? 7 - rank : rank;
        const col = right ? 7 : 0;
        const file = white ? col : 7 - col;
        const s = document.createElement('span');
        s.className = `rq-coord rank ${shade(file, rank)} ${right ? 'right' : 'left'}`;
        s.textContent = String(rank + 1);
        place(s, col, row);
        layer.appendChild(s);
        // file labels on the bottom row
        const f = i;
        const fcol = white ? f : 7 - f;
        const brank = white ? 0 : 7;
        const t = document.createElement('span');
        t.className = `rq-coord file ${shade(f, brank)}`;
        t.textContent = 'abcdefgh'[f];
        place(t, fcol, 7);
        layer.appendChild(t);
      }
    } else {
      for (const k of ALL_KEYS) {
        const f = fileIdx(k), r = rankIdx(k);
        const s = document.createElement('span');
        s.className = `rq-coord square ${shade(f, r)} ${right ? 'right' : 'left'}`;
        s.textContent = k;
        place(s, white ? f : 7 - f, white ? 7 - r : r);
        layer.appendChild(s);
      }
    }
  }

  // ======================= input =======================

  private pointOf(e: MouseEvent | TouchEvent): Pt | undefined {
    if ('touches' in e) {
      const t = e.targetTouches?.[0] ?? e.touches[0] ?? e.changedTouches?.[0];
      return t ? [t.clientX, t.clientY] : undefined;
    }
    return [e.clientX, e.clientY];
  }

  private attachBoardListeners() {
    const b = this.board;
    if (!this.cfg.readOnly) {
      b.addEventListener('touchstart', this.onPress as EventListener, { passive: false });
      b.addEventListener('mousedown', this.onPress as EventListener, { passive: false });
    }
    if (this.cfg.ink.on || this.cfg.blockMenu) b.addEventListener('contextmenu', (e) => e.preventDefault());
    if (this.cfg.keyboard && !this.cfg.readOnly) {
      this.wrap.addEventListener('keydown', this.onKey);
      this.wrap.addEventListener('focus', this.onFocus);
      this.wrap.addEventListener('blur', this.onBlur);
    }
  }

  private listening = false;

  private listen() {
    if (this.listening) return;
    this.listening = true;
    document.addEventListener('mousemove', this.onMove, { passive: true });
    document.addEventListener('touchmove', this.onMove as EventListener, { passive: false });
    document.addEventListener('mouseup', this.onRelease);
    document.addEventListener('touchend', this.onRelease as EventListener);
    document.addEventListener('touchcancel', this.onTouchCancel as EventListener);
    window.addEventListener('scroll', this.clearRect, { capture: true, passive: true });
    window.addEventListener('resize', this.clearRect, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.onResize());
      this.ro.observe(this.host);
    } else document.body.addEventListener('rooq-resize', this.onResize);
  }

  private unlisten() {
    document.removeEventListener('mousemove', this.onMove);
    document.removeEventListener('touchmove', this.onMove as EventListener);
    document.removeEventListener('mouseup', this.onRelease);
    document.removeEventListener('touchend', this.onRelease as EventListener);
    document.removeEventListener('touchcancel', this.onTouchCancel as EventListener);
    window.removeEventListener('scroll', this.clearRect, { capture: true });
    window.removeEventListener('resize', this.clearRect);
    document.body.removeEventListener('rooq-resize', this.onResize);
  }

  private clearRect = () => {
    this.rect = undefined;
  };

  private nearAnyPiece(pos: Pt): boolean {
    const r = this.boardRect();
    const sq = r.width / 8;
    const radius = this.cfg.touch.ignoreRadius * (sq / 2) * Math.SQRT2;
    for (const k of this.pieces.keys()) {
      const [x, y] = this.keyPos(k);
      const cx = r.left + x + sq / 2, cy = r.top + y + sq / 2;
      if (Math.hypot(pos[0] - cx, pos[1] - cy) <= radius) return true;
    }
    return false;
  }

  private brushOf(e: MouseEvent): string {
    const right = e.button === 2;
    const mod = (e.shiftKey || e.ctrlKey) && right;
    const alt = e.altKey || e.metaKey || !!e.getModifierState?.('AltGraph');
    return mod && alt ? 'yellow' : mod ? 'red' : alt ? 'blue' : 'green';
  }

  private onPress = (e: MouseEvent | TouchEvent) => {
    if (this.destroyed || this.promo) return;
    if (!e.isTrusted && !this.cfg.trustSynthetic) return;
    const touch = e.type === 'touchstart';
    if (touch && (e as TouchEvent).touches.length > 1) return;
    const me = e as MouseEvent;
    const pos = this.pointOf(e);
    if (!pos) return;
    const rightish = !touch && (me.button === 2 || (me.shiftKey && this.cfg.ink.on));
    // a second press while dragging cancels the drag and does nothing else
    if (this.drag) {
      this.cancelDrag();
      this.deselect();
      this.requestRender();
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (rightish && this.cfg.ink.on) {
      this.startDraw(me, pos);
      return;
    }
    if (!touch && me.button !== 0) return;
    if (this.draw) {
      this.draw = undefined;
      this.requestRender();
    }
    const key = this.squareAt(pos[0], pos[1]);
    if (!key) return;
    if (this.dropPiece !== undefined) {
      if (e.cancelable) e.preventDefault();
      this.unsetPremove();
      this.unsetPredrop();
      if (this.dropPiece) this.dropNew(this.dropPiece, key, false);
      this.requestRender();
      return;
    }
    const piece = this.pieces.get(key);
    if (!this.selected && this.cfg.ink.on && this.cfg.ink.user.length) {
      if (!piece || piece.color !== this.cfg.turn || this.cfg.ink.eraseOnPieceTap) {
        this.cfg.ink.user = [];
        this.cfg.on.shapes?.([]);
      }
    }
    const prevent = !touch || this.cfg.touch.blockScroll || !!piece || !!this.selected || this.nearAnyPiece(pos);
    if (!prevent) return; // let the page scroll; a tap arrives as an emulated mouse press
    if (e.cancelable) e.preventDefault();
    this.lastCtrl = !!me.ctrlKey;
    const wasSelected = this.selected === key;
    const oldPremove = this.premoveQ, oldPredrop = this.predropQ;
    this.cursorOn = false;
    this.pressSquare(key);
    const now = this.pieces.get(key);
    if (now && this.selected === key && this.draggable(key)) {
      const threshold = this.cfg.drag.adaptive && this.lastWasDrag ? 0 : this.cfg.drag.threshold;
      this.drag = { orig: key, piece: now, start: pos, pos, started: threshold === 0, wasSelected, leftOrigin: false, touch, target: e.target };
      this.kick();
    } else {
      // a press that starts no drag cancels the premove that was queued before it
      if (oldPremove && this.premoveQ === oldPremove) this.unsetPremove();
      if (oldPredrop && this.predropQ === oldPredrop) this.unsetPredrop();
    }
    this.render();
  };

  private onMove = (e: MouseEvent | TouchEvent) => {
    if (e.type === 'touchmove' && (e as TouchEvent).touches.length > 1) return;
    const pos = this.pointOf(e);
    if (!pos) return;
    const d = this.drag;
    if (d) {
      d.pos = pos;
      this.trackDrag(d);
      if (e.type === 'touchmove' && e.cancelable) e.preventDefault();
    }
    if (this.draw) {
      this.draw.pos = pos;
      // leaving the board turns snapping off for the rest of the gesture, even between frames
      if (this.draw.snap && !this.squareAt(pos[0], pos[1])) this.draw.snap = false;
    }
  };

  /** Threshold and left-origin bookkeeping, run on every pointer sample so no frame timing can miss them. */
  private trackDrag(d: DragRec) {
    if (!d.started) {
      const threshold = this.cfg.drag.adaptive && this.lastWasDrag ? 0 : this.cfg.drag.threshold;
      if (Math.hypot(d.pos[0] - d.start[0], d.pos[1] - d.start[1]) >= threshold) d.started = true;
    }
    if (d.started && d.orig && this.squareAt(d.pos[0], d.pos[1]) !== d.orig) d.leftOrigin = true;
  }

  private stepDrag() {
    const d = this.drag!;
    if (d.orig) {
      const now = this.pieces.get(d.orig);
      if (!samePiece(now, d.piece)) {
        this.cancelDrag();
        this.deselect();
        this.render();
        return;
      }
    }
    if (!d.started) {
      const threshold = this.cfg.drag.adaptive && this.lastWasDrag ? 0 : this.cfg.drag.threshold;
      if (Math.hypot(d.pos[0] - d.start[0], d.pos[1] - d.start[1]) >= threshold) d.started = true;
    }
    if (d.started) {
      if (d.orig && this.anim?.plan.slides.has(d.orig)) this.cancelMotion();
      const over = this.squareAt(d.pos[0], d.pos[1]);
      if (d.orig && over !== d.orig) d.leftOrigin = true;
      let hover: Key | undefined;
      if ((this.cfg.drag.jsHover || d.touch) && d.orig && over && over !== d.orig) {
        const dest = this.magnetDest(d, over);
        if (dest && (this.legalFor(d.orig).includes(dest) || this.premoveHints.includes(dest) || this.cfg.moves.free)) hover = dest;
      }
      if (hover !== d.hover) {
        d.hover = hover;
        this.renderMarks();
      }
    }
    this.renderPieces();
  }

  /** On touch, snap a drop to a nearby legal square. */
  private magnetDest(d: DragRec, over: Key | undefined): Key | undefined {
    if (!d.orig || !d.touch || !this.cfg.drag.magnet || this.cfg.moves.free) return over;
    const options = this.legalFor(d.orig).concat(this.premoveHints);
    if (over && options.includes(over)) return over;
    const r = this.boardRect();
    const sq = r.width / 8;
    let best: Key | undefined, bestD = Infinity;
    for (const k of options) {
      const [x, y] = this.keyPos(k);
      const dist = Math.hypot(d.pos[0] - (r.left + x + sq / 2), d.pos[1] - (r.top + y + sq / 2)) / sq;
      if (dist < bestD) { bestD = dist; best = k; }
    }
    return best && bestD <= this.cfg.drag.magnet ? best : over;
  }

  private onTouchCancel = () => {
    if (this.drag) {
      this.cancelDrag();
      this.render();
    }
  };

  private onRelease = (e: MouseEvent | TouchEvent) => {
    if (this.draw) {
      const p = e.type === 'mouseup' ? this.pointOf(e) : undefined;
      if (p) this.draw.pos = p;
      this.stepDraw();
      this.endDraw();
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (e.type === 'touchend' && d.orig && d.target !== e.target) {
      // a touch that ended on another element: drop the drag quietly, keep the selection
      this.drag = undefined;
      this.render();
      return;
    }
    this.unsetPremove();
    this.unsetPredrop();
    const pos = e.type === 'touchend' ? d.pos : this.pointOf(e) ?? d.pos;
    d.pos = pos;
    this.trackDrag(d);
    let dest = this.squareAt(pos[0], pos[1]);
    if (d.touch) dest = this.magnetDest(d, dest);
    if (dest && d.started && dest !== d.orig) {
      if (!d.orig) this.dropNew(d.piece, dest, !!d.force);
      else {
        this.lastCtrl = !!(e as MouseEvent).ctrlKey;
        if (this.userMove(d.orig, dest, false)) this.lastWasDrag = true;
      }
    } else if (!d.orig) {
      // thrown away
    } else if (this.cfg.drag.trashOffBoard && !dest) {
      this.pieces.delete(d.orig);
      this.emit('changed');
    }
    if (d.orig) {
      if ((d.wasSelected || d.leftOrigin) && (dest === d.orig || !dest)) this.deselect();
      else if (!this.cfg.tapMove) this.deselect();
    }
    d.el?.remove();
    this.drag = undefined;
    this.render();
  };

  private cancelDrag() {
    const d = this.drag;
    if (!d) return;
    d.el?.remove();
    this.drag = undefined;
    if (this.ghostEl) this.ghostEl.style.visibility = 'hidden';
  }

  // ======================= drawing =======================

  private startDraw(e: MouseEvent, pos: Pt) {
    if (e.ctrlKey) this.deselect();
    else {
      this.deselect();
      this.unsetPremove();
      this.unsetPredrop();
    }
    const key = this.squareAt(pos[0], pos[1]);
    if (!key) { this.requestRender(); return; }
    e.preventDefault();
    e.stopPropagation();
    this.draw = { orig: key, dest: key, pos, brush: this.brushOf(e), snap: this.cfg.ink.snap };
    this.renderMarks();
    this.renderInk();
    this.kick();
  }

  private stepDraw() {
    const dr = this.draw!;
    const r = this.boardRect();
    const over = this.squareAt(dr.pos[0], dr.pos[1]);
    if (!over) dr.snap = false;
    let target: Key | undefined;
    if (over) {
      if (dr.snap) {
        const sq = r.width / 8;
        let vx = (dr.pos[0] - r.left) / sq, vy = 8 - (dr.pos[1] - r.top) / (r.height / 8);
        if (this.cfg.orientation === 'black') { vx = 8 - vx; vy = 8 - vy; }
        target = snapTarget(dr.orig, vx, vy);
      } else target = over;
    }
    if (target !== dr.dest) {
      dr.dest = target;
      this.renderInk();
    }
  }

  private endDraw() {
    const dr = this.draw!;
    this.draw = undefined;
    if (dr.dest) {
      const user = this.cfg.ink.user;
      const same = (s: Shape) => s.orig === dr.orig && (s.dest ?? s.orig) === dr.dest;
      const existing = user.find(same);
      const shape: Shape = dr.dest === dr.orig ? { orig: dr.orig, brush: dr.brush } : { orig: dr.orig, dest: dr.dest, brush: dr.brush };
      let next = user.filter((s) => !same(s));
      if (!existing || existing.brush !== dr.brush) next = [...next, shape];
      this.cfg.ink.user = next;
      this.cfg.on.shapes?.(next.slice());
    }
    this.renderInk();
  }

  // ======================= keyboard =======================

  private onFocus = () => {
    if (this.wrap.matches(':focus-visible')) {
      this.cursorOn = true;
      if (this.selected) this.cursor = this.selected;
      this.renderMarks();
    }
  };

  private onBlur = () => {
    this.cursorOn = false;
    this.renderMarks();
  };

  private onKey = (e: KeyboardEvent) => {
    if (this.promo) return;
    const white = this.cfg.orientation === 'white';
    const f = fileIdx(this.cursor), r = rankIdx(this.cursor);
    const moves: Record<string, [number, number]> = {
      ArrowUp: [0, white ? 1 : -1],
      ArrowDown: [0, white ? -1 : 1],
      ArrowLeft: [white ? -1 : 1, 0],
      ArrowRight: [white ? 1 : -1, 0],
    };
    const step = moves[e.key];
    if (step) {
      e.preventDefault();
      e.stopPropagation();
      this.cursorOn = true;
      this.cursor = keyOf(Math.min(7, Math.max(0, f + step[0])), Math.min(7, Math.max(0, r + step[1])));
      this.renderMarks();
      const p = this.pieces.get(this.cursor);
      this.say(`${this.cursor}${p ? ', ' + p.color + ' ' + ROLE_NAMES[p.role] : ''}`);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      this.cursorOn = true;
      this.pressSquare(this.cursor);
      if (this.selected === this.cursor) {
        const p = this.pieces.get(this.cursor)!;
        const n = this.legalFor(this.cursor).length || this.premoveHints.length;
        this.say(`${p.color} ${ROLE_NAMES[p.role]} ${this.cursor} selected, ${n} move${n === 1 ? '' : 's'}`);
      }
      this.requestRender();
      return;
    }
    if (e.key === 'Escape' && (this.selected || this.premoveQ || this.predropQ)) {
      e.preventDefault();
      e.stopPropagation();
      this.deselect();
      this.unsetPremove();
      this.unsetPredrop();
      this.say('Cancelled');
      this.requestRender();
    }
  };

  private say(text: string) {
    if (this.liveRegion) this.liveRegion.textContent = text;
  }

  private announceMove(orig: Key, dest: Key) {
    const p = this.pieces.get(dest);
    if (p) this.say(`${p.color} ${ROLE_NAMES[p.role]} ${orig} to ${dest}`);
  }

  // ======================= frame loop + events =======================

  private kick() {
    if (!this.raf && !this.destroyed) this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.raf = 0;
    if (this.destroyed) return;
    let again = false;
    if (this.anim) again = this.stepAnim(now) || again;
    if (this.drag) { this.stepDrag(); again = again || !!this.drag; }
    if (this.draw) { this.stepDraw(); again = true; }
    if (again) this.kick();
  };

  private emit<K extends keyof BoardEvents>(name: K, ...args: Parameters<BoardEvents[K]>) {
    const fn = this.cfg.on[name] as ((...a: unknown[]) => void) | undefined;
    if (fn) window.setTimeout(() => fn(...args), 1);
  }
}
