<script lang="ts">
  import { onMount } from 'svelte';
  import { playSound } from '../sound';
  import { createBoard, type RooqBoard } from '@rooq/board';
  import { Position, type Role } from '@rooq/rules';
  import { settings, BRUSHES } from '../settings.svelte';
  import type { Solver } from './solver.svelte';

  /** frozen: the board shows this position and takes clicks only (blind tactics) */
  /** quietLast: no last-move squares (a hint is showing); helped: the solved badge is not the green one */
  let { solver, frozen, onsquare, sel, flipped = false, arrow, quietLast = false, helped = false }: { solver: Solver; frozen?: string; onsquare?: (sq: string) => void; sel?: string; flipped?: boolean; arrow?: string; quietLast?: boolean; helped?: boolean } = $props();
  let el: HTMLDivElement;
  let board: RooqBoard | undefined;
  let shown = '';

  const fen = $derived(frozen ?? solver.fen);
  const mine = $derived(!frozen && solver.phase === 'yours');
  const orient = $derived<'white' | 'black'>(flipped ? (solver.color === 'white' ? 'black' : 'white') : solver.color);

  const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
  function sync() {
    if (!board) return;
    if (!fen) { if (shown !== EMPTY) board.set({ fen: EMPTY, lastMove: null, moves: { player: 'none', legal: new Map() } }); shown = EMPTY; return; }
    const pos = Position.fromFen(fen);
    const changed = shown !== fen;
    board.set({
      ...(changed ? { fen, lastMove: !frozen && solver.lastMove ? [solver.lastMove.slice(0, 2), solver.lastMove.slice(2, 4)] : null } : {}),
      turn: pos.toMove,
      check: !frozen && pos.inCheck(),
      orientation: orient,
      coords: settings.coords,
      motion: { on: settings.speed > 0, ms: Math.min(settings.speed || 0, 200) },
      moves: { free: false, player: mine ? solver.color : 'none', legal: mine ? pos.dests() : new Map(), hints: settings.hints },
      premove: { on: false },
      marks: { lastMove: !quietLast, check: true, custom: sel ? new Map([[sel, 'selected']]) : new Map() },
    });
    shown = fen;
  }

  async function onUserMove(orig: string, dest: string) {
    if (!board) return;
    const pos = Position.fromFen(solver.fen);
    const piece = pos.pieceAt(orig);
    let promo: Role | undefined;
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) {
      const want = solver.puzzle?.moves[solver.ply] ?? '';
      // auto-queen only when a queen is the answer, so the setting never gives an underpromotion away
      promo = settings.autoQueen && (want[4] ?? 'q') === 'q' ? 'queen' : await board.askPromotion(dest, piece.color);
      if (!promo) { shown = ''; sync(); return; }
    }
    const code = pos.findCode({ from: orig, to: dest, promotion: promo });
    if (code === undefined || !solver.move(pos.uci(code))) { shown = ''; sync(); }
  }

  onMount(() => {
    board = createBoard(el, {
      fen: fen || EMPTY,
      orientation: solver.color,
      motion: { on: settings.speed > 0, ms: Math.min(settings.speed || 0, 200), ease: 'out', captureFade: true },
      drag: { touchLift: 0.6, magnet: 0.6, jsHover: true },
      ink: { brushes: BRUSHES },
      on: { userMove: onUserMove, illegal: () => playSound('illegal') },
    });
    shown = '';
    sync();
    // the tests read the puzzle being solved from here
    (globalThis as { __rqSolver?: Solver }).__rqSolver = solver;
    return () => board?.destroy();
  });

  $effect(() => {
    fen; mine; sel; orient; quietLast; solver.lastMove; settings.coords; settings.speed; settings.hints;
    sync();
  });

  // hint: ring the piece, then the arrow; a wrong move: the answer as a red arrow
  $effect(() => {
    const h = solver.hint, mv = solver.hintMove, r = solver.refutation, ph = solver.phase, sa = solver.showArrow;
    const shapes = [];
    if (frozen && arrow) shapes.push({ orig: arrow.slice(0, 2), dest: arrow.slice(2, 4), brush: 'gold' });
    if (!frozen && h && mv) shapes.push(h === 1 ? { orig: mv.slice(0, 2), brush: 'gold' } : { orig: mv.slice(0, 2), dest: mv.slice(2, 4), brush: 'gold' });
    if (!frozen && r && ph === 'wrong') shapes.push({ orig: r.slice(0, 2), dest: r.slice(2, 4), brush: 'red' });
    if (!frozen && sa && ph === 'shown') shapes.push({ orig: sa.slice(0, 2), dest: sa.slice(2, 4), brush: 'gold' });
    board?.setAutoShapes(shapes);
  });

  /** the badge on the square a move landed on: where it sits on the board */
  const badge = $derived.by(() => {
    const f = solver.flash;
    if (!f || frozen) return null;
    const file = f.sq.charCodeAt(0) - 97, rank = +f.sq[1] - 1;
    const x = orient === 'white' ? file : 7 - file;
    const y = orient === 'white' ? 7 - rank : rank;
    return { x, y, kind: f.kind, key: f.sq + f.kind + solver.sans.length };
  });

  const cells = Array.from({ length: 64 }, (_, i) => i);
  const sqAt = (i: number) => {
    const x = i % 8, y = Math.floor(i / 8);
    const file = orient === 'white' ? x : 7 - x;
    const rank = orient === 'white' ? 7 - y : y;
    return String.fromCharCode(97 + file) + (rank + 1);
  };
