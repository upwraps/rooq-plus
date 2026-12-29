<script lang="ts">
  import { review, whiteEp, scoreText } from './review.svelte';
  import { analysis as an } from './analysis.svelte';
  import { live } from './engine.svelte';

  let { source = 'review' }: { source?: 'review' | 'live' } = $props();

  const view = $derived.by(() => {
    if (source === 'live') {
      const ev = live.at(an.node);
      return ev?.lines.length ? { ep: whiteEp(ev, an.node.fen), text: scoreText(ev, an.node.fen) } : null;
    }
    const i = review.indexOf(an.node);
    const ev = i >= 0 ? review.evals[i] : review.live?.id === an.node.id ? review.live.ev : undefined;
    if (!ev) return null;
    return { ep: whiteEp(ev, an.node.fen), text: scoreText(ev, an.node.fen) };
  });
  // a finished game (mate) fills the bar all the way; otherwise each side keeps a sliver
  const ep = $derived(view ? (view.ep <= 0.001 ? 0 : view.ep >= 0.999 ? 1 : Math.min(0.97, Math.max(0.03, view.ep))) : 0.5);
  const flipped = $derived(an.orientation === 'black');
  const whiteAhead = $derived((view?.ep ?? 0.5) >= 0.5);
</script>

<div class="bar" class:flipped aria-hidden="true" data-testid="evalbar">
  <div class="fill" style="transform: scaleY({ep});"></div>
  {#if view}
    <span class="val tabular" class:low={whiteAhead !== flipped} class:dark={whiteAhead}>{view.text.replace(/^[+\-\u2212]/, '')}</span>
  {/if}
</div>

<style>
  .bar {
    position: relative;
    width: 100%;
    height: 100%;
    background: #24201d;
    overflow: hidden;
  }
  .fill {
    position: absolute;
    inset: 0;
    background: #efe5da;
    transform-origin: 50% 100%;
    transition: transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .flipped .fill { transform-origin: 50% 0; }
  .val {
    position: absolute;
    left: 0;
    right: 0;
    top: 8px;
    text-align: center;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #efe5da;
  }
  /* clear of the board's "a" beside the bottom of the bar */
  .val.low { top: auto; bottom: 28px; }
  .val.dark { color: #2a2321; }
</style>
