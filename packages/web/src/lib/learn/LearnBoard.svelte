<script lang="ts">
  import { onMount } from 'svelte';
  import { playSound } from '../sound';
  import { createBoard, type RooqBoard, type Shape } from '@rooq/board';
  import { Position, type Role } from '@rooq/rules';
  import { settings, BRUSHES } from '../settings.svelte';

  /**
   * The Learn board: a position with arrows and rings (idea screens), squares to click (square tasks, drills), or
   * moves for the side to move (endgames against the tablebase).
   * shapes: "e2e4" is an arrow, "e4" a ring; "f6@red" draws it in red (the other side's threats and defenders), "@green"
   * in green (yours), plain in cream. zone: squares shaded as one area. marks: square -> "ok" | "cap" | "bad" | "pick" |
   * "miss" | "missed".
   */
  let { fen, orientation = 'white', shapes = [], zone = [], marks, onsquare, movable = false, onmove, lastMove, coords, readOnly = false, testid = 'learn-board', look = 'learn' }: {
    fen: string; orientation?: 'white' | 'black'; shapes?: string[]; zone?: string[]; marks?: Map<string, string>; onsquare?: (sq: string) => void;
    movable?: boolean; onmove?: (uci: string) => boolean | void; lastMove?: string; coords?: boolean; readOnly?: boolean; testid?: string;
    /** lib: the Library's look: rings with no dark halo, arrow shafts that start off the moving piece, a quieter last move */
    look?: 'learn' | 'lib';
  } = $props();
  /** thinner arrows than the analysis board: a lesson shows a few at once and their heads must not hide the pieces */
  const LEARN_BRUSHES = { ...BRUSHES, lcream: { color: '#f4ead8', opacity: 1, width: 8 }, lred: { color: '#d0566b', opacity: 0.95, width: 7 }, lgreen: { color: '#8fb86a', opacity: 0.95, width: 7 }, lgold: { color: '#e0b64a', opacity: 0.95, width: 7 } };
  const HALO = 'rgba(16, 10, 6, 0.85)';
  let el: HTMLDivElement;
  let board: RooqBoard | undefined;
  let shown = '';

  function sync() {
    if (!board) return;
    let pos: Position | null = null;
    try { pos = Position.fromFen(fen); } catch { pos = null; }
    const changed = shown !== fen;
    const custom = new Map<string, string>();
    for (const q of zone) custom.set(q, 'lg-zone');
    for (const [k, v] of marks ?? []) custom.set(k, 'lg-' + v);
    board.set({
      ...(changed ? { fen, lastMove: lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : null } : {}),
      turn: pos?.toMove ?? 'white',
      check: !!pos && pos.inCheck(),
      orientation,
      coords: coords === false ? 'none' : settings.coords,
      motion: { on: settings.speed > 0, ms: Math.min(settings.speed || 0, 200) },
      moves: { free: false, player: movable && pos ? pos.toMove : 'none', legal: movable && pos ? pos.dests() : new Map(), hints: settings.hints },
      premove: { on: false },
      marks: { lastMove: true, check: true, custom },
    });
    shown = fen;
  }

  async function onUserMove(orig: string, dest: string) {
    if (!board || !onmove) return;
    const pos = Position.fromFen(fen);
    const piece = pos.pieceAt(orig);
    let promo: Role | undefined;
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) {
      promo = settings.autoQueen ? 'queen' : await board.askPromotion(dest, piece.color);
      if (!promo) { shown = ''; sync(); return; }
    }
    const code = pos.findCode({ from: orig, to: dest, promotion: promo });
    if (code === undefined || onmove(pos.uci(code)) === false) { shown = ''; sync(); }
  }

  onMount(() => {
    board = createBoard(el, {
      fen,
      orientation,
      motion: { on: settings.speed > 0, ms: Math.min(settings.speed || 0, 200), ease: 'out', captureFade: true },
      drag: { touchLift: 0.6, magnet: 0.6, jsHover: true },
      ink: { brushes: LEARN_BRUSHES },
      ...(readOnly ? { readOnly: true } : {}),
      on: { userMove: onUserMove, illegal: () => playSound('illegal') },
    });
    shown = '';
    sync();
    return () => board?.destroy();
  });

  $effect(() => {
    fen; orientation; marks; zone; movable; lastMove; coords; settings.coords; settings.speed; settings.hints;
    sync();
  });
  $effect(() => {
    let pos: Position | null = null;
    try { pos = Position.fromFen(fen); } catch { pos = null; }
    const out: Shape[] = shapes.map((s0) => {
      const [s, c] = s0.split('@');
      const brush = c === 'red' ? 'lred' : c === 'green' ? 'lgreen' : c === 'gold' ? 'lgold' : 'lcream';
      // under the pieces, so a shaft never runs through one; a dark halo keeps cream and gold readable on light squares;
      // a knight's jump bends into an L
      // an arrow onto a piece is drawn over the pieces, so its head shows; a knight's jump bends into an L
      const onPiece = s.length >= 4 && !!pos?.pieceAt(s.slice(2, 4));
      if (look === 'lib') return s.length >= 4 ? { orig: s.slice(0, 2), dest: s.slice(2, 4), brush, below: !onPiece, bend: true, start: 24 } : { orig: s, brush, below: true };
      return s.length >= 4 ? { orig: s.slice(0, 2), dest: s.slice(2, 4), brush, below: !onPiece, bend: true, halo: HALO } : { orig: s, brush, below: true, halo: HALO };
    });
    board?.setAutoShapes(out);
  });

  const cells = Array.from({ length: 64 }, (_, i) => i);
  const sqAt = (i: number) => {
    const x = i % 8, y = Math.floor(i / 8);
    const file = orientation === 'white' ? x : 7 - x;
    const rank = orientation === 'white' ? 7 - y : y;
    return String.fromCharCode(97 + file) + (rank + 1);
  };
