<script lang="ts">
  /** A variant's little picture: a 3 x 3 corner of your board, in your pieces, with what the rule does drawn over it. */
  import { settings } from '../settings.svelte';
  import PieceImg from './PieceImg.svelte';
  let { art, over, looks, size = 66 }: { art: string[]; over?: string; looks?: Record<string, string>; size?: number } = $props();
  const cells = $derived(art.join('').split('').map((ch, i) => ({ dark: (Math.floor(i / 3) + (i % 3)) % 2 === 1, black: ch !== ch.toUpperCase(), look: ch === '.' ? '' : looks?.[ch] ?? ch.toLowerCase() + '0' })));
</script>

<span class="pic" style="width: {size}px; height: {size}px; --l: {settings.theme.light}; --d: {settings.theme.dark}" aria-hidden="true">
  {#each cells as c, i (i)}<i class:dark={c.dark}>{#if c.look}<PieceImg look={c.look} black={c.black} size={size / 3} />{/if}</i>{/each}
  {#if over}<svg viewBox="0 0 300 300" fill="none">{@html over}</svg>{/if}
</span>

<style>
  .pic { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); border-radius: 6px; overflow: hidden; flex: none; }
  i { background-color: var(--l); display: block; line-height: 0; }
  i.dark { background-color: var(--d); }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; }
</style>
