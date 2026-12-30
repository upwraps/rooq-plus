<script lang="ts">
  import { onMount } from 'svelte';
  import { play } from './play-state.svelte';
  import PlaySetup from './PlaySetup.svelte';
  import PlayGame from './PlayGame.svelte';
  import type { Color } from '@rooq/rules';

  let { onreview }: { onreview: (pgn: string, you: Color) => void } = $props();

  onMount(() => {
    play.resume();
    return () => play.pause();
  });
</script>

{#if play.phase === 'setup'}
  <PlaySetup />
{:else}
  <PlayGame {onreview} />
{/if}
