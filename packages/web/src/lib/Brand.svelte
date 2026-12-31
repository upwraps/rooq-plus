<script lang="ts">
  import { B } from './base';
  /**
   * Site marks for import buttons, the official ones: the Chess.com pawn (chess.com brand resources, "pawn flat")
   * and the Lichess logo (lila public/logo/lichess.svg, "only use to refer to lichess.org").
   * Both are drawn as a mask in the text colour, the same size, so they match each other and the PGN icon.
   */
  let { site, size = 18 }: { site: 'chess.com' | 'lichess'; size?: number } = $props();
  const src = $derived(site === 'chess.com' ? B + 'brands/chesscom-pawn.png' : B + 'brands/lichess.svg');
</script>

<span class="brand" style="width: {size}px; height: {size}px; --m: url('{src}');" aria-hidden="true" data-brand={site}></span>

<style>
  .brand { flex: none; display: block; background: currentColor; -webkit-mask: var(--m) center / contain no-repeat; mask: var(--m) center / contain no-repeat; }
</style>
