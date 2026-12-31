<script lang="ts">
  import { B } from './base';
  import { settings } from './settings.svelte';
  /** area: show only an n x n window of the board, its top-left square at file f (0 = a) and rank r (7 = the 8th) */
  let { fen, size = 42, flip = false, area }: { fen: string; size?: number; flip?: boolean; area?: { f: number; r: number; n: number } } = $props();
  const cells = $derived.by(() => {
    const rows = (fen.split(' ')[0] ?? '').split('/');
    const out: { dark: boolean; p?: string }[] = [];
    rows.forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { for (let k = 0; k < +ch; k++) { out.push({ dark: (r + f) % 2 === 1 }); f++; } }
        else { out.push({ dark: (r + f) % 2 === 1, p: (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase() }); f++; }
      }
    });
    const all = flip ? out.reverse() : out;
    if (!area) return all;
    // rows run from rank 8 down: row index 7 - rank
    return all.filter((_, i) => { const x = i % 8, y = Math.floor(i / 8); return x >= area.f && x < area.f + area.n && 7 - y <= area.r && 7 - y > area.r - area.n; });
  });
  const cols = $derived(area ? area.n : 8);
</script>

<span class="mb" style="width: {size}px; height: {size}px; --l: {settings.theme.light}; --d: {settings.theme.dark}; --n: {cols};" aria-hidden="true">
  {#each cells as c, i (i)}<i class:dark={c.dark} style={c.p ? `background-image: url('${B}pieces/${settings.pieces}/${c.p}.svg')` : ''}></i>{/each}
</span>

<style>
  .mb { display: grid; grid-template-columns: repeat(var(--n), 1fr); grid-template-rows: repeat(var(--n), 1fr); border-radius: 4px; overflow: hidden; flex: none; }
  i { background-color: var(--l); background-size: 100% 100%; }
  i.dark { background-color: var(--d); }
</style>
