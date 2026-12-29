<script lang="ts">
  /** /online (the lobby), /online/CODE (a game), /online/CODE/watch (watching one) */
  import type { Color } from '@rooq/rules';
  import { CODE_RE } from '@rooq/online/protocol';
  import { route } from '../route.svelte';
  import OnlineHub from './OnlineHub.svelte';
  import OnlineGame from './OnlineGame.svelte';

  let { onreview }: { onreview: (pgn: string, you?: Color) => void } = $props();
  const parts = $derived(route.sub.split('/'));
  const code = $derived(parts[0]?.toUpperCase() ?? '');
  const watch = $derived(parts[1] === 'watch');
</script>

{#if !route.sub}
  <OnlineHub />
{:else if CODE_RE.test(code)}
  {#key route.sub}<OnlineGame {code} {watch} {onreview} />{/key}
{:else}
  <OnlineHub />
{/if}
