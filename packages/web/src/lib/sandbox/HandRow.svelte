<script lang="ts">
  /** The pieces a side holds (Crazyhouse, Pocket knight): drag one onto the board, or click it and then a square. */
  import CapPiece from '../CapPiece.svelte';
  import { game as g } from './game.svelte';
  import { hand } from './hand.svelte';
  import PieceImg from './PieceImg.svelte';
  import { HAND, X, letterOf, type Side } from './engine';
  let { side }: { side: Side } = $props();
  const name = (t: number) => letterOf(t, g.rules).toUpperCase();
  const has = $derived(Array.from({ length: HAND }, (_, t) => [t, g.shown.hand[side * HAND + t]]).filter(([, n]) => n > 0));
  const mine = $derived(g.yourTurn && g.view === null && g.live.turn === side && !g.live.duckTurn);
</script>

<span class="hand" data-testid="hand-{side ? 'black' : 'white'}">
  {#each has as [r, n] (r)}
    <button class:on={mine && hand.armed === r} disabled={!mine} aria-label="{name(r)} in hand, {n}" onmousedown={(e) => { if (e.button === 0 && mine) { e.preventDefault(); hand.drag?.(r, side, e); } }} onclick={() => (hand.armed = hand.armed === r ? 0 : r)} data-testid="hand-{name(r)}">{#if r >= X}<PieceImg look={g.rules.pieces![r - X].look} black={side === 1} size={26} />{:else}<CapPiece p={(side ? 'b' : 'w') + name(r)} />{/if}<b class="tabular">{n}</b></button>
  {/each}
</span>

<style>
  .hand { margin-left: auto; display: flex; height: 100%; }
  button { appearance: none; border: 0; border-left: 1px solid var(--hl); background: transparent; color: var(--t1); padding: 0 12px; display: flex; align-items: center; gap: 6px; cursor: grab; }
  button:disabled { cursor: default; }
  button:not(:disabled):hover { background: var(--c2); }
  button.on { background: var(--sel-bg); color: var(--sel-fg); }
  b { font-size: 14.5px; font-weight: 650; }
</style>
