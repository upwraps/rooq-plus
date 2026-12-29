<script lang="ts">
  import { onMount } from 'svelte';
  import { createBoard, type RooqBoard } from '@rooq/board';
  import type { Color } from '@rooq/rules';
  import { settings, pieceVars } from './settings.svelte';

  /** pieces: show a piece set other than the chosen one (the live preview in Settings); coords: draw coordinates (the Settings preview follows the setting) */
  let { fen, orientation = 'white', lastMove, pieces, coords = false }: { fen: string; orientation?: Color; lastMove?: string; pieces?: string; coords?: boolean } = $props();
  let host: HTMLDivElement;
  let el: HTMLDivElement;
  let board: RooqBoard | undefined;
  /** the board's side: the host's shorter side rounded down to whole pixels per square, so no square edge steps */
  let size = $state(0);
  const coordMode = $derived(coords ? settings.coords : 'none');

  onMount(() => {
    const fit = () => { const r = host.getBoundingClientRect(); size = Math.max(8, Math.floor((Math.min(r.width, r.height) + 0.5) / 8) * 8); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    board = createBoard(el, { fen, orientation, readOnly: true, coords: coordMode as never, motion: { on: false } });
    return () => { ro.disconnect(); board?.destroy(); };
  });
  $effect(() => {
    board?.set({ fen, orientation, lastMove: lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : null, coords: coordMode as never });
  });
</script>

<div class="board-host" bind:this={host} style={pieces ? settings.boardStyle + '; ' + pieceVars(pieces) : settings.boardStyle}>
  <div class="sb" bind:this={el} style="width: {size}px; height: {size}px"></div>
</div>

<style>
  .board-host { width: 100%; height: 100%; position: relative; pointer-events: none; display: grid; place-items: center; }
  .sb { position: relative; }
  .board-host :global(.rq-wrap) { --rq-light: inherit; --rq-dark: inherit; --rq-radius: var(--board-r, 6px); }
</style>
