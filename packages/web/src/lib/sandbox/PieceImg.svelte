<script lang="ts">
  import { B } from '../base';
  /** One piece of any kind, in the chosen set: a normal one turned as its look says, with its badge. */
  import { settings } from '../settings.svelte';
  import { BADGE } from './art';
  import { BADGE_ROLE, lookOf } from './pieces';
  let { look, black = false, size = 40 }: { look: string; black?: boolean; size?: number } = $props();
  const l = $derived(lookOf(look));
</script>

<span class="pi" style="width: {size}px; height: {size}px" aria-hidden="true">
  <img src="{B}pieces/{settings.pieces}/{black ? 'b' : 'w'}{l.base.toUpperCase()}.svg" alt="" draggable="false" style="rotate: {l.turn}deg" />
  {#if l.badge}<svg viewBox="0 0 100 100">{@html BADGE(BADGE_ROLE[l.badge], 50, 50, 1)}</svg>{/if}
</span>

<style>
  .pi { position: relative; display: inline-block; flex: none; }
  img, svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; pointer-events: none; }
</style>
