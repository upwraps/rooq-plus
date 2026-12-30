<script lang="ts">
  /** Play setup's one panel: who you play, every opponent, the CPU's options, your side, time and Play. */
  import { STANDARD_FEN } from '@rooq/rules';
  import { TEMPERAMENT_NAME, LADDER } from '@rooq/bots';
  import { play, type Pick } from './play-state.svelte';
  import { brain } from './brain.svelte';
  import { isEngine, bandText, THINK, STYLES, strengthText } from './engines';
  import Avatar from './Avatar.svelte';
  import TimePicker from './TimePicker.svelte';
  import BotGrid from './BotGrid.svelte';
  import LevelPicker from './LevelPicker.svelte';
  import { icons } from './icons';
  import { route } from './route.svelte';

  let { onstart }: { onstart: () => void } = $props();

  const chosen = $derived((play.pick, play.cpu, play.chosen()));
  const engine = $derived(isEngine(chosen));
  const sides: [Pick, string][] = [['white', 'White'], ['random', 'Random'], ['black', 'Black']];
  const fromPos = $derived(play.startFen !== STANDARD_FEN);
  const loading = $derived(!engine && brain.state === 'loading');

  $effect(() => { play.pick; play.preload(); });
  /**
   * Practising from a position: a short list, each opponent described by how it plays, not who it is: the CPU at Max
   * and five bots across the range (the nearest to 800, 1200, 1600, 2000 and 2400). All opponents opens the full grid.
   */
  const near = (b: number) => LADDER.reduce((a, p) => (Math.abs(p.band - b) < Math.abs(a.band - b) ? p : a));
  const SHORT = [...new Set([800, 1200, 1600, 2000, 2400].map(near))];
  const does = (p: { band: number; temperament: keyof typeof TEMPERAMENT_NAME }) => 'Plays like a ' + p.band + ', ' + TEMPERAMENT_NAME[p.temperament].toLowerCase() + ' style';
  const cpuDoes = (elo: number) => (elo ? 'Plays like a ' + elo : 'Plays the best move it finds');
  let allOpp = $state(false);
  function pickMax() { play.pick = 'cpu'; play.cpu = { ...play.cpu, elo: 0 }; play.saveSetup(); }

  function go() {
    void play.start();
    onstart();
  }
</script>

