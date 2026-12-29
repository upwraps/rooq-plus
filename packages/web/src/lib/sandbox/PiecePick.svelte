<script lang="ts">
  /** Pick a piece: the ordinary one, one of yours, or any fairy piece. */
  import PieceImg from './PieceImg.svelte';
  import { mine } from './mix.svelte';
  import { FAIRIES } from './pieces';
  let { value, normal, onpick }: { value: string; normal?: { look: string; name: string }; onpick: (id: string) => void } = $props();
</script>

{#snippet tile(id: string, look: string, name: string, line: string)}
  <button class:on={value === id} aria-pressed={value === id} title={name + (line ? ': ' + line : '')} onclick={() => onpick(id)} data-testid="piece-pick-{id || 'normal'}"><PieceImg {look} size={34} /><span>{name}</span></button>
{/snippet}
<div class="pp" data-testid="piece-pick">
  {#if normal}{@render tile('', normal.look, normal.name, '')}{/if}
  {#each mine.pieces as p (p.id)}{@render tile(p.id, p.look, p.name, 'your piece')}{/each}
  {#each FAIRIES as p (p.id)}{@render tile(p.id, p.look, p.name, p.line ?? '')}{/each}
</div>

<style>
  .pp { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; background: var(--div); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  button { appearance: none; border: 0; background: var(--c2); color: var(--t1); cursor: pointer; display: grid; justify-items: center; gap: 4px; padding: 8px 4px 7px; min-width: 0; }
  button:hover { background: var(--c3); }
  button.on { background: var(--sel-bg); color: var(--sel-fg); }
  button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  span { font-size: 12.5px; font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
