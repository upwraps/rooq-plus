<script lang="ts">
  import { B } from '../base';
  import { icons } from '../icons';
  import { settings } from '../settings.svelte';
  import { thumbOf } from './thumb';
  import { route, linkClick } from '../route.svelte';
  import { learn, loadPack } from './progress.svelte';
  import { LADDER } from './drills';
  import type { Pack } from './types';

  /** Home's Learn row: the next lesson, and the ways into review, endgames and visualisation */
  let pack = $state.raw<Pack | null>(null);
  $effect(() => { void loadPack().then((p) => (pack = p)).catch(() => {}); });
  const nx = $derived(pack ? learn.next(pack.units) : null);
  const c = $derived(pack ? learn.counts(pack) : null);
  const level = $derived(LADDER.filter((_, i) => i === 0 || (learn.doc.drills[LADDER[i - 1].id]?.best ?? 0) >= LADDER[i - 1].target).length);
  const drillNow = $derived(LADDER[Math.max(0, Math.min(level, LADDER.length) - 1)]);
  const th = $derived(nx ? thumbOf(nx.lesson) : null);
  const cells = $derived([
    c?.cards
      ? { k: 'review', name: 'Practice', icon: icons.cycle, line: c.due ? c.due + ' exercises due' : 'Nothing due today', sub: c?.due ? 'review' : '' }
      : { k: 'review', name: 'The path', icon: icons.learn, line: pack ? pack.units.length + ' units, ' + (c?.lessons ?? 0) + ' lessons' : '', sub: '' },
    { k: 'endgames', name: 'Endgame school', icon: icons.flag, line: c ? c.passed + ' of ' + c.endgames + ' done' : '', sub: '' },
    { k: 'vision', name: 'Visualisation', icon: icons.eye, line: 'Next drill: ' + drillNow.name, sub: 'drill/' + drillNow.id },
    { k: 'sprint', name: 'Mate in 1 sprint', icon: icons.clock, line: learn.doc.drills.mate?.best ? 'Best ' + learn.doc.drills.mate.best + ' in 60 s' : '60 seconds', sub: 'drill/mate' },
  ]);
</script>

<section class="panel lr" aria-label="Learn" data-testid="home-learn">
  <div class="ph"><h2>Learn</h2><a class="more" href="{B}learn" onclick={(e) => linkClick(e, () => route.learn(''))} data-testid="home-all-lessons">All lessons{@html icons.chev}</a></div>
  <div class="lb">
    <div class="nx">
      {#if nx}
        <div class="nh">
          <span class="th">{#if nx.lesson.check}{@html icons.flag}{:else if th?.piece}<span class="pc" style="background-image: url('{B}pieces/{settings.pieces}/{th.piece}.svg')"></span>{:else}<span class="tx">{th?.text}</span>{/if}</span>
          <span class="nt"><span class="kick">Unit {nx.unit.n} · {nx.lesson.check ? 'Test' : 'Lesson ' + (nx.j + 1)}</span>
            <b class="tt wrap">{nx.lesson.title}</b>
            {#if c?.done}<small class="tabular">{c.done} of {c.lessons} lessons done</small>{/if}</span>
        </div>
        <a class="btn primary" href="{B}learn/lesson/{nx.lesson.id}" onclick={(e) => linkClick(e, () => route.learn('lesson/' + nx.lesson.id))} data-testid="home-learn-start">{@html icons.play}{c?.done ? 'Continue' : 'Start'}</a>
      {:else if pack}
        <span class="kick">The path</span>
        <b class="tt">All {pack.units.length} units done</b>
        <small class="tabular">{c?.mastered ?? 0} lessons mastered</small>
        <a class="btn primary" href="{B}learn" onclick={(e) => linkClick(e, () => route.learn(''))}>{@html icons.learn}Open Learn</a>
      {/if}
    </div>
    <div class="mg">
      {#each cells as m (m.k)}
        <a class="cell" href={B + 'learn' + (m.sub ? '/' + m.sub : '')} onclick={(e) => linkClick(e, () => route.learn(m.sub))} data-testid="home-learn-{m.k}">
          <span class="ic">{@html m.icon}</span>
          <span class="tx"><b>{m.name}</b><small class="tabular">{m.line}</small></span>
          <span class="chev" aria-hidden="true">{@html icons.chev}</span>
        </a>
      {/each}
    </div>
  </div>
</section>

<style>
  .lr { overflow: hidden; }
  .lr .more { font-size: 14px; font-weight: 600; color: var(--t1); }
  .lb { display: grid; grid-template-columns: 300px minmax(0, 1fr); }
  .nx { padding: 18px 20px; border-right: 1px solid var(--hl); display: flex; flex-direction: column; gap: 4px; min-height: 145px; }
  .kick { font-size: 14px; font-weight: 650; }
  .tt { font-size: 19px; font-weight: 700; letter-spacing: -0.01em; }
  .nx small { font-size: 14px; }
  .nh { display: flex; gap: 14px; align-items: center; min-width: 0; }
  .th { width: 72px; height: 72px; flex: none; border-radius: 14px; background: var(--c2); display: grid; place-items: center; }
  .th :global(svg) { width: 30px; height: 30px; }
  .pc { width: 56px; height: 56px; background-size: contain; background-repeat: no-repeat; background-position: center; }
  .tx { font-size: 24px; font-weight: 800; }
  .tt.wrap { white-space: normal; overflow: visible; text-wrap: balance; }
  .nt { display: grid; gap: 3px; min-width: 0; }
  .nx .btn { margin-top: auto; width: 100%; }
  .mg { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(72px, 1fr); gap: 1px; background: var(--hl); }
  .cell { text-decoration: none; appearance: none; border: 0; background: var(--c1); color: var(--t1); cursor: pointer; display: flex; align-items: center; gap: 14px; padding: 0 16px 0 20px; text-align: left; min-width: 0; }
  .cell:hover { background: var(--hov); }
  .cell:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .ic { display: grid; place-items: center; flex: none; color: var(--acc); }
  .ic :global(svg) { width: 24px; height: 24px; }
  .tx { display: grid; gap: 3px; min-width: 0; flex: 1; }
  b, small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tx b { font-size: 15.5px; font-weight: 650; line-height: 1.25; }
  .tx small { font-size: 13.5px; font-weight: 500; color: var(--t1); line-height: 1.3; }
  .chev { display: grid; flex: none; }
  .chev :global(svg) { width: 16px; height: 16px; }
</style>
