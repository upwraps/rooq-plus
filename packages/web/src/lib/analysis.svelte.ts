import {
  Position, STANDARD_FEN, addMove, chess960Fen, deleteNode, isMainline, makeMainline, makePgn, newGame, parsePgn,
  promoteVariation, type Game, type Node, type Role,
} from '@rooq/rules';

import { playSound, soundForSan } from './sound';

const KEY = 'rooq.analysis.v1';

export interface LoadResult { ok: boolean; error?: string; count?: number }

/** Looks like a FEN rather than PGN? */
function looksLikeFen(text: string): boolean {
  const t = text.trim();
  return /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}(\s|$)/.test(t);
}

export class Analysis {
  game = $state.raw<Game>(newGame());
  node = $state.raw<Node>(this.game.root);
  /** bumped whenever the tree changes shape */
  tick = $state(0);
  orientation = $state<'white' | 'black'>('white');
  games = $state.raw<Game[]>([]);
  label = $state('');

  constructor() {
    this.restore();
    $effect.root(() => {
      $effect(() => {
        this.tick;
        const node = this.node;
        const game = this.game;
        const path: number[] = [];
        for (let n: Node | undefined = node; n?.parent; n = n.parent) path.unshift(n.parent.children.indexOf(n));
        try {
          localStorage.setItem(KEY, JSON.stringify({ pgn: makePgn(game), path, orientation: this.orientation, label: this.label }));
        } catch { /* ignore */ }
      });
    });
  }

  private restore() {
    const url = new URL(location.href);
    const fen = url.searchParams.get('fen');
    if (fen) {
      const r = this.load(fen.replace(/_/g, ' '));
      if (r.ok) {
        const side = url.searchParams.get('side');
        if (side === 'black') this.orientation = 'black';
        return;
      }
    }
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      const [g] = parsePgn(s.pgn);
      if (!g) return;
      this.game = g;
      let n = g.root;
      for (const i of s.path ?? []) {
        if (!n.children[i]) break;
        n = n.children[i];
      }
      this.node = n;
      if (s.orientation === 'black') this.orientation = 'black';
      this.label = typeof s.label === 'string' ? s.label : '';
    } catch { /* ignore */ }
  }

  get chess960() { return this.game.chess960; }

  position(node: Node = this.node): Position {
    return Position.fromFen(node.fen, this.game.chess960);
  }

  goto(n: Node) { this.node = n; }
  next() { const c = this.node.children[0]; if (c) this.node = c; }
  prev() { if (this.node.parent) this.node = this.node.parent; }
  first() { this.node = this.game.root; }
  last() {
    let n = this.node;
    while (n.children[0]) n = n.children[0];
    this.node = n;
  }
  /** Step to the neighbouring variation of the current move. */
  sibling(step: 1 | -1) {
    const p = this.node.parent;
    if (!p || p.children.length < 2) return;
    const i = p.children.indexOf(this.node);
    const j = (i + step + p.children.length) % p.children.length;
    this.node = p.children[j];
  }

  /** Play a move from the current node. Returns false when illegal. */
  play(from: string, to: string, promotion?: Role): boolean {
    const pos = this.position();
    const code = pos.findCode({ from, to, promotion });
    if (code === undefined) return false;
    const before = this.node.children.length;
    const child = addMove(this.game, this.node, pos, code);
    this.node = child;
    if (this.node.parent!.children.length !== before) this.tick++;
    playSound(soundForSan(child.san ?? ''));
    return true;
  }

  /** where "Back" goes when a puzzle was opened here (its puzzle page), else null */
  backTo = $state.raw<{ label: string; key: string; mode?: 'learn' | 'today' } | null>(null);

  load(text: string): LoadResult {
    this.backTo = null;
    const t = text.trim();
    if (!t) return { ok: false, error: 'Nothing to read' };
    if (looksLikeFen(t)) {
      try {
        const parts = t.split(/\s+/);
        const full = [parts[0], parts[1] ?? 'w', parts[2] ?? '-', parts[3] ?? '-', parts[4] ?? '0', parts[5] ?? '1'].join(' ');
        const pos = Position.fromFen(full);
        this.setGame(newGame(pos.fen(), pos.chess960));
        this.orientation = pos.toMove;
        this.label = '';
        return { ok: true };
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    }
    const games = parsePgn(t);
    const usable = games.filter((g) => g.root.children.length || g.headers.has('FEN') || g.headers.size > 1);
    if (!usable.length) return { ok: false, error: games[0]?.errors[0] ?? 'No moves found' };
    this.games = usable.length > 1 ? usable : [];
    this.setGame(usable[0]);
    this.label = '';
    this.orientation = 'white';
    const err = usable[0].errors[0];
    return { ok: true, count: usable.length, error: err };
  }

  setGame(g: Game) {
    this.game = g;
    this.node = g.root;
    this.tick++;
  }

  newStandard() {
    this.games = [];
    this.label = '';
    this.setGame(newGame(STANDARD_FEN));
  }

  new960(n = Math.floor(Math.random() * 960)) {
    this.games = [];
    this.label = `Chess960 #${n}`;
    this.setGame(newGame(chess960Fen(n), true));
    this.game.headers.set('Event', this.label);
  }

  pgn(): string { return makePgn(this.game); }

  /** Add a line of UCI moves after a node (as a variation where it leaves the tree); returns the nodes. */
  addLine(from: Node, ucis: string[]): Node[] {
    const out: Node[] = [];
    let n = from;
    let grew = false;
    for (const u of ucis) {
      const pos = Position.fromFen(n.fen, this.game.chess960);
      const code = pos.legalCodes().find((c) => pos.uci(c) === u);
      if (code === undefined) break;
      const before = n.children.length;
      n = addMove(this.game, n, pos, code);
      if (n.parent!.children.length !== before) grew = true;
      out.push(n);
    }
    if (grew) this.tick++;
    return out;
  }

  deleteFrom(n: Node = this.node) {
    const p = n.parent;
    if (!p) return;
    let inside = false;
    for (let x: Node | undefined = this.node; x; x = x.parent) if (x === n) inside = true;
    deleteNode(n);
    if (inside) this.node = p;
    this.tick++;
  }

  makeMain(n: Node = this.node) {
    makeMainline(n);
    this.tick++;
  }

  promote(n: Node = this.node) {
    promoteVariation(n);
    this.tick++;
  }

  isMain(n: Node = this.node) { return isMainline(n); }

  flip() { this.orientation = this.orientation === 'white' ? 'black' : 'white'; }

  get title(): string {
    const h = this.game.headers;
    const w = h.get('White'), b = h.get('Black');
    if (w && b && (w !== '?' || b !== '?')) return `${w} vs ${b}`;
    return this.label || h.get('Event')?.replace(/^\?$/, '') || '';
  }
}

export const analysis = new Analysis();
