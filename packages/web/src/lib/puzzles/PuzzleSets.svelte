<script lang="ts">
  import Info from '../Info.svelte';
  import { today } from '../loop/today-state.svelte';
  import { buildSet, loadIndex, bandOf, type PackIndex } from './data';
  import { progress } from './progress.svelte';
  import { THEME_GROUPS, THEMES, themeName } from './themes';
  import { pct } from './util';
  import { icons } from '../icons';

  let { go }: { go: (sub: string) => void } = $props();
  const RATINGS = Array.from({ length: 27 }, (_, i) => 400 + i * 100);
  const COUNTS = [10, 20, 50, 100];
  const SOURCES: [string, string][] = [['', 'Any game'], ['master', 'Master games'], ['masterVsMaster', 'Master against master'], ['superGM', 'Top players']];
  const near = (r: number) => Math.max(400, Math.min(3000, Math.round(r / 100) * 100));
  let theme = $state('');
  let from = $state('');
  let lo = $state(near(progress.rating - 200));
  let hi = $state(near(progress.rating + 200));
  let count = $state(20);
  let busy = $state(false);
  let error = $state('');
  let ix = $state.raw<PackIndex | null>(null);
  $effect(() => { loadIndex().then((x) => (ix = x), () => {}); });
  const name = (t: string, f: string, a: number, b: number) => (t ? themeName(t) : 'Any theme') + (f ? ', ' + SOURCES.find((s) => s[0] === f)![1].toLowerCase() : '') + ' · ' + a + ' to ' + b;
  /** puzzles Rooq has of the theme between the two ratings (the source filter can only shrink it) */
  const match = $derived.by(() => {
    if (!ix || hi <= lo) return 0;
    let n = 0;
    for (let b = bandOf(lo); b <= bandOf(hi - 1); b += 100) n += theme ? ix.theme[theme]?.[b] ?? 0 : ix.bands[b]?.n ?? 0;
    return n;
  });

  async function make(t: string, f: string, a: number, b: number, c: number) {
    if (busy) return;
    if (b <= a) { error = 'The top of the range has to be above the bottom.'; return; }
    busy = true;
    error = '';
    try {
      const ps = await buildSet(t || f, a, b, c * (t && f ? 4 : 1));
      const pick = (t && f ? ps.filter((p) => p.themes.includes(f)) : ps).slice(0, c);
      if (!pick.length) { error = 'No puzzles like that in that range. Widen the range.'; return; }
      const s = progress.addSet({ name: name(t, f, a, b), theme: t, lo: a, hi: b, puzzles: pick });
      go('set/' + s.id);
    } catch {
      error = 'Could not load puzzles. Check the connection and try again.';
    } finally {
      busy = false;
    }
  }
  const weak = $derived(today.weakThemes(1)[0]);
  const r = $derived(progress.rating);
  /** four one-click sets near your rating; your weakest theme first when there is one (never twice) */
  const QUICK = $derived([
    ...(weak ? [{ k: weak, t: themeName(weak), line: 'Your weakest theme.' }] : []),
    ...[
      { k: 'mateIn2', t: themeName('mateIn2'), line: '' },
      { k: 'fork', t: themeName('fork'), line: '' },
      { k: 'endgame', t: themeName('endgame'), line: '' },
      { k: 'hangingPiece', t: themeName('hangingPiece'), line: '' },
    ].filter((q) => q.k !== weak),
  ].slice(0, 4));
</script>

