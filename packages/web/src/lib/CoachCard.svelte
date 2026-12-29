<script lang="ts">
  import { FLAGS, lineSan, playLine, type Color, type Label } from '@rooq/review';
  import { icons } from './icons';
  import type { Node } from '@rooq/rules';
  import { review, scoreText } from './review.svelte';
  import { analysis as an } from './analysis.svelte';
  import { LABELS, ORDER, badge, titleFor } from './labels';
  import { settings } from './settings.svelte';
  import { untrack } from 'svelte';

  const i = $derived(review.indexOf(an.node));
  const p = $derived(review.prep);
  const r = $derived(i > 0 ? review.reviews[i - 1] : undefined);
  const move = $derived(i > 0 && p ? p.moves[i - 1] : undefined);
  const c = $derived(i > 0 ? review.coachAt(i) : null);
  const rt = $derived(review.retry);
  const inRetry = $derived(!!rt && (an.node.id === rt.parentId || an.node.parent?.id === rt.parentId));
  const verdict = $derived(inRetry ? review.verdict(an.node) : null);
  const retryMove = $derived(rt && p ? p.moves[rt.index - 1] : undefined);
  const retryLabel = $derived(rt ? review.reviews[rt.index - 1]?.label : undefined);
  const evalNow = $derived(i >= 0 && review.evals[i] ? scoreText(review.evals[i]!, an.node.fen) : '');
  const moments = $derived(review.moments());
  const summary = $derived(review.summary());
  /** Explain open for this move index (the board then shows the position before the move) */
  const explaining = $derived(review.explaining === i && i > 0);
  // leaving the move closes its explanation
  $effect(() => { const k = i; untrack(() => { if (review.explaining !== k) review.explaining = -1; }); });
  const hdr = $derived((an.tick, an.game.headers));
  const sideName = (c: Color) => {
    const v = hdr.get(c === 'white' ? 'White' : 'Black');
    const n = v && v !== '?' ? v : colorName(c);
    return review.you === c || settings.isMe(n) ? 'You' : n;
  };
  const nonBest = $derived(!!r && !!move && !!r.best && r.best !== move.uci && r.label !== 'book' && r.label !== 'forced' && r.label !== 'best');
  const countsW = $derived(review.counts('white'));
  const countsB = $derived(review.counts('black'));
  // every label, both players, zeros too: the table reads the same for every game
  const rows = $derived(ORDER.filter((l) => l !== 'brilliant' || FLAGS.brilliant));
  const bad = (l?: Label) => l === 'inaccuracy' || l === 'mistake' || l === 'blunder' || l === 'miss';
  const colorName = (c: Color) => (c === 'white' ? 'White' : 'Black');
  /** the table's column heads: You and your opponent's name when you played; White and Black otherwise */
  const colHead = (c: Color) => {
    const me = sideName('white') === 'You' || sideName('black') === 'You';
    return me ? sideName(c) : colorName(c);
  };
  /** "White wins." with the winner's name, as the summary says it */
  const named = (t: string) => t.replace(/\b(White|Black) wins\b/, (_m, s: string) => { const n = sideName(s === 'White' ? 'white' : 'black'); return n === 'You' ? 'You win' : n + ' wins'; });

  interface Chip { label: string; anchor: Node; ucis: string[] }

  /** Clickable moves of a line starting at a node. */
  function chips(anchor: Node, ucis: string[], max = 8): Chip[] {
    const steps = playLine(anchor.fen, ucis, an.game.chess960, max);
    const words = lineSan(steps, anchor.ply + 1).split(' ');
    const out: Chip[] = [];
    // lineSan joins "12." with the move; rebuild per move
    let w = 0;
    steps.forEach((s, j) => {
      let text = s.san;
      if (/^\d+[.\u2026]$/.test(words[w] ?? '')) { text = words[w] + ' ' + s.san; w += 2; } else w += 1;
      out.push({ label: text, anchor, ucis: ucis.slice(0, j + 1) });
    });
    return out;
  }

  function follow(ch: Chip) {
    const nodes = an.addLine(ch.anchor, ch.ucis);
    const last = nodes.at(-1);
    if (last) an.goto(last);
  }

  const coachChips = $derived.by(() => {
    if (!c?.line || !move || i <= 0) return [] as Chip[];
    const anchor = c.line.from === 'after' ? an.node : an.node.parent;
    return anchor ? chips(anchor, c.line.uci) : [];
  });

  const explainChips = $derived.by(() => {
    if (!c?.bestLine || !an.node.parent || i <= 0) return [] as Chip[];
    return chips(an.node.parent, c.bestLine.uci);
  });

  /** On a variation that is the engine's best move instead of a game move: what it does. */
  const bestHere = $derived.by(() => {
    if (i !== -1 || inRetry || !an.node.parent) return null;
    const k = review.indexOf(an.node.parent);
    if (k < 0) return null;
    const rr = review.reviews[k];
    const gm = p?.moves[k];
    if (!rr || !gm || rr.best !== an.node.uci || gm.uci === an.node.uci) return null;
    const cc = review.coachAt(k + 1);
    return cc?.explain ? { san: an.node.san!, text: cc.explain } : { san: an.node.san!, text: '' };
  });

  const bestChip = $derived.by(() => {
    if (!r?.best || !move || r.best === move.uci || !an.node.parent) return null;
    return chips(an.node.parent, [r.best], 1)[0] ?? null;
  });

  const liveChips = $derived.by(() => {
    if (i !== -1 || inRetry) return [] as Chip[];
    const ev = review.live?.id === an.node.id ? review.live.ev : undefined;
    return ev?.lines[0]?.pv.length ? chips(an.node, ev.lines[0].pv) : [];
  });
  const liveEval = $derived(i === -1 && review.live?.id === an.node.id ? scoreText(review.live.ev, an.node.fen) : '');

  const retryBest = $derived.by(() => {
    if (!rt || !p) return null;
    const best = review.beforeOf(rt.index - 1)?.lines[0]?.pv[0];
    const parent = rt.index === 1 ? an.game.root : review.nodes[rt.index - 2];
    return best && parent ? chips(parent, [best], 1)[0] ?? null : null;
  });

  function backToRetry() {
    const parent = rt ? (rt.index === 1 ? an.game.root : review.nodes[rt.index - 2]) : undefined;
    if (parent) an.goto(parent);
  }

  function nextMoment() {
    const next = moments.find((m) => rt && m.ply > (p!.moves[rt.index - 1].ply));
    if (next && p) review.startRetry(p.moves.findIndex((m) => m.ply === next.ply) + 1);
    else review.endRetry();
  }

  const momentIndex = (ply: number) => (p ? p.moves.findIndex((m) => m.ply === ply) + 1 : 0);
  const sanAt = (k: number) => {
    const m = p?.moves[k - 1];
    if (!m) return '';
    const num = Math.floor((m.ply - 1) / 2) + 1;
    return (m.color === 'white' ? num + '. ' : num + '\u2026 ') + m.san;
  };
