<script lang="ts">
  import type { Snippet } from 'svelte';
  import { icons } from './icons';

  /**
   * The one way to explain something: a bare (i) icon, no box, and the text in a popover over the page (never a
   * paragraph pushed into the page). Fixed position, so a panel's overflow never clips it.
   */
  let { label, testid, wide = false, children }: { label: string; testid?: string; wide?: boolean; children: Snippet } = $props();
  let open = $state(false);
  let btn = $state<HTMLButtonElement>();
  let pop = $state<HTMLDivElement>();
  let pos = $state({ x: 0, y: 0 });
  const W = $derived(wide ? 420 : 340);

  function place() {
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const x = Math.max(12, Math.min(window.innerWidth - W - 12, r.left - 14));
    pos = { x, y: r.bottom + 8 };
  }
  function toggle(e: MouseEvent) {
    e.stopPropagation();
    if (!open) place();
    open = !open;
  }
  function away(e: MouseEvent) {
    if (!open) return;
    const t = e.target as Node;
    if (pop?.contains(t) || btn?.contains(t)) return;
    open = false;
  }
  function key(e: KeyboardEvent) { if (open && e.key === 'Escape') { open = false; btn?.focus(); } }
</script>

<svelte:window onclick={away} onkeydown={key} onresize={() => (open = false)} onscrollcapture={() => open && place()} />

<button bind:this={btn} class="info" class:on={open} aria-label={label} title={label} aria-expanded={open} onclick={toggle} data-testid={testid}>{@html icons.info}</button>
{#if open}
  <div bind:this={pop} class="info-pop" role="dialog" aria-label={label} style="left: {pos.x}px; top: {pos.y}px; width: {W}px" data-testid={testid ? testid + '-text' : undefined}>
    {@render children()}
  </div>
{/if}

<style>
  .info { appearance: none; border: 0; background: transparent; padding: 0; margin: 0; width: 22px; height: 22px; flex: none; display: inline-grid; place-items: center; color: var(--t1); opacity: 0.7; cursor: pointer; border-radius: 50%; }
  .info:hover, .info.on { opacity: 1; }
  .info.on { color: var(--acc); }
  .info:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .info :global(svg) { width: 18px; height: 18px; }
  .info-pop { position: fixed; z-index: 200; background: var(--c2); color: var(--t1); border: 1px solid var(--div); border-radius: var(--rc); padding: 14px 16px; box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55); display: grid; gap: 10px; font-size: 14.5px; line-height: 1.5; font-weight: 500; text-align: left; white-space: normal; }
  .info-pop :global(p) { margin: 0; }
</style>
