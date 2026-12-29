<script lang="ts">
  import { route } from '../route.svelte';
  import PuzzleHub from './PuzzleHub.svelte';
  import PuzzleSolve from './PuzzleSolve.svelte';
  import PuzzleRush from './PuzzleRush.svelte';
  import PuzzleBlind from './PuzzleBlind.svelte';
  import PuzzleThemes from './PuzzleThemes.svelte';
  import PuzzleSets from './PuzzleSets.svelte';
  import PuzzleWood from './PuzzleWood.svelte';
  import PuzzleMine from './PuzzleMine.svelte';
  import PuzzleHistory from './PuzzleHistory.svelte';
  import { againSource, dailySource, mineSource, ratedSource, setSource, woodSource } from './sources';
  import { progress } from './progress.svelte';
  import { THEMES } from './themes';

  let { onreview }: { onreview: () => void } = $props();
  const go = (sub: string) => route.puzzles(sub);
  const back = () => go('');
  const sub = $derived(route.sub);
  const [head, arg] = $derived([sub.split('/')[0] ?? '', sub.split('/').slice(1).join('/')]);
  const set = $derived(head === 'set' ? progress.doc.sets.find((s) => s.id === arg) : undefined);
  const wood = $derived(head === 'wood' ? progress.doc.wood.find((w) => w.id === arg) : undefined);
  const again = $derived.by(() => {
    if (head !== 'history' || !arg) return undefined;
    const a = progress.doc.log.find((x) => x.id === arg);
    return a ? progress.fromLog(a) : undefined;
  });
</script>

{#key sub}
  {#if head === 'rated'}
    <PuzzleSolve source={ratedSource()} onback={back} />
  {:else if head === 'theme' && THEMES.has(arg)}
    <PuzzleSolve source={ratedSource(arg)} onback={() => go('themes')} />
  {:else if head === 'daily'}
    <PuzzleSolve source={dailySource()} onback={back} />
  {:else if head === 'storm' || head === 'survival' || head === 'streak'}
    <PuzzleRush kind={head} onback={back} />
  {:else if head === 'blind'}
    <PuzzleBlind onback={back} />
  {:else if head === 'themes'}
    <PuzzleThemes {go} />
  {:else if head === 'custom'}
    <PuzzleSets {go} />
  {:else if head === 'set' && set}
    <PuzzleSolve source={setSource(set)} onback={() => go('custom')} />
  {:else if head === 'woodpecker'}
    <PuzzleWood {go} />
  {:else if head === 'wood' && wood}
    <PuzzleSolve source={woodSource(wood.id)} onback={() => go('woodpecker')} />
  {:else if head === 'mine' && arg === 'solve'}
    <PuzzleSolve source={mineSource()} onback={() => go('mine')} />
  {:else if head === 'history' && again}
    <PuzzleSolve source={againSource(again, 'Puzzle again')} onback={() => go('history')} />
  {:else if head === 'history'}
    <PuzzleHistory {go} />
  {:else if head === 'mine'}
    <PuzzleMine {go} {onreview} />
  {:else}
    <PuzzleHub {go} />
  {/if}
{/key}