</script>

{#snippet line(list: Chip[], title = 'Best line')}
  {#if list.length}
    <div class="line" data-testid="line">
      <span class="lt">{title}</span>
      <span class="mvs">{#each list as ch, j (j)}<button class="chip" onclick={() => follow(ch)}>{ch.label}</button>{/each}</span>
    </div>
  {/if}
{/snippet}

<section class="card" class:summary={i === 0 && !inRetry} data-testid="coach" aria-live="polite">
  {#if inRetry && rt && retryMove}
    {#if verdict?.state === 'found'}
      <div class="title">{@html badge(verdict.label, 22)}<h3>{titleFor(verdict.san, verdict.label)}</h3></div>
      <p class="text" data-testid="retry-result">{review.retrySpeech(an.node, verdict) || 'Found it.'}</p>
      <div class="actions">
        {#if moments.some((m) => m.ply > retryMove.ply)}<button class="btn primary" onclick={nextMoment}>Next moment</button>{/if}
        <button class="btn" onclick={() => review.endRetry()}>Done</button>
      </div>
    {:else if verdict?.state === 'again'}
      <div class="title">{@html badge(verdict.label, 22)}<h3>{titleFor(verdict.san, verdict.label)}</h3></div>
      <p class="text" data-testid="retry-result">{review.retrySpeech(an.node, verdict) || 'Not this one.'}</p>
      <div class="actions">
        <button class="btn primary" onclick={backToRetry}>Try again</button>
        {#if retryBest}<button class="btn" onclick={() => follow(retryBest)}>Show best</button>{/if}
        <button class="btn" onclick={() => review.endRetry()}>Done</button>
      </div>
    {:else if verdict?.state === 'same'}
      <div class="title"><h3>That is the move from the game</h3></div>
      <div class="actions">
        <button class="btn primary" onclick={backToRetry}>Try again</button>
        <button class="btn" onclick={() => review.endRetry()}>Done</button>
      </div>
    {:else if verdict?.state === 'checking'}
      <div class="title"><h3>{verdict.san}</h3></div>
      <p class="text">Checking<span class="dots"></span></p>
    {:else}
      <div class="title">
        {#if retryLabel}{@html badge(retryLabel, 22)}{/if}
        <h3>Find a better move for {colorName(retryMove.color)}</h3>
      </div>
      <p class="text">The game went {sanAt(rt.index)}.</p>
      <div class="actions">
        {#if retryBest}<button class="btn" onclick={() => follow(retryBest)}>Show best</button>{/if}
        <button class="btn" onclick={() => review.endRetry()}>Done</button>
      </div>
    {/if}
  {:else if i === 0}
    {#if !review.done}
      <div class="progress" role="progressbar" aria-valuemin={0} aria-valuemax={review.total} aria-valuenow={review.analysed}>
        <span style="transform: scaleX({review.total ? review.analysed / review.total : 0});"></span>
      </div>
      <p class="status tabular">Analysing {review.analysed} of {review.total}</p>
    {/if}
    {#if summary}
      <div class="gtype" data-testid="game-type"><p class="text sumline" data-testid="summary-line">{summary.line}</p></div>
    {/if}
    <p class="opening">{p?.opening?.name ?? 'Summary'}</p>
    {#if p?.moves.length}<button class="btn primary start" onclick={() => an.next()} data-testid="start-review">{@html icons.next}Start review</button>{/if}
    {#if moments.length}
      <h4 class="sec">Key moments</h4>
      <ul class="moments" data-testid="moments">
        {#each moments as m (m.ply)}
          {@const k = momentIndex(m.ply)}
          {@const lab = review.reviews[k - 1]?.label}
          {@const hl = review.coachAt(k)?.headline}
          <li>
            <button class="moment" onclick={() => an.goto(review.nodes[k - 1])}>
              {#if lab}{@html badge(lab, 18)}{/if}<span>{sanAt(k)}</span>
              {#if hl}<span class="hl">{hl}</span>{/if}
            </button>
            <button class="rt" onclick={() => review.startRetry(k)} data-testid="retry">{@html icons.retry}Retry</button>
          </li>
        {/each}
      </ul>
    {/if}
    <h4 class="sec">Moves by type</h4>
    <table class="counts" data-testid="counts">
      <thead>
        <tr><th scope="col" class="w" title={sideName('white')}>{colHead('white')}</th><th scope="col" class="mid">Move</th><th scope="col" class="b" title={sideName('black')}>{colHead('black')}</th></tr>
      </thead>
      <tbody>
        {#each rows.filter((l) => countsW[l] || countsB[l]) as l (l)}
          <tr>
            <td class="w tabular">{countsW[l]}</td>
            <th scope="row"><span class="lab">{@html badge(l, 18)}{LABELS[l].name}</span></th>
            <td class="b tabular">{countsB[l]}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else if i > 0 && move}
    {#if r && c}
      <div class="title">
        {@html badge(r.label, 22)}
        <h3 data-testid="label" data-label={r.label}>{move.san.includes('#') || r.label === 'book' ? move.san : titleFor(move.san, r.label)}</h3>
        <span class="eval tabular">{evalNow}</span>
      </div>
      <p class="text" data-testid="coach-text">{named(c.text)}</p>
      {#if explaining && c.explain}
        <div class="explain" data-testid="explain">
          <p class="exh">Why {c.bestSan} was best</p>
          <p class="text">{c.explain}</p>
          <p class="note">The board shows the position before {move.san}.</p>
          {@render line(explainChips)}
          <div class="actions"><button class="btn" onclick={() => (review.explaining = -1)}>Back to the move</button></div>
        </div>
      {:else}
        <div class="tail">
          {#if bestChip && nonBest}
            <div class="actions" data-testid="move-actions">
              {#if c.explain}<button class="btn" onclick={() => (review.explaining = i)} data-testid="explain-btn">Explain</button>{/if}
              <button class="btn" onclick={() => follow(bestChip)} title="Plays it on the board as a variation">Show {bestChip.label.replace(/^\d+[.\u2026]\s*/, '')} on the board</button>
              {#if bad(r.label)}<button class="btn" onclick={() => review.startRetry(i)}>Retry</button>{/if}
            </div>
          {/if}
          <!-- a move that was not best: the best line from before it; otherwise what follows the move -->
          {#if nonBest && explainChips.length}{@render line(explainChips)}{:else if r.label !== 'book'}{@render line(coachChips, c.line?.from === 'after' ? 'What follows' : 'Best line')}{/if}
        </div>
      {/if}
    {:else}
      <div class="title"><h3>{move.san}</h3></div>
      <p class="text">Analysing<span class="dots"></span></p>
    {/if}
  {:else if i === -1 && bestHere}
    <div class="title"><h3 data-testid="best-title">{bestHere.san} is best</h3><span class="eval tabular">{liveEval}</span></div>
    {#if bestHere.text}<p class="text" data-testid="best-text">{bestHere.text}</p>{/if}
    <div class="actions"><button class="btn" onclick={() => an.node.parent && an.goto(an.node.parent)}>Resume</button></div>
    {#if liveChips.length}{@render line(liveChips, 'Engine line')}{/if}
  {:else if i === -1}
    <div class="title"><h3>Variation</h3><span class="eval tabular">{liveEval}</span></div>
    {#if liveChips.length}{@render line(liveChips, 'Engine line')}{:else}<p class="text">Analysing<span class="dots"></span></p>{/if}
  {/if}
</section>

<style>
  .card { padding: 14px 16px; border-bottom: 1px solid var(--hl); flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
  .title { display: flex; align-items: center; gap: 10px; min-height: 24px; }
  .title :global(svg) { flex: none; }
  h3 { font-size: 15px; line-height: 1.3; flex: 1; min-width: 0; font-weight: 600; }
  h4 { font-size: 13px; font-weight: 650; color: var(--t1); margin: 14px 0 6px; }
  h4.sec { font-size: 14px; font-weight: 650; color: var(--t1); margin: 18px 0 8px; }
  .eval { font: 650 13.5px/1 var(--font); font-variant-numeric: tabular-nums; color: var(--t2); flex: none; }
  .text { margin: 8px 0 0; font-size: 14px; line-height: 1.5; color: var(--t1); }
  .status { margin: 8px 0 0; font-size: 12.5px; font-weight: 600; color: var(--t2); }
  .start { width: 100%; margin-top: 12px; }
  .opening { margin: 0; font-size: 14.5px; font-weight: 600; min-width: 0; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .line { display: grid; gap: 4px; margin-top: 12px; }
  .lt { font-size: 13px; font-weight: 650; color: var(--t1); }
  .mvs { display: flex; flex-wrap: wrap; column-gap: 2px; row-gap: 2px; margin-left: -5px; }
  .chip { appearance: none; border: 0; background: transparent; border-radius: 5px; padding: 3px 5px; font-size: 14px; font-weight: 550; cursor: pointer; color: var(--t1); }
  .chip:hover { background: var(--c3); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .rt { appearance: none; border: 0; background: transparent; color: var(--t1); font: 600 13.5px/1 var(--font); display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; border-radius: 6px; cursor: pointer; flex: none; }
  .rt:hover { background: var(--c2); }
  .rt :global(svg) { width: 15px; height: 15px; }
  .progress { height: 4px; border-radius: 2px; background: var(--c3); overflow: hidden; }
  .progress span { display: block; height: 100%; background: var(--t2); transform-origin: 0 50%; transition: transform 200ms ease; }
  .counts { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .counts thead th { font-size: 13px; font-weight: 650; color: var(--t1); padding: 0 4px 6px; border-bottom: 1px solid var(--hl); vertical-align: bottom; white-space: nowrap; }
  .counts thead th.w { text-align: left; width: 28%; }
  .counts thead th.b { text-align: right; width: 28%; }
  .counts thead th.mid { text-align: left; padding-left: 0; }
  .counts tbody th { font-weight: 550; font-size: 13.5px; text-align: left; padding: 3px 0; color: var(--t2); }
  .counts tbody tr:first-child th, .counts tbody tr:first-child td { padding-top: 7px; }
  .counts td { font-weight: 600; font-size: 13.5px; }
  .counts td.w { text-align: left; padding-left: 4px; }
  .counts td.b { text-align: right; padding-right: 4px; }
  .lab { display: flex; align-items: center; gap: 9px; justify-content: flex-start; }
  .lab :global(svg) { flex: none; }
  .moments { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .moments li { display: flex; align-items: center; gap: 8px; }
  .moment { appearance: none; border: 0; background: transparent; flex: 1; display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 6px; font-weight: 550; font-size: 13.5px; cursor: pointer; text-align: left; color: var(--t1); }
  .moment:hover { background: var(--c2); }
  .explain .note { margin-top: 6px; font-size: 12.5px; color: var(--t2); }
  .dots::after { content: '…'; }
  .gtype { display: flex; align-items: baseline; gap: 10px; margin-top: 2px; }
  .sumline { margin: 6px 0 12px; font-weight: 550; }
  .hl { margin-left: auto; font-size: 12.5px; font-weight: 500; color: var(--t1); }
  .explain { margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: var(--c2); border: 1px solid var(--hl); }
  .explain .exh { margin: 0; font-size: 12.5px; font-weight: 650; color: var(--t2); }
  .explain .text { margin-top: 4px; }
  .tail { display: flex; flex-direction: column-reverse; }
  .tail > .actions:only-child { margin-top: 12px; }
</style>
