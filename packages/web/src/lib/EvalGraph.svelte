<script lang="ts">
  import { review, whiteEp } from './review.svelte';
  import { analysis as an } from './analysis.svelte';
  import { LABELS, NOTABLE } from './labels';

  const W = 1000, H = 100;
  let el = $state<HTMLDivElement>()!;
  let dragging = false;

  const pts = $derived.by(() => {
    const p = review.prep;
    if (!p) return [] as (number | undefined)[];
    return review.evals.map((e, i) => (e ? Math.min(0.985, Math.max(0.015, whiteEp(e, p.fens[i]))) : undefined));
  });
  const n = $derived(Math.max(1, pts.length - 1));
  const x = (i: number) => (i / n) * W;
  /** a margin above and below, so the line and the dots never touch the edges */
  const PAD = 8;
  const y = (ep: number) => PAD + (1 - ep) * (H - PAD * 2);

  const area = $derived.by(() => {
    let d = '';
    let open = -1, last = -1;
    pts.forEach((v, i) => {
      if (v === undefined) {
        if (open >= 0) { d += `L${x(last)} ${H}Z`; open = -1; }
        return;
      }
      if (open < 0) { d += `M${x(i)} ${H}L${x(i)} ${y(v)}`; open = i; }
      else d += `L${x(i)} ${y(v)}`;
      last = i;
    });
    if (open >= 0) d += `L${x(last)} ${H}Z`;
    return d;
  });

  const dots = $derived(
    review.reviews
      .map((r, i) => ({ r, i: i + 1 }))
      .filter(({ r, i }) => r && NOTABLE.has(r.label) && pts[i] !== undefined)
      .map(({ r, i }) => ({ i, color: LABELS[r!.label].color, left: (x(i) / W) * 100, top: (y(pts[i]!) / H) * 100 })),
  );

  const cur = $derived(review.indexOf(an.node));

  function seek(e: PointerEvent) {
    const r = el.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const i = Math.round(t * n);
    const node = i === 0 ? an.game.root : review.nodes[i - 1];
    if (node && node !== an.node) an.goto(node);
  }
</script>

{#if pts.length >= 9}
<div
  class="graph"
  bind:this={el}
  role="slider"
  tabindex="-1"
  aria-label="Evaluation graph"
  aria-valuemin={0}
  aria-valuemax={n}
  aria-valuenow={Math.max(0, cur)}
  data-testid="graph"
  onpointerdown={(e) => { dragging = true; el.setPointerCapture(e.pointerId); seek(e); }}
  onpointermove={(e) => { if (dragging) seek(e); }}
  onpointerup={() => (dragging = false)}
  onpointercancel={() => (dragging = false)}
>
  <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true">
    <path d={area} class="white" />
    <line x1="0" y1={H / 2} x2={W} y2={H / 2} class="mid" vector-effect="non-scaling-stroke" />
    {#if cur >= 0}<line x1={x(cur)} y1="0" x2={x(cur)} y2={H} class="cur" vector-effect="non-scaling-stroke" />{/if}
  </svg>
  {#each dots as d (d.i)}
    <span class="dot" style="left: {d.left}%; top: {d.top}%; background: {d.color};"></span>
  {/each}
</div>
{/if}

<style>
  .graph {
    position: relative;
    height: 68px;
    margin: 0;
    background: var(--graph);
    border-bottom: 1px solid var(--hl);
    overflow: hidden;
    cursor: pointer;
    touch-action: none;
    flex: none;
  }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .white { fill: #d8cdb9; }
  .mid { stroke: var(--graph-mid); stroke-width: 1; }
  .cur { stroke: var(--acc); stroke-width: 2; }
  .dot {
    position: absolute;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    box-shadow: 0 0 0 1.5px var(--graph-ring);
    pointer-events: none;
  }
</style>
