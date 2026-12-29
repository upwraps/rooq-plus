<script lang="ts">
  import { flip, formatScore, lineSan, playLine } from '@rooq/review';
  import { analysis as an } from './analysis.svelte';
  import { live, LINES } from './engine.svelte';

  const ev = $derived(live.at(an.node));
  const white = $derived(an.node.fen.split(' ')[1] !== 'b');
  const terminal = $derived(ev?.terminal);

  interface Chip { text: string; ucis: string[] }
  const rows = $derived.by(() => {
    if (!ev || terminal) return [];
    // slots can briefly repeat a move while the engine reorders them between depths: show each first move once
    const seen = new Set<string>();
    const uniq = ev.lines.filter((l) => l.pv[0] && !seen.has(l.pv[0]) && (seen.add(l.pv[0]), true));
    return uniq.slice(0, LINES).map((l) => {
      const steps = playLine(an.node.fen, l.pv, an.game.chess960, 12);
      const words = lineSan(steps, an.node.ply + 1).split(' ');
      const chips: Chip[] = [];
      let w = 0;
      steps.forEach((s, j) => {
        let text = s.san;
        if (/^\d+[.\u2026]$/.test(words[w] ?? '')) { text = words[w] + ' ' + s.san; w += 2; } else w += 1;
        chips.push({ text, ucis: l.pv.slice(0, j + 1) });
      });
      const s = white ? l.score : flip(l.score);
      const txt = formatScore(s);
      const good = s.mate !== undefined ? s.mate > 0 || (s.mate === 0 && !white) : (s.cp ?? 0) >= 0;
      return { chips, score: txt, light: good };
    });
  });

  function follow(ucis: string[]) {
    const nodes = an.addLine(an.node, ucis);
    const last = nodes.at(-1);
    if (last) an.goto(last);
  }
</script>

<section class="eng" data-testid="engine">
  <div class="eh">
    <button class="switch" role="switch" aria-checked={live.on} aria-label="Engine" onclick={() => live.setOn(!live.on)} data-testid="engine-toggle"><span></span></button>
    <span class="en">Engine</span>
    {#if live.on}
      <span class="meta tabular" data-testid="engine-depth" data-depth={live.depth}>{terminal ? (terminal === 'checkmate' ? 'Checkmate' : 'Draw') : ''}</span>
    {:else}
      <span class="meta">Off</span>
    {/if}
  </div>
  {#if live.on && !terminal}
    <ol class="lines" data-testid="engine-lines">
      <!-- placeholders only until the first line arrives; a line the engine never finds is not drawn -->
      {#each Array(rows.length || LINES) as _, k (k)}
        {@const row = rows[k]}
        <li>
          {#if row}
            <span class="sc tabular" class:light={row.light}>{row.score}</span>
            <span class="pv">{#each row.chips as ch, j (j)}<button class="mv" onclick={() => follow(ch.ucis)}>{ch.text}</button>{/each}</span>
          {:else}
            <span class="sc wait"></span><span class="pv"><span class="bar"></span></span>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .eng { border-bottom: 1px solid var(--hl); padding: 10px 12px 10px 14px; flex: none; }
  .eh { display: flex; align-items: center; gap: 10px; height: 28px; }
  .en { font-weight: 650; font-size: 14px; }
  .meta { margin-left: auto; color: var(--t1); font-size: 13px; font-weight: 550; }
  .switch { appearance: none; width: 36px; height: 20px; border-radius: 999px; border: 1px solid var(--hl2); background: var(--c0); padding: 0; position: relative; cursor: pointer; flex: none; transition: background 140ms ease; }
  .switch span { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--t3); transition: transform 140ms ease, background 140ms ease; }
  .switch[aria-checked='true'] { background: var(--t1); border-color: var(--t1); }
  .switch[aria-checked='true'] span { transform: translateX(16px); background: var(--c0); }
  .switch:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .lines { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 3px; }
  li { display: flex; align-items: center; gap: 8px; height: 28px; min-width: 0; }
  .sc { flex: none; width: 54px; height: 26px; border-radius: 6px; display: grid; place-items: center; font-size: 13.5px; font-weight: 700; background: var(--c3); color: var(--t1); }
  .sc.wait { background: var(--c2); }
  /* whole moves only: a move that does not fit wraps onto a hidden second line instead of being cut */
  /* one line; a line longer than the panel fades out at its right edge instead of running into it */
  .pv { flex: 1; min-width: 0; display: flex; flex-wrap: nowrap; gap: 1px; height: 28px; overflow: hidden; align-items: center; mask-image: linear-gradient(to right, #000 calc(100% - 36px), transparent); }
  .mv { appearance: none; border: 0; background: transparent; padding: 3px 5px; height: 28px; border-radius: 5px; font-size: 13.5px; font-weight: 550; color: var(--t1); cursor: pointer; flex: none; }
  .mv:first-child { font-weight: 650; }
  .mv:hover { background: var(--c2); }
  .bar { display: block; width: 70%; height: 10px; border-radius: 4px; background: var(--c2); }
</style>
