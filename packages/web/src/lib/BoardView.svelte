<script lang="ts">
  import { onMount } from 'svelte';
  import { playSound } from './sound';
  import { createBoard, type RooqBoard } from '@rooq/board';
  import type { Node, Role } from '@rooq/rules';
  import { analysis as an } from './analysis.svelte';
  import { settings, BRUSHES } from './settings.svelte';
  import { review } from './review.svelte';
  import { route } from './route.svelte';
  import { boardBadge } from './labels';
  import { live } from './engine.svelte';
  import type { Shape } from '@rooq/board';
  import type { Label } from '@rooq/review';

  const QUIET: Label[] = ['best', 'great', 'brilliant', 'book', 'forced'];

  /** squares of a FEN placement, a1 = 0 */
  function board64(fen: string): string[] {
    const out: string[] = Array(64).fill('');
    fen.split(' ')[0].split('/').forEach((row, k) => {
      let f = 0;
      for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { out[(7 - k) * 8 + f] = ch; f++; } }
    });
    return out;
  }
  const sqi = (s: string) => (s.charCodeAt(0) - 97) + (+s[1] - 1) * 8;
  /**
   * The better move belongs to the position before the move; the board shows the one after. Its arrow is only drawn
   * when it still reads true there: the same piece on its square, the target unchanged and nothing new in its path.
   */
  function stillTrue(before: string, after: string, uci: string): boolean {
    const a = board64(before), b = board64(after);
    const o = sqi(uci.slice(0, 2)), d = sqi(uci.slice(2, 4));
    if (!a[o] || a[o] !== b[o] || a[d] !== b[d]) return false;
    const df = (d % 8) - (o % 8), dr = Math.floor(d / 8) - Math.floor(o / 8);
    if (df === 0 || dr === 0 || Math.abs(df) === Math.abs(dr)) {
      const n = Math.max(Math.abs(df), Math.abs(dr));
      const sf = Math.sign(df), sr = Math.sign(dr);
      for (let k = 1; k < n; k++) if (b[o + k * sf + k * sr * 8]) return false;
    }
    return true;
  }

  function arrow(uci: string, brush: string): Shape {
    return { orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush };
  }

  /** Explaining a better move: the board shows the position before the move, so the best-move arrow starts from the right place. */
  const explaining = $derived(route.mode === 'review' && review.explaining > 0 && review.explaining === review.indexOf(an.node) && !!an.node.parent);
  const shown = $derived(explaining ? an.node.parent! : an.node);

  /** Review marks: the move's label on its square, the better move as a green arrow. Analysis: the engine's best move. */
  const shapes = $derived.by((): Shape[] => {
    if (route.mode === 'analysis') {
      if (!live.on) return [];
      const best = live.at(an.node)?.lines[0]?.pv[0];
      // under the pieces (over them only when it takes one, so the head shows), the shaft starting off the piece that moves
      const at = (sq: string) => { const rows = an.node.fen.split(' ')[0].split('/'); let x = 0; for (const ch of rows[8 - +sq[1]]) { if (x === sq.charCodeAt(0) - 97) return /\d/.test(ch) ? '' : ch; x += /\d/.test(ch) ? +ch : 1; if (x > sq.charCodeAt(0) - 97) return ''; } return ''; };
      return best ? [{ ...arrow(best, 'gold'), below: !at(best.slice(2, 4)), start: 22, width: 8 }] : [];
    }
    if (route.mode !== 'review') return [];
    const n = an.node;
    if (explaining) {
      const r = review.reviews[review.indexOf(n) - 1];
      const out: Shape[] = [];
      if (n.uci) out.push(arrow(n.uci, 'paleRed'));
      if (r?.best && r.best !== n.uci) out.push(arrow(r.best, 'green'));
      return out;
    }
    const rt = review.retry;
    if (rt && n.id === rt.parentId) return [];
    if (rt && n.parent?.id === rt.parentId) {
      const v = review.verdict(n);
      const dest = lastMoveOf(n)?.[1];
      return (v.state === 'found' || v.state === 'again') && dest ? [{ orig: dest, svg: { html: boardBadge(v.label) } }] : [];
    }
    const i = review.indexOf(n);
    if (i > 0) {
      const r = review.reviews[i - 1];
      const dest = lastMoveOf(n)?.[1];
      if (!r || !dest) return [];
      const out: Shape[] = [{ orig: dest, svg: { html: boardBadge(r.label) } }];
      // after the move the board has changed: only draw the better move when the move played left its squares alone
      if (r.best && r.best !== n.uci && !QUIET.includes(r.label) && n.parent && stillTrue(n.parent.fen, n.fen, r.best)) out.unshift(arrow(r.best, 'green'));
      return out;
    }
    if (i === -1 && review.live?.id === n.id) {
      const best = review.live.ev.lines[0]?.pv[0];
      return best ? [arrow(best, 'blue')] : [];
    }
    return [];
  });

  let el: HTMLDivElement;
  let board: RooqBoard | undefined;
  let syncedNode: number | undefined;
  let syncedTick = -1;

  function lastMoveOf(n: Node): string[] | undefined {
    if (!n.uci) return undefined;
    const from = n.uci.slice(0, 2);
    let to = n.uci.slice(2, 4);
    if (n.san?.startsWith('O-O')) to = (n.san.startsWith('O-O-O') ? 'c' : 'g') + from[1];
    return [from, to];
  }

  function sync(force = false) {
    if (!board) return;
    const n = shown;
    const pos = an.position(n);
    const sameNode = syncedNode === n.id && syncedTick === an.tick && !force;
    board.set({
      ...(sameNode ? {} : { fen: n.fen, lastMove: lastMoveOf(n) ?? null }),
      turn: pos.toMove,
      check: !!n.check,
      orientation: an.orientation,
      coords: settings.coords,
      motion: { on: settings.speed > 0, ms: settings.speed },
      moves: { free: false, player: pos.toMove, legal: pos.dests(), hints: settings.hints },
    });
    syncedNode = n.id;
    syncedTick = an.tick;
  }

  async function onUserMove(orig: string, dest: string) {
    if (!board) return;
    if (explaining) { review.explaining = -1; an.goto(an.node.parent!); }
    const pos = an.position();
    const piece = pos.pieceAt(orig);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) {
      const role: Role | undefined = settings.autoQueen ? 'queen' : await board.askPromotion(dest, piece.color);
      if (!role) {
        sync(true);
        return;
      }
      board.diff({ [dest]: { role, color: piece.color } });
      if (!an.play(orig, dest, role)) sync(true);
      return;
    }
    if (!an.play(orig, dest)) sync(true);
  }

  onMount(() => {
    board = createBoard(el, {
      fen: an.node.fen,
      orientation: an.orientation,
      premove: { on: false },
      motion: { on: settings.speed > 0, ms: settings.speed, ease: 'out', captureFade: true },
      drag: { touchLift: 0.6, magnet: 0.6, jsHover: true },
      ink: { brushes: BRUSHES },
      on: { userMove: onUserMove, illegal: () => playSound('illegal') },
    });
    sync(true);
    return () => board?.destroy();
  });

  $effect(() => {
    // dependencies
    an.node; an.tick; an.orientation; an.game; shown;
    settings.coords; settings.speed; settings.hints;
    sync();
  });

  $effect(() => {
    const s = shapes;
    an.node;
    board?.setAutoShapes(s);
  });

  export function focus() {
    (el.querySelector('.rq-wrap') as HTMLElement | null)?.focus();
  }
</script>

<div
  class="board-host"
  style={settings.boardStyle}
  bind:this={el}
  data-testid="board"
></div>

<style>
  .board-host {
    width: 100%;
    height: 100%;
    position: relative;
    touch-action: manipulation;
  }
  .board-host :global(.rq-wrap) { --rq-light: inherit; --rq-dark: inherit; --rq-radius: var(--board-r, 6px); }
</style>
