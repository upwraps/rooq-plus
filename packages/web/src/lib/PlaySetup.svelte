<script lang="ts">
  import { play, TIME_CONTROLS } from './play-state.svelte';
  import { isEngine, bandText, strengthText } from './engines';
  import { settings } from './settings.svelte';
  import PlayPanel from './PlayPanel.svelte';
  import PlayerRow from './PlayerRow.svelte';
  import StaticBoard from './StaticBoard.svelte';

  const chosen = $derived((play.pick, play.cpu, play.chosen()));
  const engine = $derived(isEngine(chosen));
  const mine = $derived(play.side === 'black' ? 'black' : 'white');
  const theirs = $derived(mine === 'white' ? 'black' : 'white');
  /** the clocks show the chosen time before the game, as they will at the first move */
  const base = $derived(TIME_CONTROLS.find((t) => t.id === play.tcId)?.base ?? 600);
  const clockText = $derived(Math.floor(base / 60) + ':' + String(base % 60).padStart(2, '0'));
</script>

{#snippet clock()}
  {#if base}<span class="clock tabular">{clockText}</span>{/if}
{/snippet}

<div class="gs setup" data-testid="play-setup">
  <div class="gs-col">
    <PlayerRow name={chosen.name} rating={engine ? strengthText(play.cpu) : bandText(chosen)} kind={engine ? 'engine' : 'bot'} botId={chosen.id} band={chosen.band} color={theirs} right={clock} />
    <div class="gs-board"><StaticBoard fen={play.startFen} orientation={mine} coords /></div>
    <PlayerRow name={settings.displayName} kind="me" color={mine} right={clock} />
  </div>
  <div class="gs-side">
    <PlayPanel onstart={() => {}} />
  </div>
</div>
