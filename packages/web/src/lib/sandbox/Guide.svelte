<script lang="ts">
  /** The pieces of this game that are not ordinary: what they look like, what they do, and where they go. */
  import type { Fairy } from './engine';
  import PieceImg from './PieceImg.svelte';
  import MoveGrid from './MoveGrid.svelte';
  let { pieces, size = 99 }: { pieces: Fairy[]; size?: number } = $props();
  const has = (f: (s: Fairy['steps'][number]) => boolean) => pieces.some((p) => p.steps.some(f));
</script>

<ul class="gd" data-testid="sandbox-guide">
  {#each pieces as p (p.id)}
    <li><PieceImg look={p.look} size={44} /><span class="t"><b>{p.name}</b><span>{p.line ?? ''}</span></span><MoveGrid steps={p.steps} {size} /></li>
  {/each}
</ul>
<p class="key">
  {#if has((s) => s.on === 3 && !s.hop)}<span><i class="both"></i>Moves and takes</span>{/if}
  {#if has((s) => s.on === 1 || s.hop === 'cannon')}<span><i class="go"></i>Only moves</span>{/if}
  {#if has((s) => s.on === 2)}<span><i class="hit">×</i>Only takes</span>{/if}
  {#if has((s) => s.hop === 'over')}<span><i class="hop"></i>Needs a piece to jump</span>{/if}
</p>

<style>
  .gd { list-style: none; margin: 0; padding: 0; display: grid; gap: 14px; }
  li { display: flex; align-items: center; gap: 12px; }
  .t { display: grid; gap: 3px; flex: 1; min-width: 0; font-size: 13.5px; line-height: 1.35; }
  b { font-size: 15px; font-weight: 650; }
  .key { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 13px; font-weight: 550; }
  .key span { display: inline-flex; align-items: center; gap: 7px; }
  i { width: 11px; height: 11px; border-radius: 50%; flex: none; font-style: normal; }
  .both { background: var(--acc); }
  .go { border: 2px solid var(--t1); }
  .hop { border: 2px dashed var(--acc); }
  .hit { color: #e0707f; font-weight: 800; font-size: 17px; line-height: 10px; text-align: center; }
</style>
