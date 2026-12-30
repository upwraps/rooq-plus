<script lang="ts">
  import RatingCard from './RatingCard.svelte';
  import DailyCard from './DailyCard.svelte';
  import ModeGrid from './ModeGrid.svelte';
  import ThemeCells from './ThemeCells.svelte';
  import { progress } from './progress.svelte';
  import { today } from '../loop/today-state.svelte';
  import Info from '../Info.svelte';
  import { themeName } from './themes';
  import { attemptMotif } from './explain';
  import { pct, clockText, dayText } from './util';
  import { icons } from '../icons';

  let { go }: { go: (sub: string) => void } = $props();
  const STARTERS = ['fork', 'pin', 'skewer', 'discoveredAttack', 'hangingPiece', 'mateIn2', 'backRankMate', 'sacrifice'];
  /** the same three as Today and Progress: from your games, puzzles, lessons and the deck */
  const weak = $derived(today.weakThemes(3));
  const ZERO = { n: 0, ok: 0 };
  const recent = $derived(progress.doc.log.slice(0, 6));
  const MODE: Record<string, string> = { rated: 'Rated', theme: 'Theme', daily: 'Daily', set: 'Custom set', woodpecker: 'Woodpecker', mine: 'Your game', blind: 'Blind', storm3: 'Storm', storm5: 'Storm', survival: 'Survival', streak: 'Streak' };
  const fmt = dayText;
</script>

<div class="page" data-testid="puzzle-hub">
  <div class="two">
    <section class="panel pad top" aria-label="Rated puzzles"><RatingCard onsolve={() => go('rated')} /></section>
    <section class="panel bip-panel top" aria-label="Daily puzzle"><DailyCard onopen={() => go('daily')} /></section>
  </div>
  <section class="panel" aria-label="Ways to solve">
    <div class="ph"><h2>Ways to solve</h2></div>
    <ModeGrid onopen={go} />
  </section>
  <div class="two" class:one={!recent.length}>
    <section class="panel" aria-label="Themes">
      <div class="ph">
        <h2>{weak.length ? 'Your weakest themes' : 'Themes to start with'}</h2>
        {#if weak.length}<Info label="How these are chosen"><p>The same three as Today and Progress: the themes you miss in your games, get wrong in puzzles and in the Mistake Deck most, from everything on this device.</p></Info>{/if}
        <button class="more" onclick={() => go('themes')} data-testid="all-themes">All themes{@html icons.chev}</button>
      </div>
      {#if weak.length}
        <div class="rows">
          {#each weak as w (w)}
            {@const st = progress.doc.themes[w] ?? ZERO}
            <button class="row" onclick={() => go('theme/' + w)} data-testid="weak-{w}">
              <b>{themeName(w)}</b>
              <span class="tabular">{st.ok} of {st.n} right</span>
              <span class="bar"><i style="width: {pct(st.ok, st.n)}%"></i></span>
              <span class="tabular pc">{pct(st.ok, st.n)}%</span>
            </button>
          {/each}
        </div>
      {:else}
        <ThemeCells keys={STARTERS} onopen={(k) => go('theme/' + k)} cols={recent.length ? 2 : 4} />
      {/if}
    </section>
    {#if recent.length}
      <section class="panel" aria-label="Recent puzzles">
        <div class="ph"><h2>Recent puzzles</h2><button class="more" onclick={() => go('history')} data-testid="hub-history">History{@html icons.chev}</button></div>
        <div class="rows">
          <div class="row hist hd" aria-hidden="true"><span></span><span>Theme</span><span>Mode</span><span>Rating</span><span>Change</span><span>Time</span><span>When</span></div>
          {#each recent as a (a.id)}
            <button class="row hist" onclick={() => go('history/' + a.id)} disabled={!a.f}>
              <span class="mk" class:ok={a.ok}>{@html a.ok ? icons.check : icons.cross}</span>
              <b>{attemptMotif(a)}</b>
              <span>{MODE[a.mode] ?? a.mode}</span>
              <span class="tabular">{a.pr || ''}</span>
              <span class="tabular dl" class:up={(a.r1 ?? 0) >= (a.r0 ?? 0)}>{a.r0 !== undefined && a.r1 !== undefined ? (a.r1 >= a.r0 ? '+' : '−') + Math.abs(a.r1 - a.r0) : ''}</span>
              <span class="tabular">{!a.ok && a.ms < 1000 ? '–' : clockText(a.ms)}</span>
              <span class="tabular">{fmt(a.at)}</span>
            </button>
          {/each}
        </div>
      </section>
    {/if}
  </div>
</div>

<style>
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; gap: 20px; align-content: start; grid-auto-rows: max-content; }
  .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-items: stretch; }
  .row.hist.hd > span { font-weight: 650; }
  .two.one { grid-template-columns: minmax(0, 1fr); }
  .top { height: var(--hb); }
  .pad { padding: 20px; }
  .panel { overflow: hidden; display: flex; flex-direction: column; }
  .rows { display: grid; }
  .row { appearance: none; border: 0; border-bottom: 1px solid var(--hl); background: transparent; color: var(--t1); font: inherit; text-align: left; cursor: pointer; display: grid; grid-template-columns: minmax(0, 1fr) 110px 120px 44px; gap: 14px; align-items: center; height: 48px; padding: 0 16px; font-size: 14px; font-weight: 550; }
  .row:hover { background: var(--hov); }
  .row:disabled { cursor: default; }
  .row:disabled:hover { background: transparent; }
  .row b { font-size: 15px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .row .pc { text-align: right; font-weight: 650; }
  .row.hist { grid-template-columns: 22px minmax(0, 1fr) 90px 50px 54px 40px 72px; }
  .row.hist > span:nth-child(n + 4) { text-align: right; }
  .row.hist.hd { height: 34px; font-size: 12.5px; font-weight: 650; cursor: default; }
  .row.hist.hd:hover { background: transparent; }
  .bar { height: 6px; border-radius: 3px; background: var(--c3); overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--acc); }
  .mk { width: 22px; height: 22px; border-radius: 50%; background: var(--wine); display: grid; place-items: center; color: #fff; }
  .mk.ok { background: #6f9a52; }
  .mk :global(svg) { width: 13px; height: 13px; stroke-width: 2.6; }
  .dl { color: #e48a96; font-weight: 650; }
  .dl.up { color: #9cc77f; }
  .ph .more { font-size: 14px; font-weight: 600; color: var(--t1); }
</style>
