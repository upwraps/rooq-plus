<script lang="ts">
  /**
   * A captured piece by the player bars: our own small solid silhouette, drawn for 22 px on whole pixels, so it stays
   * sharp at DPR 1 and 2 (the board's piece sets blur into mush this small). Its outline is drawn behind the fill, so
   * only the outer edge shows and stacked pieces stay apart: white pieces with a dark edge, black ones with a light edge
   * on the dark bar. p: "wP", "bQ"... The board keeps the chosen piece set.
   */
  let { p }: { p: string } = $props();
  const SHAPES: Record<string, string> = {
    P: '<circle cx="11" cy="7" r="3.5"/><path d="M8 11h6l1.5 6h-9z"/><rect x="6" y="16" width="10" height="3" rx="1"/>',
    N: '<path d="M7 19h10l-0.5-4c0-5-2-9-6-10l-1 1.5-2.5 1.5-2 4.5 1 1.5 3-1.5-2.5 4z"/><rect x="6" y="16" width="11" height="3" rx="1"/>',
    B: '<circle cx="11" cy="3.5" r="1.5"/><path d="M11 4.5c2.5 1.5 3.5 3.5 3.5 5.5 0 1.5-1 2.5-1.5 3l1 3h-6l1-3c-0.5-0.5-1.5-1.5-1.5-3 0-2 1-4 3.5-5.5z"/><rect x="6" y="16" width="10" height="3" rx="1"/>',
    R: '<path d="M6 4h2.5v2h1.5V4h2v2h1.5V4H16v5h-1.5v7h-7V9H6z"/><rect x="5" y="16" width="12" height="3" rx="1"/>',
    Q: '<circle cx="4.5" cy="6" r="1.5"/><circle cx="11" cy="3.5" r="1.5"/><circle cx="17.5" cy="6" r="1.5"/><path d="M5 7l3.5 4 2.5-6 2.5 6 3.5-4-1.5 9h-9z"/><rect x="5" y="16" width="12" height="3" rx="1"/>',
    K: '<rect x="10" y="1" width="2" height="6"/><rect x="8" y="3" width="6" height="2"/><path d="M6 9h10l-1.5 7h-7z"/><rect x="5" y="16" width="12" height="3" rx="1"/>',
  };
  const white = $derived(p[0] === 'w');
  const shape = $derived(SHAPES[p[1]] ?? SHAPES.P);
</script>

<svg class="cp" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
  <g fill={white ? '#141110' : '#d9cfc0'} stroke={white ? '#141110' : '#d9cfc0'} stroke-width="2.5" stroke-linejoin="round">{@html shape}</g>
  <g fill={white ? '#f1e9dc' : '#1f1b18'}>{@html shape}</g>
</svg>

<style>
  .cp { display: block; flex: none; }
</style>