<section class="pp panel" aria-label="Game settings" data-testid="play-panel">
  <!-- one control for who you play, as on Home and /online: people first -->
  <div class="howr">
    <div class="seg how" role="tablist" aria-label="Play against">
      <button role="tab" aria-selected="false" onclick={() => route.online('', 'quick')} data-testid="play-quick">{@html icons.user}Online</button>
      <button role="tab" aria-selected="false" onclick={() => route.online('')} data-testid="play-friend">{@html icons.link}Friend</button>
      <button role="tab" aria-selected="true" class="on" data-testid="play-bot">{@html icons.bots}Bot</button>
    </div>
  </div>
  <div class="opp">
    <Avatar name={chosen.name} id={chosen.id} band={chosen.band} kind={engine ? 'engine' : 'bot'} size={52} />
    <div class="ot">
      <span class="oname">{chosen.name}<span class="rt tabular" data-testid="cpu-strength">{engine ? strengthText(play.cpu) : bandText(chosen)}</span></span>
      <span class="line">{fromPos ? (engine ? cpuDoes(play.cpu.elo) : does(chosen)) + '.' : chosen.line + (engine ? '' : ' ' + TEMPERAMENT_NAME[chosen.temperament] + ' player.')}</span>
    </div>
  </div>

  {#if fromPos && !allOpp}
    <div class="short" role="radiogroup" aria-label="Opponent" data-testid="practise-list">
      <button class="sr" class:on={engine && !play.cpu.elo} role="radio" aria-checked={engine && !play.cpu.elo} onclick={pickMax} data-testid="practise-cpu"><Avatar name="CPU" kind="engine" size={32} /><span class="t"><b>CPU · Max</b><small>{cpuDoes(0)}</small></span></button>
      {#each SHORT as p (p.id)}
        <button class="sr" class:on={play.pick === p.id} role="radio" aria-checked={play.pick === p.id} onclick={() => { play.pick = p.id; play.saveSetup(); }} data-testid="practise-{p.id}"><Avatar name={p.name} id={p.id} band={p.band} size={32} /><span class="t"><b>{p.name}</b><small>{does(p)}</small></span></button>
      {/each}
      <button class="sr all" onclick={() => (allOpp = true)} data-testid="practise-all"><span class="t"><b>All opponents</b></span>{@html icons.chev}</button>
    </div>
  {:else}
    <BotGrid botPrefix="pick" />
  {/if}

  <div class="opts">
    {#if fromPos}
      <div class="from">
        <span>From a position</span>
        <button class="btn small ghost" onclick={() => play.clearPosition()}>Use the start</button>
      </div>
    {/if}
    {#if engine}
      <div class="field">
        <span class="label">Level</span>
        <LevelPicker prefix="level" />
      </div>
    {/if}
    {#if engine && !fromPos}
      <div class="field">
        <span class="label" id="think-label">Think time</span>
        <div class="seg" role="radiogroup" aria-labelledby="think-label">
          {#each THINK as t (t.id)}
            <button role="radio" aria-checked={play.cpu.think === t.id} class:on={play.cpu.think === t.id} onclick={() => { play.cpu = { ...play.cpu, think: t.id }; play.saveSetup(); }} data-testid="think-{t.id}">{t.name}</button>
          {/each}
        </div>
      </div>
      <div class="field">
        <span class="label" id="style-label">Style</span>
        <div class="seg" role="radiogroup" aria-labelledby="style-label">
          {#each STYLES as t (t.id)}
            <button role="radio" aria-checked={play.cpu.style === t.id} class:on={play.cpu.style === t.id} onclick={() => { play.cpu = { ...play.cpu, style: t.id }; play.saveSetup(); }} data-testid="style-{t.id}">{t.name}</button>
          {/each}
        </div>
      </div>
    {/if}
    <div class="field">
      <span class="label" id="side-label">Play as</span>
      <div class="seg" role="radiogroup" aria-labelledby="side-label">
        {#each sides as [v, label] (v)}
          <button role="radio" aria-checked={play.side === v} class:on={play.side === v} onclick={() => (play.side = v)} data-testid="side-{v}">{label}</button>
        {/each}
      </div>
    </div>
    <div class="go-row">
      <div class="tc"><TimePicker prefix="tc" /></div>
      <button class="btn primary lg go" onclick={go} disabled={!!play.startProblem} data-testid="play-start">
        {#if loading}{brain.progress < 1 ? 'Loading ' + chosen.name + ' ' + Math.round(brain.progress * 100) + '%' : 'Getting ' + chosen.name + ' ready'}{:else}{@html icons.play}Play {chosen.name}{/if}
      </button>
    </div>
    {#if play.startProblem}<p class="err" role="alert" data-testid="start-problem">{play.startProblem}</p>{/if}
    {#if !engine && brain.state === 'error'}<p class="err" role="alert">The bot did not load. Check the connection and try again.</p>{/if}
  </div>
</section>

<style>
  .pp { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; }
  .opp { display: flex; align-items: center; gap: 14px; min-width: 0; padding: 16px 16px 16px 18px; border-bottom: 1px solid var(--hl); flex: none; }
  .ot { display: grid; gap: 4px; min-width: 0; flex: 1; }
  .oname { font-weight: 700; font-size: 21px; letter-spacing: -0.01em; line-height: 1.15; white-space: nowrap; display: flex; align-items: baseline; gap: 10px; }
  .rt { font-size: 15px; font-weight: 600; letter-spacing: 0; }
  .line { color: var(--t1); font-size: 14px; line-height: 1.35; text-wrap: pretty; }
  .pp > :global(.bg) { flex: 1; }
  .opts { display: grid; gap: 12px; padding: 16px 18px 18px; border-top: 1px solid var(--hl); flex: none; }
  .from { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 0 0 2px; color: var(--t1); font-weight: 600; font-size: 14px; }
  /* label and control on one line, so the CPU's four rows still leave the grid its room at 1440 x 900 */
  .field { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 12px; position: relative; }
  .field :global(.lp) { position: static; }
  .label { font-size: 14px; font-weight: 650; color: var(--t1); }
  /* the time menu opens across the whole row, not just the time button */
  .go-row { display: flex; gap: 12px; position: relative; }
  .go-row :global(.tp) { position: static; }
  .go-row .tc { width: 150px; flex: none; }
  .go { flex: 1; min-width: 0; }
  .howr { padding: 14px 16px; border-bottom: 1px solid var(--hl); flex: none; }
  .how button { flex: 1; gap: 6px; }
  .how :global(svg) { width: 15px; height: 15px; }
  /* the practise list: one shape, rows with thin dividers, the pick a fill */
  .short { display: grid; flex: 1; min-height: 0; overflow-y: auto; align-content: start; }
  .sr + .sr { border-top: 1px solid var(--hl); }
  .sr:last-child { border-bottom: 1px solid var(--hl); }
  .sr { appearance: none; border: 0; background: var(--c1); color: var(--t1); display: flex; align-items: center; gap: 12px; min-height: 54px; padding: 0 16px; cursor: pointer; text-align: left; }
  .sr:hover { background: var(--hov); }
  .sr.on { background: var(--sel-bg); color: var(--sel-fg); }
  .sr .t { display: grid; gap: 2px; min-width: 0; flex: 1; }
  .sr b { font-size: 14.5px; font-weight: 650; }
  .sr small { font-size: 13.5px; font-weight: 550; }
  .sr.all { min-height: 46px; }
  .sr.all :global(svg) { width: 16px; height: 16px; }
  .err { color: #e48a95; font-weight: 600; font-size: 13.5px; }
</style>
