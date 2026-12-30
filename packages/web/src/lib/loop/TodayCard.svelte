<script lang="ts">
  import { route } from '../route.svelte';
  import { icons } from '../icons';
  import { today, type PartKey } from './today-state.svelte';
  import { loop } from './loop.svelte';

  /** Home's first row: today's parts and one button; once done, the streak and what the day came to */
  const parts = $derived(today.parts());
  const next = $derived(parts.find((p) => !p.done && p.key !== 'game'));
  const done = $derived(today.done(parts));
  const mins = $derived(today.minutes(parts));
  const st = $derived(loop.streak());
  const icon: Record<PartKey, string> = { cards: icons.deck, puzzles: icons.puzzle, lesson: icons.learn, game: icons.play };
  /** the lesson's name is on the Learn row just below: here it is one step */
  const line = (k: PartKey, l: string, d: boolean) => (k === 'lesson' && !d ? 'One step, about 2 minutes' : l);
  $effect(() => { void today.pack; today.fix(); });
</script>

<section class="panel tc" aria-label="Today" data-testid="home-today">
  <div class="ph">
    <h2>Today</h2>
    <span class="ps tabular" data-testid="home-streak">{st.days ? st.days + (st.days === 1 ? ' day' : ' days') + ' in a row' : 'No streak yet'}{st.today ? ', today counted' : ''} · {loop.xpToday} XP today</span>
    {#if !done && mins}<span class="ps tabular">About {mins} {mins === 1 ? 'minute' : 'minutes'}</span>{/if}
  </div>
  <div class="tb" style="--n: {parts.length}">
    <ol class="cells">
      {#each parts as p (p.key)}
        <li class="cell" class:done={p.done} data-testid="home-today-part" data-part={p.key}>
          <span class="ic">{@html p.done ? icons.check : icon[p.key]}</span>
          <span class="tt"><b>{p.name}</b><small>{line(p.key, p.line, p.done)}</small></span>
        </li>
      {/each}
    </ol>
    <div class="go">
      {#if done}
        <button class="btn" onclick={() => route.go('today')} data-testid="home-today-start">{@html icons.check}Done for today</button>
      {:else}
        <button class="btn primary" onclick={() => route.go('today', next?.key ?? '')} data-testid="home-today-start">{@html icons.play}{parts.some((p) => p.done && p.key !== 'game') ? 'Continue' : 'Start'}</button>
      {/if}
    </div>
  </div>
</section>

<style>
  .tc { overflow: hidden; }
  .ps { font-size: 14px; font-weight: 600; }
  .ph .ps:first-of-type { margin-left: auto; }
  .ph .ps + .ps::before { content: '·'; margin-right: 10px; }
  .tb { display: grid; grid-template-columns: minmax(0, 1fr) 260px; min-height: 88px; }
  .cells { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); }
  .cell { display: flex; align-items: center; gap: 12px; padding: 14px 18px; min-width: 0; }
  .cell + .cell { border-left: 1px solid var(--hl); }
  .ic { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: var(--c3); color: var(--t1); flex: none; }
  .ic :global(svg) { width: 18px; height: 18px; }
  .cell.done .ic { background: #6f9a52; color: #fff; }
  .cell.done .ic :global(svg) { stroke-width: 2.6; }
  .tt { display: grid; gap: 3px; min-width: 0; }
  .tt b { font-size: 15px; font-weight: 650; white-space: nowrap; }
  .tt small { font-size: 13.5px; color: var(--t1); line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .go { display: flex; align-items: center; padding: 0 20px; border-left: 1px solid var(--hl); }
  .go .btn { width: 100%; }
</style>
