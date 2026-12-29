<script lang="ts">
  /** How a piece goes, on a 9 x 9 grid with the piece in the middle (forwards is up). */
  import type { Step } from './engine';
  let { steps, size = 126 }: { steps: Step[]; size?: number } = $props();
  type Cell = { on: number; hop: boolean; far: boolean };
  const cells = $derived.by(() => {
    const m = new Map<string, Cell>();
    for (const s of steps) for (let i = 1; i <= s.n; i++) {
      const x = s.x * i, y = s.y * i;
      if (Math.abs(x) > 4 || Math.abs(y) > 4) break;
      const k = x + ',' + y, c = m.get(k) ?? { on: 0, hop: false, far: false };
      // a hopper cannot simply go to these: it needs something to jump. A cannon moves there freely and takes over a jump
      m.set(k, { on: c.on | (s.hop === 'cannon' ? 1 : s.on), hop: c.hop || s.hop === 'over' || (s.hop === 'cannon' && i > 1), far: c.far });
    }
    return m;
  });
</script>

<svg class="mg" width={size} height={size} viewBox="0 0 90 90" aria-hidden="true">
  {#each Array(81) as _, i (i)}
    {@const x = (i % 9) - 4}{@const y = 4 - Math.floor(i / 9)}{@const c = cells.get(x + ',' + y)}
    <rect x={(i % 9) * 10} y={Math.floor(i / 9) * 10} width="10" height="10" class:dk={i % 2 === 1} />
    {#if c}
      {@const cx = (i % 9) * 10 + 5}{@const cy = Math.floor(i / 9) * 10 + 5}
      {#if c.hop && !(c.on & 1 && steps.some((s) => s.hop === 'cannon'))}<circle {cx} {cy} r="2.6" class="hop" />
      {:else if c.on === 3}<circle {cx} {cy} r="3" class="both" />
      {:else if c.on === 1}<circle {cx} {cy} r="2.5" class="go" />
      {:else}<path d="M{cx - 2.4} {cy - 2.4}l4.800 4.800m0-4.800l-4.800 4.800" class="hit" />{/if}
      {#if c.hop && c.on & 1 && steps.some((s) => s.hop === 'cannon')}<circle {cx} {cy} r="1" class="dot" />{/if}
    {/if}
  {/each}
  <rect x="41" y="41" width="8" height="8" rx="2" class="me" />
</svg>

<style>
  .mg { border-radius: 6px; flex: none; display: block; }
  rect { fill: var(--c2); }
  rect.dk { fill: var(--c3); }
  .me { fill: var(--t1); }
  .both { fill: var(--acc); }
  .go { fill: none; stroke: var(--t1); stroke-width: 1.3; }
  .hit { fill: none; stroke: #e0707f; stroke-width: 1.8; stroke-linecap: round; }
  .hop { fill: none; stroke: var(--acc); stroke-width: 1.4; stroke-dasharray: 1.8 1.5; }
  .dot { fill: #e0707f; }
</style>