</script>

<div class="pzw" data-testid="puzzle-board" data-fen={fen} data-phase={solver.phase} data-color={solver.color}>
  <div class="board-host" style={settings.boardStyle} bind:this={el}></div>
  {#if badge}
    {#key badge.key}
      <span class="badge {badge.kind}" class:helped={helped && badge.kind !== 'bad'} style="left: {(badge.x + 1) * 12.5}%; top: {badge.y * 12.5}%;" aria-hidden="true" data-testid="move-badge">
        {#if badge.kind === 'bad'}<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17" /></svg>{:else}<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" /></svg>{/if}
      </span>
    {/key}
  {/if}
  {#if frozen && onsquare}
    <div class="clicks" role="grid" aria-label="Board">
      {#each cells as i (i)}<button class="cell" aria-label={sqAt(i)} data-sq={sqAt(i)} onclick={() => onsquare(sqAt(i))}></button>{/each}
    </div>
  {/if}
</div>

<style>
  .pzw { width: 100%; height: 100%; position: relative; }
  .board-host { width: 100%; height: 100%; position: relative; touch-action: manipulation; }
  .board-host :global(.rq-wrap) { --rq-light: inherit; --rq-dark: inherit; --rq-radius: 0; }
  .badge { position: absolute; z-index: 20; width: 28px; height: 28px; margin: 6px 0 0 -34px; border-radius: 50%; display: grid; place-items: center; pointer-events: none; animation: pop 260ms cubic-bezier(0.2, 1.6, 0.4, 1) both; box-shadow: 0 0 0 2px rgba(12, 11, 10, 0.55); }
  .badge svg { width: 19px; height: 19px; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  .badge.good { background: #6f9a52; }
  .badge.done { background: #6f9a52; }
  .badge.bad { background: #c24a5e; }
  .badge.helped { background: #5d5850; }
  @keyframes pop { from { transform: scale(0.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  .clicks { position: absolute; inset: 0; z-index: 15; display: grid; grid-template-columns: repeat(8, 1fr); grid-template-rows: repeat(8, 1fr); }
  .cell { appearance: none; border: 0; background: transparent; padding: 0; cursor: pointer; }
  .cell:hover { background: rgba(245, 239, 230, 0.1); }
</style>
