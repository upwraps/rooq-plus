<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { icons } from './icons';

  /** flush: the content runs to the sheet's edges (a board in it sits flush, clipped by the sheet's corner); xl: wider still */
  let { title, onclose, children, wide = false, flush = false, xl = false }: { title: string; onclose: () => void; children: Snippet; wide?: boolean; flush?: boolean; xl?: boolean } = $props();

  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.stopPropagation(); onclose(); }
  }
</script>

<svelte:window onkeydown={key} />

<div class="scrim" role="presentation" onclick={onclose} in:fade={{ duration: 140 }} out:fade={{ duration: 120 }}></div>
<div
  class="sheet squircle"
  class:wide
  class:flush
  class:xl
  role="dialog"
  aria-modal="true"
  aria-label={title}
  in:scale={{ duration: 160, start: 0.97, easing: cubicOut }}
  out:fade={{ duration: 110 }}
>
  <header>
    <h2>{title}</h2>
    <button class="icon-btn" aria-label="Close" onclick={onclose}>{@html icons.close}</button>
  </header>
  <div class="body">{@render children()}</div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    z-index: 90;
  }
  .sheet {
    position: fixed;
    z-index: 91;
    left: 50%;
    /* a fixed top, so the sheet does not jump when its content changes height */
    top: max(24px, 10vh);
    translate: -50% 0;
    width: min(520px, calc(100vw - 24px));
    max-height: calc(100vh - 48px);
    border-radius: var(--r);
    display: flex;
    flex-direction: column;
    background: var(--c1);
    border: 1px solid var(--hl2);
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
  }
  .sheet.wide { width: min(720px, calc(100vw - 24px)); }
  .sheet.xl { width: min(1120px, calc(100vw - 24px)); }
  .sheet.flush { overflow: hidden; --board-r: 0px; }
  .flush .body { padding: 0; border-top: 1px solid var(--hl); }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 12px 6px 22px;
  }
  h2 { font-size: 17px; }
  .body {
    padding: 8px 22px 22px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
</style>
