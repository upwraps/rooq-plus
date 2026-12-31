<script lang="ts">
  import { B } from './base';
  /** One side's spare pieces in edit mode, a slim strip flush with the board where its player bar sits: click one to
      place it with clicks, or drag it onto the board. */
  import { editor as ed, CODES } from './editor.svelte';
  import { settings } from './settings.svelte';
  let { color }: { color: 'w' | 'b' } = $props();
  const img = (code: string) => B + 'pieces/' + settings.pieces + '/' + code + '.svg';
  // press and drag a spare onto a square to place one; a click arms it (or disarms it again), and then clicks and
  // drags on the board paint it, as on lichess
  function down(e: PointerEvent, code: string) {
    e.preventDefault();
    if (e.button === 2) { ed.disarm(); return; }
    ed.drag = { code, from: null, x: e.clientX, y: e.clientY, moved: false };
  }
</script>

<div class="spares" role="radiogroup" aria-label="{color === 'w' ? 'White' : 'Black'} pieces" style="--d: {settings.theme.dark}" data-testid="spares-{color}">
  {#each CODES as p (p)}
    <button role="radio" aria-checked={ed.tool === color + p} class:on={ed.tool === color + p} onpointerdown={(e) => down(e, color + p)} onclick={() => ed.arm(color + p)} oncontextmenu={(e) => e.preventDefault()} aria-label="{color === 'w' ? 'White' : 'Black'} {p}" data-testid="pal-{color}{p}"><img src={img(color + p)} alt="" draggable="false" /></button>
  {/each}
</div>

<style>
  /* as tall as a player bar, in its place, flush with the board: one row of cells with thin dividers, the pick a fill */
  .spares { display: flex; height: var(--pl-h, 56px); flex: none; }
  button { appearance: none; border: 0; border-left: 1px solid var(--hl); background: transparent; flex: 1; display: grid; place-items: center; cursor: grab; padding: 4px 0; touch-action: none; }
  button:first-child { border-left: 0; }
  button:hover { background: var(--c2); }
  button.on { background: var(--sel-bg); }
  img { height: 44px; width: 44px; pointer-events: none; }
</style>
