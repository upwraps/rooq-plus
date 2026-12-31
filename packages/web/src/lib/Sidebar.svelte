<script lang="ts">
  import { B } from './base';
  import { icons } from './icons';
  import { route, PATH, type Mode } from './route.svelte';
  import { analysis } from './analysis.svelte';
  import { ui } from './ui.svelte';
  import Logo from './Logo.svelte';
  import MiniBoard from './MiniBoard.svelte';
  import { play } from './play-state.svelte';

  let { onnav }: { onnav: (m: Mode) => void } = $props();
  const items: [Mode, string, keyof typeof icons][] = [
    ['home', 'Home', 'home'],
    ['today', 'Today', 'calendar'],
    ['play', 'Play', 'play'],
    ['puzzles', 'Puzzles', 'puzzle'],
    ['sandbox', 'Sandbox', 'dice'],
    ['learn', 'Learn', 'learn'],
    ['bots', 'Bots', 'bots'],
    ['review', 'Review', 'review'],
    ['analysis', 'Analysis', 'analysis'],
    ['progress', 'Progress', 'progress'],
  ];
  function click(e: MouseEvent, m: Mode) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onnav(m);
  }
  const live = $derived(play.phase === 'playing');
  /** the analysis board opened from a lesson still belongs to Learn */
  const fromLesson = $derived(route.mode === 'analysis' && analysis.backTo?.mode === 'learn');
  const on = (m: Mode) => (fromLesson ? m === 'learn' : route.mode === m || (m === 'settings' && route.mode === 'credits') || (m === 'play' && route.mode === 'online'));
</script>

<nav class="side" class:rail={ui.rail} aria-label="Main">
  <a class="logo" href="{B}" onclick={(e) => click(e, 'home')} aria-label="Rooq home"><Logo /><span>Rooq</span></a>
  {#each items as [m, label, ic] (m)}
    <a class="item" class:on={on(m)} href={B + PATH[m].slice(1)} title={ui.rail ? label : undefined} aria-current={on(m) ? 'page' : undefined} onclick={(e) => click(e, m)} data-testid="nav-{m}">{@html icons[ic]}<span>{label}</span></a>
  {/each}
  <span class="sep"></span>
  <a class="item" class:on={on('settings')} href="{B}settings" title={ui.rail ? 'Settings' : undefined} aria-current={on('settings') ? 'page' : undefined} onclick={(e) => click(e, 'settings')} data-testid="nav-settings">{@html icons.settings}<span>Settings</span></a>
  <span class="grow"></span>
  {#if !ui.rail && live && route.mode !== 'play' && route.mode !== 'home'}
    <!-- the game you are in: one tap back to it (Home and the game screen show it already) -->
    <a class="now" href="{B}play" onclick={(e) => click(e, 'play')} data-testid="side-now">
      <MiniBoard fen={play.fen} flip={play.you === 'black'} size={44} />
      <span class="nt"><b>You vs {play.persona.name}</b><small>{play.turn === play.you ? 'Your move' : play.persona.name + ' to move'}</small></span>
    </a>
  {/if}
  <button class="item fold" onclick={() => ui.toggleRail()} aria-label={ui.rail ? 'Expand sidebar' : 'Collapse sidebar'} title={ui.rail ? 'Expand' : undefined} aria-expanded={!ui.rail} data-testid="rail">{@html ui.rail ? icons.expand : icons.collapse}<span>Collapse</span></button>
</nav>

<style>
  .side { height: 100vh; border-right: 1px solid var(--hl); padding: 16px 12px; display: flex; flex-direction: column; gap: 2px; background: var(--c0); overflow: hidden; }
  .logo { display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 8px; margin-bottom: 16px; font-weight: 700; font-size: 21px; letter-spacing: -0.03em; text-decoration: none; color: var(--t1); }
  .item { appearance: none; border: 0; background: transparent; width: 100%; cursor: pointer; text-align: left; display: flex; align-items: center; gap: 12px; height: 42px; padding: 0 12px; border-radius: var(--rc); color: var(--t2); text-decoration: none; font-weight: 600; font-size: 15px; white-space: nowrap; }
  .item :global(svg) { width: 21px; height: 21px; flex: none; }
  .item:hover { background: var(--hov0); color: var(--t1); }
  .item.on { background: var(--c2); color: var(--t1); }
  .item:focus-visible, .logo:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
  .grow { flex: 1; }
  .sep { height: 1px; background: var(--hl); margin: 10px 6px; flex: none; }
  .fold { color: var(--t2); font-weight: 550; font-size: 14px; }
  .now { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; padding: 8px; text-decoration: none; color: var(--t1); border-radius: var(--rc); }
  .now :global(.mb) { border-radius: 4px; flex: none; }
  .now:hover { background: var(--hov0); }
  .nt { display: grid; gap: 1px; min-width: 0; }
  .nt b { font-size: 13.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nt small { font-size: 12.5px; color: var(--t2); }
  /* rail: every item a centred 44 px square on one axis with the logo, the divider and the fold button */
  .rail { padding: 16px 0; align-items: center; }
  .rail .logo { justify-content: center; padding: 0; width: 44px; }
  .rail .logo span, .rail .item span { display: none; }
  .rail .item { justify-content: center; padding: 0; width: 44px; height: 44px; flex: none; }
  .rail .sep { width: 44px; margin: 10px 0; }
</style>
