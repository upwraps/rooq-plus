<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import type { MenuItem } from './types';

  let { items, x, y, onclose, anchor = 'point' }: { items: MenuItem[]; x: number; y: number; onclose: () => void; anchor?: 'point' | 'above' } = $props();
  let el: HTMLDivElement;
  let left = $state(0), top = $state(0);

  onMount(() => {
    const r = el.getBoundingClientRect();
    const pad = 8;
    left = Math.min(Math.max(pad, anchor === 'above' ? x - r.width / 2 : x), innerWidth - r.width - pad);
    top = anchor === 'above' ? y - r.height - 10 : y;
    if (top + r.height > innerHeight - pad) top = Math.max(pad, innerHeight - r.height - pad);
    if (top < pad) top = pad;
    (el.querySelector('button') as HTMLButtonElement | null)?.focus({ preventScroll: true });
  });

  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.stopPropagation(); onclose(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const list = [...el.querySelectorAll<HTMLButtonElement>('button')];
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    }
  }
</script>

<svelte:window onkeydown={key} onresize={onclose} />

<div class="catch" role="presentation" onpointerdown={onclose} oncontextmenu={(e) => { e.preventDefault(); onclose(); }}></div>
<div class="menu squircle" role="menu" bind:this={el} style="left: {left}px; top: {top}px" in:fade={{ duration: 120 }} out:fade={{ duration: 100 }}>
  {#each items as it, i (i)}
    {#if it.sep}<div class="sep" role="separator"></div>{/if}
    <button role="menuitem" class:danger={it.danger} onclick={() => { onclose(); it.action(); }}>{it.label}</button>
  {/each}
</div>

<style>
  .catch { position: fixed; inset: 0; z-index: 80; }
  .menu {
    position: fixed;
    z-index: 81;
    min-width: 220px;
    padding: 6px;
    background: var(--c1);
    border: 1px solid var(--hl2);
    box-shadow: 0 18px 50px rgba(0, 0, 0, 0.6);
    border-radius: var(--r);
    display: grid;
  }
  button {
    appearance: none;
    border: 0;
    background: transparent;
    text-align: left;
    padding: 9px 12px;
    border-radius: 6px;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    outline: none;
  }
  button:hover, button:focus-visible { background: var(--c2); }
  button.danger { color: var(--blunder); }
  button.danger:hover, button.danger:focus-visible { background: var(--wineT); }
  .sep { height: 1px; background: var(--hairline); margin: 5px 8px; }
</style>