</script>

<div class="lbw" class:lib={look === 'lib'} data-testid={testid} data-fen={fen}>
  <div class="board-host" style={settings.boardStyle} bind:this={el}></div>
  {#if onsquare}
    <div class="clicks" role="grid" aria-label="Board">
      {#each cells as i (i)}<button class="cell" aria-label={sqAt(i)} data-sq={sqAt(i)} onclick={() => onsquare(sqAt(i))}></button>{/each}
    </div>
  {/if}
</div>

<style>
  .lbw { width: 100%; height: 100%; position: relative; }
  .board-host { width: 100%; height: 100%; position: relative; touch-action: manipulation; }
  .board-host :global(.rq-wrap) { --rq-light: inherit; --rq-dark: inherit; --rq-radius: 0; }
  /* one shape for every mark: the whole square filled, in a colour that differs from light and dark squares alike
     (e2e/learn-marks.spec.ts measures it on both) */
  .board-host :global(.rq-mark.lg-ok), .board-host :global(.rq-mark.lg-cap) { background: rgba(111, 154, 82, 0.8); }
  .board-host :global(.rq-mark.lg-bad) { background: rgba(194, 74, 94, 0.78); }
  .board-host :global(.rq-mark.lg-pick) { background: rgba(224, 182, 74, 0.8); }
  /* the answer you did not find: a clear blue, never a stain the colour of the board */
  .board-host :global(.rq-mark.lg-miss), .board-host :global(.rq-mark.lg-missed) { background: rgba(78, 140, 214, 0.82); }
  /* an area (the rule of the square, the corners): a blue frame on each square, so the square's own colour still shows */
  .board-host :global(.rq-mark.lg-zone) { background: rgba(78, 140, 214, 0.16); box-shadow: inset 0 0 0 3px rgba(78, 140, 214, 0.9); }
  /* the Library: the last move in a muted gold, so it is not the loudest thing on the page */
  .lib .board-host :global(.rq-wrap) { --rq-last: #b39a63; }
  .clicks { position: absolute; inset: 0; z-index: 15; display: grid; grid-template-columns: repeat(8, 1fr); grid-template-rows: repeat(8, 1fr); }
  .cell { appearance: none; border: 0; background: transparent; padding: 0; cursor: pointer; }
  .cell:hover { background: rgba(245, 239, 230, 0.1); }
</style>