<div class="page" data-testid="puzzle-sets">
  <section class="panel" aria-label="New set">
    <div class="ph"><h2>New set</h2>{#if ix}<span class="cnt tabular" data-testid="set-match">{match ? match.toLocaleString('en-GB') + ' puzzles in that range' : 'No puzzles in that range'}</span><Info label="Where the count comes from"><p>Rooq keeps up to 6,000 lichess puzzles for every 100 rating points (fewer above 2800), so a range of 400 points has 24,000. A theme counts only its own.</p></Info>{/if}</div>
    <div class="form">
      <label class="fld"><span>Theme</span>
        <select bind:value={theme} data-testid="set-theme">
          <option value="">Any theme</option>
          {#each THEME_GROUPS.filter((g) => g.name !== 'Source') as g (g.name)}<optgroup label={g.name}>{#each g.themes as t (t.key)}<option value={t.key}>{t.name}</option>{/each}</optgroup>{/each}
        </select>
      </label>
      <label class="fld"><span>From</span>
        <select bind:value={from} data-testid="set-from">{#each SOURCES as [k, label] (k)}<option value={k}>{label}</option>{/each}</select>
      </label>
      <div class="fld"><span>Rating</span>
        <div class="range">
          <select bind:value={lo} aria-label="Lowest rating" data-testid="set-lo">{#each RATINGS as x (x)}<option value={x}>{x}</option>{/each}</select>
          <span class="to">to</span>
          <select bind:value={hi} aria-label="Highest rating" data-testid="set-hi">{#each RATINGS as x (x)}<option value={x}>{x}</option>{/each}</select>
        </div>
      </div>
      <div class="fld"><span>Puzzles</span>
        <div class="seg" role="tablist" aria-label="Puzzles">{#each COUNTS as c (c)}<button role="tab" aria-selected={count === c} class:on={count === c} onclick={() => (count = c)} data-testid="set-count-{c}">{c}</button>{/each}</div>
      </div>
      <button class="btn primary" onclick={() => make(theme, from, lo, hi, count)} disabled={busy} data-testid="set-create">{@html icons.add}{busy ? 'Making the set' : 'Make the set'}</button>
    </div>
    {#if error}<p class="err">{error}</p>{/if}
  </section>
  <section class="panel" aria-label="Quick sets">
    <div class="ph"><h2>Quick sets</h2></div>
    <div class="quick">
      {#each QUICK as q (q.k)}
        <button class="qc" onclick={() => make(q.k, '', near(r - 200), near(r + 200), 20)} disabled={busy} data-testid="quick-{q.k}">
          <span class="qt"><b>{q.t}</b><small class="tabular">{q.line || THEMES.get(q.k)?.note || ''} 20 puzzles, {near(r - 200)} to {near(r + 200)}</small></span>
          <span class="chev" aria-hidden="true">{@html icons.chev}</span>
        </button>
      {/each}
    </div>
  </section>
  {#if progress.doc.sets.length}
    <section class="panel" aria-label="Your sets">
      <div class="ph"><h2>Your sets</h2></div>
      <div class="rows">
        {#each progress.doc.sets as s (s.id)}
          {@const n = Object.keys(s.done).length}
          {@const ok = Object.values(s.done).filter(Boolean).length}
          <div class="row" data-testid="set-row">
            <div class="who">
              <b>{s.name}</b>
              <span class="pr"><span class="bar"><i style="width: {pct(n, s.puzzles.length)}%"></i></span><small class="tabular">{n} of {s.puzzles.length} done{n ? ' · ' + ok + ' right' : ''}</small></span>
            </div>
            <div class="group">
              {#if n < s.puzzles.length}<button onclick={() => go('set/' + s.id)} data-testid="set-continue">{@html icons.play}{n ? 'Continue' : 'Start'}</button>{/if}
              {#if n}<button onclick={() => { progress.resetSet(s.id); go('set/' + s.id); }}>{@html icons.retry}Start over</button>{/if}
              <button onclick={() => progress.removeSet(s.id)} aria-label="Remove {s.name}">{@html icons.close}Remove</button>
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}
</div>

<style>
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; gap: 20px; align-content: start; grid-auto-rows: max-content; }
  .panel { overflow: hidden; }
  .cnt { margin-left: auto; font-size: 14px; font-weight: 600; }
  .form { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(0, 1.2fr) 190px; gap: 14px; padding: 16px; align-items: end; }
  .fld { display: grid; gap: 6px; min-width: 0; }
  .fld > span { font-size: 13.5px; font-weight: 650; padding-left: 2px; }
  .range { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .range select { flex: 1; }
  .to { font-size: 14px; font-weight: 600; }
  select { appearance: none; height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); background: var(--c2) url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="%23f5efe6" stroke-width="2" stroke-linecap="round"><path d="M7 10l5 5 5-5"/></svg>') no-repeat right 10px center / 16px; color: var(--t1); font: 600 14px/1 var(--font); padding: 0 34px 0 12px; cursor: pointer; min-width: 0; }
  select:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
  .err { padding: 0 16px 16px; font-size: 14px; }
  .quick { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; background: var(--hl); }
  .qc { appearance: none; border: 0; background: var(--c1); color: var(--t1); text-align: left; padding: 0 16px; height: 72px; display: flex; align-items: center; gap: 12px; cursor: pointer; font: inherit; }
  .qt { display: grid; gap: 3px; flex: 1; min-width: 0; }
  .chev { display: grid; flex: none; }
  .chev :global(svg) { width: 16px; height: 16px; }
  .qc:hover { background: var(--hov); }
  .qc b { font-size: 15.5px; font-weight: 650; }
  .qc small { font-size: 13.5px; }
  .rows { display: grid; }
  .row { display: flex; gap: 18px; align-items: center; padding: 12px 16px; border-top: 1px solid var(--hl); }
  .row:first-child { border-top: 0; }
  /* the buttons follow the set's name and progress, not the far edge */
  .who { display: grid; gap: 6px; min-width: 0; flex: 1; }
  .who b { font-size: 15.5px; font-weight: 650; }
  .pr { display: flex; align-items: center; gap: 12px; }
  .pr small { font-size: 13.5px; }
  .bar { width: 160px; height: 6px; border-radius: 3px; background: var(--c3); overflow: hidden; flex: none; }
  .bar i { display: block; height: 100%; background: var(--acc); }
</style>
