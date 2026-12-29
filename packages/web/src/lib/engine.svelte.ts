/**
 * The engine on the analysis board: Stockfish on the current position, three lines, streaming as it searches.
 * One engine, its own worker; switched off with the toggle (remembered).
 */
import { EnginePool, STOCKFISH_URL } from '@rooq/engine-host';
import { positionProblem } from './legalpos';
import { terminalEval, type PosEval } from '@rooq/review';
import { Position, pathTo, type Node } from '@rooq/rules';
import { analysis as an } from './analysis.svelte';

const KEY = 'rooq.engine.v1';
/** search budget per position; lines stream in long before this */
const NODES = 4_000_000;
export const LINES = 3;

class LiveEngine {
  on = $state(true);
  /** result for nodeId: lines from the side to move's view, like review evals */
  ev = $state.raw<PosEval | null>(null);
  nodeId = $state(-1);
  depth = $state(0);
  searching = $state(false);
  private pool: EnginePool | null = null;
  private ctl: AbortController | null = null;
  private timer = 0;

  constructor() {
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s && typeof s.on === 'boolean') this.on = s.on; } catch { /* ignore */ }
  }

  setOn(v: boolean) {
    this.on = v;
    try { localStorage.setItem(KEY, JSON.stringify({ on: v })); } catch { /* ignore */ }
    if (!v) this.stop();
  }

  /** The current result if it is for this node. */
  at(node: Node): PosEval | null {
    return this.nodeId === node.id ? this.ev : null;
  }

  stop() {
    clearTimeout(this.timer);
    this.ctl?.abort();
    this.ctl = null;
    this.searching = false;
  }

  watch(node: Node) {
    this.stop();
    if (!this.on) return;
    if (this.nodeId !== node.id) { this.ev = null; this.depth = 0; }
    this.nodeId = node.id;
    // a position Stockfish cannot take (two kings, 24 pawns...) is never sent to it
    if (positionProblem(an.game.root.fen, an.game.chess960)) { this.ev = null; return; }
    const pos = Position.fromFen(node.fen, an.game.chess960);
    if (pos.isCheckmate() || pos.isStalemate()) {
      this.ev = terminalEval(pos.isCheckmate() ? 'checkmate' : 'stalemate');
      return;
    }
    const ctl = (this.ctl = new AbortController());
    this.searching = true;
    this.timer = window.setTimeout(async () => {
      const root = an.game.root.fen;
      const standard = !an.game.chess960 && root === Position.standard().fen();
      const moves = pathTo(node).slice(1).map((n) => n.uci!);
      this.pool ??= new EnginePool(STOCKFISH_URL, 1, 32);
      try {
        const res = await this.pool.run({
          startFen: standard ? undefined : root, moves, nodes: NODES, multipv: LINES, chess960: an.game.chess960, fresh: false, signal: ctl.signal,
          onInfo: (lines) => {
            if (ctl.signal.aborted || !lines.length) return;
            this.ev = { lines: lines.map((l) => ({ pv: l.pv, score: l.score })) };
            this.depth = lines[0].depth ?? this.depth;
          },
        }, 0);
        if (ctl.signal.aborted) return;
        if (res.lines.length) {
          this.ev = { lines: res.lines.map((l) => ({ pv: l.pv, score: l.score })), depth: res.lines[0].depth };
          this.depth = res.lines[0].depth ?? this.depth;
        }
      } catch { /* aborted or engine failed */ }
      if (!ctl.signal.aborted) this.searching = false;
    }, 90);
  }
}

export const live = new LiveEngine();
