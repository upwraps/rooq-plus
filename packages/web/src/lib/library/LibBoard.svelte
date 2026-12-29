<script lang="ts">
  import LearnBoard from '../learn/LearnBoard.svelte';
  import { icons } from '../icons';
  import { walk } from './lib';

  /**
   * A Library board: a position and a line of moves to step through, flush in its panel (app.css .bip), with the
   * step buttons as one row under it. shapes and zone are drawn on the position at shapesAt (the start by default);
   * arrows: the next move of the line as an arrow at every step. solve: a puzzle, solved on the board (the line's
   * first move is the other side's, already played; result says how it went).
   */
  let { fen, moves = [], ply = $bindable(0), flip = false, shapes = [], zone = [], shapesAt = 0, chess960 = false, arrows = false, solve = false, result = $bindable(''), testid = 'lib-board', onanalyse }: {
    fen: string; moves?: string[]; ply?: number; flip?: boolean; shapes?: string[]; zone?: string[]; shapesAt?: number; chess960?: boolean; arrows?: boolean; solve?: boolean;
    result?: '' | 'wrong' | 'solved'; testid?: string;
    /** the board's own actions (Flip, Analyse) sit in the step row, so an entry with no moves still has one row of two cells */
    onanalyse?: (orientation: 'white' | 'black') => void;
  } = $props();
  const line = $derived(walk(fen, moves, chess960));
  const at = $derived(Math.max(0, Math.min(ply, line.fens.length - 1)));
  let turned = $state(false);
  const orientation = $derived((flip !== turned ? 'black' : 'white') as 'white' | 'black');
  const n = $derived(line.fens.length - 1);
  /** Library marks are gold unless they say otherwise */
  const gold = (s: string) => (s.includes('@') ? s : s + '@gold');
  const marks = $derived([...(at === shapesAt ? shapes.map(gold) : []), ...(arrows && at < n ? [line.ucis[at] + '@gold'] : [])]);
  /** a puzzle: your move when it is your turn in the line and the answer is not shown yet */
  const yours = $derived(solve && result !== 'solved' && at < n && at % 2 === 1);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function onmove(uci: string): boolean {
    if (uci !== line.ucis[at]) { result = 'wrong'; return false; }
    result = '';
    ply = at + 1;
    if (ply >= n) { result = 'solved'; return true; }
    clearTimeout(timer);
    timer = setTimeout(() => { ply = Math.min(n, ply + 1); if (ply >= n) result = 'solved'; }, 450);
    return true;
  }
  $effect(() => () => clearTimeout(timer));
  /** the mouse wheel over the board steps through the moves (down: forward), one step per notch */
  let wheelAt = 0;
  let bipEl = $state<HTMLElement>();
  // not passive: the wheel steps the moves instead of scrolling the page
  $effect(() => { const el = bipEl; if (!el) return; el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel); });
  function wheel(e: WheelEvent) {
    if (n <= 0 || solve) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 60 || Math.abs(e.deltaY) < 4) return;
    wheelAt = now;
    if (e.deltaY > 0 && at < n) ply = at + 1;
    else if (e.deltaY < 0 && at > 0) ply = at - 1;
  }
  function key(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.key === 'ArrowLeft' && at > 0) { ply = at - 1; e.preventDefault(); }
    else if (e.key === 'ArrowRight' && at < n) { ply = at + 1; e.preventDefault(); }
    else if (e.key === 'Home' && at > 0) { ply = 0; e.preventDefault(); }
    else if (e.key === 'End' && at < n) { ply = n; e.preventDefault(); }
  }
</script>

<svelte:window onkeydown={key} />

<section class="panel bip-panel lb" data-testid={testid} data-ply={at} data-fen={line.fens[at]}>
  <!-- a puzzle board takes moves; LearnBoard sets readOnly when it is made, so the board is made again when that changes -->
  <div class="bip" bind:this={bipEl}>{#key solve}<LearnBoard fen={line.fens[at]} {orientation} shapes={marks} zone={at === shapesAt ? zone : []} lastMove={at > 0 ? line.ucis[at - 1] : undefined} readOnly={!solve} movable={yours} {onmove} testid={testid + '-board'} look="lib" />{/key}</div>
  <div class="nav" role="toolbar" aria-label="Moves">
    {#if n > 0}
      <button aria-label="Start" disabled={at === 0} onclick={() => (ply = 0)}>{@html icons.first}</button>
      <button aria-label="Previous move" disabled={at === 0} onclick={() => (ply = at - 1)} data-testid="lib-prev">{@html icons.prev}</button>
      <button aria-label="Next move" class:go={at === 0 && !solve} disabled={at >= n} onclick={() => (ply = at + 1)} data-testid="lib-next">{@html icons.next}</button>
      <button aria-label="End" disabled={at >= n} onclick={() => (ply = n)}>{@html icons.last}</button>
    {/if}
    <button class="flip" onclick={() => (turned = !turned)} aria-label="Flip the board">{@html icons.flip}Flip</button>
    {#if onanalyse}<button onclick={() => onanalyse(orientation)} data-testid="lib-analyse">{@html icons.analysis}Analyse</button>{/if}
  </div>
</section>

<style>
  .lb { width: calc(var(--lb) + 2px); display: flex; flex-direction: column; align-self: start; }
  .lb .bip { width: var(--lb); height: var(--lb); }
  .nav { display: flex; height: 48px; border-top: 1px solid var(--hl); flex: none; }
  /* every cell the same width, Flip too */
  .nav button { white-space: nowrap; appearance: none; border: 0; border-left: 1px solid var(--hl); background: transparent; color: var(--t1); flex: 1 1 0; min-width: 0; display: inline-flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; font-weight: 600; font-size: 14px; }
  .nav button:first-child { border-left: 0; }
  .nav button:hover:not(:disabled) { background: var(--c2); }
  .nav button:disabled { cursor: default; color: var(--t1); opacity: 0.35; }
  /* at the start of a game the way in is plain to see: Next in the accent */
  .nav button.go { color: var(--acc); }
  .nav button.go :global(svg) { stroke-width: 2.4; }
  .nav button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .nav :global(svg) { width: 18px; height: 18px; }
</style>
